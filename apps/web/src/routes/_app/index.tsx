import { getItemUrl } from "@arsenyx/shared/seo/site"
import type { BrowseItem } from "@arsenyx/shared/warframe/types"
import { useQuery } from "@tanstack/react-query"
import {
  ClientOnly,
  createFileRoute,
  Link as RouterLink,
} from "@tanstack/react-router"
import { ArrowRight, Search } from "lucide-react"
import type { ReactNode } from "react"

import {
  BuildCardSkeleton,
  CARD_IMAGE_SIZES,
  ItemImage,
} from "@/components/builds/build-card"
import {
  BuildCollection,
  BuildCollectionSkeleton,
} from "@/components/builds/build-collection"
import { openCommandPalette } from "@/components/header"
import { useRecentItems } from "@/components/landing/use-recent-items"
import { Link } from "@/components/link"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { useBuildListFixture } from "@/dev/fixtures"
import { CATEGORIES } from "@/lib/catalog"
import { getImageUrl, getItemImageSrcSet } from "@/lib/image-url"
import { publicBuildsQuery } from "@/lib/queries/builds-list-query"
import { itemsIndexQuery } from "@/lib/queries/items-index-query"
import { pageSeo } from "@/lib/seo"
import { isMac } from "@/lib/util/platform"
import { formatDotDate } from "@/lib/util/relative-time"

// "trending" ranks by views over the trailing 30 days.
const MOST_VIEWED = publicBuildsQuery({ page: 1, sort: "trending", limit: 6 })
// One row at every width: six cards, hiding whatever the columns can't fit.
// By type, so the skeleton's screen-reader label (a span) isn't counted as a card.
const ROW_GRID =
  "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 max-sm:[&>*:nth-of-type(n+3)]:hidden sm:max-lg:[&>*:nth-of-type(n+4)]:hidden lg:max-xl:[&>*:nth-of-type(n+5)]:hidden"

export const Route = createFileRoute("/_app/")({
  // Pre-warm the items index so the masthead's frame and the new-items row
  // render on first paint.
  loader: ({ context }) => context.queryClient.ensureQueryData(itemsIndexQuery),
  head: () => pageSeo("/"),
  component: Home,
})

function Home() {
  return (
    <>
      <Masthead />
      <div className="wrap flex flex-col gap-14 pt-10 pb-20 md:gap-16">
        <ClientOnly>
          <MostViewedBuilds />
          <RecentItems />
        </ClientOnly>
      </div>
    </>
  )
}

