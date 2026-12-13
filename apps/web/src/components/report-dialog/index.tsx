import type { IssueReportKind } from "@arsenyx/shared/api/issue-reports"
import { lazy, Suspense, useEffect, useState } from "react"

const ReportDialog = lazy(() =>
  import("./report-dialog").then((m) => ({ default: m.ReportDialog })),
)

const OPEN_EVENT = "arsenyx:open-report-dialog"

/** Starting values for the form when it's opened from a specific spot. */
export type ReportPrefill = { kind?: IssueReportKind; title?: string }

/**
 * The "Report an issue" dialog, mounted once at the root so the footer, the
 * command palette or anything else can open it with `openReportDialog()`
 * (same window-event pattern as the hotkey cheat-sheet). The form itself is
 * lazy: it loads on first open, not with every page.
 */
export function ReportDialogHost() {
  // `pageUrl` is captured when the dialog opens, so it names the page the
  // user was on. A new page or prefill starts a fresh form (the key remounts
  // it); reopening the same way keeps the draft.
  const [state, setState] = useState<{
    open: boolean
    pageUrl: string
    prefill: ReportPrefill
  }>({ open: false, pageUrl: "", prefill: {} })
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const onOpen = (e: Event) => {
      setLoaded(true)
      setState({
        open: true,
        pageUrl: currentPageUrl(),
        prefill: (e as CustomEvent<ReportPrefill | undefined>).detail ?? {},
      })
    }
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_EVENT, onOpen)
  }, [])

  if (!loaded) return null
  return (
    <Suspense fallback={null}>
      <ReportDialog
        key={`${state.pageUrl}|${state.prefill.kind}|${state.prefill.title}`}
        open={state.open}
        pageUrl={state.pageUrl}
        prefill={state.prefill}
        onOpenChange={(open) => setState((s) => ({ ...s, open }))}
      />
    </Suspense>
  )
}

/** The current page without its `#fragment`, which never names a page here. */
function currentPageUrl(): string {
  const { origin, pathname, search } = window.location
  return `${origin}${pathname}${search}`
}

/** Open the report dialog from anywhere, with the current page pre-filled. */
export function openReportDialog(prefill?: ReportPrefill) {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: prefill }))
}
