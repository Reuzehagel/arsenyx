import { CATALOG_FILES } from "@arsenyx/shared/warframe/catalog-files"

/** Catalog files each route needs, which vite.config.ts preloads from
 *  index.html so they download alongside the JS bundle (see
 *  routePreloadScript for the path syntax). route-preloads.test.ts checks it
 *  against the loaders. */
export const ROUTE_DATA_FILES = {
  // Build cards (useItemImage) fetch image-map only after the build list
  // arrives; preloading it removes that waterfall.
  "/": [CATALOG_FILES.itemsIndex, CATALOG_FILES.imageMap],
  "/builds": [CATALOG_FILES.imageMap],
  "/create": [
    CATALOG_FILES.mods,
    CATALOG_FILES.arcanes,
    CATALOG_FILES.helminthAbilities,
    CATALOG_FILES.incarnonAdapterImages,
    CATALOG_FILES.modConflicts,
  ],
  "/builds/*": [CATALOG_FILES.imageMap, CATALOG_FILES.modConflicts],
}
