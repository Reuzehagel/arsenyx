import type { SavedVariant } from "@arsenyx/shared/warframe/build-data"
import { useMemo } from "react"

import type { DetailItem } from "@/lib/catalog"

import { deriveFormAxis, withForm, type FormAxis } from "./form-axis"

/** The twin-frame form axis for the active variant, plus `effectiveItem`: the
 *  item with the active form's abilities and innate polarities. No-op for normal frames. */
export function useFormAxis(
  item: DetailItem,
  variants: SavedVariant[],
  activeIndex: number,
): FormAxis & { effectiveItem: DetailItem } {
  const axis = useMemo(
    () => deriveFormAxis(item, variants, activeIndex),
    [item, variants, activeIndex],
  )
  const effectiveItem = useMemo(
    () => withForm(item, axis.activeFormIndex),
    [item, axis.activeFormIndex],
  )
  return { ...axis, effectiveItem }
}
