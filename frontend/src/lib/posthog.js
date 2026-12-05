// ═══════════════════════════════════════════════════════════════════════════
// POSTHOG — REMOVED (compliance decision 2026-12-05): analytics are never
// shipped live without a consent banner, and no banner exists. The posthog-js
// dependency was dropped from package.json and the CSP no longer allows
// *.posthog.com. This module stays as a no-op shim so every existing track()
// call site keeps working untouched — zero network calls, zero storage,
// zero analytics. If analytics ever return, they must arrive BEHIND an
// explicit consent gate.
// ═══════════════════════════════════════════════════════════════════════════

let ready = false

export function initPostHog() {
  // No-op: analytics intentionally disabled (no consent banner exists).
  return false
}

/** No-op event sink — same signature the app already calls everywhere. */
export function track(name, props) {
  void name; void props
  return false
}
