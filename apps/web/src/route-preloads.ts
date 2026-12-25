import {
  CATALOG_FILES,
  ITEM_DETAIL_DIR,
} from "@arsenyx/shared/warframe/catalog-files"

/** Catalog files each route needs, which vite.config.ts preloads from
 *  index.html so they download alongside the JS bundle (see
 *  routePreloadScript for the path syntax). route-preloads.test.ts checks it
 *  against the loaders. */
export const ROUTE_DATA_FILES = {
  "/": [CATALOG_FILES.itemsIndex],
  "/builds": [CATALOG_FILES.itemImages],
  "/create": [
    CATALOG_FILES.mods,
    CATALOG_FILES.arcanes,
    CATALOG_FILES.helminthAbilities,
    CATALOG_FILES.incarnonAdapterImages,
    CATALOG_FILES.modConflicts,
  ],
  "/builds/*": [CATALOG_FILES.imageMap, CATALOG_FILES.modConflicts],
  // `*` is the rest of the path: `<category>/<slug>`.
  "/browse/*": [`${ITEM_DETAIL_DIR}/*.json`],
}
