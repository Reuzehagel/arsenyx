import { encodeBuildDoc } from "@arsenyx/shared/warframe/build-codec"
import type { SavedBuildData } from "@arsenyx/shared/warframe/build-data"
import type { BuildDoc } from "@arsenyx/shared/warframe/build-doc"
import { describe, expect, it } from "vitest"

import { loadBuildData } from "@/lib/codec/build-codec-adapter"

import { hydrateShare, resolveInitial } from "./use-editor-hydration"

const normalize = (raw: unknown) => loadBuildData(raw, {})
const build = (hasReactor: boolean, extra: Partial<SavedBuildData> = {}) =>
  ({ version: 1, slots: {}, hasReactor, ...extra }) as SavedBuildData

const sources = {
  importDraft: null,
  localDraft: null,
  savedBuild: null,
  share: null,
}

const draft = (focusSchool: string, buildName = "Draft") => ({
  buildData: build(false, { focusSchool }),
  buildName,
  guideSummary: "draft summary",
  guideDescription: "draft guide",
})
const saved = (buildData: unknown) => ({
  buildData,
  name: "Saved",
  guide: { summary: "saved summary", description: null, updatedAt: "" },
})

const start = (given: Partial<Parameters<typeof resolveInitial>[0]>) =>
  resolveInitial({ ...sources, ...given }, "Excalibur", normalize)

describe("what the editor starts from", () => {
  it("an Overframe import beats every other source, name and guide included", () => {
    const result = start({
      importDraft: {
        data: build(false, { focusSchool: "import" }),
        buildName: "Imported",
        guideDescription: "imported guide",
      },
      localDraft: draft("draft"),
      savedBuild: saved(build(true)),
      share: { data: build(true), buildName: "Shared" },
    })
    expect(result.buildData.focusSchool).toBe("import")
    expect(result).toMatchObject({
      buildName: "Imported",
      guideDescription: "imported guide",
    })
  })

  it("an import into a saved build keeps the name and guide it doesn't carry", () => {
    const result = start({
      importDraft: { data: build(false, { focusSchool: "import" }) },
      savedBuild: {
        ...saved(build(true)),
        guide: {
          summary: "saved summary",
          description: "saved guide",
          updatedAt: "",
        },
      },
    })
    expect(result.buildData.focusSchool).toBe("import")
    expect(result).toMatchObject({
      buildName: "Saved",
      guideSummary: "saved summary",
      guideDescription: "saved guide",
    })
  })

  it("an autosaved draft overrides the saved build", () => {
    const result = start({
      localDraft: draft("draft", ""),
      savedBuild: saved(build(true, { focusSchool: "saved" })),
    })
    expect(result.buildData.focusSchool).toBe("draft")
    // A name cleared in the draft stays cleared.
    expect(result.buildName).toBe("")
    expect(result.guideSummary).toBe("draft summary")
  })

  it("editing a saved build ignores a share link, even when its data is empty", () => {
    const result = start({
      savedBuild: saved(null),
      share: { data: build(false, { focusSchool: "share" }), buildName: "S" },
    })
    expect(result.buildData.focusSchool).toBeUndefined()
    expect(result).toMatchObject({
      buildName: "Saved",
      guideSummary: "saved summary",
      guideDescription: "",
    })
  })

  it("a share link seeds a new build", () => {
    const shared = build(false, { focusSchool: "share" })
    const result = start({ share: { data: shared, buildName: undefined } })
    expect(result.buildData).toBe(shared)
    expect(result.buildName).toBe("Excalibur")
  })

  it("a new build starts blank, named after its item", () => {
    expect(start({})).toEqual({
      buildData: {},
      buildName: "Excalibur",
      guideSummary: "",
      guideDescription: "",
    })
  })
})

describe("hydrateShare", () => {
  const doc = (buildName?: string): BuildDoc => ({
    itemUniqueName: "/Lotus/Powersuits/Excalibur/Excalibur",
    itemCategory: "warframes",
    hasReactor: true,
    buildName,
    variants: [
      {
        id: "v0",
        label: "Main",
        auraSlots: [{}],
        normalSlots: [],
        arcaneSlots: [],
        shardSlots: [],
      },
    ],
  })

  it("carries the share link's build name", () => {
    expect(
      hydrateShare(encodeBuildDoc(doc("Slash Cali")), [], [])?.buildName,
    ).toBe("Slash Cali")
  })

  it("is null for a link that doesn't decode", () => {
    expect(hydrateShare("not-a-build", [], [])).toBeNull()
  })
})
