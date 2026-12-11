// Loads and saves the whole app state as one JSON string.
// Uses Capacitor Preferences in the native app, localStorage in a plain browser.
import { createState, normalizeState, importLegacy } from "./model.js";

export const STORAGE_KEY = "portandpour.state";
const LEGACY_KEY = "drinkCounter.v1"; // old Cruise Notebook PWA (same origin in a browser only)

const prefs = () => globalThis.Capacitor?.Plugins?.Preferences || null;

async function getRaw(key) {
  const p = prefs();
  if (p) return (await p.get({ key })).value ?? null;
  return globalThis.localStorage.getItem(key);
}

async function setRaw(key, value) {
  const p = prefs();
  if (p) return p.set({ key, value });
  globalThis.localStorage.setItem(key, value);
}

// Returns a valid v2 state. Creates (and saves) a new one on first run.
// Unreadable stored data is kept under a backup key instead of being overwritten silently.
export async function load() {
  const now = Date.now();
  const text = await getRaw(STORAGE_KEY);
  if (text) {
    try {
      return normalizeState(JSON.parse(text), now);
    } catch (e) {
      await setRaw(STORAGE_KEY + ".corrupt." + now, text);
    }
  }
  let state = createState(now);
  const legacy = await getRaw(LEGACY_KEY);
  if (legacy) {
    try { state = importLegacy(legacy, now); } catch (e) { /* ignore unreadable old data */ }
  }
  await save(state);
  return state;
}

// Throws if the platform refuses to store (e.g. storage full); callers should tell the user.
export async function save(state) {
  await setRaw(STORAGE_KEY, JSON.stringify(state));
}
