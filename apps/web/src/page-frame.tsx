// Runs at build time only (vite.config.ts), never in the browser.
import { readFile } from "node:fs/promises"
import path from "node:path"

import {
  CATALOG_FILES,
  catalogUrl,
} from "@arsenyx/shared/warframe/catalog-files"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { prerender } from "react-dom/static"

import { ThemeProvider } from "@/components/theme-provider"
import type { ItemsIndex } from "@/lib/catalog"
import { itemsIndexQuery } from "@/lib/queries/items-index-query"

import { PAGE_FRAME_ATTR, PAGE_FRAMES } from "./page-frames"
import { routeTree } from "./routeTree.gen"

/**
 * The HTML of a page as it looks before its data arrives, from the page's own
 * components, so the frame can't drift from the page that replaces it. What
 * sits in `<ClientOnly>` is left out: lists of data that isn't there yet.
 */
async function renderPageFrame(
  pathname: string,
  itemsIndex: ItemsIndex,
): Promise<string> {
  const queryClient = new QueryClient()
  queryClient.setQueryData(itemsIndexQuery.queryKey, itemsIndex)
  // Loaders would call the API.
  queryClient.ensureQueryData = () => Promise.resolve(undefined as never)
  queryClient.prefetchQuery = () => Promise.resolve()

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [pathname] }),
    context: { queryClient },
  })
  await router.load()
  let renderError: unknown
  // Waits for the page's lazy component, which renderToString doesn't.
  const { prelude } = await prerender(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router as never} />
      </QueryClientProvider>
    </ThemeProvider>,
    {
      onError: (error) => {
        renderError ??= error
      },
    },
  )
  if (renderError) throw renderError
  const html = await new Response(prelude).text()
  if (!html.includes("<h1"))
    throw new Error(`renderPageFrame: no heading in the frame for ${pathname}`)

  const body = html
    // React puts head tags and image preloads first; the Worker writes the head.
    .replace(/^(?:<title>[^<]*<\/title>|<(?:meta|link)\b[^>]*>)+/, "")
    // Text typed before the app starts would be lost.
    .replaceAll("<input ", "<input readonly ")
  return `<div ${PAGE_FRAME_ATTR} style="display:contents">${body}</div>`
}

const itemsIndex = JSON.parse(
  await readFile(
    path.join(
      import.meta.dirname,
      "../public",
      catalogUrl(CATALOG_FILES.itemsIndex),
    ),
    "utf8",
  ),
) as ItemsIndex

/** `[built file, HTML]`. Rendered on import: Vite's `runnerImport` stops
 *  loading modules once this one is done. */
export const pageFrames = await Promise.all(
  Object.entries(PAGE_FRAMES).map(
    async ([pathname, file]) =>
      [file, await renderPageFrame(pathname, itemsIndex)] as const,
  ),
)
