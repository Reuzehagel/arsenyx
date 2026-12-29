/**
 * Compare the page speed of two versions of apps/web.
 *
 *   bun run page-speed                         this branch's fork point vs the working tree
 *   bun run page-speed HEAD~1 HEAD             any two git refs
 *   bun run page-speed --pages home,builds,browse/warframes/mirage-prime
 *
 * --runs <n>         runs that must count per page and side (default 7, at least 5)
 * --desktop          a fast desktop instead of a mid-range phone on slow 4G
 * --max-busy <%>     start a run only when the CPU is less busy than this (default 25)
 * --max-minutes <n>  stop measuring after this long and print what there is (default 30)
 * --api <origin>     record API answers from here instead of production, e.g.
 *                    http://localhost:8787 for an API change that isn't live yet
 *
 * Refs are built in throwaway worktrees in the temp folder, the working tree in
 * place with its output there too. Each side is served over HTTP/2 through its
 * own edge Worker (apps/web/worker), under the production host names, which the
 * browser is told to find on this machine; any other host fails. One uncounted
 * load per page and side records the API answers and images both sides then get.
 * After that nothing is fetched: a request without a recording gets a 504 and
 * is listed at the end.
 *
 * Numbers compare the two sides of one session, nothing else: not Lighthouse
 * scores, not another machine or day. `public/_headers` is not applied, and
 * `--pages` never counts a build view.
 *
 * Needs openssl (Git for Windows has it) and Playwright's headless shell.
 */

import { spawn } from "node:child_process"
import { createHash, X509Certificate } from "node:crypto"
import { once } from "node:events"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import http2 from "node:http2"
import type { AddressInfo } from "node:net"
import { cpus, homedir, tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { brotliCompressSync, constants } from "node:zlib"

import {
  blockingTime,
  layoutShift,
  median,
  type Metric,
  METRICS,
  MIN_RUNS,
  nextRun,
  type Run,
  steadyRuns,
  type Variant,
  verdict,
} from "./lib/page-speed"
import { forkPoint, git, REPO_ROOT } from "./lib/repo"

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    pages: {
      type: "string",
      default: "home,builds,browse/warframes/mirage-prime",
    },
    runs: { type: "string", default: "7" },
    desktop: { type: "boolean", default: false },
    "max-busy": { type: "string", default: "25" },
    "max-minutes": { type: "string", default: "30" },
    api: { type: "string", default: "https://api.arsenyx.com" },
  },
})
const RUNS = Number(args.runs)
const MAX_BUSY = Number(args["max-busy"]) / 100
const MAX_MINUTES = Number(args["max-minutes"])
if (!(RUNS >= MIN_RUNS)) throw new Error(`--runs must be at least ${MIN_RUNS}`)
if (!(MAX_BUSY > 0 && MAX_MINUTES > 0))
  throw new Error("--max-busy and --max-minutes must be above 0")
// Pages go without a leading slash: Git Bash turns "/builds" into a Windows path.
const PAGES = args.pages
  .split(",")
  .map((p) => (p === "home" ? "/" : `/${p.replace(/^\//, "")}`))
const pageName = (page: string) => (page === "/" ? "home" : page.slice(1))

/** Lighthouse's mobile and desktop settings, applied by the browser. */
const DEVICE = args.desktop
  ? {
      width: 1350,
      height: 940,
      scale: 1,
      cpu: 1,
      ms: 40,
      down: 10240,
      up: 10240,
    }
  : {
      width: 412,
      height: 823,
      scale: 1.75,
      cpu: 4,
      ms: 562,
      down: 1475,
      up: 675,
    }
/** What the edge Worker sees: a person's browser, not the headless one. */
const USER_AGENT =
  "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36"

const SITE = "https://www.arsenyx.com"
const API_HOST = "api.arsenyx.com"
const IMG_HOST = "img.arsenyx.com"
/** Failed page loads to repeat before calling the page broken. */
const MAX_FAILURES = 3

// ---------------------------------------------------------------------------
// Child processes, temp files and their cleanup (lib/page-speed-janitor.ts)
// ---------------------------------------------------------------------------

const BROWSER = findBrowser() // before there is anything to clean up
const work = mkdtempSync(join(tmpdir(), "arsenyx-page-speed-"))
const janitor = spawn(
  process.execPath,
  [join(import.meta.dir, "lib/page-speed-janitor.ts"), work],
  {
    detached: true,
    windowsHide: true,
    stdio: ["pipe", "ignore", "inherit"],
  },
)

