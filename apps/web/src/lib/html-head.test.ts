import { describe, expect, it } from "vitest"

import { routePreloadScript } from "./html-head"

type Link = { rel?: string; as?: string; href?: string }

/** Runs the inline script against a fake pathname; returns the links it adds. */
function linksFor(
  pathname: string,
  byPath: Record<string, string[]> = {
    "/": ["home.json"],
    "/create": ["mods.json", "arcanes.json"],
    "/builds/*": ["image-map.json"],
  },
  skip: string[] = [],
): Link[] {
  const links: Link[] = []
  const document = {
    createElement: () => ({}),
    head: { appendChild: (l: Link) => links.push(l) },
  }
  // oxlint-disable-next-line typescript/no-implied-eval -- runs the inline <head> script under test
  new Function("location", "document", routePreloadScript(byPath, skip))(
    { pathname },
    document,
  )
  return links
}

const preloadsFor = (pathname: string) => linksFor(pathname).map((l) => l.href)

describe("routePreloadScript", () => {
  it("preloads an exact path's files", () => {
    expect(preloadsFor("/")).toEqual(["home.json"])
    expect(preloadsFor("/create")).toEqual(["mods.json", "arcanes.json"])
  })

  it("matches a /* prefix only with a segment after it", () => {
    expect(preloadsFor("/builds/abc123")).toEqual(["image-map.json"])
    expect(preloadsFor("/builds/")).toEqual([])
    expect(preloadsFor("/builds")).toEqual([])
  })

  it("fills a * in the URL with the rest of the path", () => {
    const byPath = { "/browse/*": ["/data/items/*.json?v=1"] }
    expect(
      linksFor("/browse/warframes/ash", byPath).map((l) => l.href),
    ).toEqual(["/data/items/warframes/ash.json?v=1"])
  })

  it("never matches a skipped path", () => {
    const byPath = { "/builds/*": ["image-map.json"] }
    expect(linksFor("/builds/mine", byPath, ["/builds/mine"])).toEqual([])
    expect(linksFor("/builds/abc123", byPath, ["/builds/mine"])).toHaveLength(1)
  })

  it("modulepreloads .js chunks and fetch-preloads data", () => {
    const links = linksFor("/create", { "/create": ["/a.json?v=1", "/c.js"] })
    expect(links.map((l) => [l.rel, l.as])).toEqual([
      ["preload", "fetch"],
      ["modulepreload", undefined],
    ])
  })

  it("preloads nothing elsewhere", () => {
    expect(preloadsFor("/create/x")).toEqual([])
    expect(preloadsFor("/browse")).toEqual([])
  })
})
