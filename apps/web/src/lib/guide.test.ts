import type { SavedVariant } from "@arsenyx/shared/warframe/build-data"
import { describe, expect, it } from "vitest"

import { resolveGuide } from "./guide"

const build = {
  buildData: {},
  guide: { summary: "Build", description: "Build guide" },
} as Parameters<typeof resolveGuide>[0]
const v = (guideDescription?: string) => ({ guideDescription }) as SavedVariant

describe("resolveGuide", () => {
  it("shows the build-wide guide while no variant has its own", () => {
    const variants = [v(), v()]
    expect(resolveGuide(build, variants, variants[1]).description).toBe(
      "Build guide",
    )
  })

  it("shows nothing on a variant without a guide once guides are split", () => {
    const variants = [v("First"), v()]
    expect(resolveGuide(build, variants, variants[0]).description).toBe("First")
    expect(resolveGuide(build, variants, variants[1])).toEqual({
      summary: "",
      description: "",
    })
  })
})