let stopping = false
async function cleanup() {
  stopping = true
  janitor.stdin.end()
  if (janitor.exitCode === null) await once(janitor, "exit")
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  process.on(signal, () => {
    if (stopping) return
    console.log("\nStopped, cleaning up")
    void cleanup().finally(() => process.exit(130))
  })

function start<Err extends "pipe" | "ignore">(
  cmd: string[],
  stderr: Err,
  cwd = REPO_ROOT,
  env = {},
) {
  if (stopping) throw new Error("stopping")
  const child = Bun.spawn(cmd, {
    cwd,
    env: { ...process.env, ...env },
    stdin: "ignore",
    stdout: "ignore",
    stderr,
  })
  janitor.stdin.write(`+${child.pid}\n`)
  void child.exited.then(() => {
    if (!stopping) janitor.stdin.write(`-${child.pid}\n`)
  })
  return child
}

async function run(cmd: string[], cwd?: string, env?: Record<string, string>) {
  const child = start(cmd, "pipe", cwd, env)
  const stderr = await new Response(child.stderr).text()
  if ((await child.exited) !== 0)
    throw new Error(`${cmd.join(" ")} failed\n${stderr}`)
}

// ---------------------------------------------------------------------------
// Building and serving one side
// ---------------------------------------------------------------------------

interface Answer {
  status: number
  headers: Record<string, string>
  body: Uint8Array
}

/** API answers and images, shared by both sides. */
const recordings = new Map<string, Promise<Answer>>()
let recording = true
/** Asked for only after the recording. */
const missing = new Set<string>()
/** Could not be recorded. */
const broken: string[] = []

const COMPRESSED = /^(?:text\/|application\/(?:json|javascript|xml)|image\/svg)/

async function toAnswer(res: Response, keep: string[]): Promise<Answer> {
  const headers: Record<string, string> = {}
  for (const name of ["content-type", ...keep]) {
    const value = res.headers.get(name)
    if (value) headers[name] = value
  }
  let body = new Uint8Array(await res.arrayBuffer())
  if (COMPRESSED.test(headers["content-type"] ?? "")) {
    const quality = { [constants.BROTLI_PARAM_QUALITY]: 4 }
    body = new Uint8Array(brotliCompressSync(body, { params: quality }))
    headers["content-encoding"] = "br"
  }
  return { status: res.status, headers, body }
}

const KEEP = ["cache-control", "vary", "access-control-allow-origin"]

async function record(url: string): Promise<Answer> {
  if (!recording) {
    missing.add(url)
    return { status: 504, headers: {}, body: new Uint8Array() }
  }
  const res = await fetch(url, {
    headers: { origin: SITE },
    signal: AbortSignal.timeout(20_000),
  }).catch((error: Error) => new Response(error.message, { status: 502 }))
  if (res.status >= 500) broken.push(`${url} (HTTP ${res.status})`)
  else if (!res.ok) console.warn(`  HTTP ${res.status} for ${url}`)
  return toAnswer(res, KEEP)
}

function recorded(url: string): Promise<Answer> {
  let answer = recordings.get(url)
  if (!answer) recordings.set(url, (answer = record(url)))
  return answer
}

async function api(method: string, path: string): Promise<Answer> {
  let answer: Answer = { status: 204, headers: {}, body: new Uint8Array() }
  if (path === "/auth/get-session")
    answer = await toAnswer(Response.json(null), [])
  else if (method === "GET")
    answer = await recorded(
      // view=0: reading a build this way doesn't count as a view.
      args.api + (/^\/builds\/[\w-]+$/.test(path) ? `${path}?view=0` : path),
    )
  return {
    ...answer,
    headers: {
      ...answer.headers,
      "access-control-allow-origin": SITE,
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type",
    },
  }
}

interface EdgeWorker {
  fetch(request: Request, env: object, ctx: object): Promise<Response>
}

/** Answers a www request as production does: files first, then the Worker. */
function website(dist: string, worker: EdgeWorker) {
  const file = async (path: string) => {
    const name = { "/": "/index.html", "/embed": "/embed.html" }[path] ?? path
    const found = Bun.file(join(dist, decodeURIComponent(name)))
    return (await found.exists())
      ? new Response(found, { headers: { "cache-control": "max-age=3600" } })
      : new Response("Not found", { status: 404 })
  }
  const env = {
    ASSETS: { fetch: (r: Request) => file(new URL(r.url).pathname) },
  }
  return async (path: string): Promise<Answer> => {
    const { pathname } = new URL(path, SITE)
    const asset = await file(pathname)
    if (asset.ok && !/^\/(?:embed)?$|\.html$/.test(pathname))
      return toAnswer(asset, KEEP)
    const request = new Request(SITE + path, {
      headers: { "user-agent": USER_AGENT, "sec-fetch-dest": "document" },
    })
    return toAnswer(await worker.fetch(request, env, { waitUntil() {} }), KEEP)
  }
}

interface Side {
  name: string
  port: number
}

async function prepare(variant: Variant, ref: string | null): Promise<Side> {
  let root = REPO_ROOT
  let name = "working tree"
  if (ref) {
    const log = git(["log", "-1", "--format=%h %s", ref, "--"])
    if (log.status !== 0) throw new Error(`no such git ref: ${ref}`)
    name = log.stdout.trim()
    root = join(work, variant)
    console.log(`Building ${name}`)
    await run(["git", "worktree", "add", "--detach", root, ref])
    await run(
      [process.execPath, "install", "--frozen-lockfile", "--ignore-scripts"],
      root,
    )
  } else console.log("Building the working tree")
  const web = join(root, "apps/web")
  const dist = join(work, `dist-${variant}`)
  const vite = join(web, "node_modules/vite/bin/vite.js")
  await run([process.execPath, vite, "build", "--outDir", dist], web, {
    VITE_API_URL: `https://${API_HOST}`,
  })
  const { default: worker } = await import(join(web, "worker/index.ts"))
  return { name, port: await serve(website(dist, worker)) }
}

let certificate: { key: Buffer; cert: Buffer } | undefined

/** A throwaway certificate: browsers speak HTTP/2 only over TLS. */
async function makeCertificate() {
  const openssl =
    Bun.which("openssl") ??
    resolve(git(["--exec-path"]).stdout.trim(), "../../bin/openssl")
  const [key, cert] = [join(work, "key.pem"), join(work, "cert.pem")]
  const ec = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1"]
  const out = ["-days", "2", "-subj", "/CN=localhost", "-keyout", key]
  await run([openssl, "req", "-x509", ...ec, "-nodes", ...out, "-out", cert])
  return { key: readFileSync(key), cert: readFileSync(cert) }
}

async function serve(site: (path: string) => Promise<Answer>): Promise<number> {
  certificate ??= await makeCertificate()
  const pages = new Map<string, Promise<Answer>>()
  const server = http2.createSecureServer(certificate, (req, res) => {
    const host = req.headers[":authority"]
    const path = req.url
    const answer = () => {
      if (host === API_HOST) return api(req.method, path)
      if (host === IMG_HOST) return recorded(`https://${IMG_HOST}${path}`)
      let page = pages.get(path)
      if (!page) pages.set(path, (page = site(path)))
      return page
    }
    answer().then(
      ({ status, headers, body }) => {
        res.writeHead(status, headers)
        res.end(body)
      },
      (error) => {
        console.error(`  ${host}${path}: ${error}`)
        res.writeHead(502)
        res.end()
      },
    )
  })
  // A browser killed while still connecting. Bun treats it as uncaught otherwise.
  server.on("clientError", () => {})
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
  return (server.address() as AddressInfo).port
}

// ---------------------------------------------------------------------------
// One page load in a fresh browser
// ---------------------------------------------------------------------------

/** Playwright's newest headless shell. Full Chrome, Chromium or Edge would open
 *  a hidden window per run on Windows. */
function findBrowser(): string {
  const cache = {
    win32: join(process.env.LOCALAPPDATA ?? "", "ms-playwright"),
    darwin: join(homedir(), "Library/Caches/ms-playwright"),
  }[process.platform as string]
  const root =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    cache ??
    join(homedir(), ".cache/ms-playwright")
  const pattern =
    "chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell{,.exe}"
  const found = existsSync(root)
    ? [...new Bun.Glob(pattern).scanSync({ cwd: root })]
    : []
  const build = (path: string) => Number(path.match(/shell-(\d+)/)?.[1])
  const newest = found.sort((x, y) => build(y) - build(x))[0]
  if (!newest)
    throw new Error(
      `no chrome-headless-shell in ${root}; get it with \`bunx playwright install chromium-headless-shell\``,
    )
  return join(root, newest)
}

/** A DevTools connection to the page of a running browser. */
async function connect(profile: string) {
  const portFile = join(profile, "DevToolsActivePort")
  while (
    !existsSync(portFile) ||
    !readFileSync(portFile, "utf8").includes("\n")
  )
    await Bun.sleep(50)
  const port = readFileSync(portFile, "utf8").split("\n")[0]
  const targets = (await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json()) as { type: string; webSocketDebuggerUrl: string }[]
  const ws = new WebSocket(
    targets.find((t) => t.type === "page")!.webSocketDebuggerUrl,
  )
  await new Promise((done) => (ws.onopen = done))
  let id = 0
  const waiting = new Map<number, (message: any) => void>()
  const listeners = new Map<string, (params: any) => void>()
  ws.onmessage = (event) => {
    const message = JSON.parse(String(event.data))
    if (message.id) waiting.get(message.id)?.(message)
    else listeners.get(message.method)?.(message.params)
  }
  const send = async (method: string, params = {}) => {
    const message = await new Promise<any>((done) => {
      waiting.set(++id, done)
      ws.send(JSON.stringify({ id, method, params }))
    })
    if (message.error) throw new Error(`${method}: ${message.error.message}`)
    return message.result
  }
  return {
    send,
    on: (method: string, fn: (params: any) => void) =>
      void listeners.set(method, fn),
    event: (method: string) =>
      new Promise<void>((done) => listeners.set(method, () => done())),
    evaluate: async (expression: string) => {
      const options = { expression, returnByValue: true, awaitPromise: true }
      const { result, exceptionDetails } = await send(
        "Runtime.evaluate",
        options,
      )
      if (exceptionDetails)
        throw new Error(exceptionDetails.exception.description)
      return result.value
    },
  }
}

/** Runs before the page's own code. */
const OBSERVE = `
  window.__speed = { fcp: 0, lcp: 0, tasks: [], shifts: [] }
  const watch = (type, add) =>
    new PerformanceObserver((list) => list.getEntries().forEach(add))
      .observe({ type, buffered: true })
  watch("paint", (e) => {
    if (e.name === "first-contentful-paint") __speed.fcp = e.startTime
  })
  watch("largest-contentful-paint", (e) => (__speed.lcp = e.startTime))
  watch("longtask", (e) => __speed.tasks.push([e.startTime, e.duration]))
  watch("layout-shift", (e) => {
    if (!e.hadRecentInput) __speed.shifts.push([e.startTime, e.value])
  })`

/** Speed of this machine right now, on the scale of Lighthouse's benchmark
 *  index: half string building with garbage, half array copying. */
const BENCHMARK = `(() => {
  const rate = (work) => {
    const start = performance.now()
    let rounds = 0
    while (performance.now() - start < 400) { work(); rounds++ }
    return rounds / (performance.now() - start) * 100
  }
  const from = Array.from({ length: 1e5 }, (_, i) => i)
  const to = [...from]
  const text = rate(() => {
    let s = ""
    for (let i = 0; i < 1e4; i++) s += "a"
    if (s.length === 1) throw s
  })
  const copy = rate(() => { for (let i = 0; i < from.length; i++) to[i] = from[i] })
  return Math.round((text + copy) / 2)
})()`

type Measured = Pick<Run, "index" | "metrics">

/** Loads `page` in the browser that owns `profile` and reads its numbers. */
async function visit(page: string, profile: string): Promise<Measured> {
  const { send, on, event, evaluate } = await connect(profile)
  await send("Page.enable")
  await send("Network.enable")
  const indexBefore = await evaluate(BENCHMARK)

  await send("Page.addScriptToEvaluateOnNewDocument", { source: OBSERVE })
  await send("Emulation.setDeviceMetricsOverride", {
    width: DEVICE.width,
    height: DEVICE.height,
    deviceScaleFactor: DEVICE.scale,
    mobile: !args.desktop,
  })
  const throttle = (cpu: number, ms: number, down: number, up: number) =>
    Promise.all([
      send("Emulation.setCPUThrottlingRate", { rate: cpu }),
      send("Network.emulateNetworkConditions", {
        offline: false,
        latency: ms,
        downloadThroughput: (down * 1000) / 8,
        uploadThroughput: (up * 1000) / 8,
      }),
    ])
  await throttle(DEVICE.cpu, DEVICE.ms, DEVICE.down, DEVICE.up)

  let bytes = 0
  let lastActivity = Date.now()
  const open = new Set<string>()
  const settle = (e: { requestId: string; encodedDataLength?: number }) => {
    open.delete(e.requestId)
    bytes += e.encodedDataLength ?? 0
    lastActivity = Date.now()
  }
  on("Network.requestWillBeSent", (e) => {
    open.add(e.requestId)
    lastActivity = Date.now()
  })
  on("Network.loadingFinished", settle)
  on("Network.loadingFailed", settle)
  const loaded = event("Page.loadEventFired")
  const { errorText } = await send("Page.navigate", { url: SITE + page })
  if (errorText) throw new Error(`${page}: ${errorText}`)
  await loaded
  while (open.size > 0 || Date.now() - lastActivity < 2000) await Bun.sleep(100)
  const seen = await evaluate("__speed")
  if (!seen.lcp) throw new Error(`${page}: nothing was painted`)

  await throttle(1, 0, -1, -1)
  const blank = event("Page.loadEventFired")
  await send("Page.navigate", { url: "about:blank" })
  await blank
  const indexAfter = await evaluate(BENCHMARK)
  return {
    index: Math.min(indexBefore, indexAfter),
    metrics: {
      lcp: seen.lcp,
      fcp: seen.fcp,
      blocking: blockingTime(seen.tasks, seen.fcp),
      shift: layoutShift(seen.shifts),
      bytes,
    },
  }
}

async function measure(side: Side, page: string): Promise<Measured> {
  const profile = mkdtempSync(join(work, "profile-"))
  // Trust our certificate by its key: ignoring certificate errors altogether
  // would also turn the HTTP cache off.
  const spki = new X509Certificate(certificate!.cert).publicKey.export({
    type: "spki",
    format: "der",
  })
  const browser = start(
    [
      BROWSER,
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      `--ignore-certificate-errors-spki-list=${createHash("sha256").update(spki).digest("base64")}`,
      `--host-resolver-rules=MAP *.arsenyx.com 127.0.0.1:${side.port}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`,
      "about:blank",
    ],
    "ignore",
  )
  const late = Promise.withResolvers<never>()
  const seconds = 90
  const timer = setTimeout(
    () => late.reject(new Error(`no result after ${seconds} s`)),
    seconds * 1000,
  )
  try {
    return await Promise.race([visit(page, profile), late.promise])
  } finally {
    clearTimeout(timer)
    browser.kill()
    await browser.exited
    rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 20,
      retryDelay: 100,
    })
  }
}

