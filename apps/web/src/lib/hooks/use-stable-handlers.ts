import { useInsertionEffect, useRef, useState } from "react"

/** The same handlers under an identity that never changes, for passing to a
 *  memoized component. Each call runs the latest version, so a handler may read
 *  current state. Only call them from events and effects, not while rendering. */
export function useStableHandlers<
  T extends Record<string, (...args: never[]) => unknown>,
>(handlers: T): T {
  const latest = useRef(handlers)
  useInsertionEffect(() => {
    latest.current = handlers
  })
  const [stable] = useState(
    () =>
      Object.fromEntries(
        Object.keys(handlers).map((key) => [
          key,
          (...args: never[]) => latest.current[key](...args),
        ]),
      ) as T,
  )
  return stable
}
