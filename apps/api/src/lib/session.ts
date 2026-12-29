import type { Context, MiddlewareHandler } from "hono"

import { auth } from "../auth"
import { httpError } from "./validate"

export type AuthSession = Awaited<ReturnType<typeof auth.api.getSession>>
export type SessionUser = NonNullable<AuthSession>["user"]

// Per-request session cache. Multiple middleware/route handlers can ask for
// the session in a single request (e.g. banGuard then the route itself);
// without this, each call hits the Better Auth cookie-cache lookup again.
const SESSION_KEY = "session"

type Cached = { value: AuthSession }

// Set-Cookie values Better Auth produced while reading the session, by cookie
// name. Kept across reads: when the first one renews session_token, a second
// one in the same request returns session_data only. A later value for the
// same name wins.
const COOKIES_KEY = "sessionCookies"

async function readSession(
  c: Context,
  query?: { disableCookieCache: boolean },
): Promise<AuthSession> {
  const { headers, response } = await auth.api.getSession({
    headers: c.req.raw.headers,
    query,
    returnHeaders: true,
  })
  const cookies =
    (c.get(COOKIES_KEY) as Map<string, string> | undefined) ?? new Map()
  for (const cookie of headers.getSetCookie()) {
    cookies.set(cookie.slice(0, cookie.indexOf("=")), cookie)
  }
  c.set(COOKIES_KEY, cookies)
  c.set(SESSION_KEY, { value: response } satisfies Cached)
  return response
}

/** Sends the cookies from this request's session reads to the browser: the
 *  refreshed 60s cache, and the longer-lived token when the read extended the
 *  session. Runs after the route rather than setting them during the read,
 *  because on /auth/* that makes Hono replace Better Auth's own Set-Cookie
 *  headers. Must sit outside edgeCache, so stored entries never carry them. */
export const forwardSessionCookies: MiddlewareHandler = async (c, next) => {
  await next()
  const cookies = c.get(COOKIES_KEY) as Map<string, string> | undefined
  if (!cookies || /\bpublic\b/i.test(c.res.headers.get("Cache-Control") ?? ""))
    return
  for (const cookie of cookies.values()) {
    c.header("Set-Cookie", cookie, { append: true })
  }
}

export async function getSession(c: Context): Promise<AuthSession> {
  const cached = c.get(SESSION_KEY) as Cached | undefined
  return cached ? cached.value : readSession(c)
}

/** Session read past the 60s cookie cache, for checks that must see a ban or
 *  admin demotion immediately (and a ban's deleted sessions). Replaces the
 *  per-request cache so later getSession() calls see the same fresh value. */
export async function getFreshSession(c: Context): Promise<AuthSession> {
  return readSession(c, { disableCookieCache: true })
}

/** The signed-in user, or a thrown 401 `{ error: "unauthorized" }`. */
export async function requireUser(c: Context): Promise<SessionUser> {
  const session = await getSession(c)
  if (!session?.user) throw httpError(401, "unauthorized")
  return session.user
}

/** Whether the viewer is an admin right now. Re-checked past the cookie
 *  cache so a demoted admin loses the power at once; only a cached admin pays
 *  the extra lookup. */
export async function isCurrentAdmin(c: Context): Promise<boolean> {
  const session = await getSession(c)
  if (session?.user.isAdmin !== true) return false
  return (await getFreshSession(c))?.user.isAdmin === true
}

/** The acting admin, or a thrown 401/403. Fresh, not cookie-cached: a
 *  just-demoted admin must not get a 60s window to re-promote themselves or
 *  act against the admin who demoted them. */
export async function requireAdmin(c: Context): Promise<{ id: string }> {
  const session = await getFreshSession(c)
  if (!session?.user) throw httpError(401, "unauthorized")
  if (session.user.isAdmin !== true) throw httpError(403, "forbidden")
  return { id: session.user.id }
}
