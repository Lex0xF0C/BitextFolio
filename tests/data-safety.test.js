// Tests for the data-safety changes (2026-12-12): save-state tracking, storage write
// failures are reported instead of swallowed, and destructive actions ask first.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = (...p) => import(pathToFileURL(path.join(ROOT, 'js', ...p)).href);

test('save tracker: saving while dirty or in flight, error is sticky until a later success', async () => {
  const { createSaveTracker } = await mod('state', 'save-tracker.js');
  let errors = 0;
  const seen = [];
  const t = createSaveTracker({ onError: () => { errors += 1; } });
  t.subscribe((s) => seen.push(s));
  assert.equal(t.status, 'saved');
  t.markDirty();
  assert.equal(t.status, 'saving');
  t.clearDirty();
  assert.equal(await t.track(Promise.resolve('ok'), 'fb'), 'ok');
  assert.equal(t.status, 'saved');

  assert.equal(await t.track(Promise.reject(new Error('quota')), 'fb'), 'fb', 'failure returns fallback value, never throws');
  assert.equal(t.status, 'error');
  t.markDirty();
  assert.equal(t.status, 'error', 'a new pending change does not hide the failure');
  await t.track(Promise.reject(new Error('again')), null);
  assert.equal(errors, 1, 'error callback fires once per transition into error');
  t.clearDirty();
  await t.track(Promise.resolve(1), null);
  assert.equal(t.status, 'saved', 'a later successful write clears the error');
  assert.ok(seen.includes('error') && seen.at(-1) === 'saved');
});

test('storage: saveProject throws StorageWriteError when nothing could be stored, succeeds with fallback', async () => {
  // Node has no indexedDB, so the localStorage fallback path is used.
  const original = globalThis.localStorage;
  const { saveProject, StorageWriteError, listProjects } = await mod('storage', 'indexed-db.js');
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } },
    });
    await assert.rejects(saveProject({ id: 'p1', title: 't', blocks: [] }), StorageWriteError);

    const mem = new Map();
    globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    const saved = await saveProject({ id: 'p1', title: 't', blocks: [] });
    assert.equal(saved.id, 'p1');
    assert.equal((await listProjects())[0].id, 'p1');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: original });
  }
});

function fakeStore() {
  const calls = [];
  return {
    calls,
    state: { glossary: [{ id: 'g1', enHeadword: 'triage' }], tmRecords: [{ id: 't1' }] },
    removeProject: async (id) => calls.push(['removeProject', id]),
    clearGlossary: async () => calls.push(['clearGlossary']),
    removeGlossaryItem: async (id) => calls.push(['removeGlossaryItem', id]),
    clearTm: async () => calls.push(['clearTm']),
    importGlossaryList: async (e, r) => calls.push(['importGlossaryList', e.length, r]),
  };
}

test('destructive actions run only after confirmation', async () => {
  const a = await mod('ui', 'destructive-actions.js');
  const no = async () => ({ confirmed: false, backup: false });
  const yes = async () => ({ confirmed: true, backup: false });
  const proj = { id: 'p1', title: 'Doc', blocks: [{ groups: [{}, {}] }] };

  const s1 = fakeStore();
  assert.equal(await a.confirmAndRemoveProject(s1, proj, no), false);
  assert.equal(await a.confirmAndClearGlossary(s1, no), false);
  assert.equal(await a.confirmAndRemoveGlossaryEntry(s1, s1.state.glossary[0], no), false);
  assert.equal(await a.confirmAndClearLegacyTm(s1, no), false);
  assert.equal(await a.confirmAndImportGlossary(s1, [{}], true, no), false);
  assert.deepEqual(s1.calls, [], 'nothing deleted when cancelled');

  const s2 = fakeStore();
  let asked = null;
  await a.confirmAndRemoveProject(s2, proj, async (o) => { asked = o; return { confirmed: true, backup: false }; });
  assert.match(asked.message, /Doc/);
  assert.match(asked.message, /1ブロック・2グループ/);
  assert.ok(asked.backupLabel, 'project delete offers a backup');
  await a.confirmAndClearGlossary(s2, yes);
  await a.confirmAndRemoveGlossaryEntry(s2, s2.state.glossary[0], yes);
  await a.confirmAndClearLegacyTm(s2, yes);
  await a.confirmAndImportGlossary(s2, [{}, {}], true, yes);
  assert.deepEqual(s2.calls.map((c) => c[0]), ['removeProject', 'clearGlossary', 'removeGlossaryItem', 'clearTm', 'importGlossaryList']);

  // Adding (not replacing) never asks.
  const s3 = fakeStore();
  await a.confirmAndImportGlossary(s3, [{}], false, () => { throw new Error('must not ask'); });
  assert.deepEqual(s3.calls, [['importGlossaryList', 1, false]]);
});

test('confirm dialog: focuses cancel, Escape cancels, keys do not leak to global shortcuts, OK returns backup choice', async () => {
  const { window } = new JSDOM('<!doctype html><body><button id="opener">x</button></body>');
  Object.defineProperty(globalThis, 'document', { value: window.document, configurable: true, writable: true });
  const { openConfirmDialog } = await mod('ui', 'confirm-dialog.js');
  const leaked = [];
  window.document.addEventListener('keydown', (e) => leaked.push(e.key));
  window.document.getElementById('opener').focus();

  const p1 = openConfirmDialog({ title: 'T', message: 'M', backupLabel: 'B', doc: window.document });
  const cancel = window.document.querySelector('[data-confirm-cancel]');
  assert.equal(window.document.activeElement, cancel, 'safe default focus');
  cancel.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'v', bubbles: true }));
  cancel.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.deepEqual(await p1, { confirmed: false, backup: false });
  assert.deepEqual(leaked, [], 'no key reached document handlers');
  assert.equal(window.document.querySelector('[data-confirm-ok]'), null, 'dialog removed');
  assert.equal(window.document.activeElement.id, 'opener', 'focus restored');

  const p2 = openConfirmDialog({ title: 'T', message: 'M', backupLabel: 'B', doc: window.document });
  assert.equal(window.document.querySelector('[data-confirm-backup]').checked, true, 'backup checked by default');
  window.document.querySelector('[data-confirm-ok]').click();
  assert.deepEqual(await p2, { confirmed: true, backup: true });
  window.close();
});
