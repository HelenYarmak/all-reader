# All Reader

A private reading app for Android and iPhone. The goal is to save an article for offline use and tap a word once to translate it, underline that occurrence and keep its sentence in your vocabulary.

**Stage 1 preview.** This build opens a local library, lets you switch between Inbox, Later and Archive, and includes Vocabulary and Settings. Dark mode is the default. Your chosen theme survives a restart. Article saving, reading, word lookup, API settings and backups are still to come. There is no sample content, signup or network service to configure.

## Screenshots

| Library                  | Vocabulary               | Settings                 |
| ------------------------ | ------------------------ | ------------------------ |
| _Device capture pending_ | _Device capture pending_ | _Device capture pending_ |

## Android

1. Open **Releases** on the project's GitHub page and download `all-reader.apk` and `SHA256SUMS.txt` from the same tag. If there is no release yet, use [the build guide](BUILD.md).
2. Compare the SHA-256 digest with the line for the APK. In PowerShell, use `Get-FileHash ./all-reader.apk -Algorithm SHA256`.
3. Open the APK and review the installer prompt. Android may ask for permission to install from the app that opened the file. On some devices, installing an APK from an unverified developer requires [Google’s advanced flow](https://support.google.com/android/answer/17588095?hl=en), including a 24-hour security delay. Install only builds you trust.
4. Launch the app. A local test APK uses a different signing certificate from a release. Switching certificates generally requires uninstalling the old app, which erases local data.

## iPhone

1. Download `all-reader-unsigned.ipa` and the checksum file for the same tag. Verify the SHA-256 digest before signing.
2. Follow the setup guide for [AltStore Classic](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows), [SideStore](https://sidestore.io/) or [Sideloadly](https://sideloadly.io/). Import the IPA into the tool and sign it with your own Apple ID. Complete the device trust and Developer Mode prompts if required.
3. With a free Apple ID, [refresh the app every seven days](https://faq.altstore.io/altstore-classic/your-altstore). An expired app must be re-signed before it will open. Check the refresh date even if automatic refresh is enabled.

## Translation costs and keys

**This preview makes no translation requests.** There is no need to buy credits or create a key yet. The planned integration will accept keys created in the [OpenAI dashboard](https://platform.openai.com/api-keys) or [Claude Console](https://platform.claude.com/keys/api-keys), plus a compatible custom endpoint.

A [ChatGPT subscription](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform) or [Claude plan](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan) does not replace API credentials. API usage is billed separately. Some plans include credits. For a rough illustration, at [Claude Haiku 4.5 rates](https://platform.claude.com/docs/en/about-claude/pricing) of $1 per million input tokens and $5 per million output tokens, 1,000 lookups with 250 input and 50 output tokens each would cost about $0.50. Actual token counts, provider rates and retries vary.

Enter API keys only inside the app when key entry is available. Keep them out of source, build settings and bug reports. Clearing the system clipboard can leave copies in keyboard history, including Gboard and Samsung Keyboard. Check that history separately.

## Development

See [BUILD.md](BUILD.md) for a clean build, [architecture](docs/ARCHITECTURE.md) for design decisions, [privacy](PRIVACY.md) for data handling and [contributing](CONTRIBUTING.md) for checks. Source and original artwork are licensed under [GPL-3.0-only](LICENSE).
