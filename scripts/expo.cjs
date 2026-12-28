// Set these before Expo loads, on every supported host shell.
process.env.EXPO_NO_TELEMETRY = '1';
process.env.EXPO_NO_DOTENV = '1';
require('expo/bin/cli');
