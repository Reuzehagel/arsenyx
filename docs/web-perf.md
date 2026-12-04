# Web performance

How to measure page load, and where it stands. Real-visitor P75 timings by device, country and path: `bun run cf:usage --rum-perf` ([usage-analytics.md](usage-analytics.md), which also covers Worker CPU and billing).

## Bundle: what every page downloads

```bash
bun run bundle:report
```

[scripts/bundle-report.ts](../scripts/bundle-report.ts) builds apps/web with sourcemaps, takes the eager set from the built `index.html`, and prints each chunk's size and its bytes per package. The brotli column uses max quality. The Cloudflare edge compresses less, so prod transfers about 20% more (check with `curl -s -o /dev/null -H 'accept-encoding: br' -w '%{size_download}' <url>`).

## Page vitals in the browser pane

There is no DevTools trace tool here, so read the Performance API from the page. Run this after the page loads through `javascript_tool`:

```js
const get = (t) => new Promise((res) => { const a = []; new PerformanceObserver((l) => a.push(...l.getEntries())).observe({ type: t, buffered: true }); setTimeout(() => res(a), 300) })
const [lcp, cls, lt] = await Promise.all(["largest-contentful-paint", "layout-shift", "longtask"].map(get))
const nav = performance.getEntriesByType("navigation")[0]
;({ ttfb: nav.responseStart, lcp: lcp.at(-1)?.startTime, lcpEl: lcp.at(-1)?.element?.outerHTML.slice(0, 120), cls: cls.reduce((s, e) => s + e.value, 0), longTasks: lt.map((e) => e.duration),
   res: performance.getEntriesByType("resource").map((r) => ({ u: r.name, start: r.startTime, tx: r.transferSize, body: r.decodedBodySize })) })
```

- These are warm-cache, unthrottled numbers. The pane can't clear the cache or throttle the network, so treat them as a floor and say so in any report.
- `paint` and LCP entries are missing while the pane is hidden. Bring it to the front, then reload.
- `transferSize: 0` means the response came from the browser cache.

## Baseline (2026-11-03)

- **Eager JS:** about 300 KB brotli on every route (`main` + `globals` + `relative-time` + `link`), plus 27 KB of CSS and the 29 KB Geist font. Most of it is framework code: react-dom, Base UI (`Select` is pulled in by the sort dropdowns), TanStack Router and Query. Vendor `manualChunks` was tried and reverted (see the comment in [vite.config.ts](../apps/web/vite.config.ts)). Lazy-loading the settings dialog would save only about 15 KB raw.
- **2026-11-20 recheck:** eager total 256 KB brotli (JS + 21 KB CSS), with react-dom 202 KB raw of the 263 KB `globals` chunk. RUM P75 over 7 days: load 1.9 s (desktop 1.35 s, mobile 2.3 s), FCP 320 ms. Most mobile time is connect and request in SG (P75 conn 384 ms, req 775 ms), not JS. `/create` is the slowest busy route (2.5 s).
- **2026-11-23: the SG traffic was crawlers.** From 11-16, ByteDance's Bytespider (plus PetalBot) ran JS, fired the beacon and made up ~1,960 of 6,810 RUM loads (unknown browser/OS, "mobile", no referrer, no FCP, mostly `/create`), inflating all P75s. Excluding SG: load 1.21 s (desktop 1.23, mobile 1.14), `/create` 1.96 s. `main.tsx` now skips the beacon for bot user agents, and a zone WAF custom rule (`http_request_firewall_custom` phase, "Block ByteDance Bytespider crawler") returns 403 to Bytespider; if a P75 jumps again, split by `userAgentBrowser` first.
- **2026-11-29: a second crawler fleet the UA check misses.** After #499, ~1,650 of 4,300 RUM loads (24–29 Nov) are `ChromeMobile` with no referrer, FCP P75 0, ~300/day spread over many countries, Android and iOS alike, mostly `/create`. They push mobile P75 to 2.9 s. Excluding them (`OR:[{userAgentBrowser_neq:"ChromeMobile"},{refererHost_neq:""}]` in the RUM filter): desktop 1.21 s, mobile 0.91 s. Eager bundle unchanged at 256 KB brotli.
- **Caching is done:** hashed `/assets/*` and versioned `/data/*` are `immutable`, HTML revalidates, UI art caches for a day ([public/\_headers](../apps/web/public/_headers)). Everything is brotli and an edge HIT.
- **Warm vitals:** home TTFB 73 ms, CLS 0; build page LCP about 1.05 s (a mod-card frame image), CLS 0; no long tasks.
- **Home hero:** `index.html` preloads `items-index.json` on `/` only, and the hero `<img>` is `fetchPriority="high"` (#441).
- **Catalog images are WebP:** `sync:images` re-encodes PNG sources to lossy WebP (q85) through `sharp`, about half the bytes. JPGs stay as JPGs (WebP saves only ~15%). The old `.png` objects stay in R2 because saved builds can still reference them.
- **2026-11-29 `/create` fixes:** the page waited on the route's code-split chunks, which the router only requests after the whole eager bundle has run, so `index.html` now modulepreloads them per route (`ROUTE_CHUNKS` in [vite.config.ts](../apps/web/vite.config.ts), also on `/builds/*`). The editor pool's mod-card art is `loading="lazy"` (the's pool is one long horizontal strip: 144 art requests at load became 21), the rarity-frame warm-up waits for the load event, and the guide's CodeMirror editor (~200 KB brotli) mounts only within 200px of the viewport. `mods-all.json` (127 KB on the wire, half of it per-rank `levelStats`) was left whole: splitting it per category would put mod-compatibility rules in the data pipeline. In the browser pane, first paint lands ~400 ms after load on every route, so it's no use for comparing first-paint times between pages.
- **2026-12-04: `/create` RUM is bots, the real issue was CLS.** Over 14 days, 910 of ~960 sampled `/create` loads had no referrer, with ~1.4 s connect time and FCP 0, so its 5 s P75 isn't real visitors. Real loads were fast (warm 114 ms) but had CLS 0.39: on a cold load the chrome renders while the route loader is still pending, so the footer showed mid-viewport and then jumped. `<main>` now has `min-h-svh` ([app-chrome.tsx](../apps/web/src/components/app-chrome.tsx)), which brought it to 0.006. Raw RUM is about 33% crawler again; use the `ChromeMobile`/referrer filter from 11-29. Build cards on `/` and `/builds` fetched `image-map.json` (50 KB br) only after the build list arrived (~235 ms waterfall), so `dataPreloads()` now preloads it on both. The web-vitals dataset (`rumWebVitalsEventsAdaptiveGroups`) counts missing metrics as 0, so its P75s are unusable (LCP comes out below FCP).
- **Open:** `wiki.warframe.com` is preconnected site-wide, but only build pages hotlink icons from it.
