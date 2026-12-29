# Privacy in the Stage 2 preview

The app has no user account, backend, analytics, ads, push service or remote updates. Word lookups use a local demo provider. No translation request leaves the phone. This preview has no API key field.

## Adding an article

- Sharing a web link with the app starts an import. A share containing plain text without a web link opens an editable draft. On iPhone the share extension uses an app group to pass content to the app. The app asks the operating system integration to clear the payload after reading it.
- **Paste** reads the clipboard only when tapped. The operating system or keyboard may keep clipboard history. The app does not automatically clear article content from your clipboard.
- Importing a new URL and choosing **Download again** load the page in an embedded browser. The site sees your request, including your network address. Like other web pages, it can run scripts and request resources from other hosts, including analytics services. Be careful when entering information. HTTP connections lack the protection of HTTPS.
- The app rejects local hostnames and private address literals on article links and image downloads. This check cannot guarantee where a domain will resolve or control every request made by a website. Open links you trust.
- The app extracts text locally and attempts to download a limited number of images. The offline reader blocks network access and site scripts. Opening an original or linked page in your regular browser is a separate action.

## Local storage

The app stores article URLs, text, metadata, reading positions, vocabulary, sentences and preferences in SQLite. Saved images are in the same private directory tree. The database is not separately encrypted. Protect the device with its screen lock and OS security features. Deleting an article retains saved words and sentences. Uninstalling or clearing app storage can remove your library. Export is planned for a later stage.

Android cloud backup is disabled. [Some manufacturers still support device-to-device transfer](https://developer.android.com/identity/data/autobackup). On iOS the native startup code requests [backup exclusion](https://developer.apple.com/documentation/foundation/urlresourcevalues/isexcludedfrombackup) for the SQLite directory. The operating system controls backup behavior.

Building from source downloads tools and dependencies. A development client connects to Metro. Those are separate from the installed preview's behavior.
