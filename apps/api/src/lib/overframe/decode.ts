import type { OverframeSlotType } from "@arsenyx/shared/warframe/overframe-slots"

interface OverframeDecodedSlot {
  overframeId: string
  rank: number
  slotType: OverframeSlotType
  /** Index within its type (normal: 0-7). */
  slotIndex: number
}

function decodeBase64ToUtf8(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/")
  const padLen = (4 - (normalized.length % 4)) % 4
  const padded = normalized + "=".repeat(padLen)
  return Buffer.from(padded, "base64").toString("utf8")
}

function coerceSlotArray(
  raw: unknown,
): Array<{ id: string; rank: number }> | null {
  // Overframe buildstring formats vary. This tries a few likely structures.
  // Accepted shapes:
  // - [{id: "5924", rank: 10}, ...]
  // - [["5924", 10], ...]
  // - { slots: [...] }
  if (!raw) return null

  if (typeof raw === "object" && !Array.isArray(raw)) {
    const maybeSlots = (raw as Record<string, unknown>).slots
    if (maybeSlots) return coerceSlotArray(maybeSlots)
  }

  if (!Array.isArray(raw)) return null

  const out: Array<{ id: string; rank: number }> = []

  for (const entry of raw) {
    if (!entry) continue
    if (Array.isArray(entry) && entry.length >= 2) {
      const id = String(entry[0])
      const rank = Number(entry[1])
      if (id && Number.isFinite(rank)) out.push({ id, rank })
      continue
    }

    if (typeof entry === "object") {
      const obj = entry as Record<string, unknown>
      const idVal = obj.id ?? obj.modId ?? obj.itemId ?? obj["0"] // last resort
      const rankVal = obj.rank ?? obj.level ?? obj["1"]
      if (idVal === undefined || rankVal === undefined) continue
      // A nested object would stringify to "[object Object]"; skip it instead.
      const id =
        typeof idVal === "string" || typeof idVal === "number"
          ? String(idVal)
          : ""
      const rank = Number(rankVal)
      if (id && Number.isFinite(rank)) out.push({ id, rank })
      continue
    }
  }

  return out.length > 0 ? out : null
}

function assignSlotTypes(
  slots: Array<{ id: string; rank: number }>,
): OverframeDecodedSlot[] {
  // Overframe puts the special slots first; the entry count tells which it has.
  const lead: OverframeSlotType[] =
    slots.length === 10
      ? ["aura", "exilus"]
      : slots.length === 9
        ? ["exilus"]
        : []
  return slots.map(({ id, rank }, i) => ({
    overframeId: id,
    rank,
    slotType: lead[i] ?? "normal",
    slotIndex: i < lead.length ? 0 : i - lead.length,
  }))
}

export function decodeOverframeBuildString(
  buildString: string,
): OverframeDecodedSlot[] {
  let raw: unknown
  try {
    raw = JSON.parse(decodeBase64ToUtf8(buildString))
  } catch {
    return []
  }

  const coerced = coerceSlotArray(raw)
  return coerced ? assignSlotTypes(coerced) : []
}
