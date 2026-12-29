import type {
  BuildCreateRequest,
  BuildDetailResponse,
  BuildUpdateRequest,
  BuildWriteResponse,
} from "@arsenyx/shared/api/build-dto"
import { BUILD_NAME_MAX } from "@arsenyx/shared/api/limits"
import { savedBuild } from "@arsenyx/shared/api/saved-build"
import { encodeBuildDoc } from "@arsenyx/shared/warframe/build-codec"
import { MAX_VARIANTS } from "@arsenyx/shared/warframe/build-doc"
import type { BrowseCategory } from "@arsenyx/shared/warframe/types"
import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { authClient } from "@/lib/auth-client"
import { buildFormaCount } from "@/lib/build/forma-count"
import type { DetailItem } from "@/lib/catalog"
import { buildDocFromVariants } from "@/lib/codec/build-codec-adapter"
import { HOTKEYS, useHotkey } from "@/lib/hooks/hotkeys"
import { buildKeys } from "@/lib/queries/build-keys"
import { buildQuery } from "@/lib/queries/build-query"
import { partnerBuildsQuery } from "@/lib/queries/partner-builds-query"
import { apiErrorInfo, apiFetch } from "@/lib/util/api-client"
import { copyToClipboard } from "@/lib/util/clipboard"
import { EXTERNAL_LINKS } from "@/lib/util/constants"
import {
  hasShownDonationNudge,
  markDonationNudgeShown,
} from "@/lib/util/donation-nudge"

import type { EditorCapture } from "./editor-capture"
import type { PublishSettings } from "./publish-dialog"

/** Share-link copy, Save (button + Ctrl/Cmd+S), and the publish/update
 *  request with its success/failure toasts. */
