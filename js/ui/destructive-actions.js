/**
 * Guarded versions of destructive store actions. Each asks for confirmation first
 * (deletions cannot be undone) and, where it makes sense, offers to download a
 * backup file before deleting. Backups never leave the browser (P4): they are
 * local file downloads only.
 */

import { serializeGlossaryDelimited } from '../core/glossary.js';
import { buildProjectExportPayload, triggerJsonDownload, triggerTextDownload } from '../storage/json-io.js';
import { openConfirmDialog } from './confirm-dialog.js';

export function safeFileName(title) {
  return String(title || 'document').replace(/[\\/:*?"<>|]/g, '_');
}

export async function confirmAndRemoveProject(store, project, confirm = openConfirmDialog) {
  const groupCount = (project.blocks || []).reduce((n, b) => n + (b.groups || []).length, 0);
  const { confirmed, backup } = await confirm({
    title: '文書の削除',
    message: `「${project.title}」（${(project.blocks || []).length}ブロック・${groupCount}グループ）を削除します。進捗・メモ・マーカも削除され、元に戻せません。`,
    backupLabel: '削除前にこの文書の JSON バックアップをダウンロードする',
  });
  if (!confirmed) return false;
  if (backup) {
    triggerJsonDownload(`${safeFileName(project.title)}.before-delete.review.json`, buildProjectExportPayload(project));
  }
  await store.removeProject(project.id);
  return true;
}

export async function confirmAndClearGlossary(store, confirm = openConfirmDialog) {
  const count = store.state.glossary.length;
  const { confirmed, backup } = await confirm({
    title: '用語集の全削除',
    message: `用語集の ${count} 件をすべて削除します。元に戻せません。`,
    confirmLabel: 'すべて削除する',
    backupLabel: '削除前に用語集の CSV バックアップをダウンロードする（CSV 入力で復元できます）',
  });
  if (!confirmed) return false;
  if (backup) {
    triggerTextDownload(
      'glossary-tm.before-clear.csv',
      serializeGlossaryDelimited(store.state.glossary, ','),
      'text/csv;charset=utf-8',
    );
  }
  await store.clearGlossary();
  return true;
}

export async function confirmAndRemoveGlossaryEntry(store, entry, confirm = openConfirmDialog) {
  const { confirmed } = await confirm({
    title: '用語の削除',
    message: `「${entry.enHeadword || ''}」を用語集から削除します。元に戻せません。`,
  });
  if (!confirmed) return false;
  await store.removeGlossaryItem(entry.id);
  return true;
}

export async function confirmAndClearLegacyTm(store, confirm = openConfirmDialog) {
  const { confirmed } = await confirm({
    title: '旧文単位TMの削除',
    message: `旧仕様の文単位TM記録 ${store.state.tmRecords.length} 件を削除します。元に戻せません。`,
  });
  if (!confirmed) return false;
  await store.clearTm();
  return true;
}

/** CSV/TSV import; replacing the existing glossary asks first and offers a backup. */
export async function confirmAndImportGlossary(store, entries, replaceAll, confirm = openConfirmDialog) {
  const existing = store.state.glossary.length;
  if (replaceAll && existing > 0) {
    const { confirmed, backup } = await confirm({
      title: '用語集の置き換え',
      message: `既存の用語 ${existing} 件を削除し、取り込む ${entries.length} 件に置き換えます。元に戻せません。`,
      confirmLabel: '置き換える',
      backupLabel: '置き換え前に用語集の CSV バックアップをダウンロードする',
    });
    if (!confirmed) return false;
    if (backup) {
      triggerTextDownload(
        'glossary-tm.before-replace.csv',
        serializeGlossaryDelimited(store.state.glossary, ','),
        'text/csv;charset=utf-8',
      );
    }
  }
  await store.importGlossaryList(entries, replaceAll);
  return true;
}
