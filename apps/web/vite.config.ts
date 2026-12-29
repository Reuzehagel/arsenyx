import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import path from "node:path"

import {
  extractBuildSlug,
  getBrowseUrl,
  getItemUrl,
  INDEXABLE_PAGE_PATHS,
  isEmbedParam,
  RESERVED_BUILD_SUBPATHS,
  SITE_URL,
} from "@arsenyx/shared/seo/site"
import {
  CATALOG_FILES,
  catalogUrl,
  dataVersionFromMeta,
} from "@arsenyx/shared/warframe/catalog-files"
import tailwindcss from "@tailwindcss/vite"
import { TanStackRouterVite } from "@tanstack/router-plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, runnerImport, type Plugin, type Rollup } from "vite"

import {
  apiBaseUrl,
  earlyApiScript,
  routePreloadScript,
  signedInInitScript,
  themeInitScript,
  versionedDataUrl,
} from "./src/lib/html-head.ts"
import { ROUTE_DATA_FILES } from "./src/route-preloads.ts"

/** Stamp the static-data version into the bundle so `/data/` fetches can append
 * `?v=` and the CDN can cache them `immutable` (see lib/queries/static-data-query.ts
 * and public/_headers). Derived from the committed catalog's `generatedAt`, so it
 * only changes when the data pipeline regenerates — a frontend-only rebuild keeps
 * the same version and doesn't needlessly bust the cache. */
function dataVersion(): string {
  let meta: string | undefined
  try {
    meta = readFileSync(
      path.resolve(import.meta.dirname, "public/data", CATALOG_FILES.meta),
      "utf8",
    )
  } catch {
    // meta.json absent on a fresh checkout before build:items has run.
  }
  return dataVersionFromMeta(meta)
}

function dataPreloads(): Record<string, string[]> {
  const v = dataVersion()
  return Object.fromEntries(
    Object.entries(ROUTE_DATA_FILES).map(([route, files]) => [
      route,
      files.map((f) => versionedDataUrl(catalogUrl(f), v)),
    ]),
  )
}

/** Route source files whose code-split chunks index.html modulepreloads on
 *  their path, so they download alongside the eager bundle. */
const ROUTE_CHUNKS: Record<string, string> = {
  "/": "src/routes/_app/index.tsx",
  "/builds": "src/routes/_app/builds.index.tsx",
  "/browse/*": "src/routes/_app/browse_.$category.$slug.tsx",
  "/create": "src/routes/_app/create.tsx",
  "/builds/*": "src/routes/_app/builds.$slug.tsx",
}

/** The layout around every route above; its chunk is split off too. */
const LAYOUT = "src/routes/_app.tsx"

/** `preloads` plus, per ROUTE_CHUNKS path, the URL of every chunk that route's
 *  code-split pieces statically pull in, minus the ones index.html already
 *  loads eagerly. */
function withRouteChunks(
  preloads: Record<string, string[]>,
  bundle: Rollup.OutputBundle | undefined,
): Record<string, string[]> {
  if (!bundle) return preloads // dev: unbundled
  const chunks = Object.values(bundle).filter((c) => c.type === "chunk")
  const closure = (roots: string[]) => {
    const seen = new Set<string>()
    const walk = (f: string) => {
      if (seen.has(f)) return
      seen.add(f)
      const c = bundle[f]
      if (c?.type === "chunk") c.imports.forEach(walk)
    }
    roots.forEach(walk)
    return seen
  }
  const main = chunks.find((c) => c.isEntry && c.name === "main")
  const eager = closure(main ? [main.fileName] : [])
  const splitChunks = (file: string) => {
    const src = path.resolve(import.meta.dirname, file).replaceAll("\\", "/")
    const files = chunks
      .filter((c) =>
        c.facadeModuleId?.replaceAll("\\", "/").startsWith(`${src}?tsr-split`),
      )
      .map((c) => c.fileName)
    if (files.length === 0)
      throw new Error(`withRouteChunks: no split chunk for ${file}`)
    return files
  }
  const out = { ...preloads }
  for (const [route, file] of Object.entries(ROUTE_CHUNKS)) {
    const js = [
      ...closure([...splitChunks(LAYOUT), ...splitChunks(file)]),
    ].filter((f) => !eager.has(f))
    out[route] = [...(out[route] ?? []), ...js.map((f) => `/${f}`)]
  }
  return out
}

/** Emit /sitemap.xml at build time from the committed catalog. Item pages are
 * the bulk of the indexable surface (~850 URLs) and Google discovers a
 * JS-rendered SPA slowly without one. Reads the same items-index.json the app
 * serves, so the sitemap can never drift from the deployed catalog. Public
 * build pages are intentionally absent — they live in Postgres, not the
 * catalog; crawlers reach them through on-site links. */
