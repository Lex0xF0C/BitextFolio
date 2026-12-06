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

import { normalizeGlossaryEntry, planLegacyTmMerge } from '../js/core/glossary-entry.js';

test('normalizeGlossaryEntry fills defaults for old entries without changing existing values', () => {
  const n = normalizeGlossaryEntry({ id: 'g', enHeadword: 'triage', jaAccepted: ['トリアージ'], custom: 1 });
  assert.deepEqual(n.enVariants, []);
  assert.deepEqual(n.jaDeprecated, []);
  assert.equal(n.exactMatch, false);
  assert.equal(n.caseSensitive, false);
  assert.equal(n.notes, '');
  assert.equal(n.custom, 1);
  assert.deepEqual(n.jaAccepted, ['トリアージ']);
  assert.deepEqual(normalizeGlossaryEntry(n), n);
  const keep = normalizeGlossaryEntry({ id: 'g', enHeadword: 'x', exactMatch: true, caseSensitive: true, notes: 'n' });
  assert.equal(keep.exactMatch, true);
  assert.equal(keep.caseSensitive, true);
  assert.equal(keep.notes, 'n');
  assert.deepEqual(normalizeGlossaryEntry({ id: 'g', jaAccepted: 'と' }).jaAccepted, ['と']);
});

test('planLegacyTmMerge merges short phrases only, skipping sentences and tolerating old entries', () => {
  let n = 0;
  const { upserts, consumedRecordIds } = planLegacyTmMerge(
    [{ id: 'g1', enHeadword: 'Triage' }, { id: 'g2', enHeadword: 'patch', jaAccepted: ['パッチ'] }],
    [
      { id: 't1', enPlain: 'triage', jaPlain: 'トリアージ' },
      { id: 't2', enPlain: 'patch', jaPlain: 'パッチ' },
      { id: 't3', enPlain: 'API', jaPlain: 'API' },
      { id: 't4', enPlain: 'This is a whole sentence.', jaPlain: 'これは文です。' },
      { id: 't5', enPlain: '', jaPlain: 'x' },
    ],
    { newEntryNotes: () => 'memo', idFactory: () => `new${++n}` },
  );
  assert.deepEqual(consumedRecordIds, ['t1', 't2', 't3']);
  assert.equal(upserts.length, 2);
  assert.deepEqual(upserts[0].jaAccepted, ['トリアージ']); // old entry without jaAccepted does not crash
  assert.equal(upserts[1].id, 'new1');
  assert.equal(upserts[1].caseSensitive, true);
  assert.equal(upserts[1].notes, 'memo');
});

import { filterGlossaryEntries } from '../js/core/glossary-entry.js';

test('filterGlossaryEntries matches headword, variants, JA, deprecated and notes; tolerates old entries', () => {
  const list = [
    { id: '1', enHeadword: 'Triage', jaAccepted: ['トリアージ'] },
    { id: '2', enHeadword: 'patch', enVariants: ['hotfix'], jaDeprecated: ['継ぎ当て'], notes: 'Security' },
  ];
  assert.equal(filterGlossaryEntries(list, '  ').length, 2);
  assert.deepEqual(filterGlossaryEntries(list, 'TRIAGE').map((e) => e.id), ['1']);
  assert.deepEqual(filterGlossaryEntries(list, 'hotfix').map((e) => e.id), ['2']);
  assert.deepEqual(filterGlossaryEntries(list, '継ぎ').map((e) => e.id), ['2']);
  assert.deepEqual(filterGlossaryEntries(list, 'security').map((e) => e.id), ['2']);
  assert.deepEqual(filterGlossaryEntries(list, 'トリ').map((e) => e.id), ['1']);
  assert.equal(filterGlossaryEntries(list, 'zzz').length, 0);
});
