/** Pages whose top (header, heading, controls) ships in the HTML, so a slow
 *  phone shows it before the JavaScript arrives, and the built file that holds
 *  it. vite.config.ts writes the files from page-frame.tsx; the edge Worker
 *  puts them into #root. Import-free: both load this file. */
export const PAGE_FRAMES: Record<string, string> = {
  "/": "/page-frame-home.txt",
  "/builds": "/page-frame-builds.txt",
}

/** On the frame's outer element, for main.tsx to find. */
export const PAGE_FRAME_ATTR = "data-page-frame"

/** The frame file for a URL. Only the bare /builds: a query string can change
 *  the controls (sort, category, search). */
export function pageFrameFile(url: {
  pathname: string
  search: string
}): string | undefined {
  if (url.pathname !== "/" && url.search) return undefined
  return Object.hasOwn(PAGE_FRAMES, url.pathname)
    ? PAGE_FRAMES[url.pathname]
    : undefined
}
