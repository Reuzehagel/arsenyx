import { useState } from "react"

/** The create route's editor session, one per `storeKey`: `id` keys the editor,
 *  so another build starts fresh. */
export function useEditorSession(storeKey: string) {
  const [session, setSession] = useState({ id: 0, storeKey })
  const [createdSlug, setCreatedSlug] = useState<string | null>(null)
  if (session.storeKey !== storeKey) {
    setSession({
      id: storeKey === createdSlug ? session.id : session.id + 1,
      storeKey,
    })
    setCreatedSlug(null)
  }
  return {
    id: session.id,
    restart: () => setSession((s) => ({ ...s, id: s.id + 1 })),
    /** The session saved its new build as `slug`: moving on to that key keeps
     *  the session, with its edits and undo history. */
    keepAs: setCreatedSlug,
  }
}
