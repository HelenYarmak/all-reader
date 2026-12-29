# Provider design for stage 3

The Stage 2 adapter in `src/core/ai/demo.ts` returns a local placeholder. Real adapters must distinguish these demo entries from genuine translations. The database records `demo` as the target language for this purpose.

Each adapter will implement validation and translation with an abort signal. Keep provider-specific URLs, model selection, credentials and response formats inside the adapter. The reader should receive a translation, a lemma and an optional short explanation.

Before enabling an adapter, confirm current model IDs, pricing and structured output support in the provider's documentation. Test using synthetic responses for rejected credentials, credit exhaustion, rate limiting, offline operation, timeouts and malformed data. Keep API keys out of fixtures, SQLite, WebViews, logs and exports.

Only send the selected text, its surrounding sentence and the language settings required to translate it. Treat the quoted sentence as untrusted data. A custom endpoint must be configured by the user. An article must never be able to change the destination.
