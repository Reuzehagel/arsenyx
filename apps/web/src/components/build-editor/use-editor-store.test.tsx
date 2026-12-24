// @vitest-environment happy-dom
import type {
  SavedBuildData,
  SavedVariant,
} from "@arsenyx/shared/warframe/build-data"
import type { Mod } from "@arsenyx/shared/warframe/types"
import { getVariants } from "@arsenyx/shared/warframe/variants"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, render, waitFor } from "@testing-library/react"
import { Window } from "happy-dom"
import { Suspense, useEffect, useReducer } from "react"
import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { DetailItem } from "@/lib/catalog"
import {
  clearEditorDraft,
  editorStoreKey,
  loadEditorDraft,
  loadImportDraft,
  replacedDraftKey,
  saveEditorDraft,
  saveImportDraft,
} from "@/lib/drafts"
import { resolveGuide } from "@/lib/guide"
import { arcanesQuery } from "@/lib/queries/arcanes-query"
import { buildKeys } from "@/lib/queries/build-keys"
import { helminthQuery } from "@/lib/queries/helminth-query"
import { incarnonAdapterImagesQuery } from "@/lib/queries/incarnon-query"
import { itemQuery } from "@/lib/queries/item-query"
import { modConflictsQuery } from "@/lib/queries/mod-conflicts-query"
import { modsQuery } from "@/lib/queries/mods-query"

import {
  useEditorStore,
  type EditorShellSearch,
  type EditorStore,
} from "./use-editor-store"

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }),
}))

const SEARCH = { item: "excalibur", category: "warframes" } as const
const STORE_KEY = editorStoreKey(undefined, "warframes", "excalibur")

const mod = (name: string) =>
  ({ name, uniqueName: `/Mods/${name}`, fusionLimit: 5 }) as Mod

function seededClient() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  qc.setQueryData(itemQuery("warframes", "excalibur").queryKey, {
    name: "Excalibur",
    uniqueName: "/Lotus/Powersuits/Excalibur/Excalibur",
  } as DetailItem)
  qc.setQueryData(buildKeys.detail(""), null)
  qc.setQueryData(modsQuery.queryKey, [])
  qc.setQueryData(arcanesQuery.queryKey, [])
  qc.setQueryData(helminthQuery.queryKey, [])
  qc.setQueryData(incarnonAdapterImagesQuery.queryKey, {})
  qc.setQueryData(modConflictsQuery.queryKey, {})
  return qc
}

// The latest store the editor committed.
let store: EditorStore
const publish = (s: EditorStore) => {
  store = s
}

type SessionProps = { search: EditorShellSearch; onAdopted?: () => void }

function Probe({ onReset, ...props }: SessionProps & { onReset: () => void }) {
  const s = useEditorStore({ ...props, onResetToSaved: onReset })
  useEffect(() => publish(s))
  return null
}

// Mirrors the create route: one session per key, reset re-keys it.
function Session(props: SessionProps) {
  const [resets, reseed] = useReducer((n: number) => n + 1, 0)
  return <Probe key={resets} onReset={reseed} {...props} />
}

/** Open the editor on a new Excalibur build, like visiting /create. */
function openEditor(props: Partial<SessionProps> = {}) {
  return render(
    <QueryClientProvider client={seededClient()}>
      <Suspense fallback={null}>
        <Session search={SEARCH} {...props} />
      </Suspense>
    </QueryClientProvider>,
  )
}

const modIn = (slots: SavedVariant["slots"] | undefined) =>
  slots?.["normal-0"]?.mod.name

/** Wait out the autosave debounce until the stored draft satisfies `check`. */
const draftSettles = (check: (data: SavedBuildData) => boolean) =>
  waitFor(
    () => {
      const data = loadEditorDraft(STORE_KEY)?.buildData
      expect(data && check(data)).toBe(true)
    },
    { timeout: 3000 },
  )

// Node 25 ships its own `localStorage` global (undefined without a flag) that
// shadows happy-dom's, so hand the editor a real one.
beforeEach(() => {
  const win = new Window()
  vi.stubGlobal("localStorage", win.localStorage)
  vi.stubGlobal("sessionStorage", win.sessionStorage)
  vi.mocked(toast).mockClear()
  vi.mocked(toast.error).mockClear()
})

