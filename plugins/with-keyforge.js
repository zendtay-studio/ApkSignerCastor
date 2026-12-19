/**
 * Castor: copia los .kt/.java de native/android/ al proyecto Android, registra
 * CastorPackage (SaveFile + KeyForge), añade las dependencias de firma
 * (apksig Apache-2.0 y Spongy Castle MIT) y fija versión/versionCode desde app.json.
 */
const { withDangerousMod, withMainApplication, withAppBuildGradle } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PACKAGE_PATH = ['app', 'src', 'main', 'java', 'studio', 'zendtay', 'castor', 'signer', 'apk'];

const SIGN_DEPS = [
  'com.android.tools.build:apksig:8.7.3',
  'com.madgag.spongycastle:bcpkix-jdk15on:1.58.0.0',
  'com.madgag.spongycastle:prov:1.58.0.0',
  'com.madgag.spongycastle:core:1.58.0.0',
];

const withSignDeps = config =>
  withAppBuildGradle(config, cfg => {
    if (cfg.modResults.contents.includes('com.android.tools.build:apksig')) return cfg;
    const deps = SIGN_DEPS.map(d => `    implementation "${d}"`).join('\n');
    cfg.modResults.contents = cfg.modResults.contents.replace(/dependencies \{/, `dependencies {\n${deps}`);
    return cfg;
  });

const withNativeSources = config =>
  withDangerousMod(config, ['android', async cfg => {
    const source = path.join(cfg.modRequest.projectRoot, 'native', 'android');
    const target = path.join(cfg.modRequest.platformProjectRoot, ...PACKAGE_PATH);
    fs.mkdirSync(target, { recursive: true });
    for (const file of fs.readdirSync(source).filter(f => f.endsWith('.kt') || f.endsWith('.java'))) {
      fs.copyFileSync(path.join(source, file), path.join(target, file));
    }
    return cfg;
  }]);

const withCastorPackage = config =>
  withMainApplication(config, cfg => {
    if (cfg.modResults.contents.includes('CastorPackage')) return cfg;
    cfg.modResults.contents = cfg.modResults.contents.replace(
      /(\/\/ add\(MyReactNativePackage\(\)\))/,
      '$1\n          add(CastorPackage())',
    );
    return cfg;
  });

const withVersion = config =>
  withAppBuildGradle(config, cfg => {
    const raw = require('../app.json') || {};
    const v = String(raw.expo?.version || raw.version || '0.1.0');
    const code = String(raw.expo?.android?.versionCode || 1);
    cfg.modResults.contents = cfg.modResults.contents
      .replace(/versionCode \d+/, `versionCode ${code}`)
      .replace(/versionName "[^"]*"/, `versionName "${v}"`);
    return cfg;
  });

// apksig v1/AAB usa reflexión sobre anotaciones @Asn1Class/@Asn1Field de sus clases
// internas (SignedData, ContentInfo, etc.). R8 las fusiona/optimiza y la firma v1 falla
// en release con "Failed to encode signature block"; hay que conservar apksig intacto.
const PROGUARD_BLOCK = `
# Castor: apksig v1 (JAR/AAB) usa anotaciones por reflexión; no optimizar ni fusionar.
-keep class com.android.apksig.** { *; }
-keepattributes RuntimeVisibleAnnotations,RuntimeInvisibleAnnotations,AnnotationDefault
`;

const withCastorProguard = config =>
  withDangerousMod(config, ['android', async cfg => {
    const file = path.join(cfg.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
    let contents = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (!contents.includes('com.android.apksig.**')) {
      contents += PROGUARD_BLOCK;
      fs.writeFileSync(file, contents);
    }
    return cfg;
  }]);

const APK_NAME_BLOCK = `
androidComponents {
    onVariants(selector().all()) { variant ->
        variant.outputs.forEach { output ->
            output.outputFileName.set(variant.name == "release" ? "ApkSignerCastor.apk" : "ApkSignerCastor-" + variant.name + ".apk")
        }
    }
}
`;

const withApkOutputName = config =>
  withAppBuildGradle(config, cfg => {
    if (!cfg.modResults.contents.includes('ApkSignerCastor.apk')) {
      cfg.modResults.contents += APK_NAME_BLOCK;
    }
    return cfg;
  });

// Firma de release: lee ../keystore.properties (raíz del repo, ignorado por git).
// Si no existe, usa la clave debug. Si existe pero está incompleto o apunta a un
// keystore inexistente, el build falla con un error claro.
const RELEASE_SIGNING_MARK = 'CASTOR_RELEASE_SIGNING';
const RELEASE_SIGNING_RESOLVE = `    // ${RELEASE_SIGNING_MARK}: firma release desde ../keystore.properties (raíz del repo, ignorado por git).
    // Si no existe el archivo, usa la clave debug para permitir builds locales.
    def signingPropsFile = rootProject.file('../keystore.properties')
    def signingProps = new Properties()
    if (signingPropsFile.exists()) {
        signingPropsFile.withInputStream { signingProps.load(it) }
    }
    def relStorePath = signingProps.getProperty('storeFile')
    def relStorePassword = signingProps.getProperty('storePassword')
    def relKeyAlias = signingProps.getProperty('keyAlias') ?: 'release'
    def relKeyPassword = signingProps.getProperty('keyPassword') ?: relStorePassword
    if (signingPropsFile.exists() && (!relStorePath || !relStorePassword)) {
        throw new GradleException("Castor: keystore.properties está incompleto (faltan storeFile o storePassword)")
    }
    def hasReleaseSigning = relStorePath && relStorePassword
    if (hasReleaseSigning && !rootProject.file(relStorePath).exists()) {
        throw new GradleException("Castor: no existe el keystore indicado en keystore.properties: \${relStorePath}")
    }
`;

const RELEASE_SIGNING_CONFIG = `        release {
            if (hasReleaseSigning) {
                storeFile rootProject.file(relStorePath)
                storePassword relStorePassword
                keyAlias relKeyAlias
                keyPassword relKeyPassword
            }
        }
`;

const withReleaseSigning = config =>
  withAppBuildGradle(config, cfg => {
    if (cfg.modResults.contents.includes(RELEASE_SIGNING_MARK)) return cfg;
    let contents = cfg.modResults.contents;
    contents = contents.replace(/(\n\s*signingConfigs\s*\{)/, `\n${RELEASE_SIGNING_RESOLVE}$1`);
    contents = contents.replace(/(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/, `$1\n${RELEASE_SIGNING_CONFIG}`);
    contents = contents.replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
      `$1signingConfig hasReleaseSigning ? signingConfigs.release : signingConfigs.debug`,
    );
    cfg.modResults.contents = contents;
    return cfg;
  });

module.exports = config =>
  withReleaseSigning(withVersion(withApkOutputName(withCastorPackage(withSignDeps(withCastorProguard(withNativeSources(config)))))));
