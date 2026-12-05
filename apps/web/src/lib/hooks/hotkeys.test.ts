import { describe, expect, it } from "vitest"

import { HOTKEYS, matches } from "./hotkeys"

const key = (k: string, mods: Partial<KeyboardEvent> = {}) =>
  ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...mods,
  }) as KeyboardEvent

const bound = Object.entries(HOTKEYS).flatMap(([id, h]) =>
  "binding" in h ? [{ id, binding: h.binding }] : [],
)

describe("HOTKEYS window bindings", () => {
  it("never take a bare letter (reserved for text input and editor surfaces)", () => {
    for (const { id, binding } of bound)
      for (const c of "abcdefghijklmnopqrstuvwxyz")
        expect(matches(binding, key(c)), `${id} on ${c}`).toBe(false)
  })

  it("leave ? to the cheat-sheet", () => {
    for (const { id, binding } of bound)
      expect(matches(binding, key("?", { shiftKey: true })), id).toBe(
        id === "cheatSheet",
      )
  })

  it("spell Ctrl/Cmd as mod, so one binding works on every platform", () => {
    for (const { id, binding } of bound) {
      const specs = typeof binding === "function" ? [] : [binding].flat()
      for (const s of specs) expect(s, id).not.toMatch(/\b(ctrl|meta|cmd)\+/i)
    }
  })
})