// An editor left mounted can still render after the test environment is gone.
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("adding variants from other builds", () => {
  const incoming = (label: string, name: string): SavedVariant => ({
    id: "v0",
    label,
    slots: { "normal-0": { mod: mod(name), rank: 0 } },
    arcanes: [],
    shards: [],
    formaPolarities: { "normal-0": "naramon" },
  })
  const extras = {
    hasReactor: false,
    zawComponents: undefined,
    kitgunComponents: undefined,
    lichBonusElement: null,
  }

  it("replaces an empty build, settings and forma included", () => {
    openEditor()
    act(() =>
      store.variantActions.addVariants(
        [incoming("A", "Serration"), incoming("B", "Hornet Strike")],
        extras,
      ),
    )
    expect(store.variants.map((v) => v.label)).toEqual(["A", "B"])
    expect(new Set(store.variants.map((v) => v.id)).size).toBe(2)
    expect(modIn(store.slots.placed)).toBe("Serration")
    expect(store.slots.formaPolarities).toEqual({ "normal-0": "naramon" })
    expect(store.extras.hasReactor).toBe(false)
  })

  it("arrivals in an empty build keep their own forma and shards", () => {
    const shard = (stat: string) => [
      { color: "azure" as const, stat, tauforged: false },
    ]
    const a = { ...incoming("A", "Serration"), shards: shard("Health") }
    const b = {
      ...incoming("B", "Hornet Strike"),
      shards: shard("Armor"),
      formaPolarities: { "normal-1": "madurai" as const },
    }
    openEditor()
    act(() => store.variantActions.addVariants([a, b], extras))
    expect(store.variantMode).toBe("independent")
    const saved = store.capture.captureBuildData().variants
    expect(saved?.map((v) => v.formaPolarities)).toEqual([
      a.formaPolarities,
      b.formaPolarities,
    ])
    expect(saved?.map((v) => v.shards?.[0]?.stat)).toEqual(["Health", "Armor"])
  })

  it("arrivals with the same forma and shards stay shared", () => {
    openEditor()
    act(() =>
      store.variantActions.addVariants(
        [incoming("A", "Serration"), incoming("B", "Hornet Strike")],
        extras,
      ),
    )
    expect(store.variantMode).toBe("linked")
  })

  it("keeps a started build's settings and forma, up to the variant limit", () => {
    openEditor()
    act(() => {
      store.slots.placeAt("normal-0", mod("Vitality"))
      store.slots.setForma("normal-0", "madurai")
    })
    act(() =>
      store.variantActions.addVariants(
        Array.from({ length: 6 }, () => incoming("A", "Serration")),
        extras,
      ),
    )
    expect(store.variants.map((v) => v.label)).toEqual([
      "Main",
      "A",
      "A 2",
      "A 3",
      "A 4",
    ])
    expect(modIn(store.variants[0].slots)).toBe("Vitality")
    expect(store.variants.map((v) => v.formaPolarities)).toEqual(
      store.variants.map(() => ({ "normal-0": "madurai" })),
    )
    expect(store.extras.hasReactor).toBe(true)
  })
})

