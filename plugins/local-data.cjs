const { withAppDelegate } = require('expo/config-plugins');

const exclusion = `// Exclude the persistent expo-sqlite directory from iCloud Backup.
    var databaseFolder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("SQLite", isDirectory: true)
    try? FileManager.default.createDirectory(at: databaseFolder, withIntermediateDirectories: true)
    var flags = URLResourceValues()
    flags.isExcludedFromBackup = true
    try? databaseFolder.setResourceValues(flags)`;

function excludeDatabase(source) {
  if (source.includes(exclusion)) return source;
  const start = 'let delegate = ReactNativeDelegate()';
  if (!source.includes(start))
    throw new Error('Review startup changes in the updated iOS template.');
  return source.replace(start, exclusion + '\n\n    ' + start);
}

module.exports = function localData(config) {
  return withAppDelegate(config, (config) => {
    config.modResults.contents = excludeDatabase(config.modResults.contents);
    return config;
  });
};
module.exports.excludeDatabase = excludeDatabase;
