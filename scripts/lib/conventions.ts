/**
 * "Go through the owner" rules: a pattern may appear only in the files that own
 * the concern. Each rule replaced a line of CLAUDE.md prose; `why` is what the
 * checker prints, so the reason reaches whoever trips it.
 */

export type ConventionRule = {
  /** Path prefix (repo-relative, forward slashes) the rule scans. */
  root: string
  pattern: RegExp
  /** Repo-relative files allowed to match. */
  allow: readonly string[]
  why: string
}

// A module-scope declaration (column 0 after oxfmt) holding I/O state: a
// promise, a DB client, or the result of awaiting/fetching at import time.
const MODULE_SCOPE_IO =
  /^(export\s+)?(const|let|var)\s+\w+[^=]*(=\s*(await\b|new\s+(PrismaClient|Pool|Client)\b|.*\bfetch\(|.*\.connect\()|:[^=]*\b(Promise|PrismaClient|Pool)\b)/
const MODULE_SCOPE_WHY =
  "Module scope holds settled values only: Workers ties I/O to the request that started it, so a promise or DB client shared across requests hangs. Create it per request."

export const CONVENTION_RULES: readonly ConventionRule[] = [
  {
    root: "apps/api/src/",
    pattern: MODULE_SCOPE_IO,
    allow: [],
    why: MODULE_SCOPE_WHY,
  },
  {
    root: "apps/web/worker/",
    pattern: MODULE_SCOPE_IO,
    allow: [],
    why: MODULE_SCOPE_WHY,
  },
  {
    root: "apps/api/src/",
    pattern: /\bc\.req\.json\(/,
    allow: [],
    why: "Parse bodies with parseJsonBody (lib/validate.ts): bare c.req.json() buffers the whole body before any size check.",
  },
  {
    root: "apps/api/src/",
    pattern: /\.build\.delete(Many)?\(/,
    allow: ["apps/api/src/routes/_build-snapshot.ts"],
    why: "Delete builds through deleteBuild (routes/_build-snapshot.ts): it writes the BuildDeletion tombstone and invalidates the KV snapshot.",
  },
  {
    root: "apps/api/src/",
    pattern: /\bpurgeEdge\(/,
    allow: [
      "apps/api/src/lib/edge-cache.ts",
      "apps/api/src/routes/_build-snapshot.ts",
    ],
    why: "Invalidate builds with invalidateBuilds / deleteBuild (routes/_build-snapshot.ts): a bare purgeEdge leaves the 24 h KV snapshot serving stale content.",
  },
  {
    root: "apps/web/src/",
    pattern: /\b(localStorage|sessionStorage)\s*[.[]/,
    allow: [
      "apps/web/src/lib/util/storage.ts",
      // The inline theme-before-mount script runs before any module loads.
      "apps/web/src/lib/html-head.ts",
    ],
    why: "Use lib/util/storage.ts: it handles private-mode and quota failures that a direct call throws on.",
  },
  {
    root: "apps/web/src/",
    pattern: /\bqueryKey:\s*\[\s*["'`]/,
    allow: ["apps/web/src/lib/queries/static-data-query.ts"],
    why: "Take query keys from the resource's key factory (buildKeys, orgKeys, …) so invalidation can find them.",
  },
  {
    root: "apps/web/src/",
    pattern: /addEventListener\(\s*["']keydown["']/,
    allow: [
      "apps/web/src/lib/hooks/hotkeys.ts",
      // Element-scoped: live only while a slot menu / drag is active.
      "apps/web/src/components/build-loadout/mod-slot.tsx",
      "apps/web/src/components/build-loadout/use-drag-gesture.ts",
    ],
    why: "Register site-wide shortcuts as a HOTKEYS entry + useHotkey (lib/hooks/hotkeys.ts); element-local keys go in that element's onKeyDown.",
  },
]

export type ConventionViolation = { line: number; rule: ConventionRule }

export function findConventionViolations(
  file: string,
  src: string,
): ConventionViolation[] {
  const out: ConventionViolation[] = []
  for (const rule of CONVENTION_RULES) {
    if (!file.startsWith(rule.root) || rule.allow.includes(file)) continue
    if (/\.test\.tsx?$/.test(file)) continue
    src.split("\n").forEach((text, i) => {
      const code = text.replace(/^\s*(\*|\/\/).*$/, "")
      if (rule.pattern.test(code)) out.push({ line: i + 1, rule })
    })
  }
  return out
}
