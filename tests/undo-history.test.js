import test from 'node:test';
import assert from 'node:assert/strict';
import { createUndoHistory, recordUndoStep, redoStep, undoStep, UNDO_LIMIT } from '../js/core/undo-history.js';

test('undo/redo walk a linear history and a new change clears redo', () => {
  const s0 = { v: 0 }, s1 = { v: 1 }, s2 = { v: 2 };
  let h = createUndoHistory();
  h = recordUndoStep(h, s0, { now: 0 });
  h = recordUndoStep(h, s1, { now: 10 });
  let r = undoStep(h, s2);
  assert.equal(r.snapshot, s1);
  r = undoStep(r.history, s1);
  assert.equal(r.snapshot, s0);
  assert.equal(undoStep(r.history, s0), null, 'nothing left to undo');
  const red = redoStep(r.history, s0);
  assert.equal(red.snapshot, s1);
  const after = recordUndoStep(red.history, s1, { now: 20 });
  assert.equal(after.future.length, 0, 'new change clears redo');
  assert.equal(redoStep(after, { v: 9 }), null);
});

test('same coalesce key within the window merges into one step; pause or other key starts a new one', () => {
  const a = { v: 'a' }, b = { v: 'ab' }, c = { v: 'abc' };
  let h = recordUndoStep(createUndoHistory(), a, { coalesceKey: 'memo:g1', now: 0 });
  h = recordUndoStep(h, b, { coalesceKey: 'memo:g1', now: 500 });
  assert.equal(h.past.length, 1);
  assert.equal(h.past[0], a, 'keeps the state from before the burst');
  h = recordUndoStep(h, c, { coalesceKey: 'memo:g1', now: 500 + 2000 });
  assert.equal(h.past.length, 2, 'pause starts a new step');
  h = recordUndoStep(h, c, { coalesceKey: 'memo:g2', now: 2600 });
  assert.equal(h.past.length, 3, 'other field starts a new step');
  h = recordUndoStep(h, c, { now: 2700 });
  h = recordUndoStep(h, c, { now: 2701 });
  assert.equal(h.past.length, 5, 'uncoalesced edits are always separate steps');
});

test('history is capped at the limit, dropping the oldest', () => {
  let h = createUndoHistory();
  for (let i = 0; i < UNDO_LIMIT + 5; i++) h = recordUndoStep(h, { v: i }, { now: i });
  assert.equal(h.past.length, UNDO_LIMIT);
  assert.equal(h.past[0].v, 5);
});
