// jsdom test: automation mode (?mode=agent). Operations that record a human judgment are
// locked, single-key shortcuts are ignored, and new memos are marked [自動] (P1 strengthened).
import test from 'node:test';
import assert from 'node:assert/strict';
import { bootApp, sleep, waitFor } from './ui-boot-helper.js';

test('automation mode: banner, locked judgment buttons, ignored shortcuts, marked memos', async () => {
  const { window, app, networkCalls, key, buttonByText } = await bootApp('http://localhost/?mode=agent');
  const doc = window.document;

  assert.ok(doc.querySelector('.automation-banner'), 'banner is shown');
  assert.ok(app.textContent.includes('0 / 7 確認済'));

  const statusButtons = [...doc.querySelectorAll('.status-toggle-btn')];
  assert.ok(statusButtons.length > 0);
  assert.ok(statusButtons.every((b) => b.disabled && b.dataset.automationLocked === 'true'), 'status buttons locked');
  const allVerified = [...doc.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'すべて確認済');
  assert.ok(allVerified.length > 0 && allVerified.every((b) => b.disabled), 'block-level verify locked');
  const tempButtons = [...doc.querySelectorAll('button')].filter((b) => b.textContent.includes('訳漏れなし'));
  assert.ok(tempButtons.every((b) => b.disabled), 'temporary no-omission record locked');

  // Single-key shortcuts do nothing, even v (verify) and r (read).
  for (const k of ['v', 'r', 'f', 't', 'j']) key({ key: k });
  await sleep(150);
  assert.ok(app.textContent.includes('0 / 7 確認済'), 'v does not verify in automation mode');
  assert.equal(doc.querySelectorAll('[data-status="verified"].alignment-group').length, 0);

  // A new memo gets the [自動] prefix.
  const openMemo = buttonByText('メモを開く');
  assert.ok(openMemo, 'memo button is available');
  openMemo.click();
  assert.ok(await waitFor(() => doc.querySelector('textarea.memo-textarea')));
  const memo = doc.querySelector('textarea.memo-textarea');
  memo.focus();
  memo.value = '訳抜けの疑い';
  memo.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.ok(
    await waitFor(() => doc.querySelector('textarea.memo-textarea')?.value === '[自動] 訳抜けの疑い'),
    'memo is marked as written in automation mode',
  );

  assert.equal(networkCalls.length, 0);
  window.close();
});
