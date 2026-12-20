import { SITE_URL } from "@arsenyx/shared/seo/site"
import type { SavedBuildData } from "@arsenyx/shared/warframe/build-data"
import type { OverframeScrapeResponse } from "@arsenyx/shared/warframe/overframe-wire"
import type { BrowseCategory, BrowseItem } from "@arsenyx/shared/warframe/types"
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { ClipboardPaste, Copy, UploadCloud } from "lucide-react"
import { Suspense, useEffect, useMemo, useRef, useState } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import { requireUser } from "@/lib/auth-guards"
import { computeFormaCount } from "@/lib/build/forma-count"
import { getVariants, loadBuildData } from "@/lib/codec/build-codec-adapter"
import { saveImportDraft } from "@/lib/drafts"
import { applyOverframeScrape, matchOverframeItem } from "@/lib/overframe"
import {
  buildBookmarklet,
  buildImportDebug,
  importPastedOverframe,
  isBookmarkletPayload,
  isOverframeOrigin,
  OVERFRAME_READY,
} from "@/lib/overframe/paste"
import { mergeImportIntoBuild, variantOwnsGuide } from "@/lib/overframe/resync"
import { arcanesQuery } from "@/lib/queries/arcanes-query"
import { buildKeys, editedBuildQuery } from "@/lib/queries/build-query"
import { helminthQuery } from "@/lib/queries/helminth-query"
import { itemQuery } from "@/lib/queries/item-query"
import { itemsIndexQuery } from "@/lib/queries/items-index-query"
import { modsQuery } from "@/lib/queries/mods-query"
import { pageSeo } from "@/lib/seo"
import { apiCall } from "@/lib/util/api-client"
import { copyToClipboard } from "@/lib/util/clipboard"
import { cn } from "@/lib/util/utils"

export const Route = createFileRoute("/_app/import")({
  head: () => pageSeo("/import"),
  /** `?paste=1`: arrived from the bookmarklet with the build on the clipboard. */
  validateSearch: (search: Record<string, unknown>): { paste?: true } =>
    search.paste === 1 || search.paste === "1" ? { paste: true } : {},
  // Import feeds the sign-in-only editor/save flow, and the API endpoints are
  // auth-gated — bounce anon users to sign-in instead of letting them hit a 401.
  beforeLoad: () => requireUser(),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(itemsIndexQuery),
      context.queryClient.ensureQueryData(modsQuery),
      context.queryClient.ensureQueryData(arcanesQuery),
      context.queryClient.ensureQueryData(helminthQuery),
    ])
  },
  component: ImportPage,
})

