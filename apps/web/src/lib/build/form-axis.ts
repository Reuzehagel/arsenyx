import type { SavedVariant } from "@arsenyx/shared/warframe/build-data"
import type { FrameForm, Ability } from "@arsenyx/shared/warframe/types"
import { formOf } from "@arsenyx/shared/warframe/variants"

/**
 * Twin-frames (e.g. Sirius & Orion) ship as ONE catalog entity with two
 * switchable "forms" sharing the frame but differing in abilities, Helminth,
 * polarities, and the build variants attached to each. Form is the top axis:
 * each form owns its own variant budget. A variant's `formIndex` selects its
 * form (absent / 0 = primary). Shards are per-variant (not per-form).
 *
 * Either brother can be the "Primary Son" who holds the subsumed ability —
 * the player picks — so Helminth is allowed on whichever form a variant builds.
 */
export interface FormAxis {
  /** The form the active variant builds (0 = primary). */
  activeFormIndex: number
  /** Short toggle labels — DE names the controlled form first in the combined
   *  name ("Sirius & Orion" → "Sirius"). Undefined for normal frames. */
  formNames: string[] | undefined
  /** Active form's variants paired with their flat-array global index — feeds
   *  the variant bar/tabs (which index locally) and maps back to global. */
  formVariants: { v: SavedVariant; globalIndex: number }[]
  /** The active variant's index within `formVariants` (local space). */
  formActiveLocalIndex: number
}

/** Item fields a form overrides. */
type FormFields = {
  forms?: FrameForm[]
  abilities?: Ability[]
  polarities?: string[]
  auraPolarity?: string | string[] | null
  exilusPolarity?: string | null
}

/**
 * The item as seen by form `formIndex`: its own abilities, and its own innate
 * polarities, since twin-frame forms have separate upgrade menus (Sirius aura =
 * Vazarin, Orion aura = Naramon). A half with none falls back to empty (never
 * the other half's). Normal frames get the same `item` reference back.
 */
export function withForm<T extends FormFields>(item: T, formIndex: number): T {
  const forms = item.forms
  if (!forms || forms.length < 2) return item
  const form = forms[formIndex]
  return {
    ...item,
    abilities: form?.abilities ?? item.abilities,
    polarities: form?.polarities ?? [],
    auraPolarity: form?.auraPolarity ?? null,
    exilusPolarity: form?.exilusPolarity ?? null,
  }
}

export function deriveFormAxis(
  item: { forms?: FrameForm[] },
  variants: SavedVariant[],
  activeIndex: number,
): FormAxis {
  const forms = item.forms
  const active = variants[activeIndex]
  const activeFormIndex = active ? formOf(active) : 0
  const formVariants = variants
    .map((v, globalIndex) => ({ v, globalIndex }))
    .filter(({ v }) => formOf(v) === activeFormIndex)
  return {
    activeFormIndex,
    formNames:
      forms && forms.length > 1
        ? forms.map((f) => f.name.split(/\s*&\s*/)[0])
        : undefined,
    formVariants,
    formActiveLocalIndex: Math.max(
      0,
      formVariants.findIndex((f) => f.globalIndex === activeIndex),
    ),
  }
}