export function useBuildSave({
  item,
  category,
  slug,
  existingBuild,
  isUpdate,
  beginSave,
  onCreated,
  buildName,
  guide,
  publish,
  openPublishDialog,
  layout,
  displayImageName,
  clampedActiveIndex,
  capture,
}: {
  item: DetailItem
  category: BrowseCategory
  slug: string
  existingBuild: BuildDetailResponse | undefined
  isUpdate: boolean
  beginSave: () => (slug: string) => boolean
  /** A first save got its slug while the editor stays open. */
  onCreated: (slug: string) => void
  buildName: string
  guide: { buildSummary: string; buildDescription: string }
  publish: PublishSettings
  openPublishDialog: () => void
  layout: {
    normalSlotCount: number
    auraSlotCount: number
    showStance: boolean
  }
  displayImageName: string | undefined
  clampedActiveIndex: number
  capture: EditorCapture
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: session } = authClient.useSession()
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving">("idle")

  const handleShare = () => {
    const doc = buildDocFromVariants(
      {
        item,
        category,
        buildName: buildName.trim() || item.name,
        ...capture.captureLive(),
        normalSlotCount: layout.normalSlotCount,
        auraSlotCount: layout.auraSlotCount,
        showStance: layout.showStance,
      },
      capture.captureVariants(),
    )
    const encoded = encodeBuildDoc(doc, clampedActiveIndex)
    const url = `${window.location.origin}/create?item=${encodeURIComponent(slug)}&category=${encodeURIComponent(category)}&share=${encodeURIComponent(encoded)}`
    void copyToClipboard(url, "Build link copied")
  }

  // A ref, not `saveStatus`: a Retry toast or hotkey can hold a closure from
  // before the save started, and must still see it's in flight.
  const savingRef = useRef(false)
  const publishRef = useRef(publish)
  publishRef.current = publish
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const performSave = async (settings: PublishSettings) => {
    if (!session?.user) {
      void goSignIn()
      return
    }
    if (savingRef.current) return
    savingRef.current = true
    // A stale failure toast's Retry would otherwise fire a second save later.
    dismissSaveError()
    setSaveStatus("saving")
    try {
      const finishSave = beginSave()
      const buildData = capture.captureBuildData()
      const body = {
        name: buildName.trim() || item.name,
        ...settings,
        buildData,
        // Computed here, the only place with the catalog, so the list endpoint
        // can show and sort it without shipping buildData. `catalogVersion`
        // stamps which catalog snapshot it was computed against (the server
        // stamps the calc version).
        formaCount: buildFormaCount(item, category, buildData),
        catalogVersion: __DATA_VERSION__,
        guide: {
          summary: guide.buildSummary.trim() || null,
          description: guide.buildDescription.trim() || null,
        },
        // itemImageName tracks the incarnon toggle (and any future image
        // change), so update it on PATCH too. The identity fields
        // (itemUniqueName / itemCategory / itemName) stay create-only.
        itemImageName: displayImageName ?? null,
        ...(isUpdate
          ? {}
          : {
              itemUniqueName: item.uniqueName,
              itemCategory: category,
              itemName: item.name,
            }),
      } satisfies BuildUpdateRequest | BuildCreateRequest
      const path = isUpdate ? `/builds/${existingBuild!.slug}` : `/builds`
      const { slug } = await apiFetch<BuildWriteResponse>(path, {
        method: isUpdate ? "PATCH" : "POST",
        json: body,
      })
      // An update knows what the API would answer, so the page can open on that
      // while the refetch runs. Not when the organization changed (see
      // savedBuild), nor without the live partners: linking happens outside the
      // save, so the cached build's own list may be old.
      const detailKey = buildQuery(slug).queryKey
      const cached = isUpdate ? queryClient.getQueryData(detailKey) : undefined
      const partners = queryClient.getQueryData(
        partnerBuildsQuery(slug).queryKey,
      )
      const canFill =
        cached !== undefined &&
        partners !== undefined &&
        (cached.organization?.id ?? null) === settings.organizationId
      if (canFill) {
        queryClient.setQueryData(detailKey, {
          ...savedBuild(cached, body),
          partners,
        })
      }
      const refetch = queryClient.invalidateQueries({ queryKey: detailKey })
      if (!canFill) await refetch
      // Every list that can surface this build — browse, my builds,
      // bookmarks, profile — is keyed under `buildKeys.lists` and inherits
      // the default 30s staleTime. Without this, saving a rename
      // (or a new thumbnail / visibility flip) then navigating back to a list
      // shows the OLD row until that staleTime lapses, which reads to users as
      // "my edit didn't save".
      await queryClient.invalidateQueries({ queryKey: buildKeys.lists })
      const mounted = mountedRef.current
      const newer =
        finishSave(slug) || (mounted && publishRef.current !== settings)
      toast.success(isUpdate ? "Build saved" : "Build published", {
        description: !newer
          ? undefined
          : mounted
            ? "You changed it while it was saving. Save again to add those changes."
            : "Your changes made while it was saving are kept as a draft. Edit the build to save them.",
      })
      // Moment-of-value donation ask: only after a *new* build is published
      // (not on edits), and only ever once per browser — whether the user
      // tips, dismisses, or ignores it. Kept as a dismissible toast, never a
      // modal/banner, so it stays gentle. Not on top of "Save again", which it
      // would cover: the next new build asks.
      if (!isUpdate && !newer && !hasShownDonationNudge()) {
        markDonationNudgeShown()
        toast(
          <div className="flex flex-col gap-3">
            <div>
              <p className="font-medium">Thanks for building with Arsenyx</p>
              <p className="text-muted-foreground text-sm">
                It&apos;s free and ad-free, and costs me about $10 a month to
                run. If it&apos;s useful to you, a small tip keeps it going.
              </p>
            </div>
            <div className="flex text-sm">
              <a
                href={EXTERNAL_LINKS.koFi}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center rounded-md px-3 py-1.5 font-medium transition-colors"
              >
                Support on Ko-fi
              </a>
            </div>
          </div>,
          // Persist until manually dismissed (duration: Infinity) so the ask
          // isn't missed — paired with an explicit close button so dismissal
          // doesn't rely on the user knowing they can swipe a toast away. Still
          // fires at most once per browser (markDonationNudgeShown above).
          { duration: Infinity, closeButton: true },
        )
      }
      if (!newer) {
        void navigate({ to: "/builds/$slug", params: { slug } })
        return
      }
      if (!mounted) return
      if (!isUpdate) {
        // From here on the editor edits the build it just created.
        onCreated(slug)
        await navigate({
          to: ".",
          search: (s) => ({ ...s, build: slug }),
          replace: true,
        })
      }
      setSaveStatus("idle")
    } catch (err) {
      // The draft is untouched (it's only cleared on success), so nothing's lost.
      setSaveStatus("idle")
      const { message, retry, signIn } = saveErrorText(
        err,
        settings.organizationId != null,
      )
      showSaveError(message, {
        // A failed save is important enough to stay until the user acts on it,
        // rather than auto-dismissing after a few seconds.
        duration: Infinity,
        // Retry only where it can work, and through the latest performSave so
        // it saves the build as it is now, not as it was when this failed.
        action: signIn
          ? { label: "Sign in", onClick: goSignIn }
          : retry
            ? {
                label: "Retry",
                onClick: () => void performSaveRef.current(settings),
              }
            : undefined,
      })
    } finally {
      savingRef.current = false
    }
  }
  const performSaveRef = useRef(performSave)
  performSaveRef.current = performSave

  // Back to this editor after signing in; the draft is still in storage.
  const goSignIn = () =>
    navigate({
      to: "/auth/signin",
      search: { redirect: window.location.pathname + window.location.search },
    })

  const handleSaveClick = () => {
    // Guard re-entry: the Save button is disabled while saving, but the
    // Ctrl/Cmd+S hotkey bypasses that, so a double-press could fire two
    // concurrent saves (duplicate POST, double navigate/toast).
    if (saveStatus === "saving") return
    if (!session?.user) {
      void goSignIn()
      return
    }
    if (!isUpdate) {
      openPublishDialog()
      return
    }
    void performSave(publish)
  }

  // Ctrl/Cmd+S saves from anywhere in the editor, including while a text
  // field (name, guide) has focus — hence allowInEditable. preventDefault
  // (the default) stops the browser's own Save dialog.
  useHotkey(HOTKEYS.save, handleSaveClick, { allowInEditable: true })

  return { handleShare, handleSaveClick, performSave, saveStatus }
}

