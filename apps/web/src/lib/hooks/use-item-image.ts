import { useQuery } from "@tanstack/react-query"

import type { ItemsIndex } from "@/lib/catalog"
import { imageMapQuery } from "@/lib/queries/image-map-query"
import { itemsIndexQuery } from "@/lib/queries/items-index-query"

// Module-level so its identity is stable: react-query re-runs an inline
// `select` on every render.
function imagesByUniqueName(index: ItemsIndex): Record<string, string> {
  const images: Record<string, string> = {}
  for (const items of Object.values(index))
    for (const item of items)
      if (item.imageName) images[item.uniqueName] = item.imageName
  return images
}

/**
 * Resolve a catalog entity's CURRENT image by `uniqueName`.
 *
 * Builds persist a denormalized `imageName` captured at save time. That string
 * rots whenever the image-naming/hosting scheme changes (content-hashes →
 * canonical names → our hashed R2 URLs), so trusting it shows broken
 * placeholders for older/imported builds. `uniqueName` is DE's stable id, so we
 * look the live URL up by it and fall back to the stored value only on a miss
 * (e.g. a vaulted/removed item). Backed by the items index when a page already
 * holds it, else by the compact `image-map.json`; both carry the same item
 * images. Until one is cached the stored URL renders, so a page that warms
 * neither in its loader downloads both the old image and the current one.
 */
export function useItemImage(): (
  uniqueName: string | undefined,
  fallback?: string | null,
) => string | undefined {
  const { data: fromIndex } = useQuery({
    ...itemsIndexQuery,
    enabled: false,
    select: imagesByUniqueName,
  })
  const { data: fromMap } = useQuery({ ...imageMapQuery, enabled: !fromIndex })
  const images = fromIndex ?? fromMap
  return (uniqueName, fallback) =>
    (uniqueName ? images?.[uniqueName] : undefined) ?? fallback ?? undefined
}
