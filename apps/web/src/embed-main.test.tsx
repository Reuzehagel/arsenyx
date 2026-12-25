// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { API_URL } from "@/lib/util/constants"

// Every test imports the whole entry again, which can pass the default 5 s on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

let requested: string[] = []
let apiResponse: Promise<Response>

/** Boots the entry at `path`; the build API answers with `apiResponse`. */
async function openEmbed(path: string) {
  history.replaceState(null, "", path)
  document.body.innerHTML = '<div id="root"></div>'
  vi.resetModules()
  await import("./embed-main")
}

const NEVER = new Promise<Response>(() => {})

/** Every other static file answers `{}`. */
const STATIC_FILES: Record<string, unknown> = {
  "/data/items/primary/torid.json": (
    await import("../public/data/items/primary/torid.json")
  ).default,
  "/data/incarnon-evolutions.json": (
    await import("../public/data/incarnon-evolutions.json")
  ).default,
}

beforeEach(() => {
  requested = []
  apiResponse = NEVER
  vi.stubGlobal("fetch", (input: string) => {
    const path = input.replace(/\?v=.*/, "")
    requested.push(path)
    return input.startsWith(API_URL)
      ? apiResponse
      : Promise.resolve(Response.json(STATIC_FILES[path] ?? {}))
  })
})
afterEach(() => vi.unstubAllGlobals())

it("requests the build once, uncounted, and the static files without waiting for it", async () => {
  await openEmbed("/builds/abc123?embed=1")
  await vi.waitFor(() =>
    // Sorted: "/data" comes before "http".
    expect([...requested].sort()).toEqual([
      "/data/image-map.json",
      "/data/mod-conflicts.json",
      `${API_URL}/builds/abc123?view=0`,
    ]),
  )
})

it("says so when the build doesn't exist", async () => {
  apiResponse = Promise.resolve(new Response("{}", { status: 404 }))
  await openEmbed("/builds/missing?embed=1")
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("couldn’t be loaded"),
  )
})

it("requests nothing without a slug", async () => {
  await openEmbed("/builds/?embed=1")
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("No build specified."),
  )
  expect(requested).toEqual([])
})

const PLAIN = { slots: {}, arcanes: [], shards: [], formaPolarities: {} }
/** The strip reads one more file for these perks. */
const INCARNON = {
  ...PLAIN,
  incarnonEnabled: true,
  incarnonPerks: ["Incarnon Form", "Final Fusillade"],
}
const toridBuild = (buildData: object) =>
  Response.json({
    slug: "torid1",
    item: { name: "Torid", category: "primary" },
    createdAt: "2026-01-01T00:00:00.000Z",
    buildData: { version: 1, ...buildData },
  })

// React keeps a Suspense fallback on screen for 300 ms, even with the data there.
// Retried because a busy machine can be that slow once; a fallback always is.
it(
  "shows the whole viewer as soon as the data is there",
  { retry: 2 },
  async () => {
    let answer!: (response: Response) => void
    apiResponse = new Promise((resolve) => (answer = resolve))
    await openEmbed("/builds/torid1?embed=1")
    await vi.waitFor(
      () => expect(document.body.textContent).toBe("Loading build…"),
      { interval: 1 },
    )

    const answeredAt = performance.now()
    answer(toridBuild(INCARNON))
    await vi.waitFor(
      () => expect(document.body.textContent).toContain("View on Arsenyx"),
      { interval: 1 },
    )
    const waited = performance.now() - answeredAt
    expect(document.body.textContent).toContain("T2")
    expect(waited).toBeLessThan(250)
  },
)

const PERK_FILE = "/data/incarnon-evolutions.json"
const perkRequests = () => requested.filter((path) => path === PERK_FILE).length

async function openVariants(...variants: object[]) {
  apiResponse = Promise.resolve(
    toridBuild({
      ...variants[0],
      variants: variants.map((v, i) => ({ id: `${i}`, name: `${i}`, ...v })),
    }),
  )
  await openEmbed("/builds/torid1?embed=1")
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Variant 2"),
  )
}

const openSecondVariant = () =>
  [...document.querySelectorAll("button")]
    .find((button) => button.textContent?.includes("Variant 2"))!
    .click()

it("has the perk file ready for the switch to an Incarnon variant", async () => {
  await openVariants(PLAIN, INCARNON)
  await vi.waitFor(() => expect(perkRequests()).toBe(1))
  await new Promise((resolve) => setTimeout(resolve, 50))

  openSecondVariant()
  await new Promise((resolve) => setTimeout(resolve))
  expect(document.body.textContent).toContain("T2")
  expect(perkRequests()).toBe(1)
})

it("requests no perk file for a build without Incarnon perks", async () => {
  await openVariants(PLAIN, PLAIN)
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(perkRequests()).toBe(0)
})
