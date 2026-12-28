const { Buffer } = require('node:buffer');
const { spawnSync } = require('node:child_process');
const { existsSync, mkdirSync, writeFileSync, unlinkSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { homedir } = require('node:os');
const { randomUUID } = require('node:crypto');

const env = process.env;
env.EXPO_NO_TELEMETRY = '1';
env.EXPO_NO_DOTENV = '1';
env.NODE_ENV = 'production';
const windows = process.platform === 'win32';
if (windows) {
  const localJdk = join(homedir(), '.jdks', 'temurin-17');
  if (!env.JAVA_HOME && existsSync(localJdk)) env.JAVA_HOME = localJdk;
  if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT && env.LOCALAPPDATA) {
    env.ANDROID_HOME = join(env.LOCALAPPDATA, 'Android', 'Sdk');
  }
}
const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT;
if (!sdk) throw new Error('Set ANDROID_HOME as described in BUILD.md');
const signer = join(sdk, 'build-tools', '37.0.0', 'lib', 'apksigner.jar');
if (!existsSync(signer)) throw new Error('Install Android SDK Build Tools 37.0.0 first.');
const tool = (name) =>
  env.JAVA_HOME ? join(env.JAVA_HOME, 'bin', name + (windows ? '.exe' : '')) : name;
const unsigned = 'android/app/build/outputs/apk/release/app-release-unsigned.apk';

function run(file, args, cwd = '.') {
  const result = spawnSync(file, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${file} failed (${result.status})`);
}

function assemble() {
  run(process.execPath, [
    'scripts/expo.cjs',
    'prebuild',
    '--platform',
    'android',
    '--no-install',
    '--no-clean',
  ]);
  // Run the same wrapper JAR as gradlew and gradlew.bat without shell quoting.
  run(
    tool('java'),
    [
      '-jar',
      'gradle/wrapper/gradle-wrapper.jar',
      ':app:assembleRelease',
      '--console=plain',
      '--max-workers=4',
      ...(windows ? ['--init-script', '../scripts/windows.gradle'] : []),
      '-Dorg.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m',
    ],
    'android',
  );
  if (!existsSync(unsigned)) throw new Error('Expected an unsigned release build.');
}

function sign() {
  const secrets = [
    env.ANDROID_KEYSTORE_BASE64,
    env.ANDROID_STORE_PASSWORD,
    env.ANDROID_KEY_ALIAS,
    env.ANDROID_KEY_PASSWORD,
  ];
  if (secrets.some(Boolean) && !secrets.every(Boolean))
    throw new Error('Incomplete signing credentials. See BUILD.md.');
  const production = secrets.every(Boolean);
  const key = resolve('.signing', production ? randomUUID() + '.jks' : 'local.p12');
  mkdirSync('.signing', { recursive: true, mode: 0o700 });
  mkdirSync('dist', { recursive: true });
  const output = production ? 'dist/all-reader.apk' : 'dist/all-reader-local.apk';
  try {
    if (production) {
      writeFileSync(key, Buffer.from(env.ANDROID_KEYSTORE_BASE64, 'base64'), {
        flag: 'wx',
        mode: 0o600,
      });
      delete env.ANDROID_KEYSTORE_BASE64;
    } else {
      console.log('Using a local test certificate. See BUILD.md for release signing.');
      env.ANDROID_KEY_ALIAS = 'local';
      env.ANDROID_STORE_PASSWORD = env.ANDROID_KEY_PASSWORD = 'android';
      if (!existsSync(key))
        run(tool('keytool'), [
          '-genkeypair',
          '-keystore',
          key,
          '-storetype',
          'PKCS12',
          '-storepass:env',
          'ANDROID_STORE_PASSWORD',
          '-alias',
          'local',
          '-keyalg',
          'RSA',
          '-keysize',
          '3072',
          '-validity',
          '10000',
          '-dname',
          'CN=Local Testing',
        ]);
    }
    run(tool('java'), [
      '-jar',
      signer,
      'sign',
      '--ks',
      key,
      '--ks-key-alias',
      env.ANDROID_KEY_ALIAS,
      '--ks-pass',
      'env:ANDROID_STORE_PASSWORD',
      '--key-pass',
      'env:ANDROID_KEY_PASSWORD',
      '--v4-signing-enabled',
      'false',
      '--out',
      output,
      unsigned,
    ]);
    run(tool('java'), ['-jar', signer, 'verify', '--verbose', '--print-certs', output]);
    console.log(output);
  } finally {
    if (production && existsSync(key)) unlinkSync(key);
  }
}

const mode = process.argv[2];
if (mode && !['--assemble-only', '--sign-only'].includes(mode))
  throw new Error('Invalid build mode');
if (mode !== '--sign-only') assemble();
if (mode !== '--assemble-only') sign();
