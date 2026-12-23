import { readFileSync } from "node:fs"
import path from "node:path"

import type { BuildMetaResponse } from "@arsenyx/shared/api/build-dto"
import {
  PAGE_META,
  RESERVED_BUILD_SUBPATHS,
  SITE_URL,
  type PagePath,
} from "@arsenyx/shared/seo/site"
import { describe, expect, it } from "vitest"

import { seo } from "../src/lib/seo"
import { Route as BrowseRoute } from "../src/routes/_app/browse"
import { Route as BuildRoute } from "../src/routes/_app/builds.$slug"
import { Route as OrgSettingsRoute } from "../src/routes/_app/org.$slug_.settings"
import worker, {
  buildPageCacheKeyUrl,
  genericPageHead,
  isBrowserNavigation,
  itemFallbackHtml,
  publicBuildHead,
} from "./index"

describe("apex redirect", () => {
  const env = { ASSETS: { fetch: async () => new Response("") } }
  const ctx = { waitUntil() {} }
  const location = async (url: string) => {
    const res = await worker.fetch(new Request(url), env as never, ctx as never)
    return res.headers.get("location")
  }

  it("keeps the path and query on www", async () => {
    expect(await location("https://arsenyx.com/builds/x?y=1")).toBe(
      "https://www.arsenyx.com/builds/x?y=1",
    )
  })

  it("never redirects off-site for scheme-relative paths", async () => {
    for (const path of ["//evil.example/x", "/\\evil.example/x"]) {
      const loc = await location(`https://arsenyx.com${path}`)
      expect(new URL(loc!).origin).toBe("https://www.arsenyx.com")
    }
  })
})

describe("isBrowserNavigation", () => {
  const req = (headers: Record<string, string>) =>
    new Request("https://www.arsenyx.com/builds/x", { headers })
  const chrome =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"

  it("fast-paths a real browser navigation", () => {
    expect(
      isBrowserNavigation(
        req({ "sec-fetch-dest": "document", "user-agent": chrome }),
      ),
    ).toBe(true)
  })

  it("keeps the enriched path for unfurlers without Sec-Fetch headers", () => {
    expect(
      isBrowserNavigation(
        req({ "user-agent": "Mozilla/5.0 (compatible; Discordbot/2.0)" }),
      ),
    ).toBe(false)
  })

  it("keeps the enriched path for Chrome-based crawlers that send Sec-Fetch", () => {
    expect(
      isBrowserNavigation(
        req({
          "sec-fetch-dest": "document",
          "user-agent": `${chrome} (compatible; Googlebot/2.1)`,
        }),
      ),
    ).toBe(false)
  })
})

// The two invariants whose regression is expensive: a deploy serving a stale
// asset shell (white screen), or one hot slug fragmenting across tracking
// params. The Cache API hit/store path needs workerd and is not exercised.
describe("buildPageCacheKeyUrl", () => {
  const url = new URL("https://www.arsenyx.com/builds/wPDrEvV3Wf")

  it("namespaces the key by the deploy version so a deploy starts fresh", () => {
    const a = buildPageCacheKeyUrl(url, "v1")
    const b = buildPageCacheKeyUrl(url, "v2")
    expect(a).not.toBe(b)
  })

  it("drops the query string so tracking params don't fragment the hot slug", () => {
    const tracked = new URL(
      "https://www.arsenyx.com/builds/wPDrEvV3Wf?utm_source=x&fbclid=y",
    )
    expect(buildPageCacheKeyUrl(tracked, "v1")).toBe(
      buildPageCacheKeyUrl(url, "v1"),
    )
  })
})

