/**
 * Pure helpers for glossary entry records as stored by older app versions.
 * Zero DOM dependencies.
 *
 * Compatibility contract: entries saved by older commits may lack newer fields
 * (e.g. `exactMatch`) or arrays. Missing fields get the same defaults the app
 * has always treated them as; existing values are never changed.
 */

/**
 * Fills missing fields of a stored glossary entry with their defaults.
 * Unknown extra fields are preserved. Returns a new object.
 * @param {Record<string, any>} raw
 */
export function normalizeGlossaryEntry(raw) {
  const e = raw && typeof raw === 'object' ? raw : {};
  const strList = (v) => (Array.isArray(v) ? v : v ? [v] : []);
  return {
    ...e,
    enHeadword: typeof e.enHeadword === 'string' ? e.enHeadword : '',
    enVariants: strList(e.enVariants),
    jaAccepted: strList(e.jaAccepted),
    jaDeprecated: strList(e.jaDeprecated),
    caseSensitive: Boolean(e.caseSensitive),
    exactMatch: Boolean(e.exactMatch),
    notes: typeof e.notes === 'string' ? e.notes : '',
  };
}

/**
 * Plans the merge of legacy short-phrase TM records into the unified glossary.
 * Does not touch storage: the caller saves `upserts` and (for the load-time
 * migration) deletes the TM records it consumed.
 *
 * Whole sentences (more than 5 words, or ending in sentence punctuation) are skipped.
 *
 * @param {Record<string, any>[]} glossary current glossary entries
 * @param {Record<string, any>[]} tmRecords legacy TM records ({ id, enPlain, jaPlain, sourceDocTitle? })
 * @param {{ newEntryNotes: (rec: object) => string, idFactory: () => string }} opts
 * @returns {{ upserts: object[], consumedRecordIds: string[] }}
 */
export function planLegacyTmMerge(glossary, tmRecords, { newEntryNotes, idFactory }) {
  const byLower = new Map(glossary.map((g) => [(g.enHeadword || '').trim().toLowerCase(), g]));
  const upserts = [];
  const consumedRecordIds = [];
  for (const rec of tmRecords) {
    const cleanEn = String(rec?.enPlain || '').trim();
    const cleanJa = String(rec?.jaPlain || '').trim();
    if (!cleanEn || !cleanJa) continue;
    const wordCount = cleanEn.split(/\s+/).length;
    if (wordCount > 5 || /[.!?。！？]$/.test(cleanEn)) continue;
    const key = cleanEn.toLowerCase();
    const existing = byLower.get(key);
    if (existing) {
      const accepted = existing.jaAccepted || [];
      if (!accepted.includes(cleanJa)) {
        const updated = { ...existing, jaAccepted: [...accepted, cleanJa] };
        byLower.set(key, updated);
        upserts.push(updated);
      }
    } else {
      const entry = {
        id: idFactory(),
        enHeadword: cleanEn,
        enVariants: [],
        jaAccepted: [cleanJa],
        jaDeprecated: [],
        caseSensitive: /^[A-Z0-9-]+$/.test(cleanEn),
        notes: newEntryNotes(rec),
      };
      byLower.set(key, entry);
      upserts.push(entry);
    }
    consumedRecordIds.push(rec.id);
  }
  return { upserts, consumedRecordIds };
}

/**
 * Case-insensitive substring filter over the fields shown in the glossary list
 * (headword, variants, accepted/deprecated Japanese, notes). Empty query keeps all.
 * Plain substring match only, so the reason an entry is listed is easy to verify.
 * @param {Record<string, any>[]} entries
 * @param {string} query
 */
export function filterGlossaryEntries(entries, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return entries;
  const has = (v) => String(v || '').toLowerCase().includes(q);
  return entries.filter(
    (e) =>
      has(e.enHeadword) ||
      (e.enVariants || []).some(has) ||
      (e.jaAccepted || []).some(has) ||
      (e.jaDeprecated || []).some(has) ||
      has(e.notes),
  );
}