describe("build editor session", () => {
  it("keeps each variant's edits across switches", () => {
    openEditor()
    act(() => store.slots.placeAt("normal-0", mod("Serration")))
    act(() => store.variantActions.addVariant())

    expect(store.variants).toHaveLength(2)
    expect(store.clampedActiveIndex).toBe(1)
    expect(store.slots.placed).toEqual({})

    act(() => store.slots.placeAt("normal-0", mod("Hornet Strike")))
    act(() => store.variantActions.switchVariant(0))
    expect(modIn(store.slots.placed)).toBe("Serration")

    act(() => store.variantActions.switchVariant(1))
    expect(modIn(store.slots.placed)).toBe("Hornet Strike")
  })

  it("autosaves a draft when a variant is added with no other edit", async () => {
    openEditor()
    act(() => store.variantActions.addVariant())
    await draftSettles((data) => data.variants?.length === 2)
  })

  it("restores the draft, every variant included, when reopened", async () => {
    const editor = openEditor()
    act(() => store.slots.placeAt("normal-0", mod("Serration")))
    act(() => store.variantActions.addVariant())
    act(() => store.slots.placeAt("normal-0", mod("Hornet Strike")))
    await draftSettles(
      (data) => modIn(data.variants?.[1]?.slots) === "Hornet Strike",
    )
    editor.unmount()

    openEditor()
    expect(store.hasDraft).toBe(true)
    expect(store.variants).toHaveLength(2)
    expect(modIn(store.slots.placed)).toBe("Serration")
    expect(modIn(store.variants[1].slots)).toBe("Hornet Strike")
  })

  it("keeps an edit made just before leaving the editor", () => {
    const editor = openEditor()
    act(() => store.slots.placeAt("normal-0", mod("Serration")))
    // Unmount inside the 600ms autosave window.
    editor.unmount()
    expect(modIn(loadEditorDraft(STORE_KEY)?.buildData.slots)).toBe("Serration")
  })

  it("doesn't bring back a draft cleared before leaving (a save)", () => {
    const editor = openEditor()
    act(() => store.slots.placeAt("normal-0", mod("Serration")))
    store.beginSave()(STORE_KEY)
    editor.unmount()
    expect(loadEditorDraft(STORE_KEY)).toBeNull()
  })

  it("reset to saved drops the draft and starts the session over", async () => {
    const variant = (id: string, name: string): SavedVariant => ({
      id,
      label: id,
      slots: { "normal-0": { mod: mod(name), rank: 5 } },
      arcanes: [],
      shards: [],
    })
    saveEditorDraft(STORE_KEY, {
      buildData: {
        version: 1,
        slots: {},
        variants: [variant("A", "Serration"), variant("B", "Hornet Strike")],
      } as SavedBuildData,
      buildName: "My draft",
      guideSummary: "",
      guideDescription: "",
    })
    openEditor()
    expect(store.buildName).toBe("My draft")
    expect(store.variants).toHaveLength(2)

    act(() => store.resetToSaved())

    expect(loadEditorDraft(STORE_KEY)).toBeNull()
    expect(store.hasDraft).toBe(false)
    expect(store.buildName).toBe("Excalibur")
    expect(store.variants).toHaveLength(1)
    expect(store.slots.placed).toEqual({})
  })

  it("autosaves a draft when only an extra or the variant mode changes", async () => {
    openEditor()
    act(() => store.setExtras({ ...store.extras, hasReactor: false }))
    await draftSettles((data) => data.hasReactor === false)
    act(() => store.applyVariantMode("independent"))
    await draftSettles((data) => data.variantMode === "independent")
  })

  it("undo after a variant switch stays inside the new variant", () => {
    openEditor()
    act(() => store.slots.placeAt("normal-0", mod("Serration")))
    expect(store.history.canUndo).toBe(true)

    act(() => store.variantActions.addVariant())
    expect(store.history.canUndo).toBe(false)
    act(() => store.history.undo())
    expect(store.slots.placed).toEqual({})

    act(() => store.variantActions.switchVariant(0))
    expect(modIn(store.slots.placed)).toBe("Serration")
  })

  it("carries build-wide extras over a switch and keeps per-variant ones", () => {
    openEditor()
    act(() =>
      store.setExtras({
        ...store.extras,
        hasReactor: false,
        deploymentContext: "archwing",
      }),
    )
    act(() => store.variantActions.addVariant())
    expect(store.extras.hasReactor).toBe(false)
    expect(store.extras.deploymentContext).not.toBe("archwing")

    act(() => store.variantActions.switchVariant(0))
    expect(store.extras.deploymentContext).toBe("archwing")
  })

  it("resets the slot and arcane selection on a switch", () => {
    openEditor()
    act(() => store.slots.select("normal-3"))
    act(() => store.arcanes.select(1))
    act(() => store.variantActions.addVariant())
    expect(store.slots.selected).toBe("normal-0")
    expect(store.arcanes.selected).toBeNull()
  })

  it("adopts an import as the draft and offers back the draft it replaced", () => {
    saveEditorDraft(STORE_KEY, {
      buildData: { version: 1, slots: {} } as SavedBuildData,
      buildName: "My draft",
      guideSummary: "",
      guideDescription: "",
    })
    const id = saveImportDraft({
      data: {
        version: 1,
        slots: { "normal-0": { mod: mod("Serration"), rank: 5 } },
      } as SavedBuildData,
      buildName: "Imported",
    })
    const onAdopted = vi.fn()
    openEditor({ search: { ...SEARCH, draft: id }, onAdopted })

    expect(store.buildName).toBe("Imported")
    expect(store.hasDraft).toBe(true)
    expect(onAdopted).toHaveBeenCalled()
    // A refresh (URL now without `draft`) restores the import from here.
    expect(loadEditorDraft(STORE_KEY)?.buildName).toBe("Imported")
    expect(loadImportDraft(id)).toBeNull()

    const [, opts] = vi.mocked(toast).mock.calls.at(-1)!
    const action = opts?.action as unknown as { onClick: () => void }
    act(() => action.onClick())
    expect(store.buildName).toBe("My draft")
    expect(loadEditorDraft(STORE_KEY)?.buildName).toBe("My draft")
  })

  it("keeps the replaced draft when the toast is missed and offers it on the next open", () => {
    saveEditorDraft(STORE_KEY, {
      buildData: { version: 1, slots: {} } as SavedBuildData,
      buildName: "My draft",
      guideSummary: "",
      guideDescription: "",
    })
    const id = saveImportDraft({
      data: { version: 1, slots: {} } as SavedBuildData,
      buildName: "Imported",
    })
    openEditor({ search: { ...SEARCH, draft: id } }).unmount()
    vi.mocked(toast).mockClear()

    // Toast ignored; the user comes back to this item later.
    openEditor()
    expect(store.buildName).toBe("Imported")
    const call = vi
      .mocked(toast)
      .mock.calls.find(([title]) => title === "Replaced your unsaved draft")
    const action = call?.[1]?.action as unknown as { onClick: () => void }
    act(() => action.onClick())
    expect(store.buildName).toBe("My draft")
    expect(loadEditorDraft(replacedDraftKey(STORE_KEY))).toBeNull()
  })
})

