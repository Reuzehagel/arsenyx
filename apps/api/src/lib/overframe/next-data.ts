interface ExtractedOverframeData {
  buildString?: string
  slots?: unknown
  itemName?: string
  formaCount?: number
  pageTitle?: string
  guideDescription?: string
  helminthAbility?: {
    slotIndex: number
    uniqueName: string
  }
}

/**
 * Depth-first search of a parsed JSON tree: the first non-null `visit(key,
 * value)` over every object entry. A `seen` set guards against cycles.
 */
function findFirst<T>(
  obj: unknown,
  visit: (key: string, value: unknown) => T | null,
): T | undefined {
  const seen = new Set<unknown>()

  function walk(value: unknown): T | undefined {
    if (!value || typeof value !== "object" || seen.has(value)) return undefined
    seen.add(value)
    if (Array.isArray(value)) {
      for (const v of value) {
        const res = walk(v)
        if (res) return res
      }
      return undefined
    }
    for (const [k, v] of Object.entries(value)) {
      const res = visit(k, v) ?? walk(v)
      if (res) return res
    }
    return undefined
  }

  return walk(obj)
}

function findFirstString(
  obj: unknown,
  predicate: (key: string, value: string) => boolean,
): string | undefined {
  return findFirst(obj, (k, v) =>
    typeof v === "string" && predicate(k, v) ? v : null,
  )
}

function readPath(obj: unknown, path: string[]): unknown {
  let current = obj
  for (const segment of path) {
    if (!current || typeof current !== "object") return undefined
    current = (current as Record<string, unknown>)[segment]
  }
  return current
}

function readStringAtPath(obj: unknown, path: string[]): string | undefined {
  const value = readPath(obj, path)
  return typeof value === "string" ? value.trim() || undefined : undefined
}

function parseHelminthAbility(
  value: unknown,
): { slotIndex: number; uniqueName: string } | null {
  if (Array.isArray(value)) {
    const slotIndex = Number(value[0])
    const uniqueName = typeof value[1] === "string" ? value[1] : undefined

    if (Number.isInteger(slotIndex) && uniqueName) {
      return { slotIndex, uniqueName }
    }
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>
    const slotIndex = Number(
      record.slotIndex ?? record.slot_index ?? record.slot,
    )
    const uniqueName =
      typeof record.uniqueName === "string"
        ? record.uniqueName
        : typeof record.unique_name === "string"
          ? record.unique_name
          : typeof record.path === "string"
            ? record.path
            : typeof record.ability === "string"
              ? record.ability
              : undefined

    if (Number.isInteger(slotIndex) && uniqueName) {
      return { slotIndex, uniqueName }
    }
  }

  return null
}

/**
 * Extract build data from an already-parsed `__NEXT_DATA__` object. The
 * paste/bookmarklet import path reads the JSON straight off the user's loaded Overframe tab (which has
 * already cleared Cloudflare's challenge), so it never has HTML to regex.
 */
export function extractOverframeData(
  nextData: unknown,
): ExtractedOverframeData {
  if (!nextData) return {}

  const buildString = findFirstString(nextData, (k, v) => {
    const lower = k.toLowerCase()
    if (
      lower !== "buildstring" &&
      lower !== "build_string" &&
      lower !== "build"
    )
      return false
    // We only want a base64-ish string; "build" could be many things.
    // Overframe build strings are usually fairly long and mostly base64url chars.
    return v.length > 20 && /^[A-Za-z0-9_\-+/=]+$/.test(v)
  })

  const slots = findFirst(nextData, (k, v) =>
    k === "slots" && Array.isArray(v) ? (v as unknown[]) : null,
  )

  const itemName = findFirstString(nextData, (k, v) => {
    const lower = k.toLowerCase()
    if (lower !== "name" && lower !== "itemname" && lower !== "item_name")
      return false
    // Avoid matching random unrelated names.
    return v.length >= 3 && v.length <= 60
  })

  // Pinned path — Overframe embeds many `formas` numbers in __NEXT_DATA__
  // (sibling builds, related builds), so a tree walk picks the wrong one.
  const formaPath = ["props", "pageProps", "data", "formas"]
  const formas = readPath(nextData, formaPath)

  const pageTitle = readStringAtPath(nextData, [
    "props",
    "pageProps",
    "data",
    "title",
  ])

  // Two copies of the guide live in __NEXT_DATA__: `data.description` is the
  // plain author text; `guideMarkdown` is the same prose with Overframe's
  // internal item links woven in. Prefer the plain copy; either way the web
  // importer's `normalizeOverframeGuide` sanitizes Overframe-specific markup
  // before it's rendered.
  const guideMarkdown = readStringAtPath(nextData, [
    "props",
    "pageProps",
    "guideMarkdown",
  ])
  const guideDescription =
    readStringAtPath(nextData, ["props", "pageProps", "data", "description"]) ??
    guideMarkdown

  const helminthAbility = findFirst(nextData, (k, v) =>
    /^helminth_?ability$/i.test(k) ? parseHelminthAbility(v) : null,
  )

  return {
    buildString,
    slots,
    itemName,
    formaCount:
      typeof formas === "number" && Number.isFinite(formas)
        ? formas
        : undefined,
    pageTitle,
    guideDescription,
    helminthAbility,
  }
}
