// @vitest-environment happy-dom
import type { SavedVariant } from "@arsenyx/shared/warframe/build-data"
import type { Mod } from "@arsenyx/shared/warframe/types"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, render, renderHook } from "@testing-library/react"
import { Window } from "happy-dom"
import { Suspense, useEffect, useState } from "react"
import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { DetailItem } from "@/lib/catalog"
import { editorStoreKey, loadEditorDraft } from "@/lib/drafts"
import { arcanesQuery } from "@/lib/queries/arcanes-query"
import { buildKeys } from "@/lib/queries/build-keys"
import { helminthQuery } from "@/lib/queries/helminth-query"
import { incarnonAdapterImagesQuery } from "@/lib/queries/incarnon-query"
import { itemQuery } from "@/lib/queries/item-query"
import { modConflictsQuery } from "@/lib/queries/mod-conflicts-query"
import { modsQuery } from "@/lib/queries/mods-query"

import type { PublishSettings } from "./publish-dialog"
import { useBuildSave } from "./use-build-save"
import { useEditorSession } from "./use-editor-session"
import {
  useEditorStore,
  type EditorShellSearch,
  type EditorStore,
} from "./use-editor-store"

type Navigation = {
  to: string
  params?: { slug: string }
  search?: (s: EditorShellSearch) => EditorShellSearch
}
const navigate = vi.hoisted(() => vi.fn())
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useNavigate: () => navigate,
}))
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}))
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    dismiss: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  }),
}))

const NEW = { item: "excalibur", category: "warframes" } as const
const NEW_KEY = editorStoreKey(undefined, "warframes", "excalibur")
const PUBLISH: PublishSettings = {
  visibility: "PUBLIC",
  organizationId: null,
  hideAuthor: false,
}

const mod = (name: string) =>
  ({ name, uniqueName: `/Mods/${name}`, fusionLimit: 5 }) as Mod
const build = (slug: string, isOwner = true) => ({
  slug,
  name: "Saved",
  isOwner,
  guide: null,
  buildData: { version: 1, slots: {} },
})

let store: EditorStore
let save: ReturnType<typeof useBuildSave>
let setPublish: (s: PublishSettings) => void
const expose = (
  s: EditorStore,
  saving: typeof save,
  set: typeof setPublish,
) => {
  store = s
  save = saving
  setPublish = set
}

function Editor(props: {
  search: EditorShellSearch
  onResetToSaved: () => void
  onCreated: (slug: string) => void
}) {
  const s = useEditorStore(props)
  const publishState = useState(PUBLISH)
  const saving = useBuildSave({
    ...s,
    publish: publishState[0],
    openPublishDialog: () => {},
    onCreated: props.onCreated,
  })
  useEffect(() => expose(s, saving, publishState[1]))
  return null
}

// Mirrors the create route: the search lives in the URL, one session per build.
function Page({ initial }: { initial: EditorShellSearch }) {
  const [search, setSearch] = useState(initial)
  const session = useEditorSession(
    editorStoreKey(search.build, search.category, search.item),
  )
  navigate.mockImplementation((n: Navigation) => {
    if (n.to === "." && n.search) setSearch(n.search)
    return Promise.resolve()
  })
  return (
    <Editor
      key={session.id}
      search={search}
      onResetToSaved={session.restart}
      onCreated={session.keepAs}
    />
  )
}

function openEditor(search: EditorShellSearch, isOwner = true) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  qc.setQueryData(itemQuery("warframes", "excalibur").queryKey, {
    name: "Excalibur",
    uniqueName: "/Excalibur",
  } as unknown as DetailItem)
  qc.setQueryData(buildKeys.detail(""), null)
  qc.setQueryData(buildKeys.detail("theirs"), build("theirs", isOwner))
  qc.setQueryData(buildKeys.detail("mine"), build("mine"))
  // The route's loader has the new build before the editor shows it.
  qc.setQueryData(buildKeys.detail("created"), build("created"))
  qc.setQueryData(modsQuery.queryKey, [])
  qc.setQueryData(arcanesQuery.queryKey, [])
  qc.setQueryData(helminthQuery.queryKey, [])
  qc.setQueryData(incarnonAdapterImagesQuery.queryKey, {})
  qc.setQueryData(modConflictsQuery.queryKey, {})
  return render(
    <QueryClientProvider client={qc}>
      <Suspense fallback={null}>
        <Page initial={search} />
      </Suspense>
    </QueryClientProvider>,
  )
}

