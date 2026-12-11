import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp, keepTimeIfUnchanged, toLocalInput, fromLocalInput } from "../www/js/ui.js";

test("commit: success makes the state current and resolves true", async () => {
  const saves = [];
  const app = createApp({ n: 0 }, { save: async (s) => { saves.push(s); }, load: async () => ({}) });
  const next = { n: 1 };
  assert.equal(await app.commit(next), true);
  assert.equal(app.state, next);
  assert.deepEqual(saves, [next]);
});

test("commit: a failed save rolls back to the last saved state and resolves false", async () => {
  const first = { n: 0 };
  let errors = 0;
  const configured = [];
  const app = createApp(first, {
    save: async () => { throw new Error("quota"); }, load: async () => ({}),
    configure: (s) => configured.push(s), onSaveError: () => { errors++; }
  });
  const p = app.commit({ n: 1 });
  assert.deepEqual(app.state, { n: 1 }, "visible at once so a quick second tap builds on it");
  assert.equal(await p, false);
  assert.equal(app.state, first);
  assert.equal(errors, 1);
  assert.equal(configured.at(-1), first, "stats see the rolled-back state");
});

test("commit: saves run in order; a failure does not undo a newer successful commit", async () => {
  const order = [];
  const app = createApp({ n: 0 }, {
    save: async (s) => { order.push(s.n); if (s.n === 1) throw new Error("x"); }, load: async () => ({})
  });
  const a = app.commit({ n: 1 });
  const b = app.commit({ n: 2 });
  assert.deepEqual([await a, await b], [false, true]);
  assert.deepEqual(order, [1, 2]);
  assert.deepEqual(app.state, { n: 2 });
});

test("editor keeps the original time (with seconds) when the time field was not changed", () => {
  const t = new Date(2026, 11, 10, 14, 5, 37, 123).getTime();
  const entered = fromLocalInput(toLocalInput(t));
  assert.notEqual(entered, t, "field has minute precision");
  assert.equal(keepTimeIfUnchanged(t, entered), t);
  const changed = new Date(2026, 11, 10, 14, 6).getTime();
  assert.equal(keepTimeIfUnchanged(t, changed), changed);
});
