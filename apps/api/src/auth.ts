import { isBuildVisibility } from "@arsenyx/shared/api/build-dto"
import { DISPLAY_USERNAME_MAX, USERNAME_MAX } from "@arsenyx/shared/api/limits"
import { prismaAdapter } from "better-auth/adapters/prisma"
import { APIError } from "better-auth/api"
// The build without Kysely, which only a direct database connection needs.
import { betterAuth } from "better-auth/minimal"
import { username } from "better-auth/plugins"

import { prisma } from "./db"
import { isHttps, webOrigins } from "./env"
import { beforeUserDeletion } from "./lib/user-deletion"
import { validateExternalUrl } from "./lib/validate"

// Cap on the free-text display `name`. Comfortably above any real GitHub
// profile name; see the clamp in sanitizeUserData for why it exists.
const MAX_DISPLAY_NAME = 120

// Usernames we won't let a regular user claim — `admin/support/security/...`
// in `/profile/<name>` reads as official Arsenyx staff, which is a phishing
// surface even though none of these flags actually grant privileges
// (isAdmin is a separate column gated on the server side). Same list feeds
// the `usernameValidator` below; the hook also catches the OAuth path.
const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "api",
  "arsenyx",
  "auth",
  "billing",
  "help",
  "info",
  "mod",
  "moderator",
  "noreply",
  "no-reply",
  "official",
  "owner",
  "root",
  "security",
  "staff",
  "support",
  "system",
  "team",
])

function isReservedUsername(value: string): boolean {
  return RESERVED_USERNAMES.has(value.toLowerCase())
}

// Username shape. better-auth's default is /^[a-zA-Z0-9_.]+$/; we add `-`
// because GitHub logins may contain hyphens (`Len-Github`) and the username
// plugin runs this validator inside its user.create hook on the OAuth
// callback too — a hyphenated login used to die there with
// USERNAME_IS_INVALID before the row was ever created (issue #374). Length
// bounds are the plugin's defaults; mapProfileToUser keeps GitHub logins
// (1–39 chars) inside them.
const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/
const USERNAME_MIN = 3

// Fires for /sign-up/email, /update-user, /is-username-available,
// /sign-in/username, AND inside the plugin's user.create database hook on the
// OAuth callback (see USERNAME_PATTERN). Reserved names are layered on top of
// the shape check. Exported so the tests can drive the real hook.
export const USERNAME_PLUGIN_OPTIONS = {
  minUsernameLength: USERNAME_MIN,
  maxUsernameLength: USERNAME_MAX,
  usernameValidator: (candidate: string) =>
    USERNAME_PATTERN.test(candidate) && !isReservedUsername(candidate),
}

// Derive the first-sign-in username from a GitHub login. GitHub logins are
// [A-Za-z0-9-], 1–39 chars, so the only ways one fails our rules are being
// reserved, too short, or too long. In every such case append the (stable)
// numeric GitHub id — never anything random, because a NULL-username row from
// before the username plugin gets backfilled here on its next sign-in and
// that backfill must be idempotent. For long logins the suffix also keeps
// two logins that share a 30-char prefix from colliding after truncation.
export function usernameFromGithubLogin(
  login: string,
  id: number | string,
): string {
  const base = login.toLowerCase()
  if (
    base.length >= USERNAME_MIN &&
    base.length <= USERNAME_MAX &&
    !isReservedUsername(base)
  ) {
    return base
  }
  return suffixedUsername(base, id)
}

function suffixedUsername(base: string, id: number | string): string {
  const suffix = `-gh${id}`
  return `${base.slice(0, USERNAME_MAX - suffix.length)}${suffix}`
}

// Does this GitHub profile already have an Arsenyx account, and does it
// already hold a username?
//
// The two lookups are ordered, not OR'd, to match better-auth's own
// `findOAuthUser`: the linked account wins, and email is only a fallback for
// the implicit-account-linking case where no account row exists yet. They can
// resolve to *different* users — someone changes their GitHub primary email to
// one that already belongs to another Arsenyx row — and an unordered
// `OR` + `findFirst` would pick between them arbitrarily (no `orderBy` means
// no guaranteed row order), answering this question from a stranger's row.
//
// Both lookups are indexed: `@@unique([providerId, accountId])` on Account,
// `@unique` on User.email.
//
// Returning the username rather than just existence is deliberate: a row that
// predates the username plugin still has NULL there and should be backfilled
// on the next sign-in. See `mapProfileToUser` for why this matters.
async function existingUsernameFor(profile: {
  id: number | string
  email?: string | null
}): Promise<string | null | undefined> {
  const linked = await prisma.account.findUnique({
    where: {
      providerId_accountId: {
        providerId: "github",
        accountId: String(profile.id),
      },
    },
    select: { user: { select: { username: true } } },
  })
  if (linked) return linked.user.username

  const email = profile.email?.toLowerCase()
  if (!email) return undefined

  const byEmail = await prisma.user.findUnique({
    where: { email },
    select: { username: true },
  })
  return byEmail?.username
}

