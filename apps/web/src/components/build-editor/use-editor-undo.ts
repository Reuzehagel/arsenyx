import { type Dispatch, type SetStateAction, useEffect, useState } from "react"

import type { LiveLoadout } from "@/lib/build/loadout"
import { HOTKEYS, useHotkey } from "@/lib/hooks/hotkeys"

const MAX_HISTORY = 100

interface History {
  past: LiveLoadout[]
  /** The recorded state `live` is an edit of (or equals). */
  baseline: LiveLoadout
  future: LiveLoadout[]
}

function record(h: History, live: LiveLoadout): History {
  if (live === h.baseline) return h
  return {
    past: [...h.past, h.baseline].slice(-MAX_HISTORY),
    baseline: live,
    future: [],
  }
}

/** Undo / redo over the active variant's live loadout, debounced so a burst of
 *  edits (held +/-, drag, rapid clicks) is one step. The build name and guide
 *  prose keep their inputs' native undo; a variant switch calls `reset`. */
export function useEditorUndo(
  live: LiveLoadout,
  setLive: Dispatch<SetStateAction<LiveLoadout>>,
) {
  const [history, setHistory] = useState<History>({
    past: [],
    baseline: live,
    future: [],
  })

  useEffect(() => {
    const handle = window.setTimeout(
      () => setHistory((h) => record(h, live)),
      500,
    )
    return () => window.clearTimeout(handle)
  }, [live])

  // Both record an edit still inside the debounce first, so undo takes back
  // that edit and not the step before it.
  const undo = () => {
    const h = record(history, live)
    const prev = h.past.at(-1)
    if (!prev) return
    setHistory({
      past: h.past.slice(0, -1),
      baseline: prev,
      future: [...h.future, h.baseline],
    })
    setLive(prev)
  }
  const redo = () => {
    const h = record(history, live)
    const next = h.future.at(-1)
    if (!next) return
    setHistory({
      past: [...h.past, h.baseline],
      baseline: next,
      future: h.future.slice(0, -1),
    })
    setLive(next)
  }

  useHotkey(HOTKEYS.undo, undo)
  useHotkey(HOTKEYS.redo, redo)

  const pending = live !== history.baseline
  return {
    undo,
    redo,
    /** Drop both stacks and take `baseline` as the new starting point. */
    reset: (baseline: LiveLoadout) =>
      setHistory({ past: [], baseline, future: [] }),
    canUndo: pending || history.past.length > 0,
    canRedo: !pending && history.future.length > 0,
  }
}
