import type { SavedVariant } from "@arsenyx/shared/warframe/build-data"
import type {
  Arcane,
  BrowseCategory,
  Mod,
} from "@arsenyx/shared/warframe/types"
import { formOf } from "@arsenyx/shared/warframe/variants"
import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { type BuildWideExtras, extrasFromSaved } from "@/lib/build/extras"
import {
  buildSlugsIn,
  buildWideDifferences,
  importableVariants,
  isBlankBuild,
  variantRoom,
} from "@/lib/build/merge-builds"
import { variantDisplayLabel } from "@/lib/build/variants"
import type { DetailItem } from "@/lib/catalog"
import { loadBuildData } from "@/lib/codec/build-codec-adapter"
import { mergeSourceQuery } from "@/lib/queries/build-query"
import { helminthQuery } from "@/lib/queries/helminth-query"

interface Source {
  slug: string
  name: string
  variants: SavedVariant[]
  extras: BuildWideExtras
}

/** Brings variants of other builds of the same item into this one. Mounted
 *  only while open, so it starts empty each time. */
export function MergeBuildsDialog({
  item,
  category,
  currentVariants,
  currentExtras,
  sharesForma,
  allMods,
  allArcanes,
  onAdd,
  onClose,
}: {
  item: DetailItem
  category: BrowseCategory
  currentVariants: SavedVariant[]
  currentExtras: BuildWideExtras
  /** Variants share this build's forma and shards ("linked"). */
  sharesForma: boolean
  allMods: Mod[]
  allArcanes: Arcane[]
  onAdd: (variants: SavedVariant[], extras: BuildWideExtras) => void
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [text, setText] = useState("")
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [sources, setSources] = useState<Source[]>([])
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())

  const key = (s: Source, i: number) => `${s.slug}/${i}`
  const pickedIn = (list: Source[], keys: ReadonlySet<string>) =>
    list.flatMap((s) => s.variants.filter((_, i) => keys.has(key(s, i))))
  const chosen = pickedIn(sources, picked)
  // An empty build is replaced: the first added build sets its settings.
  const blank = isBlankBuild(currentVariants)
  const kept = blank ? [] : currentVariants
  const room = variantRoom([...kept, ...chosen])

  const firstPicked = sources.find((s) =>
    s.variants.some((_, i) => picked.has(key(s, i))),
  )
  const base = blank ? (firstPicked?.extras ?? currentExtras) : currentExtras

  const load = async () => {
    const slugs = buildSlugsIn(text)
    if (slugs.length === 0) {
      setErrors(["No Arsenyx build links found."])
      return
    }
    setLoading(true)
    const helminth = await qc.fetchQuery(helminthQuery).catch(() => [])
    const failed: string[] = []
    const next = [...sources]
    const keys = new Set(picked)
    for (const slug of slugs) {
      if (next.some((s) => s.slug === slug)) continue
      const build = await qc
        .fetchQuery(mergeSourceQuery(slug))
        .catch(() => null)
      if (!build) {
        failed.push(`Couldn't open build ${slug}.`)
        continue
      }
      // Kitgun chambers and Vinquibus are two items with one uniqueName.
      if (
        build.item.uniqueName !== item.uniqueName ||
        build.item.category !== category
      ) {
        failed.push(
          `"${build.name}" is for ${build.item.name}, not ${item.name}.`,
        )
        continue
      }
      const data = loadBuildData(build.buildData, {
        mods: allMods,
        arcanes: allArcanes,
        helminth,
      })
      const source: Source = {
        slug,
        name: build.name,
        variants: importableVariants(data, build.name),
        extras: extrasFromSaved(data, item, category),
      }
      next.push(source)
      source.variants.forEach((v, i) => {
        const free = variantRoom([...kept, ...pickedIn(next, keys)])
        if (free(formOf(v)) > 0) keys.add(key(source, i))
      })
    }
    setSources(next)
    setPicked(keys)
    setErrors(failed)
    setText("")
    setLoading(false)
  }

  const toggle = (k: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (on) next.add(k)
      else next.delete(k)
      return next
    })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add variants from other builds</DialogTitle>
          <DialogDescription>
            {sharesForma && !blank
              ? `They'll use this build's forma${category === "warframes" ? " and Archon Shards" : ""}. Guides aren't copied.`
              : "Guides aren't copied."}
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void load()
          }}
        >
          <Label htmlFor="merge-links">{item.name} build links</Label>
          <Textarea
            id="merge-links"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="https://www.arsenyx.com/builds/…"
            rows={3}
          />
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="self-end"
            disabled={loading || !text.trim()}
          >
            {loading ? "Loading…" : "Load builds"}
          </Button>
        </form>

        {errors.length > 0 && (
          <ul role="alert" className="text-destructive text-sm">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}

        {sources.length > 0 && (
          <div className="flex max-h-[40vh] flex-col gap-4 overflow-y-auto">
            {sources.map((s) => {
              const differences = buildWideDifferences(base, s.extras)
              return (
                <fieldset key={s.slug} className="flex flex-col gap-1.5">
                  <legend className="mb-1.5 text-sm font-medium">
                    {s.name}
                  </legend>
                  {s.variants.map((v, i) => {
                    const k = key(s, i)
                    const on = picked.has(k)
                    const full = !on && room(formOf(v)) <= 0
                    return (
                      <Label key={k} className="font-normal">
                        <Checkbox
                          checked={on}
                          disabled={full}
                          onCheckedChange={(c) => toggle(k, c)}
                        />
                        {variantDisplayLabel(v, i)}
                        {item.forms && item.forms.length > 1 && (
                          <span className="text-muted-foreground">
                            {item.forms[formOf(v)]?.name}
                          </span>
                        )}
                        {full && (
                          <span className="text-muted-foreground">
                            No room left
                          </span>
                        )}
                      </Label>
                    )
                  })}
                  {differences.length > 0 && (
                    <p className="text-warning text-xs">
                      Its stats will change. Different {differences.join(", ")}.
                    </p>
                  )}
                </fieldset>
              )
            })}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={chosen.length === 0}
            onClick={() => {
              onAdd(chosen, base)
              onClose()
            }}
          >
            {chosen.length === 0
              ? "Add variants"
              : `Add ${chosen.length} ${chosen.length === 1 ? "variant" : "variants"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
