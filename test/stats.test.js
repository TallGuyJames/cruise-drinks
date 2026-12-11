import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../www/js/stats.js";

const INSTALL = "11111111-2222-4333-8444-555555555555";
const state = (optOut = false) => ({ installId: INSTALL, settings: { statsOptOut: optOut } });

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    async get(k) { return m.has(k) ? m.get(k) : null; },
    async set(k, v) { m.set(k, v); },
    async remove(k) { m.delete(k); }
  };
}
function ids() {
  let n = 0;
  return () => "00000000-0000-4000-8000-" + String(++n).padStart(12, "0");
}
function fakeFetch(statuses) {
  const calls = [];
  const fn = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body), opts });
    const s = statuses.length > 1 ? statuses.shift() : statuses[0];
    if (s === "throw") throw new TypeError("network down");
    return { status: s };
  };
  fn.calls = calls;
  return fn;
}
function make(over = {}) {
  let t = 1_800_000_000_000;
  const clock = { now: () => t, advance: (ms) => { t += ms; } };
  const storage = over.storage || memStorage();
  const fetch = over.fetch || fakeFetch([200]);
  const s = S.createStats({ storage, fetch, now: clock.now, uuid: ids(), isOnline: () => true,
    platform: () => "web", key: "phc_test", host: "https://us.i.posthog.com", ...over });
  return { s, storage, fetch, clock };
}

test("sanitize: only allow-listed events and props, values typed and bounded", () => {
  assert.equal(S.sanitize("made_up_event", {}), null);
  assert.equal(S.sanitize("__proto__", {}), null);
  assert.equal(S.sanitize(42, {}), null);
  assert.deepEqual(S.sanitize("drink_logged", { kind: "alc", category: "beer", fromRecipe: true, note: "secret" }),
    { kind: "alc", category: "beer", fromRecipe: true });
  // free text in an allowed key is rejected
  assert.deepEqual(S.sanitize("drink_logged", { kind: "Margarita at the pool bar", category: "Bob's drink" }), {});
  assert.deepEqual(S.sanitize("drink_logged", { fromRecipe: "true" }), {});
  // numbers rounded, clamped, non-finite dropped
  assert.deepEqual(S.sanitize("app_open", { trips: 2.6, drinks: 1e12 }), { trips: 3, drinks: S.MAX_NUMBER });
  assert.deepEqual(S.sanitize("app_open", { trips: -5, drinks: NaN }), { trips: 0 });
  assert.deepEqual(S.sanitize("app_open", { trips: "3" }), {});
  assert.deepEqual(S.sanitize("drink_deleted", null), {});
});

test("every allow-listed prop has a type and no prop type accepts arbitrary strings", () => {
  for (const keys of Object.values(S.ALLOW)) for (const k of keys) assert.ok(S.PROP_TYPES[k], k);
  for (const [k, t] of Object.entries(S.PROP_TYPES)) {
    assert.ok(t === "num" || t === "bool" || t === S.RECIPE_ID || Array.isArray(t), k);
    if (Array.isArray(t)) for (const v of t) assert.ok(/^[a-z0-9_]{1,16}$/.test(v), k + "=" + v);
  }
});

test("recipeId accepts only catalogue-style ids, library search never carries text", () => {
  assert.deepEqual(S.sanitize("recipe_viewed", { recipeId: "old-fashioned" }), { recipeId: "old-fashioned" });
  assert.deepEqual(S.sanitize("recipe_favorited", { recipeId: "Mojito with Bob" }), {});
  assert.deepEqual(S.sanitize("recipe_viewed", { recipeId: "a".repeat(49) }), {});
  assert.deepEqual(S.sanitize("recipe_viewed", { recipeId: "rum--punch" }), {});
  assert.deepEqual(S.sanitize("library_search", { query: "margarita", q: "x" }), {});
});

test("every recipe id in recipes.json passes the recipeId check", async () => {
  const { readFile } = await import("node:fs/promises");
  const recipes = JSON.parse(await readFile(new URL("../www/data/recipes.json", import.meta.url), "utf8"));
  for (const r of recipes) assert.deepEqual(S.sanitize("recipe_viewed", { recipeId: r.id }), { recipeId: r.id }, r.id);
});

