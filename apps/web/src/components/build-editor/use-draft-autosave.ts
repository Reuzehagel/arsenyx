import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react"
import { toast } from "sonner"

import {
  clearEditorDraft,
  clearImportDraft,
  loadEditorDraft,
  replacedDraftKey,
  saveEditorDraft,
  type EditorDraftPayload,
} from "@/lib/drafts"

import type { EditorCapture } from "./editor-capture"

/**
 * Debounce the full editor state to localStorage so a refresh doesn't wipe
 * unsaved work. The draft goes away on a successful save (`beginSave`) and by
 * the explicit Reset/Discard control; a manual revert-to-saved keeps it, since
 * the visible badge plus Reset/Discard cover bailing out.
 *
 * A share link or import (`adoption`) is written as the draft on mount and the
 * URL drops it (`onAdopted`), so the session is an ordinary new-build session
 * from then on and a refresh restores it. A draft it replaced is offered back
 * in a toast.
 */
export function useDraftAutosave({
  storeKey,
  restoredDraft,
  isUpdate,
  capture,
  buildName,
  guide,
  onResetToSaved,
  adoption,
  shareBroken,
  onAdopted,
}: {
  storeKey: string
  /** This session started from an autosaved draft. */
  restoredDraft: boolean
  isUpdate: boolean
  capture: EditorCapture
  buildName: string
  guide: { buildSummary: string; buildDescription: string }
  /** Re-create the editor session; called after the draft is dropped. */
  onResetToSaved: () => void
  adoption: {
    replaced: EditorDraftPayload | null
    importId: string | undefined
  } | null
  /** The share link this session was opened with doesn't decode. */
  shareBroken: boolean
  onAdopted?: () => void
}) {
  // Whether an autosaved draft is currently overriding the saved build.
  const [hasDraft, setHasDraft] = useState(restoredDraft || adoption !== null)

  // A new function exactly when something it reads changed: that is the edit
  // signal below. It runs only when a draft is written, so a burst of edits
  // costs one capture, not one per keystroke.
  const { buildSummary, buildDescription } = guide
  const snapshot = useCallback(
    (): EditorDraftPayload => ({
      buildData: capture.captureBuildData(),
      buildName,
      guideSummary: buildSummary,
      guideDescription: buildDescription,
    }),
    [capture, buildName, buildSummary, buildDescription],
  )
  const snapshotRef = useRef(snapshot)
  snapshotRef.current = snapshot
  /** Where drafts go: the new build's slug once a first save created it. */
  const keyRef = useRef(storeKey)

  /** The edit still waiting on the debounce, if any. */
  const pendingRef = useRef<typeof snapshot | null>(null)
  const writePending = useCallback(() => {
    const pending = pendingRef.current
    if (!pending) return false
    pendingRef.current = null
    saveEditorDraft(keyRef.current, pending())
    return true
  }, [])
  /** Drop the draft, and any write still pending so it can't bring it back. */
  const discardDraft = () => {
    pendingRef.current = null
    clearEditorDraft(keyRef.current)
  }
  /** Call as a save captures the build, and the result once it landed as
   *  `slug`: drops the draft, or keeps it as that build's when there were edits
   *  since. Returns whether there were. */
  const beginSave = () => {
    const sent = snapshotRef.current
    return (slug: string): boolean => {
      const newer = snapshotRef.current !== sent
      discardDraft()
      keyRef.current = slug
      if (newer) {
        saveEditorDraft(slug, snapshotRef.current())
        setHasDraft(true)
      }
      return newer
    }
  }

  // Compared against the last value rather than skipping the first run:
  // StrictMode re-runs mount effects, which saved a draft for an untouched
  // editor.
  const lastSnapshotRef = useRef(snapshot)
  useEffect(() => {
    if (snapshot === lastSnapshotRef.current) return
    lastSnapshotRef.current = snapshot
    pendingRef.current = snapshot
    const handle = window.setTimeout(() => {
      if (writePending()) setHasDraft(true)
    }, 600)
    return () => window.clearTimeout(handle)
  }, [snapshot, writePending])

  // Leaving inside the debounce (a nav link, Cancel, closing the tab) would
  // drop the last edits, so write them right away.
  useEffect(() => {
    window.addEventListener("pagehide", writePending)
    return () => {
      window.removeEventListener("pagehide", writePending)
      writePending()
    }
  }, [writePending])

  // Have the owner re-create the session so it re-hydrates from the saved
  // build (or a blank new build).
  const toastId = `draft-restored:${storeKey}`
  const resetToSaved = () => {
    discardDraft()
    toast.dismiss(toastId)
    onResetToSaved()
  }

  const announceRestore = useEffectEvent(() => {
    if (!restoredDraft) return
    toast("Draft restored", {
      // Stable id dedupes StrictMode's double-invoked mount effect into a
      // single toast instead of stacking duplicates.
      id: toastId,
      description: "Your unsaved edits from last time are back.",
      action: {
        label: isUpdate ? "Reset to saved" : "Discard",
        onClick: resetToSaved,
      },
    })
  })
  useEffect(() => announceRestore(), [])

  const announceBrokenShare = useEffectEvent(() => {
    if (!shareBroken) return
    toast.error("Couldn't open the shared build", {
      id: `share-broken:${storeKey}`,
      description: "The link is incomplete or damaged. Ask for a new one.",
      duration: 10_000,
    })
    onAdopted?.()
  })
  useEffect(() => announceBrokenShare(), [])

  // The replaced draft lives in its own slot, not just the toast, so a missed
  // toast doesn't lose it: every later mount of this item offers it again until
  // it's restored or discarded. An existing backup is never
  // overwritten. shortcut: a second adoption keeps the oldest draft, not the
  // first share's edits; track adopted-vs-own drafts if users hit that.
  const backupKey = replacedDraftKey(storeKey)
  const adoptOnMount = useEffectEvent(() => {
    if (adoption) {
      saveEditorDraft(storeKey, snapshot())
      if (adoption.importId) clearImportDraft(adoption.importId)
      onAdopted?.()
      if (adoption.replaced && !loadEditorDraft(backupKey))
        saveEditorDraft(backupKey, adoption.replaced)
    }
    const replaced = loadEditorDraft(backupKey)
    if (!replaced) return
    toast("Replaced your unsaved draft", {
      id: `draft-replaced:${storeKey}`,
      description: "A shared build took the place of your draft for this item.",
      duration: 10_000,
      action: {
        label: "Restore it",
        onClick: () => {
          discardDraft()
          saveEditorDraft(storeKey, replaced)
          clearEditorDraft(backupKey)
          onResetToSaved()
        },
      },
      cancel: { label: "Discard", onClick: () => clearEditorDraft(backupKey) },
    })
  })
  useEffect(() => adoptOnMount(), [])

  return { hasDraft, resetToSaved, beginSave }
}
