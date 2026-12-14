/**
 * uniqueName → uniqueName whose image to borrow when the first resolves to
 * none (no DE icon, and the wiki `Image` file isn't uploaded), so the browse
 * card shows something better than a placeholder. Applied only on a miss, so
 * an entry stops mattering once upstream ships the real art; drop it then.
 */
export const IMAGE_FALLBACKS: Record<string, string> = {
  // Stena-Zix → Laika: the wiki row names Stena-Zix.png, which doesn't exist.
  "/Lotus/Powersuits/Brysko/Hound/BryskoHoundWeapon":
    "/Lotus/Powersuits/Brysko/Hound/BryskoHoundSuit",
}
