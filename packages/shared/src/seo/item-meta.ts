// Item-page head, shared by the client route and the edge Worker.

import { getCategoryLabel } from "../warframe/categories"
import type { PageHead } from "./head"
import { clampCodePoints, collapseWhitespace, getItemUrl } from "./site"

const MAX = 160

export function itemMetaDescription(
  item: { name: string; description?: string | null },
  categoryLabel: string,
): string {
  if (!item.description)
    return `Plan and share ${item.name} (${categoryLabel}) builds with mods, arcanes, and stats on Arsenyx.`
  return clampCodePoints(
    `${collapseWhitespace(item.description)} Plan and share ${item.name} builds on Arsenyx.`,
    MAX,
  )
}

export function itemHead(
  item: { name: string; description?: string; imageName?: string | null },
  category: string,
  slug: string,
): PageHead {
  return {
    title: `${item.name} Builds`,
    description: itemMetaDescription(item, getCategoryLabel(category)),
    canonicalPath: getItemUrl(category, slug),
    image: item.imageName,
  }
}
