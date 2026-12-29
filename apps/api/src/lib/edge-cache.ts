import type { Context, MiddlewareHandler } from "hono"

import { registerBackgroundWork } from "../db"
import { getSession } from "./session"

// How long anonymous public reads stay cached.
//
// Every miss runs the Worker handler (a KV snapshot read for a build's detail,
// plain SQL for lists and profiles), so TTL is the main lever on API CPU: at
// 120 s for details the API Worker sat over the Workers Paid CPU allowance.

/** `GET /builds/:slug`. Safe to keep long: invalidateBuilds evicts every
 *  variant on write and signed-in viewers bypass the cache, so the residual
 *  staleness is other colos, whose entries a purge doesn't reach.
 *
 *  A hit never runs maybeIncrementView, so raising this undercounts views by
 *  roughly the hit rate. Accepted: views are already deduped per browser. */
export const DETAIL_TTL = 600

/** List-shaped responses: `GET /builds`, `GET /builds/:slug/partners`,
 *  `GET /users`. None is purged on write (see purgeEdge), so a PRIVATE flip or
 *  a delete can linger for the whole TTL; that is why this stays well under
 *  DETAIL_TTL. The detail payload embeds the partner strip too, so a partner
 *  going PRIVATE can linger there for DETAIL_TTL in other colos. Accepted: the
 *  strip shows a title and thumbnail, never a loadout. */
export const LIST_TTL = 120

// Best-effort edge caching for anonymous public reads, using the Cloudflare
// Cache API (`caches.default`). A cache HIT never runs the handler, so it
// constructs no PrismaClient and opens no Postgres connection — the bulk of a
// miss's Worker CPU — and skips the DB round-trip.
//
// Correctness invariant — we ONLY cache responses for requests with no VALID
// session. Authenticated detail/list responses are personalized (isOwner /
// hasLiked / hasBookmarked), so they must never enter the shared edge cache,
// and an authenticated viewer must never be served an anonymous cache entry.
//
// This deliberately resolves the real session rather than sniffing the Cookie
// header for a marker substring. A header check is trivially spoofable: any
// request carrying `Cookie: session_token=x` would skip the cache and fall
// through to Postgres, so an attacker could force a 100% miss rate on every
// public read and turn the edge cache — our main shield on PlanetScale compute
// — into a no-op. Verifying instead means a forged/garbage token resolves to no
// user and is served from cache like any other anonymous request.
//
// Cost is nil in practice: getSession() is memoized per request (lib/session.ts)
// and rateLimitAnonRead already resolved it upstream for every edge-cached
// route, so this is a map read. Requests with no Cookie header at all skip it
// entirely.
async function isAuthenticated(c: Context): Promise<boolean> {
  if (c.req.header("Cookie") == null) return false
  try {
    const session = await getSession(c)
    return session?.user != null
  } catch {
    // Fail CLOSED. The old header check couldn't throw; this one can (session
    // lookup may hit the DB on a cookie-cache miss). If we can't determine who
    // the caller is, assume authenticated and skip the cache — worst case is a
    // missed cache hit, whereas failing open could serve a personalized page
    // from the shared anonymous entry, or store one into it.
    return true
  }
}

// `caches` is a Workers global and may be absent in some test/runtime contexts.
// Guard at runtime so the API still works (just uncached) wherever the Cache
// API isn't available.
function defaultCache(): Cache | null {
  if (typeof caches === "undefined") return null
  // `caches.default` is a Cloudflare Workers extension not present on the DOM
  // lib's CacheStorage type.
  return (caches as unknown as { default: Cache }).default
}

// Normalize the cache key: same origin + path, query params sorted so
// `?a=1&b=2` and `?b=2&a=1` resolve to a single entry. Cookies are excluded by
// construction (a bare Request from the URL).
function cacheKey(url: URL): Request {
  url.searchParams.sort()
  return new Request(url.toString(), { method: "GET" })
}

// Cache anonymous 200 GET responses at the edge for `maxAge` seconds. Apply as
// route middleware on public read endpoints only. `path` names the entry (path
// plus query) where the request URL would let unknown params make their own.
export function edgeCache(opts: {
  maxAge: number
  path?: (c: Context) => string
}): MiddlewareHandler {
  return async (c, next) => {
    const cache = defaultCache()
    if (c.req.method !== "GET" || !cache || (await isAuthenticated(c))) {
      return next()
    }

    const key = cacheKey(new URL(opts.path?.(c) ?? c.req.url, c.req.url))
    const hit = await cache.match(key)
    // Re-wrapped, not returned directly: a Cache API response has an immutable
    // header guard, so securityHeaders would throw writing to it. Passing the
    // body by reference means no buffering.
    if (hit) return new Response(hit.body, hit)

    await next()

    const res = c.res
    if (res.status !== 200) return

    // Store a clone with a short TTL. Set-Cookie must go: Cloudflare's
    // cache.put() rejects responses carrying one, and it would otherwise share
    // the per-build view-dedupe cookie across every viewer.
    const cloned = res.clone()
    const headers = new Headers(cloned.headers)
    headers.delete("Set-Cookie")
    headers.set("Cache-Control", `public, max-age=${opts.maxAge}`)
    // Vary on Cookie so the BROWSER (and any shared intermediary) never reuses
    // this anonymous body for an authenticated request. Without it, a viewer who
    // loads a build logged-out then logs in could be served the cached anonymous
    // payload from their own HTTP cache for up to max-age — hiding their
    // owner/like/bookmark state. Cloudflare's own Cache API ignores Vary at
    // match() time (it only varies on Range/If-Modified-Since/If-None-Match), so
    // this does NOT affect our edge hits: we key off a cookieless Request, so the
    // edge keeps matching regardless. cache.put only rejects `Vary: *`.
    headers.set("Vary", "Cookie")
    const stored = new Response(cloned.body, {
      status: cloned.status,
      statusText: cloned.statusText,
      headers,
    })
    registerBackgroundWork(cache.put(key, stored), "edge cache put")
  }
}

// Best-effort eviction of cached URLs (`path` plus its exact query string).
// Cache API deletes are colo-local, so this only evicts where the mutating
// request landed; other colos expire via the TTL. Authenticated editors bypass
// the cache entirely, so they always see their own writes regardless.
//
// List-shaped routes (`GET /builds`, `/:slug/partners`) are never purged:
// their entries are keyed by every filter/sort/page combination and the Cache
// API has no wildcard delete, so their TTL is their only staleness bound.
export async function purgeEdge(c: Context, paths: string[]): Promise<void> {
  const cache = defaultCache()
  if (!cache) return
  // Through the same cacheKey() the store path uses, so param normalization
  // can never drift between the two and leave an un-evicted entry.
  await Promise.all(
    paths.map((path) => cache.delete(cacheKey(new URL(path, c.req.url)))),
  )
}