describe("separate guides per variant, switched off again", () => {
  const guide = () => store.guide.editorProps
  /** What each variant's page shows after a save. */
  const published = () => {
    const buildData = store.capture.captureBuildData()
    const build = {
      buildData,
      guide: {
        summary: null,
        description: store.guide.buildDescription,
        updatedAt: "",
      },
    }
    const variants = getVariants(buildData)
    return variants.map((v) => resolveGuide(build, variants, v).description)
  }
  const splitAndRejoin = () => {
    openEditor()
    act(() => store.variantActions.addVariant())
    act(() => guide().onDescriptionChange("Build guide"))
    act(() => guide().onPerVariantChange(true))
    act(() => guide().onDescriptionChange("Main only"))
    act(() => guide().onPerVariantChange(false))
  }

  it("publishes the build's guide on every variant", () => {
    splitAndRejoin()
    expect(guide().description).toBe("Build guide")
    expect(published()).toEqual(["Build guide", "Build guide"])
  })

  it("keeps the variant's text through a save or a reload, and brings it back", () => {
    splitAndRejoin()
    cleanup()
    expect(
      loadEditorDraft(STORE_KEY)?.buildData.variants?.[0].guideDescription,
    ).toBe("Main only")

    openEditor()
    expect(guide().activeVariantId).toBeNull()
    expect(guide().description).toBe("Build guide")
    act(() => guide().onPerVariantChange(true))
    expect(guide().description).toBe("Main only")
    expect(published()).toEqual(["Main only", ""])
  })
})

describe("a share link that doesn't decode", () => {
  const openBroken = () => {
    const onAdopted = vi.fn()
    openEditor({ search: { ...SEARCH, share: "JTdCJTIyd" }, onAdopted })
    return onAdopted
  }

  it("says so, and drops it from the URL", () => {
    const onAdopted = openBroken()
    expect(toast.error).toHaveBeenCalledWith(
      "Couldn't open the shared build",
      expect.objectContaining({
        description: expect.stringMatching(/incomplete or damaged/),
      }),
    )
    expect(onAdopted).toHaveBeenCalled()
    expect(loadEditorDraft(STORE_KEY)).toBeNull()
  })

  it("leaves the item's draft alone", () => {
    saveEditorDraft(STORE_KEY, {
      buildData: { version: 1, slots: {} },
      buildName: "My draft",
      guideSummary: "",
      guideDescription: "",
    })
    openBroken()
    expect(toast.error).toHaveBeenCalled()
    expect(store.buildName).toBe("My draft")
  })

  it("a good link says nothing", () => {
    openEditor()
    expect(toast.error).not.toHaveBeenCalled()
  })
})

