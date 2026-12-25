/** `bun run stop`: kill whatever listens on the dev ports (Vite and its fallback, the API). */

const PORTS = [5173, 5174, 8787]
const WINDOWS = process.platform === "win32"

const run = (...cmd: string[]) => Bun.spawnSync(cmd).stdout.toString().trim()

function listeners(port: number): number[] {
  const pids = WINDOWS
    ? run("netstat", "-ano") // `-p TCP` would leave out IPv6, where Vite listens
        .split("\n")
        .map((line) => line.trim().split(/\s+/))
        .filter(
          // A listener's remote port is 0; the state column is translated.
          ([proto, local, remote]) =>
            proto === "TCP" &&
            local?.endsWith(`:${port}`) &&
            remote?.endsWith(":0"),
        )
        .map((columns) => columns.at(-1))
    : run("lsof", "-t", `-iTCP:${port}`, "-sTCP:LISTEN").split("\n")
  return [...new Set(pids.map(Number).filter((pid) => pid > 0))]
}

/** Wrangler starts a new workerd when its workerd dies, so it has to go first. */
function wranglerOf(pid: number): number[] {
  const [name, parent] = (
    WINDOWS
      ? run(
          "powershell",
          "-NoProfile",
          "-Command",
          `$p = Get-CimInstance Win32_Process -Filter ProcessId=${pid}; "$($p.Name) $($p.ParentProcessId)"`,
        )
      : run("ps", "-o", "comm=,ppid=", "-p", String(pid))
  ).split(/\s+/)
  return name?.includes("workerd") && Number(parent) > 1 ? [Number(parent)] : []
}

function kill(pid: number) {
  try {
    process.kill(pid, "SIGKILL")
  } catch {} // already gone, e.g. with its parent
}

for (const port of PORTS) {
  const pids = listeners(port)
  for (const pid of pids) [...wranglerOf(pid), pid].forEach(kill)
  console.log(
    pids.length
      ? `Stopped port ${port} (PID ${pids.join(", ")})`
      : `Port ${port} already free`,
  )
}
