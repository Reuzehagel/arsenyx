import type { AnyRouter } from "@tanstack/react-router"

declare global {
  interface Window {
    /** Set by the inline <head> script (earlyApiScript in lib/html-head.ts). */
    __earlyApi?: { path: string; response: Promise<Response> }
  }
}

/** The response index.html already requested for `path`, once: retries and
 *  refetches need the network. */
export function takeEarlyResponse(path: string): Promise<Response> | undefined {
  const early = globalThis.window?.__earlyApi
  if (early?.path !== path) return undefined
  window.__earlyApi = undefined
  return early.response
}

/** Drops an unused early response when the visitor leaves the page it was for;
 *  kept, it would answer a later visit to that page with old data. */
export function dropEarlyResponseOnLeave(router: AnyRouter): void {
  const landingPath = router.latestLocation.pathname
  router.subscribe("onBeforeNavigate", ({ toLocation }) => {
    if (toLocation.pathname !== landingPath) window.__earlyApi = undefined
  })
}
