import { Keyboard, Menu, Search } from "lucide-react"
import { lazy, Suspense, useEffect, useState } from "react"

import { openHotkeyCheatSheet } from "@/components/hotkey-cheat-sheet"
import { Link } from "@/components/link"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { UserMenu } from "@/components/user-menu"
import { HOTKEYS, useHotkey } from "@/lib/hooks/hotkeys"
import { SITE_CONFIG, NAV_ITEMS } from "@/lib/util/constants"
import { isMac } from "@/lib/util/platform"

const CommandPalette = lazy(() =>
  import("@/components/command-palette").then((m) => ({
    default: m.CommandPalette,
  })),
)

const OPEN_PALETTE_EVENT = "arsenyx:open-palette"

/** Opens the header's command palette from anywhere (same window-event
 *  pattern as `openHotkeyCheatSheet`). */
export function openCommandPalette() {
  window.dispatchEvent(new CustomEvent(OPEN_PALETTE_EVENT))
}

export function Header() {
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  useEffect(() => {
    const open = () => setPaletteOpen(true)
    window.addEventListener(OPEN_PALETTE_EVENT, open)
    return () => window.removeEventListener(OPEN_PALETTE_EVENT, open)
  }, [])

  useHotkey(HOTKEYS.palette, () => setPaletteOpen((v) => !v), {
    allowInEditable: true,
  })

  return (
    <header className="bg-background/95 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50 w-full border-b backdrop-blur">
      <div className="wrap flex h-14 items-center justify-between">
        <div className="flex items-center gap-2 md:gap-6">
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <SheetTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden"
                  aria-label="Open navigation menu"
                />
              }
            >
              <Menu />
            </SheetTrigger>
            <SheetContent side="left" className="w-64">
              <SheetHeader>
                <SheetTitle>{SITE_CONFIG.name}</SheetTitle>
              </SheetHeader>
              <nav className="flex flex-col gap-1 px-2">
                {NAV_ITEMS.map((item) => (
                  <Button
                    key={item.href}
                    variant="ghost"
                    size="sm"
                    render={<Link href={item.href} />}
                    nativeButton={false}
                    onClick={() => setMobileNavOpen(false)}
                    className="cursor-default justify-start"
                  >
                    {item.label}
                  </Button>
                ))}
              </nav>
            </SheetContent>
          </Sheet>

          <Link href="/" className="flex items-center gap-2">
            <span className="text-lg font-bold tracking-tight md:text-xl">
              {SITE_CONFIG.name}
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => (
              <Button
                key={item.href}
                variant="ghost"
                size="sm"
                render={<Link href={item.href} />}
                nativeButton={false}
                className="cursor-default"
              >
                {item.label}
              </Button>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPaletteOpen(true)}
            className="text-muted-foreground hidden gap-2 md:inline-flex"
            aria-label="Open search"
          >
            <Search data-icon="inline-start" />
            <span>Search…</span>
            <Kbd className="ml-2">{isMac ? "⌘ K" : "Ctrl K"}</Kbd>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setPaletteOpen(true)}
            className="md:hidden"
            aria-label="Open search"
          >
            <Search />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={openHotkeyCheatSheet}
            aria-label="Show keyboard shortcuts"
            title="Keyboard shortcuts (?)"
          >
            <Keyboard />
          </Button>
          <UserMenu />
        </div>
      </div>
      {paletteOpen ? (
        <Suspense fallback={null}>
          <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        </Suspense>
      ) : null}
    </header>
  )
}