describe("undo and redo", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  })
  afterEach(() => vi.useRealTimers())

  const place = (name: string) =>
    act(() => store.slots.placeAt("normal-0", mod(name)))
  const settle = () =>
    act(() => {
      vi.advanceTimersByTime(500)
    })
  const shown = () => modIn(store.slots.placed)

  it("takes back an edit still inside the debounce, not the step before it", () => {
    openEditor()
    place("Serration")
    settle()
    place("Vitality")
    act(() => store.history.undo())
    expect(shown()).toBe("Serration")
    act(() => store.history.redo())
    expect(shown()).toBe("Vitality")
  })

  it("groups a burst of edits into one step", () => {
    openEditor()
    place("Serration")
    place("Vitality")
    settle()
    act(() => store.history.undo())
    expect(shown()).toBeUndefined()
    expect(store.history.canUndo).toBe(false)
  })

  it("a new edit drops what could be redone", () => {
    openEditor()
    place("Serration")
    settle()
    act(() => store.history.undo())
    expect(store.history.canRedo).toBe(true)
    place("Vitality")
    act(() => store.history.redo())
    expect(shown()).toBe("Vitality")
  })

  it("covers forma, arcanes and extras", () => {
    openEditor()
    act(() => {
      store.slots.setForma("normal-0", "madurai")
      store.setExtras((e) => ({ ...e, hasReactor: false }))
    })
    act(() => store.history.undo())
    expect(store.slots.formaPolarities).toEqual({})
    expect(store.extras.hasReactor).toBe(true)
  })
})

// Random sessions against a model of what the stored draft should hold, to
// cover interleavings the examples above don't (an edit, a save and a leave
// landing inside one 600ms autosave window). Seeded: a failure names its seed
// and the steps that led there.
describe("draft lifecycle model", () => {
  const AUTOSAVE_MS = 600
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] })
  })
  afterEach(() => vi.useRealTimers())

  function rng(seed: number) {
    let s = seed >>> 0
    return () => {
      s = (s + 0x6d2b79f5) >>> 0
      let t = Math.imul(s ^ (s >>> 15), s | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
    }
  }

  it("a save inside the autosave window isn't undone by the pending write", () => {
    const editor = openEditor()
    act(() => store.slots.placeAt("normal-0", mod("Serration")))
    act(() => {
      vi.advanceTimersByTime(100)
    })
    store.beginSave()(STORE_KEY) // what a successful save does before navigating
    act(() => {
      vi.advanceTimersByTime(AUTOSAVE_MS)
    })
    expect(loadEditorDraft(STORE_KEY)).toBeNull()
    editor.unmount()
  })

  type Step = "edit" | "wait" | "save" | "reopen"
  const STEPS: Step[] = ["edit", "edit", "wait", "save", "reopen"]

  for (let seed = 1; seed <= 40; seed++) {
    it(`seed ${seed}`, () => {
      const rand = rng(seed)
      const log: string[] = []
      // The spec: what the editor shows, what the stored draft holds, and when
      // the write waiting on the debounce was scheduled.
      let shown: string | null = null
      let stored: string | null = null
      let pendingSince: number | null = null
      let edits = 0
      const writePending = () => {
        if (pendingSince !== null) stored = shown
        pendingSince = null
      }
      const tick = (ms: number) =>
        act(() => {
          vi.advanceTimersByTime(ms)
        })

      let editor = openEditor()
      for (let i = 0; i < 14; i++) {
        if (pendingSince !== null && Date.now() >= pendingSince + AUTOSAVE_MS)
          writePending()
        const step = STEPS[Math.floor(rand() * STEPS.length)]
        if (step === "edit") {
          shown = `M${++edits}`
          act(() => store.slots.placeAt("normal-0", mod(shown!)))
          pendingSince = Date.now()
          log.push(`edit ${shown}`)
        } else if (step === "wait") {
          const ms = [100, 300, 700, 1500][Math.floor(rand() * 4)]
          tick(ms)
          if (pendingSince !== null && Date.now() >= pendingSince + AUTOSAVE_MS)
            writePending()
          log.push(`wait ${ms}`)
        } else if (step === "save") {
          store.beginSave()(STORE_KEY)
          pendingSince = null
          stored = null
          log.push("save")
        } else {
          editor.unmount()
          writePending()
          editor = openEditor()
          shown = stored
          log.push("reopen")
          expect(modIn(store.slots.placed) ?? null, log.join(" → ")).toBe(shown)
        }
        const actual =
          modIn(loadEditorDraft(STORE_KEY)?.buildData.slots) ?? null
        expect(actual, log.join(" → ")).toBe(stored)
      }
      editor.unmount()
      clearEditorDraft(STORE_KEY)
    })
  }
})
