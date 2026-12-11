// First-run gate: 18+ age confirmation and the usage-stats disclosure.
// STUB: resolves immediately. Final behaviour: if !state.settings.ageConfirmed, show a blocking
// screen; on confirm, return the state with ageConfirmed (and the chosen statsOptOut) set.
// The caller (ui.js boot) saves the returned state if it changed.

// Returns Promise<state>.
export async function ensureFirstRun(state) {
  return state;
}
