# All Reader

A private reading app for Android and iPhone. Save an article, reopen it offline and tap a word to underline that occurrence and keep its sentence in Vocabulary. No account is required.

**Stage 2 preview, version 0.2.0.** The word card uses a local demo provider. It shows a placeholder translation and the lowercase form of the word. Real translation, phrase selection and API settings come in Stage 3. Folder management, vocabulary search and data export are still ahead.

## Save your first article

1. Open a public article in your browser. Tap **Share**, expand the list of apps if necessary and choose **All Reader**. The app starts importing the link and opens the saved copy. Sharing the same cleaned URL reopens the existing article.
2. You can also tap **+ Add article** in Library. Paste a URL under **Link**, or choose **Text** to save copied paragraphs without going online. Tap **Save and read**.
3. If an article needs consent or a sign-in, finish that step on the displayed page and tap **Save**. Use **Paste text** when extraction fails. Some sites restrict embedded browsers. The app cannot unlock restricted articles.
4. Tap a word to underline it and save the sentence. Tap **Open link** on a linked word to leave the reader. Choose **Aa** for text and theme controls. The **•••** menu lets you open the original, download it again or delete your copy. Deletion keeps your words.
5. Close the reader, turn on airplane mode and reopen the article from Inbox. Text and successfully saved images are local. Failed or oversized images may be absent. Use **Download again** when online to retry.

[Receiving shares with Expo](https://docs.expo.dev/versions/v58.0.0/sdk/sharing/) is experimental. The iPhone share extension depends on app groups, which a self-signing tool may remove. If it is missing, copy the URL into **+ Add article**. On Android, install the new APK for the share target to appear. The first preview lacked this feature.

## Screenshots

| Library                  | Vocabulary               | Settings                 |
| ------------------------ | ------------------------ | ------------------------ |
| _Device capture pending_ | _Device capture pending_ | _Device capture pending_ |

## Android

For an owner-only draft preview, sign in to GitHub and download `all-reader-local.apk` and the matching checksum file from the draft. Install over a previous preview only when the signing certificate matches. For published builds, follow these steps.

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
