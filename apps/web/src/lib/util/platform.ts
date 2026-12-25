/** User agents of macOS / iPadOS / iOS. */
export const MAC_USER_AGENT = /Mac|iPhone|iPad/i

/**
 * True on macOS / iPadOS / iOS. Evaluated once at module load. Drives the
 * platform-correct modifier symbol (⌘ vs Ctrl) in shortcut hints. False while a
 * page frame renders at build time; the edge Worker swaps the symbol there.
 */
export const isMac =
  typeof navigator !== "undefined" && MAC_USER_AGENT.test(navigator.userAgent)
