# Architecture

The stage 1 shell is an Expo SDK 58 React Native app for iOS and Android. The [SDK reference](https://docs.expo.dev/versions/latest/) specifies the React Native and React versions. The lockfile fixes the package graph. Native gesture, animation and worklet peers are pinned to Expo's versions because Router's transitive dependencies allow newer, incompatible native headers.

## Startup and navigation

`app.json` holds the display name and native identifiers. Expo Router loads `app/_layout.tsx`. The app provider opens a private SQLite connection and finishes migrations before presenting Library, Vocabulary and Settings. A failed initialization closes the connection and exposes a retry without displaying raw exceptions. The root closes the connection on unmount.

`src/ui` contains shared screens, theme colors and session state. The settings controls commit a changed theme before repainting the app. A failed write keeps the previous choice. `src/features` owns the three tab screens. The library folder is temporary UI state. There is no article ingestion path in this build.

## Local data

`src/core/db/migrations.ts` enables foreign keys at every open and uses WAL. It applies all pending schema changes and the new SQLite user version in one transaction. A newer database is rejected without a downgrade. The application cannot access the connection during this transaction.

- An article may have a unique canonical URL. Pasted text can omit it. The folder and reading position belong to the article.
- A vocabulary word has a lemma and language. This pair is unique.
- An occurrence stores a selected span, its sentence and contextual translation. Its word reference can be empty until a translation resolves. A unique article and offset identify a specific tap. An unplaced occurrence may have a null offset.
- Deleting the article sets the reference to null, retaining the occurrence and associated word.
- Preferences are typed columns with no generic secret field. Stage 1 stores only the theme.

The storage tests execute SQL with Node's SQLite engine, including a real file close and reopen. Device SQLite, native lifecycle and OS backups require device verification.

## Native builds

Expo prebuild generates ignored native project directories. The Android plugin removes the template's debug signing assignment from the release variant. Gradle builds an unsigned APK. A separate step signs the artifact and verifies the certificate. The local testing identity is specific to the checkout. The iOS plugin applies a backup exclusion during startup. A GitHub Actions macOS runner builds and packages the unsigned device app.

The repository does not require EAS. The build scripts disable Expo CLI telemetry and dotenv loading. See [BUILD.md](../BUILD.md) for signing and publishing.
