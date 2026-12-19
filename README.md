# Castor 🦫 · ApkSigner

**Creado por [ZendTay Studio](https://github.com/zendtay-studio)**

Firma y gestiona tus llaveros de Android directamente desde el teléfono. Sin computadora, sin root, sin subir nada a ningún servidor.

---

## 📸 Capturas · Screenshots

| Llaveros · Vaults | Ajustes · Settings | Acerca de · About |
|:---:|:---:|:---:|
| ![Llaveros](screenshots/01-llaveros.png) | ![Ajustes](screenshots/02-ajustes.png) | ![Acerca de](screenshots/03-acerca.png) |

| Firmar · Sign | Opciones del llavero · Keystore options | Nuevo llavero · New keystore |
|:---:|:---:|:---:|
| ![Firmar](screenshots/04-firmar.png) | ![Opciones del llavero](screenshots/05-menu-llavero.png) | ![Nuevo llavero](screenshots/06-nuevo-llavero.png) |

---

## 🇪🇸 Español

Castor es una app Android de código abierto para **firmar APK, AAB, APKS y XAPK** y para **crear, importar y editar llaveros** (JKS y PKCS12) desde el propio dispositivo.

### Funciones

- **Firmar apps**: APK, AAB, APKS y XAPK con esquemas de firma v1 (JAR), v2 y v3.
- **Crear llaveros**: JKS o PKCS12, clave RSA 2048/4096 o EC 256, identidad X.500 completa.
- **Importar llaveros** existentes (.jks, .p12, .pfx) y editarles nombre, alias o contraseña.
- **Detalles completos**: huellas MD5/SHA-1/SHA-256/SHA-384/SHA-512, series, algoritmos, emisor/sujeto, validez y PEM del certificado.
- **Carpeta de destino** elegida una sola vez: las firmas se guardan automáticamente con nombre `original-firmado-fecha.ext`, sin explorador de archivos.
- **Privacidad total**: las contraseñas solo viven en memoria; nunca se guardan ni se envían a ningún sitio. Sin analytics, sin permisos de red para la app (solo para comprobar actualizaciones en GitHub).
- **Interfaz bilingüe** (español/inglés), tema claro/oscuro según el sistema, y diseño inspirado en la familia de apps de ZendTay Studio.

### Privacidad

- Tus llaveros viven solo en el almacenamiento privado de la app.
- Las contraseñas nunca se almacenan: si las pierdes, no hay recuperación.
- El código de la app no realiza ninguna petición de red salvo la comprobación de actualizaciones contra la API pública de GitHub Releases.

### Compilar desde el código

Requisitos: Node.js 18+, JDK 17, Android SDK (vía Android Studio o comandos de línea).

```bash
npm install          # dependencias
npm run apk          # genera android/app/build/outputs/apk/release/ApkSignerCastor.apk
npm run apk:install  # compila e instala en el dispositivo conectado por ADB
```

> **Firma de release:** copia `keystore.properties.example` a `keystore.properties` en la raíz del proyecto (ignorado por git) y rellena `storeFile` (ruta absoluta al `.p12` o `.jks`), `storePassword`, `keyAlias` y `keyPassword`:
>
> ```properties
> storeFile=/ruta/absoluta/a/tu-keystore.p12
> storePassword=tu-contrasena
> keyAlias=tu-alias
> keyPassword=tu-contrasena
> ```
>
> Si el archivo no existe, el APK se firma con la clave debug (para pruebas locales). Si existe pero está incompleto o el keystore no existe, el build falla con un error claro. Si borras `android/`, ejecuta antes `npm run prebuild` para regenerarla (el plugin reinyecta la firma).

### Sistema de actualizaciones

La app consulta `https://api.github.com/repos/zendtay-studio/ApkSignerCastor/releases/latest` al arrancar. Si publicas una release con una etiqueta de versión mayor (ej. `v1.0.1`), los usuarios verán un aviso con enlace a la release en GitHub.

### Licencia

[MIT](LICENSE) © 2026 ZendTay Studio

---

## 🇬🇧 English

Castor is an open-source Android app to **sign APK, AAB, APKS and XAPK files** and to **create, import and edit keystores** (JKS and PKCS12) right on your phone. No computer, no root, nothing uploaded anywhere.

### Features

- **Sign apps**: APK, AAB, APKS and XAPK with signing schemes v1 (JAR), v2 and v3.
- **Create keystores**: JKS or PKCS12, RSA 2048/4096 or EC 256 keys, full X.500 identity.
- **Import existing keystores** (.jks, .p12, .pfx) and edit their label, alias or password.
- **Full details**: MD5/SHA-1/SHA-256/SHA-384/SHA-512 fingerprints, serials, algorithms, issuer/subject, validity and certificate PEM.
- **Destination folder** chosen once: signatures are saved automatically as `original-signed-date.ext`, no file explorer needed.
- **Total privacy**: passwords live in memory only; they are never stored or sent anywhere. No analytics, no network permissions for the app itself (only to check for updates on GitHub).
- **Bilingual UI** (Spanish/English), light/dark theme following the system, and a design inspired by the ZendTay Studio app family.

### Privacy

- Your keystores live only in the app's private storage.
- Passwords are never stored: if you lose them, there is no recovery.
- The app makes no network requests except the update check against the public GitHub Releases API.

### Build from source

Requirements: Node.js 18+, JDK 17, Android SDK (via Android Studio or command-line tools).

```bash
npm install          # dependencies
npm run apk          # builds android/app/build/outputs/apk/release/ApkSignerCastor.apk
npm run apk:install  # builds and installs on a device connected via ADB
```

> **Release signing:** copy `keystore.properties.example` to `keystore.properties` at the project root (git-ignored) and fill in `storeFile` (absolute path to your `.p12` or `.jks`), `storePassword`, `keyAlias` and `keyPassword`:
>
> ```properties
> storeFile=/absolute/path/to/your-keystore.p12
> storePassword=your-password
> keyAlias=your-alias
> keyPassword=your-password
> ```
>
> If the file does not exist, the APK is signed with the debug key (for local tests). If it exists but is incomplete or the keystore is missing, the build fails with a clear error. If you delete `android/`, run `npm run prebuild` first to regenerate it (the plugin re-injects signing).

### Update system

The app checks `https://api.github.com/repos/zendtay-studio/ApkSignerCastor/releases/latest` on startup. If you publish a release with a higher version tag (e.g. `v1.0.1`), users will see a banner linking to the release on GitHub.

### License

[MIT](LICENSE) © 2026 ZendTay Studio

---

Hecho con Expo y React Native · ZendTay Studio