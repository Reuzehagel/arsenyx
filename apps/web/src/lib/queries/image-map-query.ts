import {
  CATALOG_FILES,
  catalogUrl,
} from "@arsenyx/shared/warframe/catalog-files"

import { staticDataQuery } from "./static-data-query"

/**
 * `uniqueName → current imageName` for every catalog entity a saved build can
 * reference (items, mods, arcanes, helminth abilities). Used to re-resolve
 * build images at render time, since a build's stored `imageName` rots across
 * image-scheme changes. Tiny vs. the full catalogs (mods-all.json is ~1.2 MB),
 * so a build page can refresh every image without that download.
 */
export const imageMapQuery = staticDataQuery<Record<string, string>>(
  catalogUrl(CATALOG_FILES.imageMap),
  "failed to load image map",
)

/** The items' part of {@link imageMapQuery}: all that a list of builds shows,
 *  at a third of the size. */
export const itemImagesQuery = staticDataQuery<Record<string, string>>(
  catalogUrl(CATALOG_FILES.itemImages),
  "failed to load item images",
)
