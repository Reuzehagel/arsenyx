import type { SavedVariant } from "@arsenyx/shared/warframe/build-data"
import { describe, expect, it } from "vitest"

import {
  buildSlugsIn,
  buildWideDifferences,
  importableVariants,
  withDistinctLabels,
} from "./merge-builds"

const variant = (label: string): SavedVariant => ({
  id: label,
  label,
  slots: {},
  arcanes: [],
})

describe("buildSlugsIn", () => {
  it("finds every linked build once, in order", () => {
    expect(
      buildSlugsIn(
        "https://www.arsenyx.com/builds/YpNVJzHMJT\nhttps://arsenyx.com/builds/ZurSVTqBzW?v=1 /builds/YpNVJzHMJT",
      ),
    ).toEqual(["YpNVJzHMJT", "ZurSVTqBzW"])
  })

  it("ignores pages that aren't a build", () => {
    expect(buildSlugsIn("https://arsenyx.com/builds/mine hello")).toEqual([])
  })
})

describe("importableVariants", () => {
  it("names a single loadout after its build and leaves guides behind", () => {
    const [v] = importableVariants(
      { slots: {} },
      "Banshee Arsenal | Blast Xata Acid Shells",
    )
    expect(v.label).toBe("Banshee Arsenal | Blast")
    const [named] = importableVariants(
      { variants: [{ ...variant("Trash"), guideSummary: "Hi" }] },
      "Sobek",
    )
    expect(named.label).toBe("Trash")
    expect(named.guideSummary).toBeUndefined()
  })
})

describe("withDistinctLabels", () => {
  it("numbers clashes within the label limit", () => {
    const long = "x".repeat(24)
    const labels = withDistinctLabels(
      ["Trash", long],
      [variant("Trash"), variant("Trash"), variant(long)],
    ).map((v) => v.label)
    expect(labels).toEqual(["Trash 2", "Trash 3", `${"x".repeat(22)} 2`])
  })
})

describe("buildWideDifferences", () => {
  const base = {
    hasReactor: true,
    zawComponents: undefined,
    kitgunComponents: undefined,
    lichBonusElement: "Cold" as const,
  }

  it("reports only what differs", () => {
    expect(buildWideDifferences(base, base)).toEqual([])
    expect(
      buildWideDifferences(base, { ...base, lichBonusElement: "Toxin" }),
    ).toEqual(["bonus element (Toxin, will be Cold)"])
  })
})
