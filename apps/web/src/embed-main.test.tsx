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

beforeEach(() => {
  requested = []
  apiResponse = NEVER
  vi.stubGlobal("fetch", (input: string) => {
    requested.push(input.replace(/\?v=.*/, ""))
    return input.startsWith(API_URL)
      ? apiResponse
      : Promise.resolve(Response.json({}))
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
