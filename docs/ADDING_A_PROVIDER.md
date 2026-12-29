# Adding a translation provider

For a server that accepts OpenAI Chat Completions with strict JSON Schema, try **Settings → AI translations → Custom** first. Enter the base address including the version path, such as `https://example.org/v1`. The app adds `/chat/completions`. See [setup and testing](../README.md#set-up-translations).

## Add a different protocol

1. Check the provider’s official model IDs, pricing, structured output, reasoning controls and error responses. Pick a low-cost fast default and document it in the README. Keep model IDs editable.
2. In `src/core/ai/providers.ts`, extend `ProviderId`, `defaults` and `adapters`. An adapter’s `request` constructs the URL, headers and body. Its `content` extracts one complete JSON answer, rejecting truncation and refusals. The shared `createProvider` implements `TranslationProvider`. It validates settings through a synthetic lookup and passes the caller’s abort signal to the transport.
3. Update the provider allowlist and address rules in `settings.ts`. Add a migration for the provider constraint in `translation_profiles` and preserve existing profiles and settings. Leave shipped migrations unchanged. Add the option and key creation link in `src/features/settings/TranslationSettings.tsx` and labels in `src/i18n/messages.json`.
4. Add fake responses to `tests/providers.test.ts` and cover the profile migration. Run `npm run check`. On a device, test the saved profile and reopen a translated occurrence offline.

## Request and response rules

- Use fixed HTTPS destinations for built-in providers. Only a user-configured address can supply a custom endpoint. Keep credentials in request headers and SecureStore. Exclude them from prompts, SQLite, WebViews, logs, fixtures, error messages and exports.
- Reuse the serialized input from `data`. Only send the selected text, bounded sentence and language fields. Keep article content separate from trusted instructions. Never let a sentence set a destination or change model options.
- Request non-streaming JSON with `translation`, `lemma` in the source language and a one-sentence `note` in the target language. Use the shared schema and result validator. Disable or minimize reasoning and cap output tokens.
- Reuse `transport.ts` for the deadline, response size limit, cancellation and retry behavior. Map provider failures to safe `ErrorCode` values. Test rejected keys, exhausted credit, rate limits, offline requests, timeouts, refusals, malformed responses, credential echoes and malicious input.
