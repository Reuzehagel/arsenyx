import { describe, expect, it } from "vitest"

import { parseOverframeBuildUrl, scrapeOverframeFromNextData } from "./import"

const BUILD_URL = "https://overframe.gg/build/1005502/saryn-prime"

// __NEXT_DATA__ shaped like a real Overframe build page.
function makeNextData() {
  return {
    props: {
      pageProps: {
        data: {
          title: "Test Saryn Build",
          name: "Saryn Prime",
          formas: 4,
          slots: [
            { slot_id: 1, mod: 12345, rank: 5, polarity: 1 },
            { slot_id: 2, mod: 0, rank: 0, polarity: 0 },
            { slot_id: 9, mod: 67890, rank: 3, polarity: 2 },
          ],
        },
      },
    },
  }
}

describe("parseOverframeBuildUrl", () => {
  it("accepts overframe build URLs and rejects everything else", () => {
    expect(parseOverframeBuildUrl(BUILD_URL) !== null).toBe(true)
    expect(
      parseOverframeBuildUrl("https://overframe.gg/build/1") !== null,
    ).toBe(true)
    expect(
      parseOverframeBuildUrl("https://overframe.gg/builds/1") !== null,
    ).toBe(false)
    expect(parseOverframeBuildUrl("https://evil.com/build/1") !== null).toBe(
      false,
    )
    expect(parseOverframeBuildUrl("not a url") !== null).toBe(false)
  })
})

describe("scrapeOverframeFromNextData", () => {
  it("extracts item, forma, and slots from a pasted __NEXT_DATA__ object", () => {
    const res = scrapeOverframeFromNextData(makeNextData(), BUILD_URL)

    expect(res.warnings).toEqual([])
    expect(res.itemName).toBe("Saryn Prime")
    expect(res.formaCount).toBe(4)
    expect(res.source.buildId).toBe("1005502")
    expect(res.source.url).toBe(BUILD_URL)
    expect(res.slots).toHaveLength(3)

    const byId = Object.fromEntries(res.slots.map((s) => [s.slot_id, s]))
    expect(byId[1]).toMatchObject({ overframeId: "12345", rank: 5 })
    expect(byId[1].polarity).toBe("madurai") // code 1
    expect(byId[2].overframeId).toBeNull() // empty slot (mod 0)
    expect(byId[9].polarity).toBe("vazarin") // code 2
  })

  // Each confirmed against real builds; see polarity.ts. Code 9 is the forma
  // that matches everything ("any"), not "universal" (slot cleared).
  it.each([
    [4, "zenurik"],
    [8, "umbra"],
    [9, "any"],
  ])("maps polarity code %i to %s", (code, polarity) => {
    const data = {
      name: "Voruna Prime",
      slots: [{ slot_id: 3, mod: 6745, rank: 3, polarity: code }],
    }
    const res = scrapeOverframeFromNextData(
      { props: { pageProps: { data } } },
      BUILD_URL,
    )
    expect(res.slots[0]).toMatchObject({ polarity, polarityCode: code })
  })

  it("prefers the plain data.description guide over the link-marked guideMarkdown", () => {
    const nextData = {
      props: {
        pageProps: {
          guideMarkdown:
            "Use [\\[Hunt\\]](/items/arsenal/213/hunt/) early then nuke.",
          data: {
            title: "T",
            name: "Voruna Prime",
            formas: 5,
            description: "Use Hunt early then nuke.",
            slots: [{ slot_id: 1, mod: 1, rank: 0, polarity: 0 }],
          },
        },
      },
    }
    const res = scrapeOverframeFromNextData(nextData, BUILD_URL)
    expect(res.source.guideDescription).toBe("Use Hunt early then nuke.")
  })

  it("keeps a valid url but ignores a non-overframe one", () => {
    expect(
      scrapeOverframeFromNextData(makeNextData(), BUILD_URL).source.url,
    ).toBe(BUILD_URL)
    expect(
      scrapeOverframeFromNextData(makeNextData(), "https://evil.com/x").source
        .url,
    ).toBe("")
    expect(scrapeOverframeFromNextData(makeNextData()).source.url).toBe("")
  })

  it("warns instead of throwing on empty/garbage data", () => {
    const res = scrapeOverframeFromNextData(null, BUILD_URL)
    expect(res.slots).toHaveLength(0)
    expect(res.warnings.map((w) => w.type)).toContain("buildstring_missing")
  })

  it("sends buildstring slots with their positional type, for the client to place by category", () => {
    // 9 entries decode as exilus + 8 normal; slot_id alone would be the
    // warframe encoding, which a weapon reads as an arcane.
    const entries = Array.from({ length: 9 }, (_, i) => [String(100 + i), 5])
    const buildString = Buffer.from(JSON.stringify(entries)).toString("base64")
    const res = scrapeOverframeFromNextData(
      { props: { pageProps: { data: { buildString } } } },
      BUILD_URL,
    )
    expect(res.slots).toHaveLength(9)
    expect(res.slots[0]).toMatchObject({
      overframeId: "100",
      slotType: "exilus",
      slotIndex: 0,
    })
    expect(res.slots[8]).toMatchObject({ slotType: "normal", slotIndex: 7 })
  })
})