// ---------------------------------------------------------------------------
// Measuring and reporting
// ---------------------------------------------------------------------------

/** Share of the CPU in use over the next two seconds. */
async function busyShare(): Promise<number> {
  const times = () =>
    cpus().map(({ times: t }) => [
      t.idle,
      t.idle + t.user + t.nice + t.sys + t.irq,
    ])
  const before = times()
  await Bun.sleep(2000)
  const after = times()
  const sum = (column: number) =>
    after.reduce((n, cpu, i) => n + cpu[column] - before[i][column], 0)
  return 1 - sum(0) / sum(1)
}

/** Waits for a quiet CPU; false when `deadline` comes first. */
async function quietCpu(deadline: number): Promise<boolean> {
  let nextNote = Date.now() + 10_000
  while (Date.now() < deadline) {
    const busy = await busyShare()
    if (busy < MAX_BUSY) return true
    if (Date.now() > nextNote) {
      const left = Math.ceil((deadline - Date.now()) / 60_000)
      console.log(
        `  CPU ${percent(busy)} busy, waiting for under ${percent(MAX_BUSY)} (giving up in ${left} min)`,
      )
      nextNote = Date.now() + 60_000
    }
  }
  return false
}

const percent = (share: number) => `${Math.round(share * 100)}%`
const digits = (metric: Metric, value: number) =>
  (metric === "bytes" ? value / 1024 : value).toFixed(METRICS[metric].digits)