function Masthead() {
  const recent = useRecentItems()
  // On a same-day tie a brand-new frame beats the Prime Access frame shipped
  // alongside it. No frame among the recent items: no render (a weapon looks
  // lost at this size).
  const frames = recent.filter((it) => it.category === "warframes")
  const frame =
    frames.find(
      (it) => !it.isPrime && it.releaseDate === frames[0].releaseDate,
    ) ?? frames[0]

  return (
    <section className="bg-muted/30 border-b">
      <div className="wrap grid items-end gap-x-10 md:grid-cols-[1fr_auto]">
        <div className="flex min-w-0 flex-col gap-4 py-6 md:py-10">
          <h1 className="text-2xl font-semibold tracking-[-0.01em] md:text-3xl">
            Build and share Warframe loadouts
          </h1>
          <Button
            variant="outline"
            onClick={openCommandPalette}
            className="text-muted-foreground hover:text-foreground h-12 w-full max-w-xl justify-start gap-3 px-4 text-base font-normal"
          >
            <Search aria-hidden className="size-5" />
            <span className="truncate">Search frames, weapons and builds</span>
            <Kbd className="ml-auto hidden sm:inline-flex">
              {isMac ? "⌘ K" : "Ctrl K"}
            </Kbd>
          </Button>
          <nav aria-label="Browse by category">
            {/* One swipeable row on phones; wrapped, the chips stack four rows deep there. */}
            <ul className="flex [scrollbar-width:none] gap-2 max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 sm:flex-wrap">
              {CATEGORIES.map((c) => (
                <li key={c.id} className="shrink-0">
                  <RouterLink
                    to="/browse"
                    search={{ category: c.id }}
                    className="bg-muted/40 hover:bg-muted ease-snappy inline-flex h-9 items-center rounded-full border px-4 text-sm font-medium transition-[background-color,scale] duration-150 active:scale-[0.97] motion-reduce:active:scale-100"
                  >
                    {c.label}
                  </RouterLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {frame && (
          <Link
            href={getItemUrl(frame.category, frame.slug)}
            className="group hidden items-end gap-4 md:flex"
          >
            <span className="flex flex-col pb-6 text-right text-sm">
              <span className="font-medium group-hover:underline">
                {frame.name}
              </span>
              <span className="text-muted-foreground text-xs">
                Added {formatDotDate(frame.releaseDate)}
              </span>
            </span>
            <img
              src={getImageUrl(frame.imageName)}
              alt=""
              // Hidden on phones, where only a lazy image isn't downloaded.
              loading="lazy"
              fetchPriority="high"
              draggable={false}
              className="size-56 object-contain"
            />
          </Link>
        )}
      </div>
    </section>
  )
}

function MostViewedBuilds() {
  const res = useQuery(MOST_VIEWED)
  const builds = useBuildListFixture(res.data)?.builds.slice(0, 6)

  // No builds yet, or the API is down: skip the section.
  if (builds ? builds.length === 0 : res.isError) return null

  return (
    <Section
      id="most-viewed"
      title="Most viewed this month"
      more={
        <SeeAll to="/builds" search={{ sort: "trending" }}>
          All builds
        </SeeAll>
      }
    >
      {builds ? (
        <BuildCollection builds={builds} cardsClassName={ROW_GRID} />
      ) : (
        <BuildCollectionSkeleton
          count={6}
          label="Loading builds"
          cardsClassName={ROW_GRID}
        />
      )}
    </Section>
  )
}

function RecentItems() {
  const recent = useRecentItems().slice(0, 6)

  return (
    <Section
      id="recently-added"
      title="Recently added to the game"
      more={
        <SeeAll to="/browse" search={{ category: "all", sort: "date-desc" }}>
          All items
        </SeeAll>
      }
    >
      <div className={ROW_GRID}>
        {recent.length > 0
          ? recent.map((it) => (
              <ItemCard key={`${it.category}-${it.slug}`} item={it} />
            ))
          : Array.from({ length: 6 }, (_, i) => <BuildCardSkeleton key={i} />)}
      </div>
    </Section>
  )
}

function Section({
  id,
  title,
  more,
  children,
}: {
  id: string
  title: string
  more: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2
          id={id}
          className="text-xl font-semibold tracking-[-0.01em] md:text-2xl"
        >
          {title}
        </h2>
        {more}
      </div>
      {children}
    </section>
  )
}

function SeeAll({
  children,
  ...link
}: { children: ReactNode } & (
  | { to: "/builds"; search: { sort: "trending" } }
  | { to: "/browse"; search: { category: "all"; sort: "date-desc" } }
)) {
  return (
    <RouterLink
      {...link}
      className="group text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap"
    >
      {children}
      <ArrowRight
        aria-hidden
        className="ease-snappy size-4 transition-[translate] duration-200 group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0"
      />
    </RouterLink>
  )
}

/** A catalog item in BuildCard's shell (16:9 inset art, same border, padding
 *  and type) so the two rows match. */
function ItemCard({ item }: { item: BrowseItem }) {
  return (
    <Link
      href={getItemUrl(item.category, item.slug)}
      className="bg-card hover:bg-card/80 ease-snappy block overflow-hidden rounded-lg border transition-[background-color,scale] duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
    >
      <div className="bg-muted/20 relative aspect-video">
        <ItemImage
          src={getImageUrl(item.imageName)}
          srcSet={getItemImageSrcSet(item.imageName)}
          sizes={CARD_IMAGE_SIZES}
          alt=""
          className="absolute inset-0 h-full w-full object-contain p-2"
        />
      </div>
      {/* A build card's four text lines are 104px tall; reserving that keeps
          both rows level, and the date sits on the last line like a build's
          stats. */}
      <div className="flex min-h-[104px] flex-col gap-1 p-3">
        <h3 className="truncate text-sm font-semibold" title={item.name}>
          {item.name}
        </h3>
        <div className="text-muted-foreground flex items-center justify-between gap-x-2 text-xs">
          <span className="min-w-0 truncate">{item.displayClass}</span>
          {item.masteryReq ? (
            <span className="shrink-0">MR {item.masteryReq}</span>
          ) : null}
        </div>
        <div className="text-muted-foreground mt-auto text-xs">
          Added{" "}
          <span className="font-mono tabular-nums">
            {formatDotDate(item.releaseDate)}
          </span>
        </div>
      </div>
    </Link>
  )
}
