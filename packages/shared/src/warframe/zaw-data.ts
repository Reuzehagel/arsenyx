// Zaw part identity: names and images. Part stats come from the wiki's
// `Module:Modular/data`, which the build emits to `/data/modular.json`
// (see scripts/build/merge-modular.ts).

/** A Zaw build's chosen parts; its strike is the build's item. */
export interface ZawComponents {
  grip: string
  link: string
}

export interface ZawPart {
  name: string
  imageName: string
}

export const ZAW_STRIKES: ZawPart[] = [
  { name: "Balla", imageName: "TipOne.png" },
  { name: "Cyath", imageName: "TipFour.png" },
  { name: "Dehtat", imageName: "TipFive.png" },
  { name: "Dokrahm", imageName: "TipEleven.png" },
  { name: "Kronsh", imageName: "TipSix.png" },
  { name: "Mewan", imageName: "TipThree.png" },
  { name: "Ooltha", imageName: "TipTwo.png" },
  { name: "Rabvee", imageName: "TipTen.png" },
  { name: "Sepfahn", imageName: "TipNine.png" },
  { name: "Plague Keewar", imageName: "InfestedTipTwo.png" },
  { name: "Plague Kripath", imageName: "InfestedTipOne.png" },
]

export const ZAW_GRIPS: ZawPart[] = [
  { name: "Peye", imageName: "HandleOne.png" },
  { name: "Laka", imageName: "HandleTwo.png" },
  { name: "Kwath", imageName: "HandleThree.png" },
  { name: "Plague Akwin", imageName: "InfestedHandleOne.png" },
  { name: "Jayap", imageName: "HandleFive.png" },
  { name: "Seekalla", imageName: "HandleFour.png" },
  { name: "Kroostra", imageName: "HandleSix.png" },
  { name: "Shtung", imageName: "HandleTen.png" },
  { name: "Korb", imageName: "HandleNine.png" },
  { name: "Plague Bokwin", imageName: "InfestedHandleTwo.png" },
]

export const ZAW_LINKS: ZawPart[] = [
  { name: "Jai", imageName: "BalanceSpeedI.png" },
  { name: "Jai II", imageName: "BalanceSpeedII.png" },
  { name: "Ruhang", imageName: "BalanceDamageI.png" },
  { name: "Ruhang II", imageName: "BalanceDamageII.png" },
  { name: "Vargeet Jai", imageName: "BalanceSpeedICritI.png" },
  { name: "Vargeet Ruhang", imageName: "BalanceDamageICritI.png" },
  { name: "Vargeet II Jai", imageName: "BalanceSpeedICritII.png" },
  { name: "Vargeet II Ruhang", imageName: "BalanceDamageICritII.png" },
  { name: "Vargeet Jai II", imageName: "BalanceSpeedIICritI.png" },
  { name: "Vargeet Ruhang II", imageName: "BalanceDamageIICritI.png" },
  { name: "Ekwana Jai", imageName: "BalanceSpeedIStatusI.png" },
  { name: "Ekwana Ruhang", imageName: "BalanceDamageIStatusI.png" },
  { name: "Ekwana II Jai", imageName: "BalanceSpeedIStatusII.png" },
  { name: "Ekwana II Ruhang", imageName: "BalanceDamageIStatusII.png" },
  { name: "Ekwana Jai II", imageName: "BalanceSpeedIIStatusI.png" },
  { name: "Ekwana Ruhang II", imageName: "BalanceDamageIIStatusI.png" },
]

const strikeNames = new Set(ZAW_STRIKES.map((s) => s.name))

/** A Zaw build is anchored to its strike, which the catalog emits as a melee
 *  item named after the strike. */
export function isZawItem(item: { name: string }): boolean {
  return strikeNames.has(item.name)
}

// Component thumbnails: the build resolves the `imageName` filenames above to
// CDN URLs in `zaw-images.json`, which the web picker loads.

export const ZAW_DEFAULT_GRIP = "Jayap"
export const ZAW_DEFAULT_LINK = "Jai"
