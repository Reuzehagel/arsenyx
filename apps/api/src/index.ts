import { Hono } from "hono"
import { cors } from "hono/cors"
import { HTTPException } from "hono/http-exception"

import { auth } from "./auth"
import type { Bindings } from "./bindings"
import { withPrisma } from "./db"
import { webOrigins } from "./env"
import { forwardSessionCookies, getSession } from "./lib/session"
import { isPrismaNotFound } from "./lib/validate"
import { rateLimitAnonRead, rateLimitAuth } from "./middleware/rate-limit"
import { banGuard, originGuard, securityHeaders } from "./middleware/security"
import { invalidateBuilds, snapshotSlugs } from "./routes/_build-snapshot"
import { ROUTES } from "./routes/_table"

const app = new Hono()

// Outermost so it also covers CORS preflights, /auth/*, and error responses.
app.use("*", securityHeaders)

app.use(
  "*",
  cors({
    origin: webOrigins,
    credentials: true,
    allowHeaders: ["Content-Type"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    maxAge: 600,
  }),
)

app.onError((err, c) => {
  // requireUser / requireAdmin / parseJsonBody / httpError carry their JSON
  // response.
  if (err instanceof HTTPException) return err.getResponse()
  if (isPrismaNotFound(err)) return c.json({ error: "not_found" }, 404)
  // Don't `console.error(err)` directly — for Prisma errors that drags in
  // `meta` (column names plus the parameter-bearing context from the
  // failing query) and dumps it into Workers logs verbatim. Keep just the
  // structured shape we actually need for triage; stack traces stay in
  // dev only since they can leak bundled paths / variable names.
  const e = err as Error & { code?: string }
  console.error("api error:", {
    name: e?.name,
    code: e?.code,
    method: c.req.method,
    path: c.req.path,
    message: e?.message,
    ...(process.env.NODE_ENV !== "production" ? { stack: e?.stack } : {}),
  })
  return c.json({ error: "internal_error" }, 500)
})

// Must be registered BEFORE the /auth/* handler below — Hono only runs
// middleware declared ahead of the route it matches.
app.use("/auth/*", rateLimitAuth())

// Self-deletion cascades to the user's builds, and a profile update changes the
// author they embed; refresh their anonymous KV snapshots, which would
// otherwise keep serving the old state for SNAPSHOT_TTL.
for (const path of ["/auth/delete-user", "/auth/update-user"]) {
  app.use(path, async (c, next) => {
    const userId = (await getSession(c))?.user?.id
    const slugs = userId ? await snapshotSlugs({ userId }) : []
    await next()
    if (c.res.status === 200) invalidateBuilds(c, [], slugs)
  })
}

app.all("/auth/*", (c) => auth.handler(c.req.raw))

// Guards before the mount: Hono only runs middleware registered ahead of the
// route. Better Auth handles its own CSRF and cookies on /auth/*.
const anonReadLimit = rateLimitAnonRead()
for (const { path, router, anonRead } of ROUTES) {
  app.use(`${path}/*`, forwardSessionCookies, originGuard, banGuard)
  if (anonRead) app.use(`${path}/*`, anonReadLimit)
  app.route(path, router)
}

app.get("/health", (c) => c.json({ ok: true }))

export default {
  port: 8787,
  fetch: (req: Request, env: unknown, ctx: ExecutionContext) =>
    // Read the binding defensively: a missing/misapplied HYPERDRIVE binding
    // yields "" here rather than throwing in the fetch export (which would
    // escape app.onError and 500 every request, incl. /health and CORS
    // preflights). With "", only routes that actually touch the database
    // fail — surfaced as a clean JSON 500 via onError.
    withPrisma(
      (env as Bindings | undefined)?.HYPERDRIVE?.connectionString ?? "",
      ctx,
      () => app.fetch(req, env, ctx),
    ),
}