const format = (metric: Metric, value: number) =>
  `${digits(metric, value)} ${METRICS[metric].unit}`.trimEnd()

function report(steady: Run[], sides: Record<Variant, Side>) {
  console.log(`\nA  ${sides.a.name}\nB  ${sides.b.name}`)
  console.log("Median (lowest to highest). Lower is better everywhere.")
  for (const page of PAGES) {
    const values = (variant: Variant, metric: Metric) =>
      steady
        .filter((r) => r.page === page && r.variant === variant)
        .map((r) => r.metrics[metric])
    console.log(
      `\n${pageName(page)}  (${values("a", "lcp").length} + ${values("b", "lcp").length} runs)`,
    )
    for (const metric of Object.keys(METRICS) as Metric[]) {
      const [a, b] = [values("a", metric), values("b", metric)]
      if (!a.length || !b.length) continue
      const cell = (v: number[]) =>
        `${format(metric, median(v))} (${digits(metric, Math.min(...v))} to ${digits(metric, Math.max(...v))})`
      const delta = median(b) - median(a)
      const change = `${Number(digits(metric, delta)) < 0 ? "-" : "+"}${format(metric, Math.abs(delta))}`
      const share = median(a)
        ? ` by ${percent(Math.abs(delta) / median(a))}`
        : ""
      const result = {
        noise: "no real difference, within the noise",
        higher: `B is WORSE${share}`,
        lower: `B is BETTER${share}`,
        "too few runs": "too few runs to tell",
      }[verdict(a, b, METRICS[metric].floor)]
      console.log(
        `  ${METRICS[metric].label.padEnd(9)} A ${cell(a).padEnd(26)} B ${cell(b).padEnd(26)} ${change.padStart(10)}  ${result}`,
      )
    }
  }
}

