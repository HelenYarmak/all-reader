# Architecture

The Stage 4 reader is an Expo SDK 58 React Native app for iOS and Android. The [SDK reference](https://docs.expo.dev/versions/latest/) specifies the React Native and React versions. The lockfile fixes the package graph. Native gesture, animation and worklet peers are pinned to Expo's versions because Router's transitive dependencies allow newer, incompatible native headers.

## Startup and navigation

`app.json` holds the display name and native identifiers. Expo Router loads `app/_layout.tsx`. The app provider opens a private SQLite connection and finishes migrations before presenting Library, Vocabulary and Settings. A failed initialization closes the connection and exposes a retry without displaying raw exceptions. The root closes the connection on unmount.

`src/ui` contains shared screens, theme colors and session state. The settings controls commit a changed theme before repainting the app. A failed write keeps the previous choice. `src/features` owns the three tab screens. The selected tab and search terms are temporary UI state. Each article’s folder and reading position persist in SQLite. A modal above all tabs handles importing and reading, so the app can accept another shared URL while open.

## Import and reading

- Android accepts text and URL shares through a SEND filter. The iOS extension hands off a single URL or text through an app group. Read the raw payload on startup, foreground and sharing events, then clear it. Treat the deep link as a wake-up signal only. Never fetch resolved metadata before checking a URL.
- Pasted and shared links follow the same checks. Normalize HTTP(S) URLs, reject credentials, local names and nonpublic IP literals, drop tracking parameters and fragments, then look for an existing URL. Explicit re-download keeps the article ID. Plain text is escaped and works offline.
- The importer takes a snapshot after a quiet period. A timeout, blocked page or failed parse exposes the browser with a manual Save action. It runs the site's scripts in a separate WebView from the parser. The parser runs Readability on a clone and uses DOMPurify with a tag and attribute allowlist. It rewrites images to numeric references.
- Up to three workers download supported raster images, limited to 24 URLs, 2 MiB per file and 12 MiB stored per article. Missing media can be retried by downloading the article again. Files live under `SQLite/media`. New files are removed on cancellation or transaction failure. Replaced files are removed after the database commits.
- The reader re-sanitizes the saved HTML in a standalone document. A nonce allows the bundled script and style. Content Security Policy denies network requests. Local images arrive as data URLs. Native code validates bridge messages and only opens links through an explicit external action. A text offset is measured in UTF-16 code units across DOM text nodes. The scroll position is saved separately in CSS pixels. The toolbar and reading hint overlay a fixed WebView area. Scrolling down 64 CSS pixels hides the controls, and scrolling back 32 pixels or reaching the top restores them. The reader bounds the offsets to ignore overscroll at the ends.
- A 450 ms hold or the selection menu’s **Translate** action marks a single occurrence. Releasing early, scrolling, moving beyond the gesture tolerance or using a second finger cancels the hold. Native selection stays available for adjusting phrase boundaries. Native code checks the selection, its offset and the enclosing text against the saved article. Phrase selections are limited to 160 UTF-16 code units within one paragraph. Re-download matches surrounding characters and leaves an ambiguous or missing occurrence in Vocabulary without a mark.

## Translations

1. `src/core/ai/translate.ts` checks for an existing occurrence before saving a new one. Holding a saved mark reopens its card without a request. Failed lookups show the saved error until the reader chooses **Try again** or switches languages. Concurrent lookups at the same article, offset and selection share one operation.
2. The service limits context to the surrounding sentence, shortening it if it would include the entire article. It hashes the selected text, context, source and target languages, provider, base address and model with SHA-256. A second shared promise deduplicates requests by this fingerprint. A SQLite cache hit bypasses credential lookup and the network.
3. On a miss, `settings.ts` gets the matching credential from SecureStore. The [provider adapter](ADDING_A_PROVIDER.md) sends instructions separately from the untrusted JSON input. OpenAI and custom servers use Chat Completions. Anthropic uses Messages. **Test** uses a fixed sample outside the article and cache flow.
4. `transport.ts` uses Expo Fetch with redirects blocked, cookies omitted, a 30-second deadline and a 32 KiB response limit. Rate limits allow up to two retries with increasing delays. Only validated translations enter the cache. Errors use local codes and localized copy.
5. The card keeps a personal note for the occurrence and corrections for each translation language. A language change updates the default for future lookups, then retrieves a saved answer or requests a new one. Only a successful switch replaces the displayed answer in Vocabulary. Changing the learning status affects the associated vocabulary word. Removing the occurrence removes its mark and deletes the word if no references remain. Corrections and removals leave the response cache intact.

The native client can contact a local server chosen in Settings. On iOS, `app.json` supplies the local network purpose and transport exceptions for local addresses. Android permits HTTP for article imports and custom servers. The app warns about cleartext connections in translation settings. The current Android target SDK 36 uses the internet permission. Targeting SDK 37 requires handling the [Android local network permission](https://developer.android.com/privacy-and-security/local-network-permission).

## Local data

`src/core/db/migrations.ts` enables foreign keys at every open and uses WAL. It applies all pending schema changes and the new SQLite user version in one transaction. A newer database is rejected without a downgrade. The application cannot access the connection during this transaction.

- An article may have a unique canonical URL. Pasted text can omit it. The folder and reading position belong to the article.
- A vocabulary word has a lemma and language. This pair is unique.
- An occurrence stores a selected span, its sentence and contextual translation. Its word reference can be empty until a translation resolves. The article, offset and selected text identify a specific selection, allowing a phrase to overlap its first word. An unplaced occurrence may have a null offset.
- Deleting the article sets the reference to null, retaining the occurrence and associated word.
- Preferences store the theme, typeface, font size and line spacing. Translation profiles store a model and base address per provider. A separate row selects the active provider and target language. SecureStore holds a key and its associated address per provider.
- Schema version 3 preserves old marks and sentences while clearing Stage 2 demo results and orphaned placeholder words. The migration makes no provider requests.
- Schema version 4 allows choosing a language before a provider is configured. The last successful translation stays on the occurrence. Other languages live in `occurrence_translations` and are removed with the occurrence. Older manual translations without a language inherit the configured language or the previous English default.

The storage tests execute SQL with Node's SQLite engine, including a real file close and reopen. Device SQLite, native lifecycle and OS backups require device verification.

## Library, vocabulary and backups

- The library searches one folder at a time in SQLite. Continue reading selects the latest unfinished Inbox or Later article with a saved offset. The WebView reports positions after scrolling settles or when the page is hidden. Native toolbars overlay the page to keep its viewport stable.
- Vocabulary groups occurrences by word, preserving pending selections separately. The search index in memory includes alternate translation languages and personal notes. Passage links use the article ID and anchored offset. Deleted articles and missing anchors leave readable passages.
- `src/core/backup/schema.ts` defines the field allowlist for JSON format `all-reader`, version 1. The export reads a consistent snapshot. The picker rejects files over 64 MiB. Validation checks types, relationships and translation settings before preview and again before the transaction. The backup contains image placeholders. It excludes device paths, image bytes, cached responses and credentials.
- The merge matches articles by canonical URL or pasted text, words by lemma and language, and placed selections by position and surface. It maps IDs before inserting references and attempts to relocate passages in the local text. Local edits take priority. Incoming preferences and profiles apply during the same transaction. Activating a custom server requires explicit confirmation.
- Vocabulary CSV uses UTF-8 with a byte order mark, quoted fields and CRLF rows. Formula-like cells receive an apostrophe prefix. File picking and outbound sharing use Expo FileSystem and Sharing. The share cache is private to the app and separate from any folder selected by the user.

## Native builds

Expo prebuild generates ignored native project directories. The Android plugin removes the template's debug signing assignment from the release variant. Gradle builds an unsigned APK. A separate step signs the artifact and verifies the certificate. The local testing identity is specific to the checkout. The iOS plugin applies a backup exclusion during startup. A GitHub Actions macOS runner builds and packages the unsigned device app.

The repository does not require EAS. The build scripts disable Expo CLI telemetry and dotenv loading. See [BUILD.md](../BUILD.md) for signing and publishing.
