import { ZAW_GRIPS, ZAW_LINKS } from "@arsenyx/shared/warframe/zaw-data"
import { useQuery } from "@tanstack/react-query"

import { modularQuery } from "@/lib/queries/modular-query"
import { zawImagesQuery } from "@/lib/queries/zaw-images-query"

import { PartPickerCard } from "./component-part-picker"

const LINK_OPTIONS = ZAW_LINKS.map((l) => ({ name: l.name }))

interface ZawComponents {
  grip: string
  link: string
}

interface ZawComponentSelectorProps {
  components: ZawComponents
  onChange?: (components: ZawComponents) => void
  readOnly?: boolean
}

export function ZawComponentSelector({
  components,
  onChange,
  readOnly = false,
}: ZawComponentSelectorProps) {
  const { data: zawImages } = useQuery(zawImagesQuery)
  const { data: modular } = useQuery(modularQuery)
  const gripOptions = ZAW_GRIPS.map(({ name }) => {
    const grip = modular?.zaw.grips[name]
    return { name, hint: grip && (grip.twoHanded ? "2H" : "1H") }
  })

  return (
    <div className="flex items-start gap-2 sm:gap-3">
      <PartPickerCard
        label="Grip"
        value={components.grip}
        options={gripOptions}
        onChange={(grip) => onChange?.({ ...components, grip })}
        readOnly={readOnly}
        images={zawImages}
      />
      <PartPickerCard
        label="Link"
        value={components.link}
        options={LINK_OPTIONS}
        onChange={(link) => onChange?.({ ...components, link })}
        readOnly={readOnly}
        images={zawImages}
      />
    </div>
  )
}