async function main(): Promise<boolean> {
  const sides = {
    a: await prepare("a", positionals[0] ?? forkPoint("page-speed") ?? "HEAD"),
    b: await prepare("b", positionals[1] ?? null),
  }
  console.log("Recording API answers and images")
  for (const page of PAGES)
    for (const variant of ["a", "b"] as const)
      await measure(sides[variant], page)
  recording = false
  if (broken.length)
    throw new Error(`couldn't record:\n  ${broken.join("\n  ")}`)

  const total = PAGES.length * 2 * RUNS
  const deadline = Date.now() + MAX_MINUTES * 60_000
  const runs: Run[] = []
  let gaveUp = false
  let failures = 0
  for (;;) {
    const steady = steadyRuns(runs)
    const next = nextRun(steady, PAGES, RUNS)
    if (!next) break
    if (!(await quietCpu(deadline))) {
      gaveUp = true
      break
    }
    const side = `${next.variant.toUpperCase()} ${pageName(next.page)}`
    let result: Run
    try {
      const { page, variant } = next
      result = { page, variant, ...(await measure(sides[variant], page)) }
    } catch (error) {
      if (stopping || ++failures > MAX_FAILURES) throw error
      console.warn(`  ${side} failed, repeating: ${(error as Error).message}`)
      continue
    }
    runs.push(result)
    const kept = steadyRuns(runs)
    console.log(
      `  ${kept.length}/${total}  ${side}: LCP ${format("lcp", result.metrics.lcp)}, benchmark index ${result.index}${kept.includes(result) ? "" : " (too slow, repeating)"}`,
    )
  }

  const steady = steadyRuns(runs)
  if (steady.length) report(steady, sides)
  console.log(
    `\n${runs.length} runs, ${runs.length - steady.length} dropped for a low benchmark index` +
      (runs.length ? ` (best ${Math.max(...runs.map((r) => r.index))})` : ""),
  )
  if (missing.size)
    console.warn(
      `Not recorded, answered with a 504:\n  ${[...missing].join("\n  ")}`,
    )
  if (gaveUp)
    console.error(
      `✗ Gave up after ${MAX_MINUTES} minutes with ${steady.length} of ${total} runs: this machine is too busy. Try again when it is quiet, or raise --max-busy or --max-minutes.`,
    )
  return !gaveUp
}

let ok = false
try {
  ok = await main()
} catch (error) {
  // A stop also ends the children, which fails whatever was waiting for them.
  if (!stopping) console.error(`✗ ${(error as Error).message}`)
} finally {
  console.log("Removing the temporary builds")
  await cleanup()
}
process.exit(ok ? 0 : 1)
