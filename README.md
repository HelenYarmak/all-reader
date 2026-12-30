# All Reader

All Reader saves articles on your Android phone or iPhone for offline reading. Touch and hold a word to underline it, translate it in context and keep the sentence in Vocabulary. No All Reader account is required.

**Stage 4 preview, version 0.4.0.** Organize your reading list, find words and their original sentences, and [back up your library](#back-up-or-move-your-data). [Set up translations](#set-up-translations) for new lookups. You can read and use saved translations offline without a key.

## Save your first article

1. Open a public article in your browser. Tap **Share**, expand the list of apps if necessary and choose **All Reader**. The app starts importing the link and opens the saved copy. Sharing the same cleaned URL reopens the existing article.
2. You can also tap **+ Add article** in Library. Paste a URL under **Link**, or choose **Text** to save copied paragraphs without going online. Tap **Save and read**.
3. If an article needs consent or a sign-in, finish that step on the displayed page and tap **Save**. Use **Paste text** when extraction fails. Some sites restrict embedded browsers. The app cannot unlock restricted articles.
4. Touch and hold a word for about half a second to underline it and save the sentence. A quick tap leaves the article unchanged. Tap **Open link** on a linked word to leave the reader. Choose **Aa** for text and theme controls. The **•••** menu lets you open the original, download it again or delete your copy. Deletion keeps your words.
5. Close the reader, turn on airplane mode and reopen the article from Inbox. Text and successfully saved images are local. Failed or oversized images may be absent. Use **Download again** when online to retry.

[Receiving shares with Expo](https://docs.expo.dev/versions/v58.0.0/sdk/sharing/) is experimental. The iPhone share extension depends on app groups, which a self-signing tool may remove. If it is missing, copy the URL into **+ Add article**. On Android, install the new APK for the share target to appear. The first preview lacked this feature.

## Organize your reading

- In **Library**, use the **•••** menu on a card to move an article between Inbox, Later and Archive. Web articles also offer the original page and **Download again**. Deleting a copy keeps its saved words and sentences.
- A dot marks an unopened article. **Continue reading** returns to the last unfinished article with a saved position in Inbox or Later. Search looks through titles, authors, URLs and article text in the current folder.
- In **Vocabulary**, search for a word, translation, sentence or note. Filter by source language and learning status. Open a word to change its status across all passages or see its saved translations. **Open in article** jumps to the passage when it still exists.

## Back up or move your data

1. Open **Settings → Your data → Export backup**. Choose **Save to folder** or **Share…**. Keep the JSON file private. It contains readable article text, URLs, notes, translations and settings. API keys, cached responses and image files are excluded.
2. On the destination phone choose **Import backup**. Select the JSON file and review the counts before confirming. Imported settings take effect immediately. If the backup selected a custom server, check its address and use **Keep off** unless you trust it.
3. Existing articles, reading positions, word statuses and corrections take priority when entries match. Restoring the same backup again avoids duplicate entries. Use **Download again** on web articles to retrieve images. You may need to enter your API key on a new phone.
4. For a spreadsheet, choose **Export vocabulary**. The UTF-8 CSV includes the displayed translation and notes for each saved passage. Use JSON to restore your library and all translation languages.

**Delete all data** asks for confirmation before removing local articles, images, vocabulary, translations, settings and keys. Copies you exported or shared remain with their recipients.

## Set up translations

1. Open **Settings → AI translations**. Open **Translate into** and search for a language. You can also enter a custom name or language code. Select **OpenAI**, **Anthropic** or **Custom**.
2. For OpenAI or Anthropic, use **Create an API key** to open the [OpenAI dashboard](https://platform.openai.com/api-keys) or [Claude Console](https://platform.claude.com/keys/api-keys). Sign in, check API billing, create a key and copy it. Back in the app, tap **Paste** next to **API key**.
3. Keep the suggested model or enter another model ID with structured output support. **Test** sends a short example and may incur a charge. Tap **Save settings** to apply your choices. Testing alone leaves your settings unchanged.
4. Open an article. Touch and hold a word until its card opens. For a phrase, long-press the text, select up to 160 characters in one paragraph and choose **Translate**. The card shows the translation, base form and a short explanation. A new lookup shares the selection and surrounding sentence with your provider. See [Privacy](PRIVACY.md#translation-requests).
5. Tap the language next to **Translate to** at the bottom of the card. Search for a language such as Ukrainian and select it. This translates the open word or phrase and sets the default for new lookups. Switching back to a saved language works offline and restores any edits you made in that language.
6. Hold an underline to reopen the last saved answer without a request. **Edit** lets you correct this translation or add a personal note. **Copy** copies the translation. Choose **New**, **Learning** or **Known** to set the word’s status across passages. **Remove** deletes just this occurrence and its underline.

If translation fails, the underline and sentence stay saved. Check the message, fix the settings or connection, then tap **Try again**. You can also use **Edit** to enter a translation yourself. If a language switch fails, the previous answer remains available. Changing the default language or model in Settings leaves saved answers intact.

### Use a local server

Choose **Custom** for an [OpenAI-compatible server](https://docs.ollama.com/api/openai-compatibility) that supports Chat Completions with JSON Schema. Enter its **API base URL**, for example `http://192.168.1.20:11434/v1`, and an installed model such as `gemma3:4b`. Leave the key blank if the server accepts anonymous requests.

Use the computer’s address on your network. On your phone, `localhost` points to the phone itself. [Ollama listens on the computer’s loopback address by default](https://docs.ollama.com/faq#how-can-i-expose-ollama-on-my-network). Restrict access to trusted devices and allow local network access on the phone if prompted. Prefer HTTPS. HTTP exposes the text and any key to others on the network, and some devices block it.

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

[ChatGPT](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform) and [Claude](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan) subscriptions do not replace API keys. Usage is billed separately. Some plans include credits.

At standard rates for short requests, [OpenAI `gpt-6-luna`](https://developers.openai.com/api/docs/models/gpt-6-luna) and [Anthropic `claude-haiku-5-5`](https://platform.claude.com/docs/en/about-claude/pricing) each cost $0.10 per million input tokens and $0.50 per million output tokens. These are the default models. For example, **1,000 lookups would cost about $0.10** at 500 input and 100 output tokens each. Actual costs depend on token counts, tests, retries and current rates.

Enter keys only in the app. Keep them out of source, build settings and bug reports. The app stores them using the device’s secure storage. **Remove key** deletes the local copy. Revoke a compromised key with the provider.

If you use the app’s **Paste** button, the app tries to clear the system clipboard after saving. It leaves other clipboard content untouched. If you pasted through the system menu, tap **Clear clipboard** after saving. **Gboard, Samsung Keyboard and other keyboards may retain the key in their clipboard history.** Check and clear that history separately.

## Preview limitations

AI translations can be wrong. Some models and custom servers lack the required structured output support. Translating an entire article in one request is blocked, even for short clippings. JSON import is limited to 64 MiB per file. Large libraries require enough free memory to read the backup. Downloading again retrieves the current version of a page and may change its text.

## Development

See [BUILD.md](BUILD.md) for a clean build, [architecture](docs/ARCHITECTURE.md) for design decisions, [privacy](PRIVACY.md) for data handling and [contributing](CONTRIBUTING.md) for checks. Source and original artwork are licensed under [GPL-3.0-only](LICENSE).
