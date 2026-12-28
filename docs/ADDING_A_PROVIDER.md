# Provider design for stage 3

Stage 1 has no provider registry or network client. This note records the constraints for the upcoming integration.

Each adapter will implement validation and translation with an abort signal. Keep provider-specific URLs, model selection, credentials and response formats inside the adapter. The reader should receive a translation, a lemma and an optional short explanation.

Before enabling an adapter, confirm current model IDs, pricing and structured output support in the provider's documentation. Test using synthetic responses for rejected credentials, credit exhaustion, rate limiting, offline operation, timeouts and malformed data. Keep API keys out of fixtures, SQLite, WebViews, logs and exports.

Only send the selected text, its surrounding sentence and the language settings required to translate it. Treat the quoted sentence as untrusted data. A custom endpoint must be configured by the user. An article must never be able to change the destination.
