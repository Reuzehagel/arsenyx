import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { imageMapQuery, itemImagesQuery } from "@/lib/queries/image-map-query"
import { itemsIndexQuery } from "@/lib/queries/items-index-query"

import { useItemImage } from "./use-item-image"

const STORED = "https://img.arsenyx.com/old.png"
const CURRENT = "https://img.arsenyx.com/current.webp"

const itemsIndex = (qc: QueryClient) =>
  qc.setQueryData(itemsIndexQuery.queryKey, {
    warframes: [
      {
        uniqueName: "/ash",
        name: "Ash",
        slug: "ash",
        category: "warframes",
        imageName: CURRENT,
      },
    ],
  })
const imageMap = (qc: QueryClient) =>
  qc.setQueryData(imageMapQuery.queryKey, { "/ash": CURRENT })
const itemImages = (qc: QueryClient) =>
  qc.setQueryData(itemImagesQuery.queryKey, { "/ash": CURRENT })

/** What the first render shows, the one that decides which URL downloads. */
function firstImage(
  uniqueName: string,
  stored: string | null,
  warm?: (qc: QueryClient) => void,
) {
  const qc = new QueryClient()
  warm?.(qc)
  function Probe() {
    return useItemImage()(uniqueName, stored) ?? "none"
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <Probe />
    </QueryClientProvider>,
  )
}

describe("useItemImage", () => {
  it.each([
    ["the items index", itemsIndex],
    ["the image map", imageMap],
    ["the item images", itemImages],
  ])("replaces an outdated stored URL from %s", (_, warm) => {
    expect(firstImage("/ash", STORED, warm)).toBe(CURRENT)
  })

  it.each([
    ["the items index", itemsIndex],
    ["the image map", imageMap],
    ["the item images", itemImages],
    ["any file", undefined],
  ])("keeps the stored URL of an item missing from %s", (_, warm) => {
    expect(firstImage("/gone", STORED, warm)).toBe(STORED)
    expect(firstImage("/gone", null, warm)).toBe("none")
  })
})
