package studio.zendtay.castor.signer.apk

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.DocumentsContract
import android.util.Base64
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileInputStream
import java.util.concurrent.Executors

/**
 * Guardado con el Storage Access Framework:
 *  - saveFilePath: «Guardar como…» copiando un archivo ya existente (APK/AAB/llavero).
 *  - saveFile: «Guardar como…» a partir de base64.
 *  - pickFolder / saveToFolder: carpeta persistente para guardar varios archivos.
 */
class SaveFileModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext), ActivityEventListener {

  override fun getName(): String = "SaveFile"

  private val io = Executors.newSingleThreadExecutor()
  private val saveRequest = 4821
  private val folderRequest = 4822

  // Temporales propios: copias del selector de documentos, salidas firmadas y
  // el espacio de trabajo de APKS/XAPK. Nunca se toca nada fuera de cacheDir.
  private val temporaryDirs = arrayOf("DocumentPicker", "signed", "signwork")

  private var pendingName: String? = null
  private var pendingB64: String? = null
  private var pendingSource: String? = null
  private var pendingSave: Promise? = null
  private var pendingFolder: Promise? = null

  /** «Guardar como…» copiando un archivo local (evita pasar binarios por JS). */
  @ReactMethod
  fun saveFilePath(filePath: String, fileName: String, mime: String, promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) { promise.reject("NO_ACTIVITY", "Sin actividad en primer plano"); return }
    val src = File(if (filePath.startsWith("file://")) Uri.parse(filePath).path ?: filePath else filePath)
    if (!src.exists()) { promise.reject("NO_FILE", "No se encontró el archivo a guardar"); return }
    pendingName = fileName
    pendingSource = src.absolutePath
    pendingB64 = null
    pendingSave = promise
    reactApplicationContext.addActivityEventListener(this)
    val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = mime.ifBlank { "application/octet-stream" }
      putExtra(Intent.EXTRA_TITLE, fileName)
    }
    try {
      activity.startActivityForResult(intent, saveRequest)
    } catch (e: Exception) {
      clear(); promise.reject("START", e.message)
    }
  }

  /** «Guardar como…» desde datos en base64. */
  @ReactMethod
  fun saveFile(fileName: String, dataBase64: String, promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) { promise.reject("NO_ACTIVITY", "Sin actividad en primer plano"); return }
    pendingName = fileName
    pendingB64 = dataBase64
    pendingSource = null
    pendingSave = promise
    reactApplicationContext.addActivityEventListener(this)
    val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "application/octet-stream"
      putExtra(Intent.EXTRA_TITLE, fileName)
    }
    try {
      activity.startActivityForResult(intent, saveRequest)
    } catch (e: Exception) {
      clear(); promise.reject("START", e.message)
    }
  }

  /** Elige una carpeta con permiso persistente. */
  @ReactMethod
  fun pickFolder(promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) { promise.reject("NO_ACTIVITY", "Sin actividad en primer plano"); return }
    pendingFolder = promise
    reactApplicationContext.addActivityEventListener(this)
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
      addFlags(
        Intent.FLAG_GRANT_READ_URI_PERMISSION or
          Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
          Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION,
      )
    }
    try {
      activity.startActivityForResult(intent, folderRequest)
    } catch (e: Exception) {
      pendingFolder = null
      promise.reject("START", e.message)
    }
  }

  /** Escribe el archivo dentro de la carpeta ya elegida. */
  @ReactMethod
  fun saveToFolder(folderUri: String, fileName: String, dataBase64: String, promise: Promise) {
    io.execute {
      try {
        val resolver = reactApplicationContext.contentResolver
        val tree = Uri.parse(folderUri)
        val docId = DocumentsContract.getTreeDocumentId(tree)
        val parent = DocumentsContract.buildDocumentUriUsingTree(tree, docId)
        val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId)

        var existing: Uri? = null
        resolver.query(
          children,
          arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME),
          null, null, null,
        )?.use { cursor ->
          while (cursor.moveToNext()) {
            if (cursor.getString(1) == fileName) {
              existing = DocumentsContract.buildDocumentUriUsingTree(tree, cursor.getString(0))
              break
            }
          }
        }
        existing?.let { runCatching { DocumentsContract.deleteDocument(resolver, it) } }

        val target = DocumentsContract.createDocument(resolver, parent, "application/octet-stream", fileName)
          ?: throw IllegalStateException("No se pudo crear el archivo en la carpeta")
        resolver.openOutputStream(target)?.use {
          it.write(Base64.decode(dataBase64, Base64.DEFAULT))
        } ?: throw IllegalStateException("No se pudo escribir el archivo")
        Handler(Looper.getMainLooper()).post { promise.resolve(target.toString()) }
      } catch (e: Exception) {
        Handler(Looper.getMainLooper()).post { promise.reject("WRITE", e.message) }
      }
    }
  }

  /** Copia un archivo local ya existente a la carpeta elegida, sin abrir el explorador. */
  @ReactMethod
  fun copyToFolder(folderUri: String, sourcePath: String, fileName: String, mime: String, promise: Promise) {
    io.execute {
      try {
        val src = File(if (sourcePath.startsWith("file://")) Uri.parse(sourcePath).path ?: sourcePath else sourcePath)
        if (!src.exists()) throw IllegalStateException("No se encontró el archivo firmado")
        val resolver = reactApplicationContext.contentResolver
        val tree = Uri.parse(folderUri)
        val docId = DocumentsContract.getTreeDocumentId(tree)
        val parent = DocumentsContract.buildDocumentUriUsingTree(tree, docId)
        val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId)

        var existing: Uri? = null
        resolver.query(
          children,
          arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME),
          null, null, null,
        )?.use { cursor ->
          while (cursor.moveToNext()) {
            if (cursor.getString(1) == fileName) {
              existing = DocumentsContract.buildDocumentUriUsingTree(tree, cursor.getString(0))
              break
            }
          }
        }
        existing?.let { runCatching { DocumentsContract.deleteDocument(resolver, it) } }

        val target = DocumentsContract.createDocument(resolver, parent, mime.ifBlank { "application/octet-stream" }, fileName)
          ?: throw IllegalStateException("No se pudo crear el archivo en la carpeta")
        resolver.openOutputStream(target)?.use { out ->
          FileInputStream(src).use { input -> input.copyTo(out) }
        } ?: throw IllegalStateException("No se pudo escribir el archivo")
        Handler(Looper.getMainLooper()).post { promise.resolve(target.toString()) }
      } catch (e: SecurityException) {
        Handler(Looper.getMainLooper()).post { promise.reject("PERMISSION", "Sin permiso de escritura en la carpeta; vuelve a elegirla en Ajustes") }
      } catch (e: Exception) {
        Handler(Looper.getMainLooper()).post { promise.reject("WRITE", e.message) }
      }
    }
  }

  /** Bytes ocupados por los temporales de Castor. */
  @ReactMethod
  fun cacheSize(promise: Promise) {
    io.execute {
      try {
        Handler(Looper.getMainLooper()).post { promise.resolve(tempSize().toDouble()) }
      } catch (e: Exception) {
        Handler(Looper.getMainLooper()).post { promise.reject("CACHE", e.message) }
      }
    }
  }

  /** Borra los temporales de Castor y devuelve los bytes liberados. */
  @ReactMethod
  fun clearCache(promise: Promise) {
    io.execute {
      try {
        var freed = 0L
        for (name in temporaryDirs) {
          val f = File(reactApplicationContext.cacheDir, name)
          freed += sizeOf(f)
          f.deleteRecursively()
        }
        Handler(Looper.getMainLooper()).post { promise.resolve(freed.toDouble()) }
      } catch (e: Exception) {
        Handler(Looper.getMainLooper()).post { promise.reject("CACHE", e.message) }
      }
    }
  }

  /** Borra un temporal concreto; solo acepta rutas dentro de cacheDir. */
  @ReactMethod
  fun deletePath(path: String, promise: Promise) {
    io.execute {
      try {
        val target = cacheTarget(path)
        val existed = target?.exists() == true
        if (existed) target?.deleteRecursively()
        Handler(Looper.getMainLooper()).post { promise.resolve(existed) }
      } catch (e: Exception) {
        Handler(Looper.getMainLooper()).post { promise.reject("CACHE", e.message) }
      }
    }
  }

  /** Resuelve una ruta file:// o absoluta y la limita a cacheDir. */
  private fun cacheTarget(path: String): File? {
    if (path.isBlank() || path.startsWith("content://")) return null
    val raw = if (path.startsWith("file://")) Uri.parse(path).path ?: return null else path
    val target = File(raw).canonicalFile
    val cache = reactApplicationContext.cacheDir.canonicalFile
    val inside = target.path == cache.path || target.path.startsWith(cache.path + File.separator)
    return if (inside) target else null
  }

  private fun sizeOf(f: File): Long {
    if (!f.exists()) return 0L
    if (f.isFile) return f.length()
    var total = 0L
    f.listFiles()?.forEach { total += sizeOf(it) }
    return total
  }

  private fun tempSize(): Long {
    var total = 0L
    for (name in temporaryDirs) total += sizeOf(File(reactApplicationContext.cacheDir, name))
    return total
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode == folderRequest) {
      val promise = pendingFolder ?: return
      pendingFolder = null
      if (resultCode != Activity.RESULT_OK || data?.data == null) {
        promise.reject("CANCELLED", "El usuario canceló"); return
      }
      val uri = data.data!!
      val takeFlags = data.flags and
        (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
      runCatching {
        reactApplicationContext.contentResolver.takePersistableUriPermission(uri, takeFlags)
      }
      val result = Arguments.createMap()
      result.putString("uri", uri.toString())
      result.putString("name", folderName(uri) ?: "Carpeta")
      promise.resolve(result)
      return
    }

    if (requestCode != saveRequest) return
    val b64 = pendingB64
    val source = pendingSource
    val promise = pendingSave
    clear()
    if (promise == null) return
    if (resultCode != Activity.RESULT_OK || data?.data == null) {
      promise.reject("CANCELLED", "El usuario canceló"); return
    }
    val uri = data.data!!
    io.execute {
      try {
        val out = reactApplicationContext.contentResolver.openOutputStream(uri)
          ?: throw IllegalStateException("No se pudo abrir el destino")
        out.use { stream ->
          if (source != null) {
            FileInputStream(source).use { input -> input.copyTo(stream) }
          } else {
            stream.write(Base64.decode(b64 ?: "", Base64.DEFAULT))
          }
        }
        Handler(Looper.getMainLooper()).post { promise.resolve(uri.toString()) }
      } catch (e: Exception) {
        Handler(Looper.getMainLooper()).post { promise.reject("WRITE", e.message) }
      }
    }
  }

  private fun folderName(tree: Uri): String? = runCatching {
    val docUri = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
    reactApplicationContext.contentResolver.query(
      docUri,
      arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
      null, null, null,
    )?.use { if (it.moveToFirst()) it.getString(0) else null }
  }.getOrNull()

  override fun onNewIntent(intent: Intent) {}

  private fun clear() {
    pendingName = null
    pendingB64 = null
    pendingSource = null
    pendingSave = null
  }
}
