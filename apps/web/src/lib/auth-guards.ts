import { redirect } from "@tanstack/react-router"

import { authClient } from "@/lib/auth-client"
import { apiErrorInfo } from "@/lib/util/api-client"

/** Resolve the current session user, or throw a redirect to sign-in. Use in a
 *  route `beforeLoad` to gate authenticated pages. */
export async function requireUser() {
  const session = await authClient.getSession()
  const user = session.data?.user
  if (!user) {
    throw redirect({ to: "/auth/signin" })
  }
  return user
}

/** `requireUser` as a `beforeLoad` that skips search-param changes on the page
 *  already open, so they don't wait for a session request. Those then rely on
 *  the loader's own request: pair it with {@link signInOn401}. */
export function requireUserOnEntry({
  cause,
}: {
  cause: "preload" | "enter" | "stay"
}) {
  return cause === "stay" ? undefined : requireUser()
}

/** Loader `.catch` for an `apiCall`: a 401 goes to sign-in, like
 *  {@link requireUser}; any other failure propagates. */
export function signInOn401(err: unknown): never {
  if (err instanceof Error && apiErrorInfo(err.cause).status === 401) {
    throw redirect({ to: "/auth/signin" })
  }
  throw err
}

/** Resolve the current session user and assert admin, or throw a redirect to
 *  the home page. */
export async function requireAdmin() {
  const session = await authClient.getSession()
  const user = session.data?.user
  if (!user || user.isAdmin !== true) {
    throw redirect({ to: "/" })
  }
  return user
}
