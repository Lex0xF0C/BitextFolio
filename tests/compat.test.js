// Backward-compatibility contract tests (AGENTS.md "Data compatibility").
// Data saved by older commits must keep loading. If one of these fails,
// fix the code (add a migration / default), do NOT edit the fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CURRENT_SCHEMA_VERSION, migrateProject, parseAndValidateImportPayload } from '../js/core/schema.js';
import { checkGroupGlossary, parseGlossaryDelimited } from '../js/core/glossary.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readFixture = (name) => fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', name), 'utf8');

test('v1 backup fixture loads, migrates to current version, and keeps human-set status', () => {
  const r = parseAndValidateImportPayload(readFixture('v1-backup.json'));
  assert.equal(r.migratedFromVersion, 1);
  assert.equal(r.schemaVersion, CURRENT_SCHEMA_VERSION);
  const group = r.projects[0].blocks[0].groups[0];
  assert.equal(group.status, 'read'); // never silently promoted (P1)
  assert.equal(r.projects[0].blocks[0].enSentences[0].rawText, '*Triage* starts.');
  assert.equal(r.glossary[0].enHeadword, 'triage');
});

test('migration is idempotent and re-export/import round-trips stably', () => {
  const r = parseAndValidateImportPayload(readFixture('v1-backup.json'));
  const once = r.projects[0];
  assert.deepEqual(migrateProject(once), once);
  const again = parseAndValidateImportPayload(
    JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, type: 'workspace_backup', projects: [once] }),
  );
  assert.equal(again.migrated, false);
  assert.deepEqual(again.projects[0], once);
});

test('payloads from a newer app version are rejected, not guessed', () => {
  const future = { schemaVersion: CURRENT_SCHEMA_VERSION + 1, projects: [] };
  assert.throws(() => parseAndValidateImportPayload(JSON.stringify(future)));
});

test('legacy glossary entry without exactMatch still matches with inflection (default false)', () => {
  const entry = { id: 'g1', enHeadword: 'triage', jaAccepted: ['トリアージ'] };
  const warnings = checkGroupGlossary('Triage starts.', 'トリアージを開始する。', [entry]);
  assert.ok(Array.isArray(warnings) || typeof warnings === 'object');
  assert.equal(JSON.stringify(warnings).includes('未検出'), false);
});

test('legacy 6-column glossary CSV (no exactMatch column) imports', () => {
  const entries = parseGlossaryDelimited(readFixture('legacy-glossary-6col.csv'));
  assert.equal(entries.length, 1);
  assert.equal(entries[0].enHeadword, 'triage');
  assert.deepEqual(entries[0].jaAccepted, ['トリアージ']);
  assert.ok(!entries[0].exactMatch);
});

test('storage names are a compatibility contract (changing them orphans users data)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'storage', 'indexed-db.js'), 'utf8');
  for (const lit of [
    "DB_NAME = 'bilingual_review_workbench_v1'",
    "FALLBACK_KEY = 'bilingual_review_workbench_fallback_v1'",
    "STORE_PROJECTS = 'projects'",
    "STORE_SETTINGS = 'settings'",
    "STORE_GLOSSARY = 'glossary'",
    "STORE_TM = 'tm'",
  ]) {
    assert.ok(src.includes(lit), `missing: ${lit}`);
  }
  const ver = Number(/DB_VERSION = (\d+)/.exec(src)[1]);
  assert.ok(ver >= 3, 'DB_VERSION must never decrease');
  // every store creation must be guarded for upgrades from older DB versions
  const creates = (src.match(/createObjectStore\(/g) || []).length;
  const guards = (src.match(/objectStoreNames\.contains\(/g) || []).length;
  assert.equal(guards, creates);
});
