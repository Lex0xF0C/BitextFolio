# Releasing

BitextFolio is delivered as static files from `main` via GitHub Pages (no build, AGENTS.md P6). A "release" is therefore just a **named point in history** so that users and agents can refer to, and return to, a known state.

## Versioning

- Git tags `vMAJOR.MINOR.PATCH` on `main`. The tag is the source of truth; `package.json` `version` is not shipped and is kept in sync only when convenient.
- MINOR: new user-visible feature. PATCH: fixes only. MAJOR: a change users must act on (should be avoided; see below).
- **Saved-data schema version (`CURRENT_SCHEMA_VERSION` in `js/core/schema.js`) is independent of the app version.**

## Before tagging

1. `npm ci && npm run lint && node --test tests/*.test.js` are green on `main` (CI does this).
2. `docs/manual-checklist.md` has been run in a real browser if anything under `js/ui/` changed since the last tag.
3. In `CHANGELOG.md`, rename the `## Unreleased` heading to `## vX.Y.Z — YYYY-MM-DD` (newest first). Add a new empty `## Unreleased` above it.

## Tagging

```bash
git tag -a vX.Y.Z -m "vX.Y.Z"
git push origin vX.Y.Z
```

A tag can be deleted and re-created if it was wrong (`git push origin :refs/tags/vX.Y.Z`); nothing is deployed from tags.

## Changes that touch saved data

Applies to IndexedDB stores, the `localStorage` fallback, and JSON/XLIFF export formats:

- Never remove or rename the DB name, store names, or fallback key (`tests/compat.test.js` pins them). Never lower `DB_VERSION`.
- New fields are optional with defaults on read (see `js/core/glossary-entry.js`); old data must still load.
- A new project/export `schemaVersion` needs: a stepwise `vN -> vN+1` migration, an old-format fixture in `tests/fixtures/`, a round-trip test, and a note in `docs/decisions.md`.
- Mention in the CHANGELOG entry that users should keep a JSON backup (existing export feature) before upgrading across a schema change.

## Rollback

Because delivery is static files, rolling back means reverting commits on `main` (or re-pointing Pages at a tag). Data created by a newer schema version is **rejected** by older app versions (`未対応のスキーマバージョン`), not guessed; this is intentional.
