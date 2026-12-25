import { useQuery, type QueryClient } from "@tanstack/react-query"

import type { ItemsIndex } from "@/lib/catalog"
import { imageMapQuery, itemImagesQuery } from "@/lib/queries/image-map-query"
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
 * (e.g. a vaulted/removed item). Backed by the items index or the full image
 * map when the page already holds one, else by the small `item-images.json`;
 * all three carry the same item images. Until one is cached the stored URL
 * renders, so a page that warms none of them in its loader downloads both the
 * old image and the current one.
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
  const { data: fromMap } = useQuery({ ...imageMapQuery, enabled: false })
  const held = fromIndex ?? fromMap
  const { data: itemImages } = useQuery({ ...itemImagesQuery, enabled: !held })
  const images = held ?? itemImages
  return (uniqueName, fallback) =>
    (uniqueName ? images?.[uniqueName] : undefined) ?? fallback ?? undefined
}

/** Warms what {@link useItemImage} reads, unless the page already holds one of
 *  its other sources. Never rejects. */
export async function prefetchItemImages(
  queryClient: QueryClient,
): Promise<void> {
  if (
    queryClient.getQueryData(itemsIndexQuery.queryKey) ||
    queryClient.getQueryData(imageMapQuery.queryKey)
  )
    return
  await queryClient.prefetchQuery(itemImagesQuery)
}