function ImportPage() {
  const { paste: isPasteMode } = Route.useSearch()
  const { data: items } = useSuspenseQuery(itemsIndexQuery)

  const [pasteText, setPasteText] = useState("")
  const pasteRef = useRef<HTMLTextAreaElement>(null)
  const bookmarkRef = useRef<HTMLAnchorElement>(null)

  const rawMutation = useMutation({ mutationFn: importPastedOverframe })
  const result = rawMutation.data

  const submitPaste = (text: string) => {
    if (!text.trim()) return
    rawMutation.mutate(text)
  }

  // Set the bookmarklet href imperatively — React strips `javascript:` hrefs.
  useEffect(() => {
    if (bookmarkRef.current) {
      bookmarkRef.current.href = buildBookmarklet(window.location.origin)
    }
  }, [])

  // Arriving via the bookmarklet: focus the box and best-effort pre-fill it
  // from the clipboard so the user just clicks Import. Fill but don't
  // auto-submit — POSTing whatever is on the clipboard on page load would be a
  // surprising side effect; the explicit click is the confirm. Clipboard read
  // can be blocked without a gesture; manual paste (Ctrl/Cmd+V) still works.
  // The bookmarklet's Overframe tab also posts the build once asked, which
  // wins over the clipboard (that may hold something older).
  useEffect(() => {
    if (!isPasteMode) return
    pasteRef.current?.focus()
    // `done` also stops a clipboard read that resolves after cleanup (Strict
    // Mode's second run) from overwriting the posted build.
    let done = false
    const onMessage = (m: MessageEvent) => {
      if (
        m.source !== window.opener ||
        !isOverframeOrigin(m.origin) ||
        typeof m.data !== "string"
      )
        return
      done = true
      setPasteText(m.data)
    }
    window.addEventListener("message", onMessage)
    // Not a secret: the ready ping carries no data, so any origin may see it.
    ;(window.opener as Window | null)?.postMessage(OVERFRAME_READY, "*")
    void (async () => {
      try {
        const text = await navigator.clipboard.readText()
        if (!done && isBookmarkletPayload(text)) setPasteText(text)
      } catch {
        // No clipboard permission without a gesture.
      }
    })()
    return () => {
      done = true
      window.removeEventListener("message", onMessage)
    }
  }, [isPasteMode])

  const matchedItem = useMemo(
    () => (result ? matchOverframeItem(result, items) : null),
    [result, items],
  )

  return (
    <div className="wrap max-w-3xl flex-1 py-12">
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="flex items-center gap-3 text-4xl font-bold tracking-tight">
            <UploadCloud className="size-9" />
            Import from Overframe
          </h1>
          <p className="text-muted-foreground">
            Bring an overframe.gg build over with its item, mods, arcanes, and
            polarities so you can continue editing here.
          </p>
        </div>

        <section className="bg-card rounded-md border p-4">
          <div className="flex flex-col gap-4 text-sm">
            <p className="text-muted-foreground">
              Overframe sits behind Cloudflare bot protection, so we can&apos;t
              fetch builds server-side. Instead, drag this button to your
              bookmarks bar:
            </p>
            <div>
              {/* The real (javascript:) href is set in an effect. */}
              <a
                ref={bookmarkRef}
                href={`${SITE_URL}/import`}
                onClick={(e) => e.preventDefault()}
                className="border-primary/40 bg-primary/10 text-primary inline-flex cursor-grab items-center gap-2 rounded-md border px-3 py-1.5 font-medium"
                title="Drag me to your bookmarks bar"
              >
                <UploadCloud className="size-4" /> Import to Arsenyx
              </a>
            </div>
            <ol className="text-muted-foreground list-decimal space-y-1 pl-5">
              <li>Open the Overframe build page you want to import.</li>
              <li>
                Click the bookmarklet. It copies the build and reopens this
                page.
              </li>
              <li>
                Paste below (Ctrl/Cmd+V) if it isn&apos;t filled in
                automatically, then Import.
              </li>
            </ol>
            <Textarea
              ref={pasteRef}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Paste copied Overframe build data here…"
              rows={4}
              disabled={rawMutation.isPending}
              className="font-mono text-xs"
            />
            <div>
              <Button
                type="button"
                onClick={() => submitPaste(pasteText)}
                disabled={rawMutation.isPending || !pasteText.trim()}
              >
                <ClipboardPaste className="size-4" />
                {rawMutation.isPending ? "Importing…" : "Import pasted data"}
              </Button>
            </div>
          </div>
        </section>

        {rawMutation.isError && (
          <WarningBox
            fatal
            title="Import failed"
            items={[
              {
                tag: "error",
                text: rawMutation.error.message || "Import failed",
              },
            ]}
          />
        )}

        {result && (
          <div className="flex flex-col gap-4">
            {result.warnings.length > 0 && (
              <WarningBox
                fatal={false}
                title="Scrape warnings"
                items={result.warnings.map((w) => ({
                  tag: w.type,
                  text: w.message,
                }))}
              />
            )}

            {!matchedItem && (
              <WarningBox
                fatal
                title="Could not match item"
                items={[
                  {
                    tag: "item_not_found",
                    text: result.itemName
                      ? `Couldn't match "${result.itemName}" to a known item`
                      : "No item name found in Overframe data",
                  },
                ]}
              />
            )}

            {matchedItem && (
              <Suspense fallback={null}>
                <ImportResult result={result} matchedItem={matchedItem} />
              </Suspense>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** The applied import for a matched item; suspends on the item's detail. */
function ImportResult({
  result,
  matchedItem,
}: {
  result: OverframeScrapeResponse
  matchedItem: { item: BrowseItem; category: BrowseCategory }
}) {
  const navigate = useNavigate()
  const { data: mods } = useSuspenseQuery(modsQuery)
  const { data: arcanes } = useSuspenseQuery(arcanesQuery)
  const { data: helminthAbilities } = useSuspenseQuery(helminthQuery)
  const { data: detailItem } = useSuspenseQuery(
    itemQuery(matchedItem.category, matchedItem.item.slug),
  )

  const applied = useMemo(
    () =>
      applyOverframeScrape({
        scrape: result,
        item: matchedItem.item,
        category: matchedItem.category,
        detailItem,
        mods,
        arcanes,
        helminthAbilities,
      }),
    [result, matchedItem, detailItem, mods, arcanes, helminthAbilities],
  )

  const queryClient = useQueryClient()
  const overframeId = result.source.buildId

  // Re-sync, step 1: the target build's saved data, to pick a variant from.
  const loadSaved = async (slug: string) => {
    const build = await queryClient.fetchQuery({
      ...editedBuildQuery(slug),
      staleTime: 0,
    })
    if (!build) throw new Error("Build not found")
    return loadBuildData(build.buildData, {
      mods,
      arcanes,
      helminth: helminthAbilities,
    })
  }

  // Step 2: link this Overframe build to the variant, merge the import into
  // it, and open the editor on it to review before saving.
  const onUpdateBuild = async (
    target: ResyncTarget,
    saved: SavedBuildData,
    index: number,
    replaceGuide: boolean,
  ) => {
    const variantId = getVariants(saved)[index].id
    if (target.linkedVariantId !== variantId) {
      await apiCall(`/imports/overframe/${overframeId}/link`, {
        method: "PUT",
        json: { slug: target.slug, variantId },
        codes: { default: "Couldn't link the build" },
      })
    }
    const guide = replaceGuide ? applied.guideDescription : undefined
    const onVariant = variantOwnsGuide(saved, index)
    const id = saveImportDraft({
      data: mergeImportIntoBuild(
        saved,
        applied.data,
        index,
        onVariant ? guide : undefined,
      ),
      ...(guide && !onVariant && { guideDescription: guide }),
    })
    void navigate({
      to: "/create",
      search: {
        item: matchedItem.item.slug,
        category: matchedItem.category,
        build: target.slug,
        draft: id,
        ...(index > 0 && { v: index }),
      },
    })
  }

  const onOpenInEditor = () => {
    const id = saveImportDraft({
      data: applied.data,
      buildName: applied.buildName,
      guideDescription: applied.guideDescription,
    })
    void navigate({
      to: "/create",
      search: {
        item: matchedItem.item.slug,
        category: matchedItem.category,
        draft: id,
      },
    })
  }

  return (
    <>
      {applied.warnings.length > 0 && (
        <WarningBox
          fatal={false}
          title="Apply warnings"
          items={applied.warnings.map((w) => ({
            tag: w.type,
            text: w.message,
          }))}
        />
      )}
      <div className="bg-card rounded-md border p-4">
        <h2 className="mb-3 text-lg font-semibold">
          {applied.buildName ?? matchedItem.item.name}
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Item</dt>
          <dd>
            {matchedItem.item.name}{" "}
            <span className="text-muted-foreground">
              ({matchedItem.category})
            </span>
          </dd>
          <dt className="text-muted-foreground">Forma</dt>
          <dd>
            {computeFormaCount(
              detailItem,
              matchedItem.category,
              applied.data.formaPolarities ?? {},
              applied.data.formIndex ?? 0,
            )}
            {result.formaCount != null && ` (OF reports ${result.formaCount})`}
          </dd>
          <dt className="text-muted-foreground">Mods placed</dt>
          <dd>
            {Object.keys(applied.data.slots ?? {}).length} /{" "}
            {result.slots.filter((s) => s.overframeId).length}
          </dd>
          <dt className="text-muted-foreground">Arcanes</dt>
          <dd>{(applied.data.arcanes ?? []).filter(Boolean).length}</dd>
          {applied.data.helminth && (
            <>
              <dt className="text-muted-foreground">Helminth</dt>
              <dd>{Object.values(applied.data.helminth)[0]?.name ?? "—"}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Guide</dt>
          <dd>
            {applied.guideDescription
              ? `Imported (${applied.guideDescription.length.toLocaleString()} chars)`
              : "—"}
          </dd>
        </dl>
        <div className="mt-4 flex items-center justify-between">
          <CopyDebugButton
            payload={buildImportDebug(result, applied, matchedItem, detailItem)}
          />
          <Button onClick={onOpenInEditor}>Open in editor</Button>
        </div>
      </div>
      {overframeId && (
        <ResyncTargets
          overframeId={overframeId}
          itemUniqueName={matchedItem.item.uniqueName}
          hasGuide={!!applied.guideDescription}
          loadSaved={loadSaved}
          onUpdate={onUpdateBuild}
        />
      )}
      <details className="bg-card rounded-md border p-4 text-sm">
        <summary className="cursor-pointer font-medium">
          Raw Overframe slots (debug)
        </summary>
        <table className="mt-3 w-full text-xs">
          <thead className="text-muted-foreground">
            <tr>
              <th className="text-left">slot_id</th>
              <th className="text-left">name</th>
              <th className="text-left">ofId</th>
              <th className="text-left">rank</th>
              <th className="text-left">pol</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {[...result.slots]
              .sort((a, b) => a.slot_id - b.slot_id)
              .map((s, i) => (
                <tr key={i}>
                  <td>{s.slot_id}</td>
                  <td>{s.overframeName ?? "—"}</td>
                  <td>{s.overframeId ?? "—"}</td>
                  <td>{s.rank}</td>
                  <td>{s.polarity ?? `code:${s.polarityCode}`}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </>
  )
}

type ResyncTarget = {
  slug: string
  name: string
  linkedVariantId: string | null
}

/** The caller's builds of this item that the import can update, linked first.
 *  A build with several variants asks which one to update. */
function ResyncTargets({
  overframeId,
  itemUniqueName,
  hasGuide,
  loadSaved,
  onUpdate,
}: {
  overframeId: string
  itemUniqueName: string
  hasGuide: boolean
  loadSaved: (slug: string) => Promise<SavedBuildData>
  onUpdate: (
    target: ResyncTarget,
    saved: SavedBuildData,
    index: number,
    replaceGuide: boolean,
  ) => Promise<void>
}) {
  const [replaceGuide, setReplaceGuide] = useState(false)
  const { data } = useQuery({
    queryKey: buildKeys.overframeTargets(overframeId, itemUniqueName),
    queryFn: () =>
      apiCall<{ builds: ResyncTarget[] }>(
        `/imports/overframe/${overframeId}/targets?item=${encodeURIComponent(itemUniqueName)}`,
      ),
  })
  const [picking, setPicking] = useState<{
    slug: string
    saved: SavedBuildData
  } | null>(null)
  const update = useMutation({
    mutationFn: async ({
      target,
      index,
    }: {
      target: ResyncTarget
      index?: number
    }) => {
      if (index !== undefined && picking?.slug === target.slug)
        return onUpdate(target, picking.saved, index, replaceGuide)
      const saved = await loadSaved(target.slug)
      if (getVariants(saved).length === 1)
        return onUpdate(target, saved, 0, replaceGuide)
      setPicking({ slug: target.slug, saved })
    },
  })
  if (!data?.builds.length) return null
  const builds = [...data.builds].sort(
    (a, b) => Number(!!b.linkedVariantId) - Number(!!a.linkedVariantId),
  )

  return (
    <section className="bg-card rounded-md border p-4 text-sm">
      <h2 className="text-lg font-semibold">Update an existing build</h2>
      <p className="text-muted-foreground mt-1 mb-3">
        Replaces one variant&apos;s mods, arcanes, forma and Helminth. The name,
        shards and other variants stay. You review it in the editor before
        saving.
      </p>
      {hasGuide && (
        <label className="mb-3 flex cursor-pointer items-center gap-2">
          <Checkbox
            checked={replaceGuide}
            onCheckedChange={(v) => setReplaceGuide(v === true)}
          />
          Replace the guide too
        </label>
      )}
      <ul className="flex flex-col gap-2">
        {builds.map((b) => (
          <li key={b.slug} className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="truncate">{b.name}</span>
              {b.linkedVariantId && <Badge variant="secondary">Linked</Badge>}
              <Button
                size="sm"
                variant={b.linkedVariantId ? "default" : "outline"}
                className="ml-auto"
                disabled={update.isPending || picking?.slug === b.slug}
                onClick={() => update.mutate({ target: b })}
              >
                Update
              </Button>
            </div>
            {picking?.slug === b.slug && (
              <div className="flex flex-wrap items-center gap-2 pl-4">
                <span className="text-muted-foreground">Which variant?</span>
                {getVariants(picking.saved).map((v, i) => (
                  <Button
                    key={v.id}
                    size="sm"
                    variant={v.id === b.linkedVariantId ? "default" : "outline"}
                    disabled={update.isPending}
                    onClick={() => update.mutate({ target: b, index: i })}
                  >
                    {v.label}
                  </Button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      {update.isError && (
        <p className="text-destructive mt-2">{update.error.message}</p>
      )}
    </section>
  )
}

function CopyDebugButton({ payload }: { payload: unknown }) {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() =>
        void copyToClipboard(
          JSON.stringify(payload, null, 2),
          "Debug JSON copied",
        )
      }
    >
      <Copy data-icon="inline-start" /> Copy debug JSON
    </Button>
  )
}

function WarningBox({
  fatal,
  title,
  items,
}: {
  fatal: boolean
  title: string
  items: { tag: string; text: string }[]
}) {
  return (
    <Alert
      variant={fatal ? "destructive" : "default"}
      className={cn(
        "p-4",
        fatal
          ? "border-destructive/50 bg-destructive/10"
          : "border-warning/50 bg-warning/10 text-warning",
      )}
    >
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className={cn(!fatal && "text-warning")}>
        <ul className="flex flex-col gap-1">
          {items.map((it, i) => (
            <li key={i}>
              <span className="font-mono text-xs opacity-70">{it.tag}</span> —{" "}
              {it.text}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}
