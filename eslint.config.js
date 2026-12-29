const expo = require('eslint-config-expo/flat');
module.exports = [
  ...expo,
  // The reader scripts are classic browser scripts, loaded from native code.
  { files: ['reader-web/*.js'], languageOptions: { sourceType: 'script' } },
  {
    ignores: [
      'android/**',
      'ios/**',
      '.expo/**',
      '.native-tools/**',
      'dist/**',
      'coverage/**',
      'expo-env.d.ts',
    ],
  },
];
