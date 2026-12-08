// Android 11+ hides other apps unless the manifest names them (<queries>). Without this entry the website's
// "Take a photo" (<input capture>) finds no camera app on recent Android versions and does nothing.
const { withAndroidManifest } = require('expo/config-plugins');

const IMAGE_CAPTURE = 'android.media.action.IMAGE_CAPTURE';

module.exports = function withCameraQuery(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.queries = manifest.queries ?? [{}];
    const queries = manifest.queries[0];
    queries.intent = queries.intent ?? [];
    if (!queries.intent.some((i) => i.action?.some((a) => a.$['android:name'] === IMAGE_CAPTURE))) {
      queries.intent.push({ action: [{ $: { 'android:name': IMAGE_CAPTURE } }] });
    }
    return cfg;
  });
};
