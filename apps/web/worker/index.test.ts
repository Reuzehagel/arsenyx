import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import type { BuildMetaResponse } from "@arsenyx/shared/api/build-dto"
import {
  PAGE_META,
  RESERVED_BUILD_SUBPATHS,
  SITE_URL,
  type PagePath,
} from "@arsenyx/shared/seo/site"
import { describe, expect, it, vi } from "vitest"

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

// With `not_found_handling = "none"` the assets binding 404s every path that
// isn't a file, and public/_headers marks even that 404 `immutable`.
describe("paths that aren't files", () => {
  const send = async (path: string, init?: RequestInit) => {
    const asked: Request[] = []
    const env = {
      ASSETS: {
        fetch: async (request: Request) => {
          asked.push(request)
          return new Response(null, {
            status: 404,
            headers: { "cache-control": "public, max-age=31536000, immutable" },
          })
        },
      },
    }
    const ctx = { waitUntil() {} }
    const res = await worker.fetch(
      new Request(new URL(path, SITE_URL), init),
      env as never,
      ctx as never,
    )
    return { res, asked }
  }

  it("answers a miss in every static folder with a 404 browsers don't keep", async () => {
    const folders = readdirSync(
      path.resolve(import.meta.dirname, "../public"),
      { withFileTypes: true },
    ).filter((entry) => entry.isDirectory())
    for (const dir of ["assets", ...folders.map((entry) => entry.name)]) {
      for (const method of ["GET", "HEAD"]) {
        const { res } = await send(`/${dir}/gone.js`, { method })
        expect([dir, res.status]).toEqual([dir, 404])
        expect(res.headers.get("cache-control")).toBe("no-store")
      }
    }
  })

  it("asks for the shell, keeping the method and If-None-Match", async () => {
    for (const method of ["GET", "HEAD"]) {
      const { asked } = await send("/builds?page=2", {
        method,
        headers: { "if-none-match": '"x"' },
      })
      expect(asked).toHaveLength(1)
      expect(asked[0].url).toBe(`${SITE_URL}/`)
      expect(asked[0].method).toBe(method)
      expect(asked[0].headers.get("if-none-match")).toBe('"x"')
    }
  })

  it("404s an item page whose catalog file is missing", async () => {
    vi.stubGlobal(
      "HTMLRewriter",
      class {
        on() {
          return this
        }
        transform(res: Response) {
          return res
        }
      },
    )
    const env = {
      ASSETS: {
        fetch: async (request: Request) =>
          new URL(request.url).pathname === "/"
            ? new Response("", { headers: { "content-type": "text/html" } })
            : new Response(null, { status: 404 }),
      },
    }
    const res = await worker.fetch(
      new Request(`${SITE_URL}/browse/warframes/gone`),
      env as never,
      { waitUntil() {} } as never,
    )
    vi.unstubAllGlobals()
    expect(res.status).toBe(404)
  })

  it("collapses doubled slashes without redirecting off-site", async () => {
    for (const [from, to] of [
      ["//builds/x?embed=1", "/builds/x?embed=1"],
      ["//evil.example/x", "/evil.example/x"],
    ]) {
      const { res } = await send(`${SITE_URL}${from}`)
      expect(res.status).toBe(307)
      expect(res.headers.get("location")).toBe(to)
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

describe("page frames", () => {
  const FRAME = "<h1>Frame</h1><kbd>Ctrl K</kbd>"
  /** The body put into #root, and the files asked for. */
  const send = async (path: string, userAgent = "Windows") => {
    let body: string | undefined
    const asked: string[] = []
    vi.stubGlobal(
      "HTMLRewriter",
      class {
        on(selector: string, handlers: { element(el: unknown): void }) {
          if (selector === "#root")
            handlers.element({
              setInnerContent: (html: string) => (body = html),
            })
          return this
        }
        transform(res: Response) {
          return res
        }
      },
    )
    // A fresh module: frames are memoized per isolate.
    vi.resetModules()
    const { default: fresh } = await import("./index")
    const env = {
      ASSETS: {
        fetch: async (request: Request) => {
          const { pathname } = new URL(request.url)
          asked.push(pathname)
          return pathname === "/"
            ? new Response("", { headers: { "content-type": "text/html" } })
            : new Response(FRAME)
        },
      },
    }
    await fresh.fetch(
      new Request(new URL(path, SITE_URL), {
        headers: { "user-agent": userAgent },
      }),
      env as never,
      { waitUntil() {} } as never,
    )
    vi.unstubAllGlobals()
    return { body, asked }
  }

  it("fills #root on the framed pages", async () => {
    for (const path of ["/", "/?utm_source=x", "/builds"])
      expect([path, (await send(path)).body]).toEqual([path, FRAME])
  })

  it("leaves the placeholder where the controls could differ", async () => {
    for (const path of ["/builds?sort=top", "/builds/mine", "/browse"]) {
      const { body, asked } = await send(path)
      expect([path, body, asked]).toEqual([path, undefined, ["/"]])
    }
  })

  it("shows the Mac shortcut on a Mac", async () => {
    const { body } = await send("/", "Mozilla/5.0 (Macintosh; Intel Mac OS X)")
    expect(body).toContain("<kbd>⌘ K</kbd>")
  })
})
