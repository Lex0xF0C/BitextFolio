// jsdom test: names, pressed states, dialog focus, import preview by paragraph number,
// text export/import, error toasts that stay, and the address fragment (2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { bootApp, sleep, waitFor } from './ui-boot-helper.js';

test('review screen exposes names and states without changing what is drawn', async () => {
  const { window, app, networkCalls, key, buttonByText } = await bootApp('http://localhost/');
  const doc = window.document;

  // Blocks are named regions; groups are named groups with their status as data.
  const section = doc.querySelector('section.block-section');
  const titleId = section.getAttribute('aria-labelledby');
  assert.ok(titleId && doc.getElementById(titleId)?.textContent.startsWith('ブロック #01'));
  const group = doc.querySelector('.alignment-group');
  assert.equal(group.getAttribute('role'), 'group');
  assert.match(group.getAttribute('aria-label'), /^ブロック #01 グループ 1（EN-1/);
  assert.equal(group.dataset.status, 'unread');
  assert.match(group.querySelector('.status-toggle').getAttribute('aria-label'), /^ブロック #01 グループ 1/);
  assert.equal(doc.querySelector('main').getAttribute('aria-label'), '対訳本文');
  assert.equal(doc.querySelector('.automation-banner'), null, 'no banner outside automation mode');

  // Filter and layout buttons report which one is active.
  const filterAll = buttonByText('すべて');
  assert.equal(filterAll.getAttribute('aria-pressed'), 'true');
  assert.equal(buttonByText('未読').getAttribute('aria-pressed'), 'false');
  assert.equal(buttonByText('左右2列').getAttribute('aria-pressed'), 'true');

  // The selected block is marked aria-current in the sidebar; the address follows the selection.
  key({ key: 'j' });
  assert.ok(await waitFor(() => /block=\d+/.test(window.location.hash)), 'address fragment follows selection');
  assert.ok(doc.querySelector('.sidebar-block-item[aria-current="true"]'));

  // Import dialog: named, focus moves in, labels are tied to fields, modes report pressed state.
  const openImport = buttonByText('新規読込');
  openImport.focus();
  openImport.click();
  assert.ok(await waitFor(() => doc.querySelector('[role="dialog"]')));
  const dialog = doc.querySelector('[role="dialog"]');
  const headingId = dialog.getAttribute('aria-labelledby');
  assert.equal(doc.getElementById(headingId)?.textContent, '新規対訳テキストの読み込み');
  assert.equal(doc.activeElement?.tagName, 'INPUT', 'focus moves to the first field');
  const labels = [...dialog.querySelectorAll('label[for]')];
  assert.ok(labels.some((l) => l.textContent === 'ドキュメント名' && doc.getElementById(l.htmlFor)?.tagName === 'INPUT'));
  assert.ok(labels.some((l) => l.textContent === '対訳テキスト' && doc.getElementById(l.htmlFor)?.tagName === 'TEXTAREA'));
  assert.ok(labels.some((l) => doc.getElementById(l.htmlFor)?.type === 'file'));
  const modeBtn = (id) => dialog.querySelector(`[data-import-mode="${id}"]`);
  assert.equal(modeBtn('alternating').getAttribute('aria-pressed'), 'true');

  // A Latin-only Japanese paragraph: the preview names where the alternation breaks.
  const textarea = dialog.querySelector('textarea');
  textarea.value = ['Intro.', 'はじめに。', 'Ref one.', 'Ref one (copy).', 'End.', '終わり。'].join('\n\n');
  textarea.dispatchEvent(new window.Event('input', { bubbles: true }));
  const preview = dialog.querySelector('[aria-label="段落判定プレビュー"]');
  assert.ok(preview.textContent.includes('#3 から英→和の交互の並びが崩れています'));
  assert.ok(preview.querySelector('[aria-label="#3 の言語を切替（現在: 英語）"]'));
  buttonByText('位置で対応に切替', preview).click();
  assert.equal(modeBtn('alternating_position').getAttribute('aria-pressed'), 'true');
  assert.ok(preview.textContent.includes('位置で対応: 6段落 → 3組'));
  modeBtn('tsv').click();
  textarea.value = 'Hello.\tこんにちは。\nBye.\tさようなら。';
  textarea.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.ok(preview.textContent.includes('2列（TSV）: 2行 → 2組'));

  // Escape closes and returns focus to the button that opened the dialog.
  key({ key: 'Escape' });
  assert.ok(await waitFor(() => !doc.querySelector('[role="dialog"]')));
  assert.equal(doc.activeElement, buttonByText('新規読込'));

  // JSON / XLIFF dialog: content can be shown as text; document rows name their target.
  buttonByText('JSON / XLIFF入出力').click();
  assert.ok(await waitFor(() => doc.querySelector('[role="dialog"]')));
  buttonByText('現在の文書の JSON を表示').click();
  const output = doc.querySelector('textarea.interchange-output');
  assert.ok(output.value.trimStart().startsWith('{'));
  assert.equal(JSON.parse(output.value).type, 'single_project');
  buttonByText('現在の文書の XLIFF 2.1 を表示').click();
  assert.ok(output.value.trimStart().startsWith('<'));
  assert.ok([...doc.querySelectorAll('button')].some((b) => /^「.+」を削除$/.test(b.getAttribute('aria-label') || '')));

  // Pasting something that is neither JSON nor XLIFF shows an error that stays until closed.
  const paste = doc.querySelector('textarea.interchange-paste');
  paste.value = 'not an export';
  buttonByText('貼り付けた内容を読み込む').click();
  assert.ok(await waitFor(() => doc.querySelector('.toast.is-error[role="alert"]')));
  await sleep(3600);
  const errorToast = doc.querySelector('.toast.is-error');
  assert.ok(errorToast, 'error toast is still shown after the info-toast timeout');
  errorToast.querySelector('button.toast-close').click();
  assert.ok(await waitFor(() => !doc.querySelector('.toast.is-error')));

  assert.equal(networkCalls.length, 0);
  window.close();
});
