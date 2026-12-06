import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  fileURLToPath,
} from 'node:url';

import {
  CURRENT_SCHEMA_VERSION,
  migrateExportPayload,
  migrateProject,
  parseAndValidateImportPayload,
  validateExportPayload,
} from '../js/core/schema.js';


test('JSON Schema validation and stepwise v1 -> v2 migration handle legacy fixtures and reject invalid payloads', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const schemaJson = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'schemas', 'bitextfolio-export.schema.json'), 'utf8'),
  );
  assert.equal(schemaJson.properties.schemaVersion.const, CURRENT_SCHEMA_VERSION);

  // Legacy v1 export fixture missing v2 fields (plainText, markers, clausePairs, tempNoOmission, exactMatch, fuzzyTypoCheck)
  const v1Payload = {
    schemaVersion: 1,
    exportedAt: '2026-01-01T00:00:00.000Z',
    type: 'workspace_backup',
    settings: {
      abbreviations: ['Fig.', 'e.g.'],
      jaNormOptions: { normalizeWidth: true },
    },
    glossary: [
      {
        id: 'glo_legacy_1',
        enHeadword: 'triage',
        jaAccepted: ['トリアージ'],
      },
    ],
    projects: [
      {
        id: 'doc_v1_1',
        title: '旧形式バックアップ',
        blocks: [
          {
            id: 'blk_1',
            index: 0,
            enRaw: '*Triage* starts.',
            jaRaw: 'トリアージを開始する。',
            enSentences: [{ id: 'en_1', rawText: '*Triage* starts.' }],
            jaSentences: [{ id: 'ja_1', rawText: 'トリアージを開始する。' }],
            groups: [
              {
                id: 'grp_1',
                enIds: ['en_1'],
                jaIds: ['ja_1'],
                status: 'read',
              },
            ],
          },
        ],
      },
    ],
  };

  assert.equal(validateExportPayload(v1Payload).valid, true);
  const imported = parseAndValidateImportPayload(JSON.stringify(v1Payload));
  assert.equal(imported.schemaVersion, 2);
  assert.equal(imported.migratedFromVersion, 1);
  assert.equal(imported.migrated, true);
  assert.equal(imported.glossary[0].exactMatch, false);
  assert.equal(imported.settings.jaNormOptions.fuzzyTypoCheck, true);
  assert.equal(imported.settings.jaNormOptions.fuzzyMinLength, 4);

  const migProj = imported.projects[0];
  assert.equal(migProj.schemaVersion, 2);
  assert.equal(migProj.blocks[0].enSentences[0].plainText, 'Triage starts.');
  assert.deepEqual(migProj.blocks[0].enSentences[0].markers, []);
  assert.deepEqual(migProj.blocks[0].groups[0].clausePairs, []);
  assert.equal(migProj.blocks[0].groups[0].tempNoOmission, false);
  assert.equal(migProj.blocks[0].groups[0].status, 'read');

  // Legacy bare project without schemaVersion or wrapper
  const bareMigrated = migrateProject(v1Payload.projects[0]);
  assert.equal(bareMigrated.schemaVersion, 2);
  assert.deepEqual(bareMigrated.dismissedHints, {});
  const bareEnv = migrateExportPayload(v1Payload.projects[0]);
  assert.equal(bareEnv.payload.schemaVersion, 2);
  assert.equal(bareEnv.payload.projects.length, 1);

  // Reject invalid payloads deterministically
  assert.throws(
    () => parseAndValidateImportPayload(JSON.stringify({ schemaVersion: 99, projects: [] })),
    /未対応のスキーマバージョン/,
  );
  const badStatus = validateExportPayload({
    schemaVersion: 2,
    type: 'single_project',
    projects: [
      {
        id: 'doc_bad',
        blocks: [
          {
            id: 'b1',
            enSentences: [{ id: 'e1', rawText: 'Hi.', markers: [{ start: 2, end: 1 }] }],
            jaSentences: [],
            groups: [{ id: 'g1', enIds: ['e1'], jaIds: [], status: 'bogus_status' }],
          },
        ],
      },
    ],
  });
  assert.equal(badStatus.valid, false);
  assert.ok(badStatus.errors.some((e) => e.includes('markers[0]')));
  assert.ok(badStatus.errors.some((e) => e.includes('bogus_status')));
});
