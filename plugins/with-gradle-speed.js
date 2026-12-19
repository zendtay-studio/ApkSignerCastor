/**
 * Fija los ajustes de Gradle que hacen el `apk` rápido: JVM con más memoria,
 * ejecución en paralelo, caché de build y más workers. Se reaplica en cada
 * prebuild para que no se pierdan.
 */
const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SPEED = [
  'org.gradle.jvmargs=-Xmx2048m -XX:MaxMetaspaceSize=512m',
  'org.gradle.parallel=true',
  'org.gradle.caching=true',
  'org.gradle.workers.max=8',
  'reactNativeArchitectures=arm64-v8a',
  // Castor solo usa PNG y fuentes: descarta libgifimage.so y libstatic-webp.so del APK.
  'expo.gif.enabled=false',
  'expo.webp.enabled=false',
];

module.exports = (config) =>
  withDangerousMod(config, ['android', async cfg => {
    const file = path.join(cfg.modRequest.platformProjectRoot, 'gradle.properties');
    if (fs.existsSync(file)) {
      let text = fs.readFileSync(file, 'utf8');
      for (const line of SPEED) {
        const key = line.slice(0, line.indexOf('='));
        const re = new RegExp(`^${key.replace(/\./g, '\\.')}\\s*=.*$`, 'm');
        if (re.test(text)) text = text.replace(re, line);
        else text += `\n${line}`;
      }
      fs.writeFileSync(file, text);
    }
    return cfg;
  }]);