async function isUsernameTaken(username: string): Promise<boolean> {
  const holder = await prisma.user.findUnique({
    where: { username },
    select: { id: true },
  })
  return holder !== null
}

// Sanitiser for user create/update payloads. Fires for OAuth sign-in
// (`create`), provider-driven refreshes and admin-tool round-trips
// (`update`), AND the user-facing /update-user endpoint — Better Auth's
// hook contract doesn't tell them apart, so we rewrite invalid values to
// safe defaults rather than throw (a throw would lock users out of sign-in
// if a provider ever returns something we don't like).
//
// Hard validation for human input lives in the route handlers where we
// control the response shape (see orgs.ts `invalid_image_url`, and the
// `usernameValidator` on the plugin below which throws on /update-user).
//
// Drop a field by setting it to `undefined`, never by leaving its key out:
// Better Auth merges the result over the original data, so a missing key keeps
// the raw value.
function sanitizeUserData(
  data: Record<string, unknown>,
): Record<string, unknown> {
  let out = data

  // /auth/update-user takes `name` with no length validation of its own and
  // the column is unbounded text, so a signed-in user could write megabytes
  // per request into something that renders on every profile and build card.
  // Only trim when that leaves something: `name` is required, and blanking it
  // would be worse than keeping the whitespace.
  if ("name" in out && typeof out.name === "string") {
    const name = out.name.trim() || out.name
    out = { ...out, name: name.slice(0, MAX_DISPLAY_NAME) }
  }

  // `undefined` means "not changing it": /update-user always passes an `image`
  // key, so a display-name-only save would otherwise null the avatar (#466).
  if (out.image !== undefined) {
    const v = out.image
    if (v === null || v === "") {
      out = { ...out, image: null }
    } else if (typeof v === "string") {
      const validated = validateExternalUrl(v)
      out = { ...out, image: validated ?? null }
    } else {
      out = { ...out, image: null }
    }
  }

  // The field is exposed via additionalFields (so it surfaces on
  // session.user) but Better Auth has no per-field validator there. Without
  // this, /auth/update-user accepts any string and the write fails at the
  // Postgres enum cast — a 500 with no useful client signal, plus the
  // cookie-cached session can briefly hold the bogus value.
  if ("defaultBuildVisibility" in out) {
    const v = out.defaultBuildVisibility
    if (!isBuildVisibility(v)) {
      // Drop rather than overwrite — leaves any existing DB value intact
      // on update, defaults to "PUBLIC" on create (Prisma default).
      out = { ...out, defaultBuildVisibility: undefined }
    }
  }

  // Drop reserved usernames from non-OAuth update paths. OAuth sign-in is
  // handled in `mapProfileToUser` (suffix), and `/update-user` is bounced
  // by `usernameValidator` (throws before we get here). This is the
  // belt-and-braces case where neither path applies — e.g. a future
  // provider's profile mapper that forgets to filter.
  if ("username" in out) {
    const v = out.username
    if (typeof v === "string" && isReservedUsername(v)) {
      out = { ...out, username: undefined, displayUsername: undefined }
    }
  }

  // displayUsername is what /profile/<slug> actually renders. better-auth's
  // usernameValidator only fires on `username`, so a /update-user request
  // that touches displayUsername alone bypasses the check. Block reserved
  // values here independently, and empty ones, which would render as no name.
  if ("displayUsername" in out && typeof out.displayUsername === "string") {
    // Same reason as `name` above; mirrors the settings input's maxLength.
    // Trimmed again because the cut can end on a space.
    const v = out.displayUsername.trim().slice(0, DISPLAY_USERNAME_MAX).trim()
    const drop = v === "" || isReservedUsername(v)
    out = { ...out, displayUsername: drop ? undefined : v }
  }

  return out
}

const githubId = process.env.GITHUB_CLIENT_ID?.trim()
const githubSecret = process.env.GITHUB_CLIENT_SECRET?.trim()
if (!githubId || !githubSecret) {
  console.info(
    "auth: GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET missing — GitHub OAuth is disabled.",
  )
}

// Email+password sign-in exists only for local dev — we have no email service
// for verification/reset flows, so prod stays GitHub-OAuth-only. NODE_ENV alone
// can't tell: wrangler inlines it at build time, and a local .env says
// "development". BETTER_AUTH_URL is read at runtime, and prod's is https.
const devEmailPasswordEnabled =
  process.env.NODE_ENV === "development" && !isHttps

// Read from the DB, not the session: the cookie cache can be up to 60s stale.
async function isBanned(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isBanned: true },
  })
  return user?.isBanned === true
}

