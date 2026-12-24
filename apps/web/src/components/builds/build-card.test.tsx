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

it.each([
  ["card", BuildCard],
  ["row", BuildRow],
])(
  "%s image loads lazily and falls back to the placeholder",
  async (_, View) => {
    const client = new QueryClient()
    client.setQueryData(imageMapQuery.queryKey, {})
    const router = createRouter({
      routeTree: createRootRoute({ component: () => <View build={BUILD} /> }),
      history: createMemoryHistory(),
    })
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router as never} />
      </QueryClientProvider>,
    )

    const img = await screen.findByAltText("Gone")
    expect(img.getAttribute("src")).toBe(IMAGE)
    expect(img.getAttribute("loading")).toBe("lazy")
    fireEvent.error(img)
    expect(img.getAttribute("src")).toBe(getImageUrl())
  },
)
