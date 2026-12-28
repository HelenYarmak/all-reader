const expo = require('eslint-config-expo/flat');
module.exports = [
  ...expo,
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