export const auth = betterAuth({
  appName: "Arsenyx",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:8787",
  basePath: "/auth",
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  trustedOrigins: webOrigins,
  emailAndPassword: { enabled: devEmailPasswordEnabled },
  socialProviders:
    githubId && githubSecret
      ? {
          github: {
            clientId: githubId,
            clientSecret: githubSecret,
            // Refresh the user record (notably `image`) from GitHub on every
            // sign-in. Without this, a user whose avatar got nulled by the
            // image-validation backfill — or whose profile changed on GitHub
            // — keeps the stale stored value forever, since Better Auth
            // otherwise only writes profile fields on first sign-in.
            overrideUserInfoOnSignIn: true,
            // Assign a username on FIRST sign-in only, then leave it alone.
            //
            // Whatever this returns is replayed into an UPDATE on every later
            // sign-in (that's what overrideUserInfoOnSignIn does), and
            // better-auth >= 1.6.x validates username uniqueness inside its
            // user.update database hook for every path except /sign-up/email
            // and /update-user. On the OAuth callback it cannot resolve the
            // current user id — there's no session yet, and link-account
            // strips `id` out of the update payload — so a returning user
            // collides with their OWN row and sign-in dies with
            // USERNAME_IS_ALREADY_TAKEN (issue #339). Re-syncing was never
            // wanted regardless: it would move /profile/<name> out from under
            // existing links on a GitHub rename, and it overwrites the
            // displayUsername the user chose in settings. `name` and `image`
            // still refresh on every sign-in, which is the point of the
            // override.
            mapProfileToUser: async (profile) => {
              if (await existingUsernameFor(profile)) return {}

              const login = profile.login
              let username = usernameFromGithubLogin(login, profile.id)
              // Someone else can hold it (a GitHub rename frees the login, not
              // the username), and the plugin's create hook would then reject
              // this sign-up on every attempt.
              if (await isUsernameTaken(username))
                username = suffixedUsername(username, profile.id)
              // Keep the login's original casing as the display name when
              // it was usable as-is; a suffixed/truncated one shows the
              // handle the user actually got.
              const displayUsername =
                username === login.toLowerCase() ? login : username
              return { username, displayUsername }
            },
          },
        }
      : {},
  plugins: [username(USERNAME_PLUGIN_OPTIONS)],
  databaseHooks: {
    user: {
      create: { before: async (data) => ({ data: sanitizeUserData(data) }) },
      update: { before: async (data) => ({ data: sanitizeUserData(data) }) },
    },
    // banGuard only covers the app routes; without this a banned user just
    // signs in again and keeps using /auth/* (rename, delete-and-recreate).
    session: {
      create: {
        before: async (session) => {
          if (await isBanned(session.userId)) {
            throw new APIError("FORBIDDEN", { message: "banned" })
          }
        },
      },
    },
  },
  user: {
    deleteUser: {
      enabled: true,
      beforeDelete: async (user) => {
        // The ban lives on the user row, so deleting it would shed the ban.
        if (await isBanned(user.id)) {
          throw new APIError("FORBIDDEN", { message: "banned" })
        }
        await prisma.$transaction(beforeUserDeletion(user.id))
      },
    },
    additionalFields: {
      // `input: false` is load-bearing — without it, /auth/update-user
      // accepts these fields from the request body and a logged-in user
      // can self-promote to admin / clear their own ban. Privileged flags
      // are mutated only through the admin routes.
      isVerified: { type: "boolean", defaultValue: false, input: false },
      isCommunityLeader: {
        type: "boolean",
        defaultValue: false,
        input: false,
      },
      isModerator: { type: "boolean", defaultValue: false, input: false },
      isAdmin: { type: "boolean", defaultValue: false, input: false },
      isBanned: { type: "boolean", defaultValue: false, input: false },
      defaultBuildVisibility: { type: "string", defaultValue: "PUBLIC" },
    },
  },
  session: {
    // 60s keeps admin-revocation / ban latency tolerable without hammering
    // the DB on every request. Raise cautiously — privileged flags on the
    // session are read straight from this cache.
    cookieCache: { enabled: true, maxAge: 60 },
  },
  advanced: {
    // Reads a session and its user in one statement. Needs the `relationJoins`
    // preview flag in prisma/schema.prisma: without it, Prisma silently sends
    // one SELECT per relation.
    database: { joins: true },
    // On Cloudflare Workers the trusted client IP is `cf-connecting-ip` (set
    // at the edge, overwrites any client-supplied value). Better Auth defaults
    // to `x-forwarded-for`, which isn't reliably populated here — so it
    // couldn't determine the IP, silently skipped its built-in rate limiting
    // on the /auth/* surface, and logged a warning on every request. Point it
    // at the right header to re-enable auth rate limiting and record accurate
    // session IPs.
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    // Host-only cookies on api.arsenyx.com — web clients call /auth/get-session
    // cross-origin with credentials:include; no need for Domain=.arsenyx.com.
    crossSubDomainCookies: { enabled: false },
    defaultCookieAttributes: {
      sameSite: isHttps ? "none" : "lax",
      secure: isHttps,
    },
  },
})
