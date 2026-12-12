/**
 * Local-only IndexedDB persistence layer for multi-document storage and app settings.
 * Includes safe localStorage fallback if IndexedDB is unavailable.
 */

import { normalizeGlossaryEntry } from '../core/glossary-entry.js';

const DB_NAME = 'bilingual_review_workbench_v1';
const DB_VERSION = 3;
const STORE_PROJECTS = 'projects';
const STORE_SETTINGS = 'settings';
const STORE_GLOSSARY = 'glossary';
const STORE_TM = 'tm';
const FALLBACK_KEY = 'bilingual_review_workbench_fallback_v1';

let dbPromise = null;

function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_GLOSSARY)) {
        db.createObjectStore(STORE_GLOSSARY, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TM)) {
        db.createObjectStore(STORE_TM, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
  return dbPromise;
}

function readFallback() {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      projects: parsed.projects || {},
      settings: parsed.settings || {},
      glossary: parsed.glossary || {},
      tm: parsed.tm || {},
    };
  } catch {
    return { projects: {}, settings: {}, glossary: {}, tm: {} };
  }
}

/** @returns {boolean} false when localStorage is missing or full. */
function writeFallback(data) {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export class StorageWriteError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'StorageWriteError';
    this.cause = cause;
  }
}

/**
 * Writes user content (documents, glossary entries) and throws StorageWriteError when
 * the data was not stored. The localStorage fallback is used only when IndexedDB is
 * unavailable altogether: if IndexedDB opens but the write fails (e.g. quota), the
 * fallback would never be read back on load (listProjects reads IndexedDB first), so
 * writing there would only hide the loss.
 */
async function writeUserContent(storeName, executor, applyToFallback) {
  try {
    await openDatabase();
  } catch {
    const fb = readFallback();
    applyToFallback(fb);
    if (!writeFallback(fb)) {
      throw new StorageWriteError('IndexedDB is unavailable and the localStorage fallback could not be written');
    }
    return;
  }
  try {
    await runTx(storeName, 'readwrite', executor);
  } catch (err) {
    throw new StorageWriteError('IndexedDB write failed', err);
  }
}

function runTx(storeName, mode, executor) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = executor(store);
        let result;
        req.onsuccess = () => {
          result = req.result;
        };
        req.onerror = () => reject(req.error);
        // Resolve only when the transaction has committed: a write is not durable
        // at request success and can still abort (e.g. quota exceeded).
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      }),
  );
}

export async function listProjects() {
  try {
    const items = await runTx(STORE_PROJECTS, 'readonly', (s) => s.getAll());
    return (items || []).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch {
    const fb = readFallback();
    return Object.values(fb.projects).sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || ''),
    );
  }
}

export async function saveProject(project) {
  const stamped = { ...project, updatedAt: new Date().toISOString() };
  await writeUserContent(
    STORE_PROJECTS,
    (s) => s.put(stamped),
    (fb) => {
      fb.projects[stamped.id] = stamped;
    },
  );
  return stamped;
}

export async function deleteProject(projectId) {
  try {
    await runTx(STORE_PROJECTS, 'readwrite', (s) => s.delete(projectId));
  } catch {
    const fb = readFallback();
    delete fb.projects[projectId];
    writeFallback(fb);
  }
}

export async function getSetting(key, defaultValue = null) {
  try {
    const row = await runTx(STORE_SETTINGS, 'readonly', (s) => s.get(key));
    return row ? row.value : defaultValue;
  } catch {
    const fb = readFallback();
    return key in fb.settings ? fb.settings[key] : defaultValue;
  }
}

export async function setSetting(key, value) {
  try {
    await runTx(STORE_SETTINGS, 'readwrite', (s) => s.put({ key, value }));
  } catch {
    const fb = readFallback();
    fb.settings[key] = value;
    writeFallback(fb);
  }
}

export async function listGlossaryEntries() {
  try {
    const items = await runTx(STORE_GLOSSARY, 'readonly', (s) => s.getAll());
    return (items || [])
      .map(normalizeGlossaryEntry)
      .sort((a, b) => (a.enHeadword || '').localeCompare(b.enHeadword || ''));
  } catch {
    const fb = readFallback();
    return Object.values(fb.glossary).map(normalizeGlossaryEntry).sort((a, b) =>
      (a.enHeadword || '').localeCompare(b.enHeadword || ''),
    );
  }
}

export async function saveGlossaryEntry(entry) {
  await writeUserContent(
    STORE_GLOSSARY,
    (s) => s.put(entry),
    (fb) => {
      fb.glossary[entry.id] = entry;
    },
  );
  return entry;
}

export async function deleteGlossaryEntry(entryId) {
  try {
    await runTx(STORE_GLOSSARY, 'readwrite', (s) => s.delete(entryId));
  } catch {
    const fb = readFallback();
    delete fb.glossary[entryId];
    writeFallback(fb);
  }
}

export async function clearAllGlossaryEntries() {
  try {
    await runTx(STORE_GLOSSARY, 'readwrite', (s) => s.clear());
  } catch {
    const fb = readFallback();
    fb.glossary = {};
    writeFallback(fb);
  }
}

export async function listTmRecords() {
  try {
    const items = await runTx(STORE_TM, 'readonly', (s) => s.getAll());
    return (items || []).sort((a, b) => (b.verifiedAt || '').localeCompare(a.verifiedAt || ''));
  } catch {
    const fb = readFallback();
    return Object.values(fb.tm || {}).sort((a, b) =>
      (b.verifiedAt || '').localeCompare(a.verifiedAt || ''),
    );
  }
}

export async function saveTmRecord(record) {
  try {
    await runTx(STORE_TM, 'readwrite', (s) => s.put(record));
    return record;
  } catch {
    const fb = readFallback();
    fb.tm = fb.tm || {};
    fb.tm[record.id] = record;
    writeFallback(fb);
    return record;
  }
}

export async function deleteTmRecord(recordId) {
  try {
    await runTx(STORE_TM, 'readwrite', (s) => s.delete(recordId));
  } catch {
    const fb = readFallback();
    if (fb.tm) delete fb.tm[recordId];
    writeFallback(fb);
  }
}

export async function clearAllTmRecords() {
  try {
    await runTx(STORE_TM, 'readwrite', (s) => s.clear());
  } catch {
    const fb = readFallback();
    fb.tm = {};
    writeFallback(fb);
  }
}
