# Privacy in the stage 1 preview

The installed release build has no account, analytics, ads, push service or remote updates. It does not fetch articles or call a translation provider. There is no key field or clipboard access. The only user preference currently saved is the selected theme.

The local SQLite database is in the app sandbox. Its initial schema also reserves tables for articles, words and individual occurrences. These tables are empty in the preview. The database is not separately encrypted. Protect the device with its screen lock and OS security features.

Android cloud backup is disabled. [Some manufacturers still support device-to-device transfer](https://developer.android.com/identity/data/autobackup). On iOS the native startup code requests [backup exclusion](https://developer.apple.com/documentation/foundation/urlresourcevalues/isexcludedfrombackup) for the SQLite directory. The operating system controls backup behavior. Clearing app storage or uninstalling can erase preferences.

## Later stages

Saving a link will require a connection to the article site and its page resources. Translation will require sending the selected text and its sentence to the provider you choose. Its own policies will apply. API credentials will use platform secure storage and will be excluded from application exports. These data flows must be reviewed again when implemented.

Building from source downloads tools and dependencies. A development client connects to Metro. Those are separate from the installed preview's behavior.
