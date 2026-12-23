import {
  FOCUS_SCHOOLS,
  operatorAmpLabel,
} from "@arsenyx/shared/warframe/operator-loadout"
import type { BrowseCategory } from "@arsenyx/shared/warframe/types"
import { isZawItem } from "@arsenyx/shared/warframe/zaw-data"
import { useQuery } from "@tanstack/react-query"
import { ExternalLink } from "lucide-react"
import { type ReactNode, Suspense } from "react"

import { AbilityRow } from "@/components/build-loadout/ability-icon"
import { DAMAGE_TYPE_ICON } from "@/components/build-loadout/damage-style"
import {
  IncarnonTierGrid,
  IncarnonTierGridSkeleton,
} from "@/components/build-loadout/incarnon-controls"
import { ShardSlot } from "@/components/build-loadout/shard-controls"
import { TapPopover } from "@/components/build-loadout/tap-popover"
import type { ExtrasState } from "@/lib/build/extras"
import type { DetailItem } from "@/lib/catalog"
import { getImageUrl } from "@/lib/image-url"
import { kitgunImagesQuery } from "@/lib/queries/kitgun-images-query"
import { zawImagesQuery } from "@/lib/queries/zaw-images-query"
import type { AbilityTotals } from "@/lib/stats/ability-stats"
import type { DamageType } from "@/lib/stats/types"
import { cn } from "@/lib/util/utils"

/** The bar above the embed's loadout: the item, whichever extras it has, and a
 *  link to the full page. */
export function EmbedStrip({
  item,
  category,
  extras,
  abilityTotals,
  slug,
}: {
  item: DetailItem
  category: BrowseCategory
  extras: ExtrasState
  /** The build's ability totals; stats are hidden without them. */
  abilityTotals?: AbilityTotals
  slug: string
}) {
  const { shards, zawComponents, kitgunComponents, lichBonusElement } = extras
  const abilities = item.abilities ?? []
  const isWarframe = category === "warframes"

  const parts: ReactNode[] = []
  if (isWarframe && (abilities.length > 0 || shards.some(Boolean)))
    parts.push(
      <div
        key="frame"
        className="flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-2 md:w-auto md:flex-1"
      >
        {abilities.length > 0 && (
          <div className="flex shrink-0 items-center gap-1.5">
            <AbilityRow
              abilities={abilities}
              helminth={extras.helminth}
              totals={abilityTotals}
            />
          </div>
        )}
        <div className="flex shrink-0 items-center gap-1.5">
          {shards.map((shard, i) => (
            <ShardSlot key={i} shard={shard} />
          ))}
        </div>
      </div>,
    )
  if (category === "melee" && isZawItem(item) && zawComponents)
    parts.push(<ZawParts key="zaw" {...zawComponents} />)
  if ((category === "primary" || category === "secondary") && kitgunComponents)
    parts.push(<KitgunParts key="kitgun" {...kitgunComponents} />)
  if (extras.incarnonEnabled && extras.incarnonPerks.some(Boolean))
    parts.push(
      <Suspense key="incarnon" fallback={<IncarnonTierGridSkeleton />}>
        <IncarnonTierGrid
          weaponName={item.name}
          perks={extras.incarnonPerks}
          readOnly
        />
      </Suspense>,
    )
  if (lichBonusElement) {
    const icon = DAMAGE_TYPE_ICON[lichBonusElement.toLowerCase() as DamageType]
    parts.push(
      <div key="lich" className="flex items-center gap-2">
        {icon && (
          <img src={icon} alt="" aria-hidden className="size-5 shrink-0" />
        )}
        <span className="text-sm font-medium">+60% {lichBonusElement}</span>
      </div>,
    )
  }
  if (category === "operators" && extras.operatorAmp)
    parts.push(
      <span key="operator" className="text-sm font-medium">
        {[
          FOCUS_SCHOOLS.find((s) => s.value === extras.focusSchool)?.label,
          operatorAmpLabel(extras.operatorAmp),
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>,
    )

  const headerOnly = parts.length === 0
  return (
    <div className="bg-card flex flex-col items-center gap-3 rounded-lg border p-3 md:flex-row">
      <div
        className={cn(
          "flex items-center gap-2",
          headerOnly
            ? "min-w-0 md:flex-1"
            : // The frame's own row takes the free width instead.
              isWarframe
              ? "shrink-0"
              : "md:flex-1",
        )}
      >
        <div className="bg-muted/10 relative flex size-8 shrink-0 overflow-hidden rounded">
          <img
            src={getImageUrl(item.imageName)}
            alt={item.name}
            className={cn(
              "h-full w-full object-cover",
              // Operator portraits are full-body busts; centering crops to the chest.
              category === "operators" && "object-top",
            )}
          />
        </div>
        <span
          className={cn(
            "truncate text-sm font-semibold",
            !headerOnly && "max-w-[120px]",
          )}
        >
          {item.name}
        </span>
      </div>
      {parts}
      <div
        className={cn(
          "flex md:justify-end",
          (headerOnly || !isWarframe) && "md:flex-1",
        )}
      >
        <a
          href={`${window.location.origin}/builds/${slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-muted-foreground hover:bg-accent/40 hover:text-foreground inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors"
        >
          View on Arsenyx
          <ExternalLink className="size-3" />
        </a>
      </div>
    </div>
  )
}

function ZawParts({ grip, link }: { grip: string; link: string }) {
  const { data: images } = useQuery(zawImagesQuery)
  return (
    <div className="flex items-center gap-1.5">
      <ModularPart name={grip} type="Grip" imageName={images?.[grip]} />
      <ModularPart name={link} type="Link" imageName={images?.[link]} />
    </div>
  )
}

function KitgunParts({ grip, loader }: { grip: string; loader: string }) {
  const { data: images } = useQuery(kitgunImagesQuery)
  return (
    <div className="flex items-center gap-1.5">
      <ModularPart name={grip} type="Grip" imageName={images?.[grip]} />
      <ModularPart name={loader} type="Loader" imageName={images?.[loader]} />
    </div>
  )
}

function ModularPart({
  name,
  type,
  imageName,
}: {
  name: string
  type: string
  imageName: string | undefined
}) {
  return (
    <TapPopover
      trigger={
        <button
          type="button"
          className="bg-muted relative flex size-10 items-center justify-center overflow-hidden rounded-sm border"
        >
          {imageName ? (
            <img
              src={getImageUrl(imageName)}
              alt={name}
              className="h-full w-full object-contain"
            />
          ) : (
            <span className="text-muted-foreground px-0.5 text-center text-[9px] leading-tight font-medium">
              {name}
            </span>
          )}
        </button>
      }
      tooltip={
        <>
          <p className="font-semibold">{name}</p>
          <p className="text-muted-foreground mt-0.5 text-xs">{type}</p>
        </>
      }
      popoverClassName="p-3"
    />
  )
}
