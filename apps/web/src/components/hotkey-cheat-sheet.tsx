import { useState } from "react"

import { KbdKey } from "@/components/kbd-key"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { KbdGroup } from "@/components/ui/kbd"
import { createOpener } from "@/lib/hooks/create-opener"
import {
  HOTKEYS,
  HOTKEY_LIST,
  HOTKEY_SCOPES,
  useHotkey,
} from "@/lib/hooks/hotkeys"

const cheatSheet = createOpener()
export const openHotkeyCheatSheet = () => cheatSheet.open()

/**
 * Global keyboard cheat-sheet. Renders the `HOTKEYS` list, opened by `?`
 * (Shift+/) anywhere on the site or by the keyboard button in the header.
 *
 * Mounted once at the root so the listener and dialog state live above any
 * route.
 */
export function HotkeyCheatSheet() {
  const [open, setOpen] = useState(false)

  useHotkey(HOTKEYS.cheatSheet, () => setOpen(true))
  cheatSheet.useOnOpen(() => setOpen(true))

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Context-aware. Some shortcuts only apply on certain pages.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5 pt-1">
          {HOTKEY_SCOPES.map((scope) => {
            const rows = HOTKEY_LIST.filter((h) => h.scope === scope)
            if (rows.length === 0) return null
            return (
              <section key={scope} className="flex flex-col gap-2">
                <h3 className="text-muted-foreground font-mono text-[10px] tracking-[0.22em] uppercase">
                  {scope}
                </h3>
                <ul className="flex flex-col gap-1.5">
                  {rows.map((row, i) => (
                    <li
                      key={`${scope}-${i}`}
                      className="flex items-baseline justify-between gap-4 text-sm"
                    >
                      <span className="text-foreground">{row.description}</span>
                      <KbdGroup className="shrink-0">
                        {row.keys.map((k, j) => (
                          <KbdKey key={j}>{k}</KbdKey>
                        ))}
                      </KbdGroup>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
