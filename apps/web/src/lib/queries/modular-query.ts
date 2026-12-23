import {
  CATALOG_FILES,
  catalogUrl,
} from "@arsenyx/shared/warframe/catalog-files"
import type { ModularData } from "@arsenyx/shared/warframe/types"

import { staticDataQuery } from "./static-data-query"

/** Kitgun/Zaw per-combination stat tables, reconstructed at build time from
 *  the wiki's Module:Modular/data (see scripts/build/merge-modular.ts). The
 *  item sidebar computes a modular weapon's stats from them and the selected
 *  parts. */
export const modularQuery = staticDataQuery<ModularData>(
  catalogUrl(CATALOG_FILES.modular),
  "failed to load modular weapon data",
)
