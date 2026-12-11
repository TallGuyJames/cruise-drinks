// Anonymous usage statistics, built for long offline stretches (a week at sea is normal).
//
// How it works
// - track() checks the event against ALLOW (below) and drops anything not listed: unknown events,
//   unknown prop keys, and any value that is not a number, a boolean or one of a fixed set of
//   short strings. Free text (notes, drink names, trip/person names, search text) can never pass.
// - Accepted events go into a persisted queue (own storage key, same mechanism as store.js:
//   Capacitor Preferences in the app, localStorage in a browser). Max MAX_QUEUE events; oldest dropped.
// - Event times are rounded down to the hour (toHour) before they are queued, and again when sent,
//   so PostHog only learns the hour of each event. No sent_at is sent (it would reveal the exact send time).
// - flush() (page hidden, shortly after start, "online" event) POSTs batches to PostHog's batch
//   endpoint with each event's hour timestamp. Events are removed only after a 2xx response.
//   Network/server failures back off exponentially. flush() never throws.
// - statsOptOut = true: nothing is queued and the stored queue is deleted. No "opted out" event is sent.
//
// HOW TO SET THE KEY: put the PostHog *project token* (starts with "phc_"; it is public by design,
// like in every PostHog web/mobile SDK) in POSTHOG_KEY, and the region host in POSTHOG_HOST
// (US: https://us.i.posthog.com, EU: https://eu.i.posthog.com; the page CSP already allows
// https://*.posthog.com). While POSTHOG_KEY is "" events are queued (bounded) but nothing is sent.
// In the PostHog project settings also turn on "Discard client IP data".
//
// Wire format (checked 2026-12-11 against https://posthog.com/docs/api/capture "Batch events",
// https://posthog.com/docs/data/timestamps and posthog-js core, which still uses legacy capture):
//   POST {HOST}/batch/  {"api_key", "batch": [{event, distinct_id, uuid, timestamp, properties}]}
//   sent_at (optional; lets PostHog correct a wrong phone clock) is deliberately left out, so the
//   hour-rounded timestamp is stored as is. uuid de-duplicates retries.
//   properties.$process_person_profile = false -> anonymous event, no person profile
//     (https://posthog.com/docs/api/capture#anonymous-event-capture)
//   properties.$geoip_disable = true -> no GeoIP location enrichment for this event
//     (https://posthog.com/docs/product-analytics/privacy)
// Capture v1 (/i/v1/analytics/events) is not used: it requires a User-Agent request header that
// a WebView cannot set, and PostHog's own Web SDK stays on legacy capture for now
// (https://posthog.com/docs/libraries#sdk-versions-and-capture-v1).

import { CATEGORIES } from "./model.js";

export const POSTHOG_HOST = "https://us.i.posthog.com";
export const POSTHOG_KEY = ""; // project token, e.g. "phc_..."; "" = queue only, send nothing

export const QUEUE_KEY = "portandpour.statsQueue";
export const MAX_QUEUE = 1000;
export const BATCH_SIZE = 100;
const MAX_BATCHES_PER_FLUSH = 10;
const MAX_PROPS = 8;
export const MAX_NUMBER = 100000;
const BACKOFF_BASE_MS = 30 * 1000;
const BACKOFF_MAX_MS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15000;

// ---------- allow-list ----------
// Prop types: "num" (finite number, rounded, clamped to 0..MAX_NUMBER), "bool", an array of the
// only strings accepted, or RECIPE_ID. To add an event or prop, add it here AND to www/privacy.html
// and docs/data-safety.md.
// RECIPE_ID: ids of the built-in recipes in www/data/recipes.json (kebab-case, e.g. "mojito"). Users
// cannot create recipes, so these are a fixed catalogue, not typed text. If user-made recipes are ever
// added, drop recipeId from the allow-list (or check it against the bundled ids).
export const RECIPE_ID = "recipeId";
const RECIPE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const PROP_TYPES = {
  kind: ["alc", "non"],
  category: [...CATEGORIES],
  source: ["v2", "legacy"],
  fromRecipe: "bool",
  hasPackage: "bool",
  trips: "num",
  drinks: "num",
  days: "num",
  recipeId: RECIPE_ID
};
export const ALLOW = {
  app_open: ["trips", "drinks"],
  drink_logged: ["kind", "category", "fromRecipe"],
  drink_undone: ["kind"],
  drink_edited: ["kind", "category"],
  drink_deleted: [],
  trip_started: ["hasPackage", "days"],
  trip_edited: ["hasPackage"],
  price_changed: ["category"],
  export_text: [],
  export_json: [],
  import_done: ["source", "drinks", "trips"],
  // Drinks library (www/js/library.js). Never the search text.
  recipe_viewed: ["recipeId"],
  recipe_favorited: ["recipeId"],
  library_search: []
};