function sitemap(): Plugin {
  return {
    name: "arsenyx:sitemap",
    apply: "build",
    generateBundle() {
      let index: Record<string, { slug: string }[]> = {}
      let lastmod: string | undefined
      try {
        index = JSON.parse(
          readFileSync(
            path.resolve(
              import.meta.dirname,
              "public/data",
              CATALOG_FILES.itemsIndex,
            ),
            "utf8",
          ),
        )
        const version = Number(dataVersion()) // epoch ms of meta.json generatedAt
        if (version > 0) lastmod = new Date(version).toISOString().slice(0, 10)
      } catch {
        // Fresh checkout before build:items — ship the static URLs only.
      }

      const urls: string[] = INDEXABLE_PAGE_PATHS.map(
        (p) => `<url><loc>${SITE_URL}${p}</loc></url>`,
      )
      for (const [category, items] of Object.entries(index)) {
        urls.push(`<url><loc>${SITE_URL}${getBrowseUrl(category)}</loc></url>`)
        for (const item of items) {
          const mod = lastmod ? `<lastmod>${lastmod}</lastmod>` : ""
          urls.push(
            `<url><loc>${SITE_URL}${getItemUrl(category, item.slug)}</loc>${mod}</url>`,
          )
        }
      }

      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`,
      })
    },
  }
}

/** Identifies a build by its content-hashed JS and CSS filenames. The entry's
 * own name isn't enough: with `build.chunkImportMap` it stays the same when only
 * a chunk it imports changes. */
function buildId(bundle: Rollup.OutputBundle): string {
  const names = Object.keys(bundle).filter((f) => /\.(js|css)$/.test(f))
  return createHash("sha256")
    .update(names.sort().join("\n"))
    .digest("hex")
    .slice(0, 16)
}

/** Emit /version.json holding this build's id. The app-update hook
 * (lib/hooks/use-app-update.ts) polls this tiny file to detect new deploys: its
 * `build` then differs from the `build-id` meta tag the running tab loaded
 * with. `entry` is what tabs opened before `build` existed compare.
 * It's a plain static asset
 * (not in `run_worker_first` in wrangler.toml, short-TTL in
 * public/_headers), so each poll is a cheap CDN 304 with ZERO Worker
 * invocations.
 *
 * It also carries `dataVersion`, which is the documented discovery document for
 * third-party consumers of the static catalog (see /docs/api). Everything under
 * /data/ is served `immutable, max-age=1y`, so a caller who fetches it without
 * the `?v=` stamp pins a stale catalog for a year — and meta.json (which holds
 * the stamp) is under /data/ too, so it can't bootstrap itself. This file is the
 * way out: it's the only always-revalidated document we serve. Note the
 * `_headers` override route is NOT viable — Cloudflare JOINS duplicate header
 * values with a comma rather than letting a more specific rule win, so adding a
 * short-TTL rule for /data/meta.json would emit a malformed Cache-Control. */
function versionFile(): Plugin {
  return {
    name: "arsenyx:version-file",
    apply: "build",
    generateBundle(_options, bundle) {
      const main = Object.values(bundle).find(
        (c) => c.type === "chunk" && c.isEntry && c.name === "main",
      )
      // Fail the build rather than ship {entry:null}: a silent null would
      // disable update detection for every client with no other signal.
      // `this.error` throws (aborts the build); `this.warn` would only log and
      // still emit the broken file. Fires if the `main` rollup input key
      // (build.rolldownOptions.input) is ever renamed.
      if (!main) {
        this.error(
          "versionFile: no `main` entry chunk found; /version.json won't detect deploys",
        )
      }
      // `entry` mirrors the `src` Vite injects into index.html (base "/").
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: `${JSON.stringify({
          build: buildId(bundle),
          entry: `/${main.fileName}`,
          dataVersion: dataVersion(),
        })}\n`,
      })
    },
  }
}

/** The site font's file, for index.html to preload: the page frame's text would
 * otherwise show in a fallback font first, then shift. */
function fontPreload(bundle: Rollup.OutputBundle) {
  const file = Object.keys(bundle).find((f) =>
    /\/geist-latin-wght-normal-[^/]*\.woff2$/.test(f),
  )
  if (!file) throw new Error("fontPreload: no Geist latin font in the build")
  return {
    tag: "link",
    attrs: {
      rel: "preload",
      as: "font",
      type: "font/woff2",
      crossorigin: true,
      href: `/${file}`,
    },
    injectTo: "head-prepend" as const,
  }
}

/** Emit the page frames (see src/page-frames.ts), rendered from the real page
 * components and the committed catalog. */
function pageFrames(): Plugin {
  let mode: string
  return {
    name: "arsenyx:page-frames",
    apply: "build",
    configResolved: (config) => {
      mode = config.mode
    },
    async generateBundle() {
      const { module } = await runnerImport<
        typeof import("./src/page-frame.tsx")
      >(path.resolve(import.meta.dirname, "src/page-frame.tsx"), {
        configFile: false,
        root: import.meta.dirname,
        mode,
        define: SHARED_DEFINE,
        resolve: SHARED_RESOLVE,
        // Split like the app, so only the framed pages' components load: the
        // editor's modules read `window`.
        plugins: [
          TanStackRouterVite({
            autoCodeSplitting: true,
            enableRouteGeneration: false,
          }),
        ],
      })
      for (const [file, source] of module.pageFrames)
        this.emitFile({ type: "asset", fileName: file.slice(1), source })
    },
  }
}

/** Serve embed.html for `/builds/<slug>?embed=1`, as the edge Worker does in
 * production, so dev and `vite preview` reach the same router-less entry. The
 * URL is rewritten server-side, so embed-main still reads the slug from the
 * path. */
function embedRewrite(): Plugin {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    const url = new URL(req.url ?? "/", "http://dev")
    if (
      extractBuildSlug(url.pathname) &&
      isEmbedParam(url.searchParams.get("embed"))
    ) {
      req.url = `/embed.html${url.search}`
    }
    next()
  }
  return {
    name: "arsenyx:embed-rewrite",
    configureServer: (server) => void server.middlewares.use(rewrite),
    configurePreviewServer: (server) => void server.middlewares.use(rewrite),
  }
}

// Other routes under /builds/*, e.g. /builds/mine.
const RESERVED_BUILD_PATHS = [...RESERVED_BUILD_SUBPATHS].map(
  (s) => `/builds/${s}`,
)

const SHARED_DEFINE = { __DATA_VERSION__: JSON.stringify(dataVersion()) }
const SHARED_RESOLVE = {
  alias: { "@": path.resolve(import.meta.dirname, "src") },
}

let apiUrl: string

export default defineConfig({
  define: SHARED_DEFINE,
  plugins: [
    TanStackRouterVite({ autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    sitemap(),
    versionFile(),
    pageFrames(),
    embedRewrite(),
    {
      name: "arsenyx:head-scripts",
      // The same env the bundle's import.meta.env gets, .env files included.
      configResolved: (config) => {
        apiUrl = apiBaseUrl(config.env.VITE_API_URL)
      },
      transformIndexHtml: (html, ctx) => ({
        html,
        tags: [
          {
            tag: "script",
            children: themeInitScript(),
            injectTo: "head-prepend",
          },
          ...(path.basename(ctx.filename) === "index.html"
            ? [
                ...(ctx.bundle
                  ? [
                      {
                        tag: "meta",
                        attrs: {
                          name: "build-id",
                          content: buildId(ctx.bundle),
                        },
                        injectTo: "head" as const,
                      },
                      fontPreload(ctx.bundle),
                    ]
                  : []),
                {
                  tag: "script",
                  children: signedInInitScript(),
                  injectTo: "head-prepend" as const,
                },
                {
                  tag: "script",
                  children: earlyApiScript(apiUrl, RESERVED_BUILD_PATHS),
                  // Before the stylesheet: an inline script waits for the
                  // stylesheets above it.
                  injectTo: "head-prepend" as const,
                },
                {
                  tag: "script",
                  children: routePreloadScript(
                    withRouteChunks(dataPreloads(), ctx.bundle),
                    RESERVED_BUILD_PATHS,
                  ),
                  injectTo: "head" as const,
                },
              ]
            : []),
        ],
      }),
    },
  ],
  resolve: SHARED_RESOLVE,
  // 5173 stays the default so `bun run dev:web` is unchanged; honouring PORT lets a
  // harness (or a second checkout) run the dev server on an assigned port
  // instead of silently drifting to 5174/5175 when 5173 is taken.
  server: { port: Number(process.env.PORT) || 5173 },
  build: {
    // Main app-shell chunk is ~650KB; per-route code is already split out
    // via autoCodeSplitting. Only react-dom and Base UI get vendor chunks (see
    // codeSplitting below): grouping @tanstack too pulls the router into the
    // embed entry (+22KB brotli).
    chunkSizeWarningLimit: 700,
    // Experimental. Chunks import each other by stable id, so an edit renames
    // only its own chunk instead of every chunk that imports it. Costs ~2KB
    // brotli of import map per HTML response.
    chunkImportMap: true,
    rolldownOptions: {
      // Two entries: the full SPA (index.html) and a lightweight read-only
      // viewer (embed.html → src/embed-main.tsx) the Worker serves for
      // `/builds/:slug?embed=1`. The embed entry has its own (much smaller)
      // chunk graph — no router, no route tree, no app chrome — so a guide
      // page's many iframes don't each boot the whole app.
      input: {
        main: path.resolve(import.meta.dirname, "index.html"),
        embed: path.resolve(import.meta.dirname, "embed.html"),
      },
      output: {
        codeSplitting: {
          groups: [
            {
              // Otherwise it shares a chunk with app code, and every deploy
              // that edits that code makes returning visitors download
              // react-dom again (~54KB brotli).
              name: "react-dom",
              test: /node_modules[\\/](react-dom|scheduler)[\\/]/,
            },
            {
              // Same for Base UI (~31KB brotli). Only what the two entries load
              // up front, split per entry, so neither page downloads the
              // other's components.
              name: "ui",
              test: /node_modules[\\/](@base-ui|@floating-ui)[\\/]/,
              tags: ["$initial"],
              entriesAware: true,
            },
          ],
        },
      },
    },
  },
})
