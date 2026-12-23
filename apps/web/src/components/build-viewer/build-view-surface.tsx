import { formOf, resolveVariantMode } from "@arsenyx/shared/warframe/variants"
import { useState } from "react"

import { BuildSurface } from "@/components/build-loadout/build-surface"
import { VariantTabs } from "@/components/build-loadout/variant-tabs"

import type { BuildView } from "./use-build-view"

/** The read-only loadout with its variant tabs. */
export function BuildViewSurface({
  view,
  embed = false,
  onSelectVariant,
}: {
  view: BuildView
  embed?: boolean
  onSelectVariant: (index: number) => void
}) {
  const { variants, extras, capacity } = view
  const { activeFormIndex, formNames, formVariants, formActiveLocalIndex } =
    view.formAxis
  const [polarityView, setPolarityView] = useState(false)
  const multiVariant = variants.length > 1 || formNames !== undefined

  const selectForm = (formIndex: number) => {
    const target = variants.findIndex((v) => formOf(v) === formIndex)
    if (target >= 0) onSelectVariant(target)
  }

  return (
    <BuildSurface
      embed={embed}
      item={view.item}
      category={view.category}
      layout={view.layout}
      loadout={view.loadout}
      arcaneConfig={view.arcaneConfig}
      sidebarProps={{ extras, capacity }}
      conflicts={view.conflicts}
      createdAt={view.build.createdAt}
      polarityView={polarityView}
      onPolarityViewChange={setPolarityView}
      topBarLayout={multiVariant ? "centered" : "popover-only"}
      topBar={
        multiVariant && (
          <VariantTabs
            variants={formVariants.map((f) => f.v)}
            activeIndex={formActiveLocalIndex}
            onSelect={(local) =>
              onSelectVariant(formVariants[local].globalIndex)
            }
            formNames={formNames}
            activeFormIndex={activeFormIndex}
            onSelectForm={selectForm}
            note={
              resolveVariantMode(view.savedAll) === "independent"
                ? "Each variant has its own forma and Archon Shards"
                : undefined
            }
          />
        )
      }
    />
  )
}
