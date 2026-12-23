// Per-route <head> management. Routes pass the result of `seo()` to their
// `head` option; `<HeadContent />` in __root.tsx renders the tags.

import {
  headTags,
  staticHead,
  type HeadTag,
  type PageHead,
} from "@arsenyx/shared/seo/head"
import type { PagePath } from "@arsenyx/shared/seo/site"

type CanonicalLink = Extract<HeadTag, { rel: string }>
type MetaTag = Exclude<HeadTag, CanonicalLink>

/** `jsonLd` is rendered as <script type="application/ld+json">. */
export function seo({ jsonLd, ...head }: PageHead & { jsonLd?: object } = {}) {
  const tags = headTags(head)
  const meta = tags.filter((t): t is MetaTag => !("rel" in t))
  if (jsonLd) meta.push({ "script:ld+json": jsonLd } as never)
  return {
    meta,
    links: tags.filter((t): t is CanonicalLink => "rel" in t),
  }
}

/** Head for a static page listed in PAGE_META. */
export function pageSeo(path: PagePath) {
  return seo(staticHead(path))
}
