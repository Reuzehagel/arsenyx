// A page's <head>, shared by the client route heads (apps/web/src/lib/seo.ts)
// and the edge Worker (apps/web/worker/index.ts). A JS-rendering crawler sees
// both layers' tags and og's "first tag wins" may pick either, so each only
// renders what `headTags` returns.

import {
  absoluteImage,
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  PAGE_META,
  pageTitle,
  SITE_NAME,
  SITE_URL,
  type PageMeta,
  type PagePath,
} from "./site"

export interface PageHead extends PageMeta {
  /** Defaults to `description`. */
  ogDescription?: string
  /** Site-relative, incl. leading slash. May carry a query string for pages
   *  whose identity lives in search params. Absent = no canonical. */
  canonicalPath?: string
  /** An absolute URL or a bare CDN filename. */
  image?: string | null
  /** Defaults to "website". */
  ogType?: "article" | "website"
}

export type HeadTag =
  | { title: string }
  | { name: string; content: string }
  | { property: string; content: string }
  | { rel: "canonical"; href: string }

/** Head for a static page listed in PAGE_META: self-canonical unless
 *  noindexed. */
export function staticHead(path: PagePath): PageHead {
  const meta: PageMeta = PAGE_META[path]
  return meta.noindex ? meta : { ...meta, canonicalPath: path }
}

export function headTags(head: PageHead): HeadTag[] {
  // og:site_name already names the site, so unfurls would show it twice.
  const ogTitle = head.title ?? DEFAULT_TITLE
  const description = head.description ?? DEFAULT_DESCRIPTION
  const tags: HeadTag[] = [
    { title: pageTitle(head.title) },
    { name: "description", content: description },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:type", content: head.ogType ?? "website" },
    { property: "og:title", content: ogTitle },
    {
      property: "og:description",
      content: head.ogDescription ?? description,
    },
    { name: "twitter:card", content: "summary" },
    { name: "twitter:title", content: ogTitle },
    { name: "twitter:description", content: description },
  ]
  if (head.noindex) tags.push({ name: "robots", content: "noindex" })
  if (head.canonicalPath) {
    const href = `${SITE_URL}${head.canonicalPath}`
    tags.push({ rel: "canonical", href }, { property: "og:url", content: href })
  }
  const image = absoluteImage(head.image)
  if (image) {
    tags.push(
      { property: "og:image", content: image },
      { name: "twitter:image", content: image },
    )
  }
  return tags
}
