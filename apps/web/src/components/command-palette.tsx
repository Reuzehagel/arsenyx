import { getCategoryLabel } from "@arsenyx/shared/warframe/categories"
import type { BrowseItem } from "@arsenyx/shared/warframe/types"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import {
  Bug,
  Building2,
  Compass,
  Hammer,
  LayoutGrid,
  ScrollText,
  User,
  Users,
} from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { openReportDialog } from "@/components/report-dialog"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { authClient } from "@/lib/auth-client"
import { fuzzyRank } from "@/lib/fuzzy"
import { SEARCH_DEBOUNCE_MS } from "@/lib/hooks/use-url-search-input"
import { getImageUrl } from "@/lib/image-url"
import { allItems } from "@/lib/items-index"
import { itemsIndexQuery } from "@/lib/queries/items-index-query"

type ItemEntry = BrowseItem & { categoryLabel: string }

const MAX_ITEMS = 10

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const [query, setQuery] = useState("")
  const [debouncedQuery, setDebouncedQuery] = useState("")
  // cmdk's auto-selection sticks to the last-highlighted value, so when
  // results change underneath (debounce fires, list shrinks, etc.) the
  // selection can land on an item that's no longer rendered. Controlling
  // `value` here lets us re-pin selection to the first item whenever the
  // visible set changes.
  const [selected, setSelected] = useState("")
  const { data: session } = authClient.useSession()

  // The header mounts this only while open, so state starts fresh each time.
  useEffect(() => {
    const t = setTimeout(
      () => setDebouncedQuery(query.trim()),
      SEARCH_DEBOUNCE_MS,
    )
    return () => clearTimeout(t)
  }, [query])

  const { data: items } = useQuery(itemsIndexQuery)

  const entries = useMemo<ItemEntry[]>(
    () =>
      items
        ? allItems(items).map((it) => ({
            ...it,
            categoryLabel: getCategoryLabel(it.category),
          }))
        : [],
    [items],
  )

  // Names rank on their own: with the class in the text, "Rhino" finds Rhino
  // Prime first. Matches that need the class ("shotgun") follow.
  const searchItems = useMemo(() => {
    const names = entries.map((it) => it.name)
    const withClass = entries.map((it) =>
      it.displayClass ? `${it.name} ${it.displayClass}` : it.name,
    )
    return (q: string): ItemEntry[] =>
      [...new Set([...fuzzyRank(names, q), ...fuzzyRank(withClass, q)])]
        .slice(0, MAX_ITEMS)
        .map((i) => entries[i])
  }, [entries])

  const filteredItems = useMemo(
    () => searchItems(debouncedQuery),
    [searchItems, debouncedQuery],
  )

  useEffect(() => {
    if (filteredItems[0]) {
      setSelected(`item:${filteredItems[0].slug}`)
      return
    }
    // No item matched, but the Actions group still renders whenever there's a
    // query — anchor on its first row so Enter and the arrow keys have
    // something to act on instead of dead-ending on an empty selection.
    setSelected(debouncedQuery ? "action:builds" : "")
  }, [filteredItems, debouncedQuery])

  const go = (fn: () => void) => {
    onOpenChange(false)
    fn()
  }
  const openItem = (item: ItemEntry) =>
    go(() =>
      navigate({
        to: "/browse/$category/$slug",
        params: { category: item.category, slug: item.slug },
      }),
    )
  const searchBuilds = (q: string) =>
    go(() => navigate({ to: "/builds", search: { q } }))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="top-1/3 translate-y-0 overflow-hidden rounded-xl! p-0"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">
          Jump to items or pages.
        </DialogDescription>
        <Command
          shouldFilter={false}
          // The selection is what Enter opens, so only the keyboard moves it;
          // the pointer just tints the row under it.
          disablePointerSelection
          className="[&_[cmdk-item]:not([data-selected=true]):hover]:bg-muted/50"
          value={selected}
          onValueChange={setSelected}
        >
          <CommandInput
            placeholder="Search items or pages…"
            value={query}
            onValueChange={setQuery}
            onKeyDown={(e) => {
              // Enter inside the debounce would open a row of the old list, so
              // it acts on what's typed instead.
              const live = query.trim()
              if (
                e.key !== "Enter" ||
                e.nativeEvent.isComposing ||
                live === debouncedQuery
              )
                return
              e.preventDefault()
              if (!live) return
              const first = searchItems(live)[0]
              if (first) openItem(first)
              else searchBuilds(live)
            }}
          />
          <CommandList>
            <CommandEmpty>No results.</CommandEmpty>

            {!debouncedQuery && (
              <CommandGroup heading="Navigation">
                <CommandItem
                  onSelect={() => go(() => navigate({ to: "/browse" }))}
                >
                  <Compass />
                  <span>Browse items</span>
                </CommandItem>
                <CommandItem
                  onSelect={() => go(() => navigate({ to: "/builds" }))}
                >
                  <LayoutGrid />
                  <span>Community builds</span>
                </CommandItem>
                {session?.user ? (
                  <CommandItem
                    onSelect={() => go(() => navigate({ to: "/builds/mine" }))}
                  >
                    <User />
                    <span>My builds</span>
                  </CommandItem>
                ) : null}
                <CommandItem
                  onSelect={() => go(() => navigate({ to: "/orgs" }))}
                >
                  <Building2 />
                  <span>Organizations</span>
                </CommandItem>
                <CommandItem
                  onSelect={() => go(() => navigate({ to: "/users" }))}
                >
                  <Users />
                  <span>Profiles</span>
                </CommandItem>
                <CommandItem
                  onSelect={() => go(() => navigate({ to: "/changelog" }))}
                >
                  <ScrollText />
                  <span>Changelog</span>
                </CommandItem>
                <CommandItem onSelect={() => go(openReportDialog)}>
                  <Bug />
                  <span>Report an issue</span>
                </CommandItem>
              </CommandGroup>
            )}

            {debouncedQuery && filteredItems.length > 0 ? (
              <CommandGroup heading="Items">
                {filteredItems.map((item) => (
                  <ItemRow
                    key={item.slug}
                    item={item}
                    onSelect={() => openItem(item)}
                  />
                ))}
              </CommandGroup>
            ) : null}

            {debouncedQuery ? (
              <>
                <CommandSeparator />
                <CommandGroup heading="Actions">
                  <CommandItem
                    value="action:builds"
                    onSelect={() => searchBuilds(debouncedQuery)}
                  >
                    <Hammer />
                    <span>Search all builds for "{debouncedQuery}"</span>
                  </CommandItem>
                  <CommandItem
                    value="action:orgs"
                    onSelect={() =>
                      go(() =>
                        navigate({
                          to: "/orgs",
                          search: { q: debouncedQuery },
                        }),
                      )
                    }
                  >
                    <Building2 />
                    <span>Search organizations for "{debouncedQuery}"</span>
                  </CommandItem>
                  <CommandItem
                    value="action:users"
                    onSelect={() =>
                      go(() =>
                        navigate({
                          to: "/users",
                          search: { q: debouncedQuery },
                        }),
                      )
                    }
                  >
                    <Users />
                    <span>Search profiles for "{debouncedQuery}"</span>
                  </CommandItem>
                </CommandGroup>
              </>
            ) : null}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}

function ItemRow({
  item,
  onSelect,
}: {
  item: ItemEntry
  onSelect: () => void
}) {
  return (
    <CommandItem value={`item:${item.slug}`} onSelect={onSelect}>
      <img
        src={getImageUrl(item.imageName)}
        alt=""
        decoding="async"
        className="size-5 object-contain"
      />
      <span>{item.name}</span>
      <CommandShortcut>{item.categoryLabel}</CommandShortcut>
    </CommandItem>
  )
}