// ---------- pure helpers (exported for tests) ----------

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function cleanValue(type, v) {
  if (type === "bool") return typeof v === "boolean" ? v : undefined;
  if (type === "num") {
    if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
    return Math.min(MAX_NUMBER, Math.max(0, Math.round(v)));
  }
  if (Array.isArray(type)) return typeof v === "string" && type.includes(v) ? v : undefined;
  if (type === RECIPE_ID) return typeof v === "string" && v.length <= 48 && RECIPE_ID_RE.test(v) ? v : undefined;
  return undefined;
}

// Returns the cleaned props object, or null if the event is not allowed at all.
export function sanitize(event, props) {
  if (typeof event !== "string" || !has(ALLOW, event)) return null;
  const out = {};
  if (!props || typeof props !== "object") return out;
  let n = 0;
  for (const key of ALLOW[event]) {
    if (n >= MAX_PROPS) break;
    if (!has(props, key)) continue;
    const v = cleanValue(PROP_TYPES[key], props[key]);
    if (v !== undefined) { out[key] = v; n++; }
  }
  return out;
}

export const HOUR_MS = 3600 * 1000;
// Rounds an epoch-ms time down to the start of its hour (UTC hour; same as local for whole-hour zones).
export const toHour = (t) => Math.floor(t / HOUR_MS) * HOUR_MS;

// Returns a new queue with item appended, keeping at most max (oldest dropped).
export function enqueue(queue, item, max = MAX_QUEUE) {
  const q = queue.concat([item]);
  return q.length > max ? q.slice(q.length - max) : q;
}

// A stored queue item is { id, e, p, t, d }: event uuid, event name, props, client time (hour), installId.
// Anything else (other format, tampering) is dropped; props are re-checked against the allow-list.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTALL_RE = /^[A-Za-z0-9-]{1,64}$/;
export function parseQueue(text, max = MAX_QUEUE) {
  let raw;
  try { raw = JSON.parse(text || "[]"); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const it of raw) {
    if (!it || typeof it !== "object") continue;
    if (typeof it.id !== "string" || !UUID_RE.test(it.id)) continue;
    if (typeof it.d !== "string" || !INSTALL_RE.test(it.d)) continue;
    if (typeof it.t !== "number" || !Number.isFinite(it.t)) continue;
    const p = sanitize(it.e, it.p);
    if (p === null) continue;
    out.push({ id: it.id, e: it.e, p, t: toHour(it.t), d: it.d });
  }
  return out.slice(-max);
}

// Builds the POST body for PostHog /batch/. Timestamps are hour-rounded; no sent_at.
export function buildBatch(items, apiKey, platform) {
  return {
    api_key: apiKey,
    batch: items.map((it) => ({
      event: it.e,
      distinct_id: it.d,
      uuid: it.id,
      timestamp: new Date(toHour(it.t)).toISOString(),
      properties: {
        ...it.p,
        platform,
        $lib: "port-and-pour",
        $process_person_profile: false,
        $geoip_disable: true
      }
    }))
  };
}

// Delay before the next try after `failures` consecutive failures (1 -> 30 s, doubling, max 6 h).
export function backoffMs(failures) {
  if (failures <= 0) return 0;
  return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.min(failures - 1, 20));
}

// 400 / 413: the request itself is unacceptable; resending the same batch would never succeed.
const isPoison = (status) => status === 400 || status === 413;

// ---------- storage (same mechanism as store.js) ----------

const prefs = () => globalThis.Capacitor?.Plugins?.Preferences || null;
export const defaultStorage = {
  async get(key) {
    const p = prefs();
    if (p) return (await p.get({ key })).value ?? null;
    return globalThis.localStorage?.getItem(key) ?? null;
  },
  async set(key, value) {
    const p = prefs();
    if (p) return p.set({ key, value });
    globalThis.localStorage?.setItem(key, value);
  },
  async remove(key) {
    const p = prefs();
    if (p) return p.remove({ key });
    globalThis.localStorage?.removeItem(key);
  }
};

// ---------- tracker (dependencies injectable for tests) ----------