test("enqueue caps the queue and drops the oldest", () => {
  let q = [];
  for (let i = 0; i < 7; i++) q = S.enqueue(q, i, 5);
  assert.deepEqual(q, [2, 3, 4, 5, 6]);
});

test("parseQueue drops junk and re-checks the allow-list", () => {
  const good = { id: "00000000-0000-4000-8000-000000000001", e: "drink_undone", p: { kind: "non", x: 1 }, t: 5, d: INSTALL };
  const text = JSON.stringify([good, { ...good, e: "evil" }, { ...good, id: "nope" }, { ...good, t: "x" }, null, 7]);
  assert.deepEqual(S.parseQueue(text), [{ ...good, p: { kind: "non" }, t: 0 }]);
  assert.deepEqual(S.parseQueue("{not json"), []);
  assert.deepEqual(S.parseQueue('{"a":1}'), []);
  assert.deepEqual(S.parseQueue(null), []);
});

test("buildBatch matches PostHog /batch/ shape with anonymous, no-geoip, hour-rounded events and no sent_at", () => {
  const body = S.buildBatch([{ id: "00000000-0000-4000-8000-000000000009", e: "drink_logged",
    p: { kind: "alc" }, t: Date.UTC(2026, 11, 1, 12, 34, 56, 789), d: INSTALL }], "phc_x", "android");
  assert.deepEqual(body, {
    api_key: "phc_x",
    batch: [{
      event: "drink_logged", distinct_id: INSTALL, uuid: "00000000-0000-4000-8000-000000000009",
      timestamp: "2026-12-01T12:00:00.000Z",
      properties: { kind: "alc", platform: "android", $lib: "port-and-pour",
        $process_person_profile: false, $geoip_disable: true }
    }]
  });
});

test("backoff grows and is capped", () => {
  assert.equal(S.backoffMs(0), 0);
  assert.equal(S.backoffMs(1), 30000);
  assert.equal(S.backoffMs(2), 60000);
  assert.equal(S.backoffMs(50), 6 * 3600 * 1000);
});

test("track persists to storage, survives a restart, flush sends with original timestamps", async () => {
  const storage = memStorage();
  const offline = make({ storage, key: "" });
  await offline.s.configure(state());
  offline.s.track("drink_logged", { kind: "alc", category: "cocktail", fromRecipe: false });
  offline.clock.advance(3 * 86400000);
  offline.s.track("drink_undone", { kind: "alc" });
  await offline.s.flush(); // no key: sends nothing
  await offline.s.ready();
  assert.equal(offline.fetch.calls.length, 0);
  assert.equal(JSON.parse(storage.m.get(S.QUEUE_KEY)).length, 2);

  // "app restart" a week later, now with a key and online
  const fetch = fakeFetch([200]);
  const later = make({ storage, fetch });
  later.clock.advance(7 * 86400000);
  await later.s.configure(state());
  await later.s.flush();
  assert.equal(fetch.calls.length, 1);
  const { url, body, opts } = fetch.calls[0];
  assert.equal(url, "https://us.i.posthog.com/batch/");
  assert.equal(opts.method, "POST");
  assert.equal(body.api_key, "phc_test");
  assert.deepEqual(body.batch.map((e) => e.event), ["drink_logged", "drink_undone"]);
  assert.equal(new Date(body.batch[1].timestamp) - new Date(body.batch[0].timestamp), 3 * 86400000);
  assert.equal(body.sent_at, undefined, "no precise send time");
  for (const e of body.batch) assert.equal(new Date(e.timestamp).getTime() % S.HOUR_MS, 0, "hour-rounded");
  assert.equal(later.s.queue().length, 0);
  await later.s.ready();
  assert.equal(storage.m.get(S.QUEUE_KEY), "[]");
});

test("failed send keeps events and backs off; success later removes them", async () => {
  const fetch = fakeFetch(["throw", 503, 200]);
  const { s, clock } = make({ fetch });
  await s.configure(state());
  s.track("export_text");
  await s.flush();
  assert.equal(s.queue().length, 1);
  assert.equal(s.backoff().failures, 1);
  await s.flush(); // still inside backoff window: no request
  assert.equal(fetch.calls.length, 1);
  clock.advance(31000);
  await s.flush(); // 503
  assert.equal(fetch.calls.length, 2);
  assert.equal(s.queue().length, 1);
  clock.advance(61000);
  await s.flush(); // 200
  assert.equal(s.queue().length, 0);
  assert.equal(s.backoff().failures, 0);
});

