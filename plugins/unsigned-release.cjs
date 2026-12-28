const { withAppBuildGradle } = require('expo/config-plugins');

// The Expo template signs release builds with its public debug key.
// Keep release unsigned until the dedicated signing step.
module.exports = function unsignedRelease(config) {
  return withAppBuildGradle(config, (config) => {
    const mod = config.modResults;
    const marker = '// Release signing is handled by scripts/android.cjs';
    if (mod.contents.includes(marker)) return config;
    const debugSigning = /(\brelease\s*\{[^{}]*?)signingConfig\s+signingConfigs\.debug/;
    if (!debugSigning.test(mod.contents))
      throw new Error('Review release signing in the updated Android template.');
    mod.contents = mod.contents.replace(debugSigning, '$1' + marker);
    return config;
  });
};
