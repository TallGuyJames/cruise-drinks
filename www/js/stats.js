// Anonymous usage stats. STUB: final API, sends nothing yet.
// Rules for callers: event names are snake_case constants; props values are numbers, booleans
// or short fixed strings (enums like kind/category). NEVER pass notes, names, or any text the user typed.

let config = { installId: null, optOut: true };
const queue = [];

// Called by ui.js boot() with the loaded state, and again whenever settings change.
export function configure(state) {
  config = { installId: state.installId, optOut: !!state.settings.statsOptOut };
  if (config.optOut) queue.length = 0;
}

export function track(eventName, props = {}) {
  if (config.optOut) return;
  queue.push({ event: eventName, props, t: Date.now() });
  if (queue.length > 200) queue.shift();
}

// Sends queued events. Must never throw and never block the UI. STUB: just drops them.
export async function flush() {
  queue.length = 0;
}
