## Summary
What changed and why.

## Principles (AGENTS.md P1-P6)
Does it touch P1-P6? If so, why, and was it approved by the owner?

## Docs updated
- [ ] CHANGELOG.md (required for any behavior or feature change)
- [ ] AGENTS.md (principles, conventions, known gaps)
- [ ] README.md (user-facing)
- [ ] docs/decisions.md (new design decision: date, decision, reason, rejected options)

## Compatibility
Old saved data (IndexedDB / JSON backups) still loads? Old-format fixture test added if a field or schema changed?

## Verification
Commands run and results (`npm run lint`, `node --test tests/*.test.js`). For changes under `js/ui/`, also `docs/manual-checklist.md`.

## Concerns
Anything a human should look at; files over ~600 lines or functions over ~150 lines touched.
