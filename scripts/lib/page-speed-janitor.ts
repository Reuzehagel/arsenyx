/**
 * Cleans up after scripts/page-speed.ts, which starts it detached and holds its
 * stdin open. When that closes, however the script ended, this stops the
 * processes still running, then removes the temp folder and its worktrees.
 *
 * A process of its own because the script can't be sure of doing it: on Ctrl+C
 * in Windows, `bun run` exits at once and takes the script with it.
 *
 * stdin: "+<pid>" for a process that started, "-<pid>" for one that ended.
 */

import { rmSync } from "node:fs"
import { createInterface } from "node:readline"

import { git } from "./repo"

const work = process.argv[2]
const running = new Set<number>()

for await (const line of createInterface({ input: process.stdin })) {
  const pid = Number(line.slice(1))
  if (line.startsWith("+")) running.add(pid)
  else running.delete(pid)
}

for (const pid of running) {
  try {
    process.kill(pid)
  } catch {} // already gone
}
try {
  rmSync(work, {
    recursive: true,
    force: true,
    maxRetries: 20, // Windows frees a stopped process's files a moment later
    retryDelay: 100,
  })
} finally {
  git(["worktree", "prune"]) // forget the worktrees that were in there
}
