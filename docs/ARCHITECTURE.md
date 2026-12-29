# Architecture

The Stage 2 reader is an Expo SDK 58 React Native app for iOS and Android. The [SDK reference](https://docs.expo.dev/versions/latest/) specifies the React Native and React versions. The lockfile fixes the package graph. Native gesture, animation and worklet peers are pinned to Expo's versions because Router's transitive dependencies allow newer, incompatible native headers.

## Startup and navigation

`app.json` holds the display name and native identifiers. Expo Router loads `app/_layout.tsx`. The app provider opens a private SQLite connection and finishes migrations before presenting Library, Vocabulary and Settings. A failed initialization closes the connection and exposes a retry without displaying raw exceptions. The root closes the connection on unmount.

`src/ui` contains shared screens, theme colors and session state. The settings controls commit a changed theme before repainting the app. A failed write keeps the previous choice. `src/features` owns the three tab screens. The library folder is temporary UI state. A modal above all tabs handles importing and reading, so the app can accept another shared URL while open.

## Import and reading

- Android accepts text and URL shares through a SEND filter. The iOS extension hands off a single URL or text through an app group. Read the raw payload on startup, foreground and sharing events, then clear it. Treat the deep link as a wake-up signal only. Never fetch resolved metadata before checking a URL.
- Pasted and shared links follow the same checks. Normalize HTTP(S) URLs, reject credentials, local names and nonpublic IP literals, drop tracking parameters and fragments, then look for an existing URL. Explicit re-download keeps the article ID. Plain text is escaped and works offline.
- The importer takes a snapshot after a quiet period. A timeout, blocked page or failed parse exposes the browser with a manual Save action. It runs the site's scripts in a separate WebView from the parser. The parser runs Readability on a clone and uses DOMPurify with a tag and attribute allowlist. It rewrites images to numeric references.
- Up to three workers download supported raster images, limited to 24 URLs, 2 MiB per file and 12 MiB stored per article. Missing media can be retried by downloading the article again. Files live under `SQLite/media`. New files are removed on cancellation or transaction failure. Replaced files are removed after the database commits.
- The reader re-sanitizes the saved HTML in a standalone document. A nonce allows the bundled script and style. Content Security Policy denies network requests. Local images arrive as data URLs. Native code validates bridge messages and only opens links through an explicit external action. A text offset is measured in UTF-16 code units across DOM text nodes. The scroll position is saved separately in CSS pixels.
- A tap underlines only the selected occurrence before calling the local demo adapter. A shared promise handles concurrent taps at the same offset. A stored result is reused. A pending occurrence survives provider errors. Re-download matches surrounding characters and leaves an ambiguous or missing occurrence in Vocabulary without a mark.

## Local data

`src/core/db/migrations.ts` enables foreign keys at every open and uses WAL. It applies all pending schema changes and the new SQLite user version in one transaction. A newer database is rejected without a downgrade. The application cannot access the connection during this transaction.

- An article may have a unique canonical URL. Pasted text can omit it. The folder and reading position belong to the article.
- A vocabulary word has a lemma and language. This pair is unique.
- An occurrence stores a selected span, its sentence and contextual translation. Its word reference can be empty until a translation resolves. A unique article and offset identify a specific tap. An unplaced occurrence may have a null offset.
- Deleting the article sets the reference to null, retaining the occurrence and associated word.
- Preferences are typed columns with no generic secret field. They store the theme, typeface, font size and line spacing.

The storage tests execute SQL with Node's SQLite engine, including a real file close and reopen. Device SQLite, native lifecycle and OS backups require device verification.

## Native builds

Expo prebuild generates ignored native project directories. The Android plugin removes the template's debug signing assignment from the release variant. Gradle builds an unsigned APK. A separate step signs the artifact and verifies the certificate. The local testing identity is specific to the checkout. The iOS plugin applies a backup exclusion during startup. A GitHub Actions macOS runner builds and packages the unsigned device app.

The repository does not require EAS. The build scripts disable Expo CLI telemetry and dotenv loading. See [BUILD.md](../BUILD.md) for signing and publishing.