type Write = {
  method: string
  url: string
  body: { name: string; buildData: { slots: SavedVariant["slots"] } }
  answer: (r: Response) => void
}
let writes: Write[]

beforeEach(() => {
  const win = new Window()
  vi.stubGlobal("localStorage", win.localStorage)
  vi.stubGlobal("sessionStorage", win.sessionStorage)
  vi.stubGlobal("__DATA_VERSION__", "test")
  writes = []
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    if (!init?.method)
      return Promise.resolve(Response.json(build(url.split("/").at(-1)!)))
    return new Promise<Response>((answer) =>
      writes.push({
        method: init.method!,
        url: new URL(url, "http://x").pathname,
        body: JSON.parse(init.body as string),
        answer,
      }),
    )
  })
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const place = (name: string, slot: "normal-0" | "normal-1") =>
  act(() => store.slots.placeAt(slot, mod(name)))
const startSave = (settings = PUBLISH) =>
  act(async () => void save.performSave(settings))
const answer = (r: Response) =>
  act(async () => {
    writes.at(-1)!.answer(r)
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
const mods = (slots: SavedVariant["slots"] | undefined) =>
  Object.values(slots ?? {}).map((p) => p!.mod.name)
const draftMods = (key: string) => {
  const draft = loadEditorDraft(key)
  return draft && mods(draft.buildData.slots)
}
const toBuildPage = (slug: string) => ({
  to: "/builds/$slug",
  params: { slug },
})
const savedToast = () => vi.mocked(toast.success).mock.calls.at(-1)

describe("saving", () => {
  it("drops the draft and opens the build when nothing changed since", async () => {
    openEditor({ ...NEW, build: "mine" })
    place("Serration", "normal-0")
    await startSave()
    await answer(Response.json({ slug: "mine" }))

    expect(loadEditorDraft("mine")).toBeNull()
    expect(navigate).toHaveBeenLastCalledWith(toBuildPage("mine"))
    expect(savedToast()?.[0]).toBe("Build saved")
    expect(savedToast()?.[1]?.description).toBeUndefined()
  })

  it("edits made while the saved build opens become its draft", async () => {
    const page = openEditor(NEW)
    await startSave()
    await answer(Response.json({ slug: "created" }))
    expect(navigate).toHaveBeenLastCalledWith(toBuildPage("created"))
    place("Serration", "normal-0")
    page.unmount()
    expect(draftMods("created")).toEqual(["Serration"])
    expect(loadEditorDraft(NEW_KEY)).toBeNull()
  })

  it("keeps edits made during an update and saves them next", async () => {
    openEditor({ ...NEW, build: "mine" })
    place("Serration", "normal-0")
    await startSave()
    place("Vitality", "normal-1")
    act(() => store.setBuildName("Renamed"))
    await answer(Response.json({ slug: "mine" }))

    expect(draftMods("mine")).toEqual(["Serration", "Vitality"])
    expect(loadEditorDraft("mine")?.buildName).toBe("Renamed")
    expect(navigate).not.toHaveBeenCalled()
    expect(savedToast()?.[1]?.description).toMatch(/Save again/)

    await startSave()
    expect(writes[1]).toMatchObject({
      method: "PATCH",
      url: expect.stringMatching(/\/builds\/mine$/),
      body: { name: "Renamed" },
    })
    expect(mods(writes[1].body.buildData.slots)).toEqual([
      "Serration",
      "Vitality",
    ])
    await answer(Response.json({ slug: "mine" }))
    expect(loadEditorDraft("mine")).toBeNull()
    expect(navigate).toHaveBeenLastCalledWith(toBuildPage("mine"))
  })

  it.each([
    ["a new build", NEW, NEW_KEY],
    ["a fork of someone's build", { ...NEW, build: "theirs" }, "theirs"],
  ])(
    "after edits during the first save of %s, the next save updates it",
    async (_, search, oldKey) => {
      openEditor(search, false)
      place("Serration", "normal-0")
      await startSave()
      expect(writes[0].method).toBe("POST")
      place("Vitality", "normal-1")
      await answer(Response.json({ slug: "created" }))

      // The draft belongs to the new build now, so a reload can't create twice.
      expect(loadEditorDraft(oldKey)).toBeNull()
      expect(draftMods("created")).toEqual(["Serration", "Vitality"])
      // Same session: what was typed and the undo history are still there.
      expect(mods(store.slots.placed)).toEqual(["Serration", "Vitality"])
      expect(store.history.canUndo).toBe(true)

      place("Flow", "normal-0")
      await startSave()
      expect(writes[1]).toMatchObject({
        method: "PATCH",
        url: expect.stringMatching(/\/builds\/created$/),
      })
      expect(mods(writes[1].body.buildData.slots)).toEqual(["Flow", "Vitality"])
      await answer(Response.json({ slug: "created" }))
      expect(loadEditorDraft("created")).toBeNull()
      expect(loadEditorDraft(oldKey)).toBeNull()
    },
  )

  it("asks for a tip on the first new build, but not over Save again", async () => {
    const page = openEditor(NEW)
    await startSave()
    place("Serration", "normal-0")
    await answer(Response.json({ slug: "created" }))
    expect(savedToast()?.[1]?.description).toMatch(/Save again/)
    expect(toast).not.toHaveBeenCalled()
    page.unmount()

    openEditor(NEW)
    await startSave()
    await answer(Response.json({ slug: "second" }))
    expect(toast).toHaveBeenCalledOnce()
  })

  it("stays when only the build settings changed meanwhile", async () => {
    openEditor({ ...NEW, build: "mine" })
    await startSave()
    act(() => setPublish({ ...PUBLISH, visibility: "PRIVATE" }))
    await answer(Response.json({ slug: "mine" }))
    expect(navigate).not.toHaveBeenCalled()
    expect(save.saveStatus).toBe("idle")
  })

  it("keeps the edits of someone who left while it saved, and leaves them be", async () => {
    const page = openEditor(NEW)
    place("Serration", "normal-0")
    await startSave()
    place("Vitality", "normal-1")
    page.unmount()
    await answer(Response.json({ slug: "created" }))

    expect(draftMods("created")).toEqual(["Serration", "Vitality"])
    expect(loadEditorDraft(NEW_KEY)).toBeNull()
    expect(navigate).not.toHaveBeenCalled()
    expect(savedToast()?.[1]?.description).toMatch(/draft/)
  })

  // The toast library hides a dismissed id a frame later, so dismissing the id
  // of the next message can hide that one too.
  it("never dismisses the error it is about to show", async () => {
    const shown: unknown[] = []
    vi.mocked(toast.error).mockImplementation((_message, options) => {
      const id = options?.id ?? `error-${shown.length}`
      shown.push(id)
      return id
    })
    openEditor({ ...NEW, build: "mine" })
    for (let i = 0; i < 2; i++) {
      await startSave()
      await answer(new Response(null, { status: 500 }))
    }
    expect(shown).toHaveLength(2)
    expect(toast.dismiss).toHaveBeenCalledWith(shown[0])
    expect(toast.dismiss).not.toHaveBeenCalledWith(shown[1])
  })

  it("a failed first save keeps every edit and tries to create again", async () => {
    const page = openEditor(NEW)
    place("Serration", "normal-0")
    await startSave()
    place("Vitality", "normal-1")
    await answer(new Response("{}", { status: 500 }))
    expect(toast.success).not.toHaveBeenCalled()

    await startSave()
    expect(writes[1].method).toBe("POST")
    expect(mods(writes[1].body.buildData.slots)).toEqual([
      "Serration",
      "Vitality",
    ])
    page.unmount()
    expect(draftMods(NEW_KEY)).toEqual(["Serration", "Vitality"])
  })
})

describe("useEditorSession", () => {
  function sessionIds(keys: string[], keepAs?: string) {
    const { result, rerender } = renderHook(useEditorSession, {
      initialProps: keys[0],
    })
    if (keepAs) act(() => result.current.keepAs(keepAs))
    const ids = [result.current.id]
    for (const key of keys.slice(1)) {
      rerender(key)
      ids.push(result.current.id)
    }
    return ids
  }

  it("starts over for every other build", () => {
    expect(sessionIds(["new", "a", "new"])).toEqual([0, 1, 2])
  })

  it("carries on into the build it created, once", () => {
    expect(sessionIds(["new", "a"], "a")).toEqual([0, 0])
    expect(sessionIds(["new", "a", "new"], "a")).toEqual([0, 0, 1])
  })
})
