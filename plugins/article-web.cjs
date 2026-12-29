const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

// Users may explicitly open HTTP articles. The offline reader blocks all network access.
module.exports = (config) =>
  withAndroidManifest(config, (next) => {
    const main = AndroidConfig.Manifest.getMainApplicationOrThrow(next.modResults);
    main.$['android:usesCleartextTraffic'] = 'true';
    // Expo also emits an empty multi-share filter when only single shares
    // are enabled. Accept only the MIME types handled by this importer.
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(next.modResults);
    activity['intent-filter'] = activity['intent-filter']?.filter(
      (filter) => filter.$?.['expo-sharing-intent-filters'] !== 'true' || filter.data?.length,
    );
    return next;
  });
