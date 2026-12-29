import { redirect, useRouter } from "@tanstack/react-router"

import { authClient } from "@/lib/auth-client"
import { apiErrorInfo } from "@/lib/util/api-client"

/** Resolve the current session user, or throw a redirect to sign-in that comes
 *  back to `from`. Use in a route `beforeLoad` to gate authenticated pages. */
export async function requireUser(from: string) {
  const session = await authClient.getSession()
  // A rate limit or server error says nothing about being signed in: show the
  // error page, which can retry.
  if (session.error && session.error.status !== 401)
    throw new Error("failed_load_session", { cause: session.error })
  const user = session.data?.user
  if (!user) {
    throw redirect({ to: "/auth/signin", search: { redirect: from } })
  }
  return user
}

/** Go sign in, then come back to the current page. */
export function useGoSignIn() {
  const router = useRouter()
  return () =>
    void router.navigate({
      to: "/auth/signin",
      search: { redirect: router.state.location.href },
    })
}

/** `requireUser` as a `beforeLoad` that skips search-param changes on the page
 *  already open, so they don't wait for a session request. Those then rely on
 *  the loader's own request: pair it with {@link signInOn401}. */
export function requireUserOnEntry({
  cause,
  location,
}: {
  cause: "preload" | "enter" | "stay"
  location: { href: string }
}) {
  return cause === "stay" ? undefined : requireUser(location.href)
}

/** Loader `.catch` for an `apiCall`: a 401 goes to sign-in and comes back to
 *  `from`, like {@link requireUser}; any other failure propagates. */
export function signInOn401(from: string) {
  return (err: unknown): never => {
    if (err instanceof Error && apiErrorInfo(err.cause).status === 401) {
      throw redirect({ to: "/auth/signin", search: { redirect: from } })
    }
    throw err
  }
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