/** The last failed save's message. Each gets its own id: a dismissal takes
 *  effect a frame late, so with one shared id it could hide the next message
 *  when that save fails at once. */
let saveErrorToast: string | number | undefined
function showSaveError(...args: Parameters<typeof toast.error>) {
  saveErrorToast = toast.error(...args)
}
function dismissSaveError() {
  if (saveErrorToast !== undefined) toast.dismiss(saveErrorToast)
}

/** What a failed save tells the player, and whether retrying could help.
 *  The API answers with bare codes ("invalid_name"); never show those. */
function saveErrorText(
  err: unknown,
  hasOrg: boolean,
): { message: string; retry: boolean; signIn?: boolean } {
  const { status, code } = apiErrorInfo(err)
  if (status === null)
    return {
      message: "Couldn't reach Arsenyx. Check your connection and retry.",
      retry: true,
    }
  if (status === 401)
    return {
      message: "You've been signed out. Sign in again; your draft is kept.",
      retry: false,
      signIn: true,
    }
  if (code === "org_admin_only")
    return {
      message:
        "Only the organization's admins can move a build out of it. Ask one of them, or keep it in the org.",
      retry: false,
    }
  if (status === 403)
    return {
      message: hasOrg
        ? "You're no longer a member of that organization. Pick another or publish under your name."
        : "You can't edit this build anymore.",
      retry: false,
    }
  if (status === 404)
    return { message: "This build no longer exists.", retry: false }
  if (code === "invalid_name")
    return {
      message: `Build names must be 1 to ${BUILD_NAME_MAX} characters.`,
      retry: false,
    }
  if (code === "too_many_variants")
    return {
      message: `A build can have at most ${MAX_VARIANTS} variants. Delete one and save again.`,
      retry: false,
    }
  if (status >= 500)
    return { message: "Couldn't save the build. Try again.", retry: true }
  return {
    message: "Couldn't save the build: some of its data wasn't accepted.",
    retry: false,
  }
}