export function createStats(deps = {}) {
  const d = {
    storage: defaultStorage,
    fetch: (...a) => globalThis.fetch(...a),
    now: () => Date.now(),
    uuid: () => globalThis.crypto.randomUUID(),
    isOnline: () => globalThis.navigator?.onLine !== false,
    platform: () => globalThis.Capacitor?.getPlatform?.() || "web",
    host: POSTHOG_HOST,
    key: POSTHOG_KEY,
    ...deps
  };
  let installId = null;
  let optOut = true;      // nothing is queued until configure() says otherwise
  let queue = [];
  let loaded = null;      // Promise: stored queue merged into memory (once)
  let writing = Promise.resolve();
  let flushing = null;
  let failures = 0;
  let nextTryAt = 0;

  const safe = (fn) => Promise.resolve().then(fn).catch(() => {});

  function load() {
    if (!loaded) {
      loaded = safe(async () => {
        const stored = parseQueue(await d.storage.get(QUEUE_KEY));
        if (optOut) return;
        const seen = new Set(stored.map((x) => x.id));
        queue = stored.concat(queue.filter((x) => !seen.has(x.id))).slice(-MAX_QUEUE);
      });
    }
    return loaded;
  }

  // Writes are chained so an older snapshot never lands after a newer one.
  function persist() {
    writing = writing.then(() => safe(async () => {
      await load();
      if (optOut) await d.storage.remove(QUEUE_KEY);
      else await d.storage.set(QUEUE_KEY, JSON.stringify(queue));
    }));
    return writing;
  }

  // Returns a promise that settles when storage is up to date (callers need not wait).
  function configure(state) {
    const wasOut = optOut;
    installId = typeof state?.installId === "string" ? state.installId : null;
    optOut = !!state?.settings?.statsOptOut || !installId || !INSTALL_RE.test(installId);
    if (optOut) { queue = []; return persist(); }
    load();
    return wasOut ? persist() : writing;
  }

  function track(event, props = {}) {
    try {
      if (optOut) return;
      const p = sanitize(event, props);
      if (p === null) return;
      queue = enqueue(queue, { id: d.uuid(), e: event, p, t: toHour(d.now()), d: installId });
      persist();
    } catch { /* never break the caller */ }
  }

  async function sendOnce() {
    const items = queue.slice(0, BATCH_SIZE);
    if (!items.length) return "empty";
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS) : null;
    let status = 0;
    try {
      const res = await d.fetch(d.host.replace(/\/+$/, "") + "/batch/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildBatch(items, d.key, d.platform())),
        keepalive: true,      // lets the request finish when the page is being hidden
        credentials: "omit",
        signal: ctrl?.signal
      });
      status = res?.status || 0;
    } catch { status = 0; } finally { if (timer) clearTimeout(timer); }

    if ((status >= 200 && status < 300) || isPoison(status)) {
      const done = new Set(items.map((x) => x.id));
      queue = queue.filter((x) => !done.has(x.id));
      await persist();
      failures = 0;
      nextTryAt = 0;
      return "sent";
    }
    failures++;
    nextTryAt = d.now() + backoffMs(failures);
    return "failed";
  }

  async function flush() {
    if (flushing) return flushing;
    try {
      if (optOut || !d.key || !d.isOnline() || d.now() < nextTryAt) return;
      flushing = (async () => {
        await load();
        for (let i = 0; i < MAX_BATCHES_PER_FLUSH && !optOut; i++) {
          if ((await sendOnce()) !== "sent") break;
        }
      })().catch(() => {});
      await flushing;
    } catch { /* never throw */ } finally { flushing = null; }
  }

  return {
    configure, track, flush,
    // for tests and debugging
    queue: () => queue.slice(),
    ready: () => Promise.all([load(), writing]),
    backoff: () => ({ failures, nextTryAt })
  };
}

// ---------- app instance ----------

const stats = createStats();
let started = false;

// Called by ui.js boot() with the loaded state, and again by app.commit() on every save.
export function configure(state) {
  stats.configure(state);
  if (!started && typeof window !== "undefined") {
    started = true;
    window.addEventListener("online", () => { flush(); });
    setTimeout(() => { flush(); }, 5000); // send what was queued while offline, once the page settles
  }
}

export function track(eventName, props = {}) { stats.track(eventName, props); }

// Sends queued events when possible. Never throws, never blocks the UI.
export function flush() { return stats.flush(); }

// Debug/test hook: resolves when the queue is loaded and written.
export function statsReady() { return stats.ready(); }
