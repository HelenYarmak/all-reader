# Contributing

Start with [the build guide](BUILD.md). Keep a pull request focused on one user-visible change. Include tests and list the device, OS version and checks actually performed.

- Run `npm run format`, `npm run check` and `npm run check:expo` before opening a pull request.
- Put interface copy in `src/i18n/messages.json`. To add a language, add a locale object beside `en` with the same keys. Language and English fallbacks cover missing keys. Restart after changing the device language.
- Edit `scripts/artwork.cjs` and run `npm run artwork` to regenerate the original PNGs.
- Append database migrations and test existing data, rollback and a clean start.
- Keep generated native projects, signing keys, build outputs, personal articles, logs and API credentials out of Git.
- Use original or redistributable test content with documented provenance. Check package licenses and current compatibility before adding dependencies.

By submitting a contribution you agree to distribute it under the project's [GPL-3.0-only license](LICENSE).
