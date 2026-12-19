package studio.zendtay.castor.signer.apk

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.android.apksig.ApkSigner
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import com.facebook.react.bridge.WritableMap
import org.json.JSONArray
import org.json.JSONObject
import org.spongycastle.jce.provider.BouncyCastleProvider
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Security
import java.security.cert.X509Certificate
import java.util.Collections
import java.util.concurrent.Executors
import java.util.zip.ZipEntry
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream

/**
 * Puente JS-nativo de Castor:
 *  - crear / importar / listar / verificar / borrar llaveros (JKS y PKCS12)
 *  - firmar APK (v1/v2/v3) y AAB (v1/JAR) con apksig
 * Las contraseñas solo viven en memoria durante la operación: nunca se guardan.
 */
class KeyForgeModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "KeyForge"

  override fun getConstants(): Map<String, Any> {
    val loc = try {
      reactApplicationContext.resources.configuration.locales[0]
    } catch (_: Throwable) {
      java.util.Locale.getDefault()
    }
    return mapOf("systemLanguage" to (loc.language ?: ""))
  }

  private val io = Executors.newSingleThreadExecutor()
  private val handler = Handler(Looper.getMainLooper())

  private val dir: File
    get() {
      val d = File(reactApplicationContext.filesDir, "keystores")
      if (!d.exists()) d.mkdirs()
      return d
    }

  private val indexFile: File
    get() = File(dir, "index.json")

  // ── Índice de metadatos (sin contraseñas) ────────────────────────────────

  private fun readIndex(): MutableMap<String, JSONObject> {
    val map = LinkedHashMap<String, JSONObject>()
    try {
      if (indexFile.exists()) {
        val arr = JSONArray(indexFile.readText())
        for (i in 0 until arr.length()) {
          val o = arr.getJSONObject(i)
          val key = o.optString("fileName")
          if (key.isNotEmpty()) map[key] = o
        }
      }
    } catch (_: Exception) {
      // Índice corrupto: se reconstruye al listar lo que haya.
    }
    return map
  }

  private fun writeIndex(map: Map<String, JSONObject>) {
    val arr = JSONArray()
    for (o in map.values) arr.put(o)
    indexFile.writeText(arr.toString())
  }

  private fun infoToJson(info: KeystoreFactory.Info, label: String): JSONObject = JSONObject().apply {
    put("fileName", info.fileName)
    put("label", label)
    put("alias", info.alias)
    put("type", info.type)
    put("keyAlg", info.keyAlg ?: "")
    put("keySize", info.keySize)
    put("md5", info.md5 ?: "")
    put("sha1", info.sha1 ?: "")
    put("sha256", info.sha256)
    put("sha384", info.sha384 ?: "")
    put("sha512", info.sha512 ?: "")
    put("publicKeySha256", info.publicKeySha256 ?: "")
    put("serial", info.serial ?: "")
    put("sigAlg", info.sigAlg ?: "")
    put("issuer", info.issuer ?: "")
    put("certVersion", info.certVersion)
    put("certPem", info.certPem ?: "")
    put("fileMd5", info.fileMd5 ?: "")
    put("fileSha1", info.fileSha1 ?: "")
    put("fileSha256", info.fileSha256 ?: "")
    put("fileSha384", info.fileSha384 ?: "")
    put("fileSha512", info.fileSha512 ?: "")
    put("subject", info.subject)
    put("cn", info.cn ?: "")
    put("o", info.o ?: "")
    put("ou", info.ou ?: "")
    put("l", info.l ?: "")
    put("st", info.st ?: "")
    put("c", info.c ?: "")
    put("notBefore", info.notBefore)
    put("notAfter", info.notAfter)
    put("createdAt", info.createdAt)
    put("size", info.size)
  }

  private fun jsonToMap(o: JSONObject): WritableMap {
    val m = Arguments.createMap()
    m.putString("fileName", o.optString("fileName"))
    m.putString("label", o.optString("label"))
    m.putString("alias", o.optString("alias"))
    m.putString("type", o.optString("type"))
    m.putString("keyAlg", o.optString("keyAlg"))
    m.putInt("keySize", o.optInt("keySize", 0))
    m.putString("md5", o.optString("md5"))
    m.putString("sha1", o.optString("sha1"))
    m.putString("sha256", o.optString("sha256"))
    m.putString("sha384", o.optString("sha384"))
    m.putString("sha512", o.optString("sha512"))
    m.putString("publicKeySha256", o.optString("publicKeySha256"))
    m.putString("serial", o.optString("serial"))
    m.putString("sigAlg", o.optString("sigAlg"))
    m.putString("issuer", o.optString("issuer"))
    m.putInt("certVersion", o.optInt("certVersion", 0))
    m.putString("certPem", o.optString("certPem"))
    m.putString("fileMd5", o.optString("fileMd5"))
    m.putString("fileSha1", o.optString("fileSha1"))
    m.putString("fileSha256", o.optString("fileSha256"))
    m.putString("fileSha384", o.optString("fileSha384"))
    m.putString("fileSha512", o.optString("fileSha512"))
    m.putString("subject", o.optString("subject"))
    m.putString("cn", o.optString("cn"))
    m.putString("o", o.optString("o"))
    m.putString("ou", o.optString("ou"))
    m.putString("l", o.optString("l"))
    m.putString("st", o.optString("st"))
    m.putString("c", o.optString("c"))
    m.putDouble("notBefore", o.optLong("notBefore").toDouble())
    m.putDouble("notAfter", o.optLong("notAfter").toDouble())
    m.putDouble("createdAt", o.optLong("createdAt").toDouble())
    m.putDouble("size", o.optLong("size").toDouble())
    return m
  }

  private fun upsert(info: KeystoreFactory.Info, label: String) {
    val idx = readIndex()
    idx[info.fileName] = infoToJson(info, label)
    writeIndex(idx)
  }

  private fun labelOf(fileName: String): String {
    val o = readIndex()[fileName]
    return o?.optString("label")?.takeIf { it.isNotEmpty() } ?: fileName.substringBeforeLast('.')
  }

  private fun resolve(path: String): File {
    if (path.startsWith("content://")) throw IllegalArgumentException("Archivo no accesible; vuelve a elegirlo")
    val p = if (path.startsWith("file://")) Uri.parse(path).path ?: path else path
    return File(p.substringBefore("?"))
  }

  private fun ReadableMap.optString(key: String): String =
    if (hasKey(key) && !isNull(key) && getType(key) == ReadableType.String) getString(key) ?: "" else ""

  private fun ReadableMap.optInt(key: String): Int =
    if (hasKey(key) && !isNull(key) && getType(key) == ReadableType.Number) getInt(key) else 0

  private fun keystoreType(f: File): String = try {
    KeystoreFactory.inspect(f, "", "").type
  } catch (_: Throwable) {
    f.name.substringAfterLast('.', "?")
  }

  private fun describeError(primary: Throwable, first: Throwable? = null): String {
    val parts = ArrayList<String>()
    var t: Throwable? = primary
    var depth = 0
    while (t != null && depth < 4) {
      val m = t.message?.trim()
      if (!m.isNullOrEmpty() && parts.none { it == m }) parts.add(m)
      t = t.cause
      depth++
    }
    if (parts.isEmpty() && first != null) {
      val m = first.message?.trim()
      if (!m.isNullOrEmpty()) parts.add(m)
    }
    return parts.joinToString(" · ")
  }

  private fun ok(promise: Promise, value: Any?) = handler.post { promise.resolve(value) }
  private fun fail(promise: Promise, e: Throwable) {
    val msg = e.message?.takeIf { it.isNotBlank() } ?: e.javaClass.simpleName
    handler.post { promise.reject("KEYFORGE", msg, e) }
  }

  // ── Llaveros ─────────────────────────────────────────────────────────────

  @ReactMethod
  fun createKeystore(opts: ReadableMap, promise: Promise) {
    io.execute {
      try {
        val info = KeystoreFactory.create(
          dir,
          opts.optString("name"),
          opts.optString("alias"),
          opts.optString("storePassword"),
          opts.optString("keyPassword"),
          opts.optString("type").ifEmpty { "JKS" },
          opts.optString("alg").ifEmpty { "RSA" },
          opts.optInt("keySize").let { if (it == 0) 2048 else it },
          opts.optInt("validityYears").let { if (it == 0) 25 else it },
          opts.optString("cn"),
          opts.optString("o"),
          opts.optString("ou"),
          opts.optString("l"),
          opts.optString("st"),
          opts.optString("c"),
        )
        val label = opts.optString("name").trim().ifEmpty { info.fileName }
        upsert(info, label)
        ok(promise, jsonToMap(infoToJson(info, label)))
      } catch (e: Throwable) {
        fail(promise, e)
      }
    }
  }

  @ReactMethod
  fun importKeystore(sourcePath: String, storePass: String, keyPass: String, promise: Promise) {
    io.execute {
      var dest: File? = null
      try {
        val src = resolve(sourcePath)
        if (!src.exists()) throw IllegalArgumentException("No se encontró el archivo del llavero")
        val lower = src.name.lowercase()
        val ext = when {
          lower.endsWith(".jks") -> ".jks"
          lower.endsWith(".p12") || lower.endsWith(".pfx") || lower.endsWith(".pkcs12") -> ".p12"
          else -> ".jks"
        }
        val base = KeystoreFactory.sanitize(src.nameWithoutExtension)
        var candidate = File(dir, base + ext)
        var n = 2
        while (candidate.exists()) {
          candidate = File(dir, "$base-$n$ext")
          n++
        }
        src.copyTo(candidate)
        dest = candidate
        val info = KeystoreFactory.inspect(candidate, storePass, keyPass)
        // Si el contenido no coincide con la extensión (p. ej. un PKCS12 llamado
        // .jks), se renombra para que al firmar no haya que adivinar el formato.
        val realExt = if (info.type == "JKS") ".jks" else ".p12"
        if (!candidate.name.lowercase().endsWith(realExt)) {
          var renamed = File(dir, candidate.nameWithoutExtension + realExt)
          var n = 2
          while (renamed.exists()) {
            renamed = File(dir, "${candidate.nameWithoutExtension}-$n$realExt")
            n++
          }
          if (candidate.renameTo(renamed)) {
            candidate = renamed
            dest = renamed
            info.fileName = candidate.name
            info.path = candidate.absolutePath
          }
        }
        val label = src.nameWithoutExtension
        upsert(info, label)
        ok(promise, jsonToMap(infoToJson(info, label)))
      } catch (e: Throwable) {
        runCatching { dest?.delete() }
        fail(promise, e)
      }
    }
  }

  @ReactMethod
  fun listKeystores(promise: Promise) {
    io.execute {
      try {
        val idx = readIndex()
        val arr = Arguments.createArray()
        val it = idx.entries.iterator()
        while (it.hasNext()) {
          val entry = it.next()
          val f = File(dir, entry.key)
          if (!f.exists()) {
            it.remove()
            continue
          }
          val obj = entry.value
          obj.put("size", f.length())
          arr.pushMap(jsonToMap(obj))
        }
        writeIndex(idx)
        ok(promise, arr)
      } catch (e: Throwable) {
        fail(promise, e)
      }
    }
  }

  /** Cambia nombre visible, alias y/o contraseñas sin alterar la clave ni el certificado. */
  @ReactMethod
  fun updateKeystore(fileName: String, opts: ReadableMap, promise: Promise) {
    io.execute {
      try {
        val f = File(dir, fileName)
        if (!f.exists()) throw IllegalArgumentException("El llavero ya no existe")
        val info = KeystoreFactory.update(
          f,
          opts.optString("storePassword"),
          opts.optString("keyPassword"),
          opts.optString("alias"),
          opts.optString("newPassword"),
          opts.optString("newKeyPassword"),
        )
        val label = opts.optString("label").trim().ifEmpty { labelOf(fileName) }
        info.createdAt = readIndex()[fileName]?.optLong("createdAt")?.takeIf { it > 0 } ?: System.currentTimeMillis()
        upsert(info, label)
        ok(promise, jsonToMap(infoToJson(info, label)))
      } catch (e: Throwable) {
        fail(promise, e)
      }
    }
  }

  @ReactMethod
  fun verifyKeystore(fileName: String, storePass: String, keyPass: String, promise: Promise) {
    io.execute {
      try {
        val f = File(dir, fileName)
        val info = KeystoreFactory.inspect(f, storePass, keyPass)
        val prev = readIndex()[fileName]
        val label = prev?.optString("label")?.takeIf { it.isNotEmpty() } ?: labelOf(fileName)
        info.createdAt = prev?.optLong("createdAt")?.takeIf { it > 0 } ?: info.createdAt
        // Verificar con contraseña permite completar las huellas nuevas en llaveros
        // importados con versiones anteriores de Castor.
        upsert(info, label)
        ok(promise, jsonToMap(infoToJson(info, label)))
      } catch (e: Throwable) {
        fail(promise, e)
      }
    }
  }

  @ReactMethod
  fun deleteKeystore(fileName: String, promise: Promise) {
    io.execute {
      try {
        val f = File(dir, fileName)
        if (f.exists()) f.delete()
        val idx = readIndex()
        idx.remove(fileName)
        writeIndex(idx)
        ok(promise, true)
      } catch (e: Throwable) {
        fail(promise, e)
      }
    }
  }

  /** Ruta absoluta de un llavero guardado (para exportarlo por SAF). */
  @ReactMethod
  fun keystorePath(fileName: String, promise: Promise) {
    io.execute {
      try {
        val f = File(dir, fileName)
        if (!f.exists()) throw IllegalArgumentException("El llavero ya no existe")
        ok(promise, f.absolutePath)
      } catch (e: Throwable) {
        fail(promise, e)
      }
    }
  }

  // ── Firma ────────────────────────────────────────────────────────────────

  @ReactMethod
  fun sign(opts: ReadableMap, promise: Promise) {
    var workDir: File? = null
    try {
      val inputPath = opts.optString("inputPath")
      if (inputPath.isBlank()) throw IllegalArgumentException("Elige un APK, AAB, APKS o XAPK")
      val input = resolve(inputPath)
      if (!input.exists()) throw IllegalArgumentException("No se encontró el archivo a firmar")

      val fileName = opts.optString("keystoreFile")
      val ksFile = File(dir, fileName)
      if (!ksFile.exists()) throw IllegalArgumentException("El llavero ya no existe")

      val storePass = opts.optString("storePassword")
      val keyPass = opts.optString("keyPassword").ifEmpty { storePass }
      val format = opts.optString("format").ifEmpty { "apk" }.lowercase()
      if (format !in setOf("apk", "aab", "apks", "xapk")) {
        throw IllegalArgumentException("Formato no compatible: $format")
      }
      val v1 = if (opts.hasKey("v1")) opts.getBoolean("v1") else true
      val v2 = if (opts.hasKey("v2")) opts.getBoolean("v2") else true
      val v3 = if (opts.hasKey("v3")) opts.getBoolean("v3") else true

      val ks = try {
        KeystoreFactory.open(ksFile, storePass)
      } catch (e: Exception) {
        throw IllegalArgumentException("Contraseña del llavero incorrecta")
      }
      val alias = opts.optString("alias").trim().ifEmpty { KeystoreFactory.firstKeyAlias(ks) ?: "" }
      if (alias.isEmpty()) throw IllegalArgumentException("El llavero no contiene ninguna clave privada")
      val key = try {
        ks.getKey(alias, keyPass.toCharArray()) as? PrivateKey
      } catch (e: Exception) {
        null
      } ?: throw IllegalArgumentException("La contraseña de la clave no es correcta")
      val cert = ks.getCertificate(alias) as? X509Certificate
        ?: throw IllegalArgumentException("El llavero no tiene certificado")

      val useV1 = if (format == "aab") true else v1
      val useV2 = if (format == "aab") false else v2
      val useV3 = if (format == "aab") false else v3
      if (format != "aab" && !useV1 && !useV2 && !useV3) {
        throw IllegalArgumentException("Activa al menos un esquema de firma (v1, v2 o v3)")
      }

      val outExt = format
      val givenName = opts.optString("outputName").trim().ifEmpty { input.nameWithoutExtension + "-firmado" }
        .let { if (it.lowercase().endsWith(".$outExt")) it else "$it.$outExt" }
        .replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001F]"), "-")
        .trim()
        .trimEnd('.')
        .ifEmpty { input.nameWithoutExtension + "-firmado.$outExt" }
      val outName = givenName
      // La firma anterior (si queda alguna) ya se guardó en la carpeta del
      // usuario; se borra para que la caché no acumule salidas viejas.
      val outDir = File(reactApplicationContext.cacheDir, "signed").apply { deleteRecursively(); mkdirs() }
      val outFile = File(outDir, outName)
      if (outFile.exists()) outFile.delete()

      fun signApkFile(src: File, dst: File) {
        val signerConfig = ApkSigner.SignerConfig.Builder(alias, key, Collections.singletonList(cert)).build()
        ApkSigner.Builder(Collections.singletonList(signerConfig))
          .setInputApk(src)
          .setOutputApk(dst)
          .setV1SigningEnabled(useV1)
          .setV2SigningEnabled(useV2)
          .setV3SigningEnabled(useV3)
          .setMinSdkVersion(21)
          .setOtherSignersSignaturesPreserved(false)
          .build()
          .sign()
      }

      // APKS (bundletool) y XAPK (APKPure y similares) son ZIP con varios APK
      // dentro (base + splits). Se firma cada APK interno con el mismo llavero
      // y se reconstruye el paquete conservando el resto de entradas.
      fun signBundleFile(srcZip: File, dstZip: File) {
        val work = File(reactApplicationContext.cacheDir, "signwork/${System.nanoTime()}").apply { mkdirs() }
        workDir = work
        val inDir = File(work, "in").apply { mkdirs() }
        val outDir = File(work, "out").apply { mkdirs() }
        var apkCount = 0
        ZipFile(srcZip).use { zf ->
          val en = zf.entries()
          while (en.hasMoreElements()) {
            val e = en.nextElement()
            if (e.isDirectory) continue
            val name = e.name.replace('\\', '/').trimStart('/')
            if (name.isEmpty() || name.split('/').any { it == ".." }) {
              throw IllegalArgumentException("El paquete contiene rutas no válidas")
            }
            val dest = File(inDir, name)
            dest.parentFile?.mkdirs()
            zf.getInputStream(e).use { ins ->
              FileOutputStream(dest).use { outs -> ins.copyTo(outs) }
            }
            if (name.lowercase().endsWith(".apk")) apkCount++
          }
        }
        if (apkCount == 0) throw IllegalArgumentException("El paquete no contiene APK internos")
        val allFiles = inDir.walkTopDown().filter { it.isFile }.sortedBy { it.relativeTo(inDir).path }.toList()
        for (f in allFiles) {
          val rel = f.relativeTo(inDir).path
          if (rel.lowercase().endsWith(".apk")) {
            val dst = File(outDir, rel)
            dst.parentFile?.mkdirs()
            signApkFile(f, dst)
          }
        }
        ZipOutputStream(FileOutputStream(dstZip)).use { zos ->
          for (f in allFiles) {
            val rel = f.relativeTo(inDir).path.replace(File.separatorChar, '/')
            val signed = File(outDir, rel)
            val src = if (signed.exists()) signed else f
            val ze = ZipEntry(rel).apply { time = f.lastModified() }
            zos.putNextEntry(ze)
            FileInputStream(src).use { it.copyTo(zos) }
            zos.closeEntry()
          }
        }
      }

      fun runSign() {
        if (format == "apk" || format == "aab") {
          signApkFile(input, outFile)
        } else {
          signBundleFile(input, outFile)
        }
      }
      val t0 = System.currentTimeMillis()
      var providerAdded = false
      try {
        runSign()
      } catch (first: Throwable) {
        // Algunos llaveros importados no los acepta el proveedor JCA del sistema
        // (p. ej. claves PKCS12 de terceros). Reintentamos con Spongy Castle.
        Log.e("CastorSign", "fallo con proveedor del sistema format=$format v1=$useV1 v2=$useV2 v3=$useV3 aliasLen=${alias.length} type=${keystoreType(ksFile)}", first)
        if (outFile.exists()) outFile.delete()
        workDir?.deleteRecursively()
        val prov = BouncyCastleProvider()
        Security.removeProvider(prov.name)
        Security.insertProviderAt(prov, 1)
        providerAdded = true
        try {
          runSign()
        } catch (second: Throwable) {
          Log.e("CastorSign", "fallo con Spongy Castle", second)
          throw IllegalStateException(describeError(second, first), second)
        }
      } finally {
        if (providerAdded) Security.removeProvider("SC")
      }
      val ms = System.currentTimeMillis() - t0

      // Metadatos completos del archivo firmado y del certificado firmante.
      val oldType = readIndex()[fileName]?.optString("type")?.takeIf { it.isNotEmpty() }
        ?: KeystoreFactory.guessType(ksFile)
      val signedInfo = KeystoreFactory.describe(outFile, alias, cert, oldType)
      val result = jsonToMap(infoToJson(signedInfo, alias))
      result.putString("path", outFile.absolutePath)
      result.putString("name", outName)
      result.putDouble("ms", ms.toDouble())
      result.putBoolean("v1", useV1)
      result.putBoolean("v2", useV2)
      result.putBoolean("v3", useV3)
      result.putString("format", format)

      // Si el llavero venía de una versión anterior, completamos su índice con
      // todas las huellas ahora que tenemos la contraseña para abrirlo.
      runCatching {
        val prev = readIndex()[fileName]
        val label = prev?.optString("label")?.takeIf { it.isNotEmpty() } ?: labelOf(fileName)
        val meta = KeystoreFactory.describe(ksFile, alias, cert, oldType)
        meta.createdAt = prev?.optLong("createdAt")?.takeIf { it > 0 } ?: meta.createdAt
        upsert(meta, label)
      }
      ok(promise, result)
    } catch (e: Throwable) {
      fail(promise, e)
    } finally {
      workDir?.deleteRecursively()
    }
  }
}