// Both layers render shared heads; these check that each route picks the same
// one the Worker does.
describe("route heads match the Worker's", () => {
  type Head = (ctx: unknown) => ReturnType<typeof seo>
  const edge = (path: string) => seo(genericPageHead(new URL(path, SITE_URL)))
  const validateBrowse = BrowseRoute.options.validateSearch as (
    search: Record<string, unknown>,
  ) => unknown

  for (const raw of ["melee", "all", "junk"]) {
    it(`/browse?category=${raw}`, () => {
      const head = BrowseRoute.options.head as Head
      const search = validateBrowse({ category: raw })
      expect(head({ match: { search } })).toEqual(
        edge(`/browse?category=${raw}`),
      )
    })
  }

  it("/org/:slug/settings", () => {
    const head = OrgSettingsRoute.options.head as Head
    expect(head({ params: { slug: "acme" } })).toEqual(
      edge("/org/acme/settings"),
    )
  })

  it("/builds/:slug (public), plus stats in og:description", () => {
    const build = {
      name: "Eidolon\nsniper",
      description: "A  build",
      visibility: "PUBLIC",
      hideAuthor: false,
      likeCount: 1200,
      viewCount: 5,
      item: {
        name: "Rubico",
        category: "primary",
        uniqueName: "/x",
        imageName: null,
      },
      user: { name: "N", username: "n", displayUsername: "N\tick" },
      organization: null,
      guide: null,
    } satisfies BuildMetaResponse
    const { ogDescription, ...shared } = publicBuildHead(build, "abc", null)
    const head = BuildRoute.options.head as Head
    expect(
      head({ loaderData: { build, ogImage: null }, params: { slug: "abc" } }),
    ).toEqual(seo(shared))
    expect(ogDescription).toBe(`${shared.description} · 1.2k likes · 5 views`)
  })
})

describe("noindex", () => {
  // A Disallow would block the crawl that reads the noindex, so the URL could
  // still be indexed URL-only.
  it("robots.txt disallows none of the noindex pages", () => {
    const robots = readFileSync(
      path.resolve(import.meta.dirname, "../public/robots.txt"),
      "utf8",
    )
    const disallows = [...robots.matchAll(/^Disallow:\s*(\S+)/gm)].map(
      (m) => m[1],
    )
    const noindex = [
      ...(Object.keys(PAGE_META) as PagePath[]).filter(
        (p) => genericPageHead(new URL(p, SITE_URL)).noindex,
      ),
      "/auth/signin",
      "/org/acme/settings",
    ]
    for (const rule of disallows) {
      // robots rules are path prefixes where `*` matches any run.
      const re = new RegExp(
        `^${rule
          .split("*")
          .map((s) => s.replace(/[.?+^$()|[\]{}\\]/g, "\\$&"))
          .join(".*")}`,
      )
      expect(noindex.filter((p) => re.test(p))).toEqual([])
    }
  })
})

describe("RESERVED_BUILD_SUBPATHS", () => {
  it("lists exactly the static /builds/<segment> routes", () => {
    const tree = readFileSync(
      path.resolve(import.meta.dirname, "../src/routeTree.gen.ts"),
      "utf8",
    )
    const statics = new Set(
      [...tree.matchAll(/fullPath: '\/builds\/([^'/$]+)'/g)].map((m) => m[1]),
    )
    expect(statics).toEqual(RESERVED_BUILD_SUBPATHS)
  })
})

describe("itemFallbackHtml", () => {
  const saryn = {
    name: "Saryn",
    description: "Toxicity is Saryn's strength.",
    abilities: [
      {
        name: "Spores",
        description:
          "Inflict a <DT_CORROSIVE_COLOR>Corrosive pox for |DMG| damage.",
      },
    ],
  }

  it("renders name, description and abilities with game markup stripped", () => {
    const html = itemFallbackHtml(saryn, "warframes", "Warframes")
    expect(html).toContain("<h1>Saryn Builds</h1>")
    expect(html).toContain("Toxicity is Saryn's strength.")
    expect(html).toContain(
      "<strong>Spores</strong>: Inflict a Corrosive pox for damage.",
    )
    expect(html).not.toContain("DT_")
    expect(html).not.toContain("|DMG|")
    expect(html).toContain('href="/browse?category=warframes"')
  })

  it("keeps words apart where a tag is removed", () => {
    const html = itemFallbackHtml(
      { name: "Dante", description: "regenerate Overguard.<br>Dante must" },
      "warframes",
      "Warframes",
    )
    expect(html).toContain("Overguard. Dante must")
  })

  it("escapes HTML in catalog text", () => {
    const html = itemFallbackHtml(
      { name: 'A & "B"', description: "x > y" },
      "primary",
      "Primary",
    )
    expect(html).toContain("A &amp; &quot;B&quot; Builds")
    expect(html).not.toContain("<h2>Abilities")
  })
})
