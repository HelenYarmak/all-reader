# Privacy in the Stage 4 preview

All Reader has no user account, backend, analytics, ads, push service or remote updates. It connects directly to article sites and to the translation provider you select. You can read saved articles and translations without a provider.

## Adding an article

- Sharing a web link with the app starts an import. A share containing plain text without a web link opens an editable draft. On iPhone the share extension uses an app group to pass content to the app. The app asks the operating system integration to clear the payload after reading it.
- **Paste** reads the clipboard only when tapped. The operating system or keyboard may keep clipboard history. The app does not automatically clear article content from your clipboard.
- Importing a new URL and choosing **Download again** load the page in an embedded browser. The site sees your request, including your network address. Like other web pages, it can run scripts and request resources from other hosts, including analytics services. Be careful when entering information. HTTP connections lack the protection of HTTPS.
- The app rejects local hostnames and private address literals on article links and image downloads. This check cannot guarantee where a domain will resolve or control every request made by a website. Open links you trust.
- The app extracts text locally and attempts to download a limited number of images. The reader WebView blocks network access and site scripts. The native app handles translation requests separately. Opening an original or linked page in your regular browser is a separate action.

## Translation requests

- A long press on a new word, selecting **Translate** for a phrase, switching to a new language or choosing **Try again** can send the selected word or phrase, its surrounding sentence and language settings to your provider. The app limits the context, omits the article URL and title fields and blocks sending an entire clipping. **Test** sends a fixed example. Quick taps, reopening a saved answer and switching back to a saved language make no translation requests.
- The provider or custom server receives your network address, chosen model, request content and any key you supply. Its own retention and billing policies apply. Avoid translating sensitive passages if you cannot share them with that provider.
- The app uses HTTPS for OpenAI and Anthropic. A custom address determines who receives the request. Over HTTP, others on the network can read or alter requests. The app warns about HTTP and asks for confirmation for addresses it identifies as outside a local network. Address checks cannot verify who operates a server.
- **Copy** on the word card places the translation on your system clipboard. Personal notes and manual corrections stay local.

## API keys and clipboard

The app stores keys with [Expo SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/) using iOS Keychain or Android Keystore-backed encryption. It keeps keys separate from SQLite and WebViews. A saved key is used only for the matching provider and base address. Settings shows at most the last four characters.

**Paste** reads the key on request. After a successful save, the app checks the clipboard again and clears it only if the key still matches. For system paste, use **Clear clipboard** after saving. Keyboard and clipboard manager histories can retain copies. Check them separately.

Use **Remove key** for each provider before uninstalling. iOS Keychain data can survive a reinstall. Removing a local key leaves the provider’s credential active and your saved translations intact. Revoke the key with the provider to disable it.

## Local storage

The app stores article URLs, text, metadata, reading positions, vocabulary, sentences, notes, translations, a response cache and preferences in SQLite. Preferences include the translation language, model and server address. Keep credentials out of these fields. Saved images are in the same private directory tree. The database is not separately encrypted. Protect the device with its screen lock and OS security features. Deleting an article retains saved words and sentences. Removing an underline or article can leave a cached translation on the device. Uninstalling or clearing app storage can remove your library.

Android cloud backup is disabled. [Some manufacturers still support device-to-device transfer](https://developer.android.com/identity/data/autobackup). On iOS the native startup code requests [backup exclusion](https://developer.apple.com/documentation/foundation/urlresourcevalues/isexcludedfrombackup) for the SQLite directory. The operating system controls backup behavior.

## Exports and deletion

- Search, backup creation and merging run on the device. JSON contains articles, reading positions, vocabulary, saved passages, notes, translation history, appearance and provider settings. CSV contains vocabulary, passages, their displayed translations, notes and source links. These files are readable by anyone who receives them. Stored API keys, image files and the translation response cache are excluded.
- **Save to folder** and **Share…** let you choose a destination. Its provider may store, upload or forward a copy. Sharing creates a temporary file in the app’s private cache. The app removes shared files older than a day the next time you share an export. The operating system can also clear the cache.
- Import only trusted files. Confirm the address of an imported custom server before enabling it. An import leaves stored API keys on this device. A matching provider and address can reuse a saved key for future requests.
- **Delete all data** clears the local library, images, vocabulary, translations, response cache, export cache, preferences and stored API keys. It leaves external copies and any data held by providers or keyboards in place. Revoke active keys with your provider if needed.

Building from source downloads tools and dependencies. A development client connects to Metro. Those are separate from the installed preview's behavior.
