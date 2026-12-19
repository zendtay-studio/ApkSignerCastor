/**
 * `adjustResize`: la ventana (y los Modals) se redimensionan cuando abre el
 * teclado, para que las hojas no queden tapadas en Android.
 */
const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = (config) =>
  withAndroidManifest(config, cfg => {
    const manifest = cfg.modResults.manifest;
    const app = manifest.application && manifest.application[0];
    if (app && app.activity && app.activity[0]) {
      app.activity[0].$ = app.activity[0].$ || {};
      app.activity[0].$['android:windowSoftInputMode'] = 'adjustResize';
    }
    return cfg;
  });