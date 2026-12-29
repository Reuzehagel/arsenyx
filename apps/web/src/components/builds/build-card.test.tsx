// @vitest-environment happy-dom
import type { BuildListItemResponse } from "@arsenyx/shared/api/build-dto"
import { IMAGE_CDN } from "@arsenyx/shared/warframe/image-hosts"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { getImageUrl } from "@/lib/image-url"
import { imageMapQuery } from "@/lib/queries/image-map-query"

import { BuildCard, BuildRow } from "./build-card"

afterEach(cleanup)

const IMAGE = `${IMAGE_CDN}gone.webp`

const BUILD: BuildListItemResponse = {
  id: "1",
  slug: "abc",
  name: "Test build",
  visibility: "PUBLIC",
  likeCount: 0,
  bookmarkCount: 0,
  viewCount: 0,
  formaCount: 0,
  hasGuide: false,
  hasShards: false,
  hideAuthor: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  item: {
    uniqueName: "/Lotus/Gone",
    name: "Gone",
    category: "warframes",
    imageName: IMAGE,
  },
  user: {
    id: "u",
    name: "Dana",
    username: "dana",
    displayUsername: null,
    image: null,
  },
  organization: null,
}

async function renderImage(
  View: typeof BuildCard,
  imageMap: Record<string, string>,
) {
  const client = new QueryClient()
  client.setQueryData(imageMapQuery.queryKey, imageMap)
  const router = createRouter({
    routeTree: createRootRoute({ component: () => <View build={BUILD} /> }),
    history: createMemoryHistory(),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
  return screen.findByAltText("Gone")
}

const VIEWS = [
  ["card", BuildCard],
  ["row", BuildRow],
] as const

it.each(VIEWS)(
  "%s image loads lazily and falls back to the placeholder",
  async (_, View) => {
    const img = await renderImage(View, {})
    expect(img.getAttribute("src")).toBe(IMAGE)
    // The URL stored on a build can predate the small copies.
    expect(img.hasAttribute("srcset")).toBe(false)
    expect(img.getAttribute("loading")).toBe("lazy")
    fireEvent.error(img)
    expect(img.getAttribute("src")).toBe(getImageUrl())
  },
)

it.each(VIEWS)(
  "%s offers small copies of a catalog image, then the full one, then the placeholder",
  async (_, View) => {
    const current = `${IMAGE_CDN}Now-1234abcd.webp`
    const img = await renderImage(View, { "/Lotus/Gone": current })
    expect(img.getAttribute("srcset")).toBe(
      `${IMAGE_CDN}Now-1234abcd-w256.webp 256w, ${IMAGE_CDN}Now-1234abcd-w384.webp 384w, ${current} 512w`,
    )
    fireEvent.error(img)
    expect(img.hasAttribute("srcset")).toBe(false)
    expect(img.getAttribute("src")).toBe(current)
    fireEvent.error(img)
    expect(img.getAttribute("src")).toBe(getImageUrl())
  },
)
