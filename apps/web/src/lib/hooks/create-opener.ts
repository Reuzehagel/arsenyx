import { useEffect, useEffectEvent } from "react"

/** Lets any module open a dialog that is mounted once elsewhere: `open`
 *  calls the handler its host registers with `useOnOpen`. */
export function createOpener<T = void>() {
  const hosts = new Set<(detail: T) => void>()
  return {
    open: (detail: T) => hosts.forEach((onOpen) => onOpen(detail)),
    useOnOpen(handler: (detail: T) => void) {
      const onOpen = useEffectEvent(handler)
      useEffect(() => {
        const host = (detail: T) => onOpen(detail)
        hosts.add(host)
        return () => void hosts.delete(host)
      }, [])
    },
  }
}
