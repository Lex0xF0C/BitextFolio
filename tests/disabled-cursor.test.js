// A disabled button must not show the pointer (hand) cursor.
// Guards the rule at the end of styles/app.css, which overrides
// `cursor: pointer` set by .status-toggle-btn, .segmented-btn and others.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../styles/app.css', import.meta.url), 'utf8');

test('disabled buttons use the not-allowed cursor', () => {
  const m = css.match(/button:disabled,\s*button:disabled\.is-active\s*\{([^}]*)\}/);
  assert.ok(m, 'rule for button:disabled is present');
  assert.match(m[1], /cursor:\s*not-allowed/);
});

test('the disabled rule comes after every class that sets cursor: pointer on buttons', () => {
  const ruleAt = css.indexOf('button:disabled,');
  for (const cls of ['.status-toggle-btn {', '.segmented-btn {', '.nav-action-btn {', '.toast-close {']) {
    const at = css.indexOf(cls);
    if (at !== -1) assert.ok(at < ruleAt, `${cls} is defined before the disabled rule`);
  }
});
