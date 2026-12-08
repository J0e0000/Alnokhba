import { lazy } from 'react'

/* ═══════════════════════════════════════════════════════════════════════════
   CHUNK RECOVERY (QA 2026-12, crash «الصفحة دي وقعت» / NK-MXE764SI)

   What happens: a teacher keeps the app open, a new deploy lands, and every
   hashed chunk from the previous build is gone from the server. The moment
   the tab lazily imports a chunk it has not loaded yet (e.g. the QR scanner
   after «تعديل بيانات هذه الحصة»), the import 404s with "Failed to fetch
   dynamically imported module" and the area error boundary shows the crash
   card.

   The only real cure is to run the current build, so:
     1. a failed chunk import is retried ONCE (covers a transient network
        hiccup / a race with the deploy),
     2. if it still fails, the app reloads ONCE automatically and silently
        picks up the new build,
     3. and it can never loop: a reload only happens if the last automatic
        reload was more than RELOAD_WINDOW_MS ago (sessionStorage guard).
   A slow-but-progressing download keeps the existing 30s stall race, so a
   silent stall still surfaces instead of hanging the Suspense fallback.
   ═══════════════════════════════════════════════════════════════════════════ */

const RELOAD_KEY = 'nokhba_chunk_reload_at'
const RELOAD_WINDOW_MS = 30000
const STALL_MS = 30000

const CHUNK_ERROR_RE = /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk [\w-]+ failed|Unable to preload CSS|error loading dynamically imported module/i

/** True when the failure is a missing/stale build chunk rather than app code. */
export function isChunkLoadError(err) {
  const msg = String(err?.message || err || '')
  return CHUNK_ERROR_RE.test(msg)
}

/**
 * Reload the app once to pick up the current build. Returns false when a
 * reload already happened a moment ago (so a broken build can never turn
 * into a reload loop) or when storage is unavailable.
 */
export function reloadOnceForChunk() {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) || 0)
    if (last && Date.now() - last < RELOAD_WINDOW_MS) return false
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    // No sessionStorage (blocked storage): we cannot guarantee "once", so we
    // do not risk a loop — the recovery card stays the fallback.
    return false
  }
  try { window.location.reload() } catch { return false }
  return true
}

/** lazy() + the stall race + chunk recovery. Drop-in for React.lazy. */
export function lazySafe(loader, { stallMs = STALL_MS } = {}) {
  return lazy(async () => {
    const attempt = () => Promise.race([
      Promise.resolve().then(loader),
      new Promise((_, reject) => setTimeout(
        () => reject(Object.assign(new Error('lazy-chunk-stall-timeout'), { __stall: true })),
        stallMs,
      )),
    ])
    try {
      return await attempt()
    } catch (err) {
      if (err?.__stall || !isChunkLoadError(err)) throw err
      await new Promise((resolve) => setTimeout(resolve, 400))
      try {
        return await attempt()
      } catch (err2) {
        if (isChunkLoadError(err2) && reloadOnceForChunk()) {
          // The page is reloading into the current build — keep the Suspense
          // fallback on screen instead of painting a crash card.
          return new Promise(() => {})
        }
        throw err2
      }
    }
  })
}
