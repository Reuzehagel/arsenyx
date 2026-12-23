import { Suspense, useEffect, useState, type ReactNode } from "react"

/**
 * Hold rendering for 200ms before showing children. Prevents skeleton
 * flash when a Suspense boundary resolves from cache sooner — the user
 * sees nothing instead of a loading state that immediately disappears.
 */
function DelayedFallback({ children }: { children: ReactNode }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 200)
    return () => clearTimeout(t)
  }, [])
  return show ? <>{children}</> : null
}

/** `<Suspense>` whose fallback is gated by `<DelayedFallback>`. */
export function DelayedSuspense({
  fallback,
  children,
}: {
  fallback: ReactNode
  children: ReactNode
}) {
  return (
    <Suspense fallback={<DelayedFallback>{fallback}</DelayedFallback>}>
      {children}
    </Suspense>
  )
}
