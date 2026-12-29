// @vitest-environment happy-dom
import type {
  BuildDetailResponse,
  PartnerBuild,
} from "@arsenyx/shared/api/build-dto"
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query"
import { act, cleanup, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { buildQuery } from "@/lib/queries/build-query"
import { partnerBuildsQuery } from "@/lib/queries/partner-builds-query"

import type { PublishSettings } from "./publish-dialog"
import { useBuildSave } from "./use-build-save"

// Which build the page opens on after an update, and whether it waits for the
// refetch. The fields themselves are compared with the API in
// apps/api/src/routes/builds-save.test.ts.

const navigate = vi.hoisted(() => vi.fn())
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useNavigate: () => navigate,
}))
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}))

const partner = (slug: string) => ({ slug }) as PartnerBuild
const STORED = {
  slug: "mine",
  name: "Old",
  isOwner: true,
  organization: null,
  guide: null,
  item: { name: "Excalibur" },
  partners: [partner("kept"), partner("unlinked")],
} as unknown as BuildDetailResponse
const PUBLISH: PublishSettings = {
  visibility: "PUBLIC",
  organizationId: null,
  hideAuthor: false,
}

let qc: QueryClient
/** Answers the refetch of the build. */
let refetched: (r: Response) => void

beforeEach(() => {
  vi.stubGlobal("__DATA_VERSION__", "test")
  navigate.mockReset()
  qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  qc.setQueryData(buildQuery("mine").queryKey, STORED)
  qc.setQueryData(partnerBuildsQuery("mine").queryKey, [partner("kept")])
  vi.stubGlobal("fetch", (_url: string, init?: RequestInit) =>
    init?.method === "PATCH"
      ? Promise.resolve(Response.json({ id: "b1", slug: "mine" }))
      : new Promise<Response>((resolve) => (refetched = resolve)),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const settle = () => act(() => new Promise((r) => setTimeout(r, 20)))
const shown = () => qc.getQueryData(buildQuery("mine").queryKey)

async function save(settings = PUBLISH) {
  const { result } = renderHook(
    () => {
      const { data } = useQuery(buildQuery("mine"))
      return useBuildSave({
        item: { name: "Excalibur" },
        category: "warframes",
        slug: "excalibur",
        existingBuild: data,
        isUpdate: true,
        beginSave: () => () => false,
        onCreated: () => {},
        buildName: " New ",
        guide: { buildSummary: "", buildDescription: "" },
        publish: settings,
        openPublishDialog: () => {},
        layout: { normalSlotCount: 8, auraSlotCount: 1, showStance: false },
        displayImageName: undefined,
        clampedActiveIndex: 0,
        capture: { captureBuildData: () => ({ version: 1, slots: {} }) },
      } as unknown as Parameters<typeof useBuildSave>[0])
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
      ),
    },
  )
  void result.current.performSave(settings)
  await settle()
}

it("opens the page on the saved build and its live partners, before the refetch", async () => {
  await save()
  expect(navigate).toHaveBeenCalledOnce()
  expect(shown()).toMatchObject({ name: "New", partners: [partner("kept")] })

  const answer = { ...shown()!, viewCount: 7 }
  refetched(Response.json(answer))
  await settle()
  expect(shown()).toEqual(answer)
})

it("keeps the saved build when the refetch fails", async () => {
  await save()
  refetched(new Response(null, { status: 500 }))
  await settle()
  expect(shown()).toMatchObject({ name: "New" })
})

it.each<[string, () => void, PublishSettings]>([
  [
    "the organization changed",
    () => {},
    { ...PUBLISH, organizationId: "org1" },
  ],
  [
    "the partners aren't loaded",
    () => qc.removeQueries({ queryKey: partnerBuildsQuery("mine").queryKey }),
    PUBLISH,
  ],
])("waits for the API's answer when %s", async (_name, prepare, settings) => {
  prepare()
  await save(settings)
  expect(navigate).not.toHaveBeenCalled()
  expect(shown()).toMatchObject({ name: "Old" })

  refetched(Response.json({ ...STORED, name: "New" }))
  await settle()
  expect(navigate).toHaveBeenCalledOnce()
})