test("400 drops the bad batch instead of retrying forever", async () => {
  const { s } = make({ fetch: fakeFetch([400]) });
  await s.configure(state());
  s.track("export_json");
  await s.flush();
  assert.equal(s.queue().length, 0);
});

test("flush sends in batches and keeps events tracked during the send", async () => {
  const fetch = fakeFetch([200]);
  const { s } = make({ fetch });
  await s.configure(state());
  for (let i = 0; i < S.BATCH_SIZE + 5; i++) s.track("drink_deleted");
  await s.flush();
  assert.deepEqual(fetch.calls.map((c) => c.body.batch.length), [S.BATCH_SIZE, 5]);
  assert.equal(s.queue().length, 0);
});

test("queue is capped at MAX_QUEUE", async () => {
  const { s } = make({ key: "" });
  await s.configure(state());
  for (let i = 0; i < S.MAX_QUEUE + 10; i++) s.track("drink_deleted");
  assert.equal(s.queue().length, S.MAX_QUEUE);
});

test("offline: flush makes no request", async () => {
  const { s, fetch } = make({ isOnline: () => false });
  await s.configure(state());
  s.track("export_text");
  await s.flush();
  assert.equal(fetch.calls.length, 0);
  assert.equal(s.queue().length, 1);
});

test("opt-out queues nothing and clears the stored queue", async () => {
  const storage = memStorage();
  const { s, fetch } = make({ storage });
  await s.configure(state());
  s.track("export_text");
  await s.ready();
  assert.ok(storage.m.has(S.QUEUE_KEY));
  await s.configure(state(true));
  assert.equal(storage.m.has(S.QUEUE_KEY), false);
  s.track("export_text");
  await s.flush();
  await s.ready();
  assert.equal(s.queue().length, 0);
  assert.equal(fetch.calls.length, 0);
  assert.equal(storage.m.has(S.QUEUE_KEY), false);
});

test("opted-out app start deletes a queue left in storage", async () => {
  const leftover = JSON.stringify([{ id: "00000000-0000-4000-8000-000000000001", e: "export_text", p: {}, t: 1, d: INSTALL }]);
  const storage = memStorage({ [S.QUEUE_KEY]: leftover });
  const { s } = make({ storage });
  await s.configure(state(true));
  await s.ready();
  assert.equal(storage.m.has(S.QUEUE_KEY), false);
  assert.equal(s.queue().length, 0);
});

test("nothing is queued before configure, and track/flush never throw", async () => {
  const bad = { async get() { throw new Error("x"); }, async set() { throw new Error("x"); }, async remove() { throw new Error("x"); } };
  const { s } = make({ storage: bad, fetch: () => { throw new Error("sync throw"); } });
  s.track("export_text");
  assert.equal(s.queue().length, 0);
  await s.configure(state());
  assert.doesNotThrow(() => s.track("export_text", { evil: { deep: 1 } }));
  assert.doesNotThrow(() => s.track(undefined, undefined));
  await s.flush();
  assert.equal(s.queue().length, 1);
});

test("event times are rounded down to the hour before they are queued", async () => {
  const { s, storage, clock } = make({ key: "" });
  await s.configure(state());
  clock.advance(59 * 60000 + 59999); // still inside one hour of a non-aligned start
  s.track("export_text");
  await s.ready();
  const [item] = s.queue();
  assert.equal(item.t % S.HOUR_MS, 0);
  assert.equal(item.t, S.toHour(clock.now()));
  assert.equal(JSON.parse(storage.m.get(S.QUEUE_KEY))[0].t, item.t, "stored queue holds the hour too");
  assert.equal(S.toHour(Date.UTC(2026, 11, 1, 12, 59, 59, 999)), Date.UTC(2026, 11, 1, 12));
  // an older stored item with a precise time is rounded when read back
  const old = { id: "00000000-0000-4000-8000-000000000001", e: "export_text", p: {}, t: Date.UTC(2026, 0, 1, 5, 6, 7), d: INSTALL };
  assert.equal(S.parseQueue(JSON.stringify([old]))[0].t, Date.UTC(2026, 0, 1, 5));
});

test("stats_opt_out is not an allowed event (opting out sends nothing)", () => {
  assert.equal(S.sanitize("stats_opt_out", {}), null);
});
