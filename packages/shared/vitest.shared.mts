import { readdirSync, readFileSync } from "node:fs"
import { availableParallelism } from "node:os"
import { resolve } from "node:path"

import { configDefaults, type ViteUserConfig } from "vitest/config"

/** Tests that replace modules, globals or timers, or need a DOM. They would leak
 *  into the next file of a reused worker, so each gets its own. */
const NEEDS_ISOLATION =
  /\bvi\.(mock|doMock|hoisted|resetModules|stubGlobal|stubEnv|spyOn|useFakeTimers|setSystemTime)\b|@vitest-environment|\b(globalThis|window|process\.env)(\.\w+|\[[^\]]+\])\s*=[^=]/

const TEST_FILE = /\.test\.tsx?$/

/** Files tests read from disk or resolve through. `--changed` follows imports
 *  only, so a change to one of these runs the workspace's whole suite. */
const FULL_RUN_TRIGGERS = [
  "**/vitest.shared.mts",
  "**/bun.lock",
  "**/patches/**",
  "**/apps/web/public/**",
  // worker/index.test.ts reads the /builds/ routes from routeTree.gen.ts.
  "**/apps/web/src/routes/**/builds?(_).*",
  // routes/search-config.test.ts compares these two as text.
  "**/apps/api/scripts/migrations/**",
  "**/apps/api/src/routes/_build-list.ts",
  // The Prisma client generated from it is gitignored.
  "**/apps/api/prisma/schema.prisma",
]

/** Starting a worker and importing the app costs far more CPU than the tests
 *  do, so files that leave no state behind share a few workers. */
export function sharedWorkerProjects(
  root: string,
  dirs: string[],
): ViteUserConfig["test"] {
  const files = dirs.flatMap((dir) =>
    readdirSync(resolve(root, dir), { recursive: true, encoding: "utf8" })
      .filter((f) => TEST_FILE.test(f))
      .map((f) => `${dir}/${f.replaceAll("\\", "/")}`),
  )
  const isolated = files.filter((f) =>
    NEEDS_ISOLATION.test(readFileSync(resolve(root, f), "utf8")),
  )
  const include = dirs.map((dir) => `${dir}/**/*.test.{ts,tsx}`)
  const projects = [
    {
      extends: true as const,
      test: { name: "reused", include, exclude: isolated, isolate: false },
    },
    // An empty `include` would fall back to Vitest's default glob.
    ...(isolated.length > 0
      ? [
          {
            extends: true as const,
            test: { name: "isolated", include: isolated },
          },
        ]
      : []),
  ]
  return {
    // The three workspaces run at once, and so do gates in other worktrees.
    maxWorkers: Math.max(1, Math.min(4, availableParallelism() - 1)),
    forceRerunTriggers: [
      ...configDefaults.forceRerunTriggers,
      ...FULL_RUN_TRIGGERS,
    ],
    projects,
  }
}
