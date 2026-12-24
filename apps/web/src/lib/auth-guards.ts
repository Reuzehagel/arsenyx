import { redirect, useRouter } from "@tanstack/react-router"

import { authClient } from "@/lib/auth-client"

/** Resolve the current session user, or throw a redirect to sign-in that comes
 *  back to `from`. Use in a route `beforeLoad` to gate authenticated pages. */
export async function requireUser(from: string) {
  const session = await authClient.getSession()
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
