import { isValidCategory } from "@arsenyx/shared/warframe/categories"
import type { OverframeTargetsResponse } from "@arsenyx/shared/warframe/overframe-wire"
import { Hono } from "hono"

import { prisma } from "../db"
import { scrapeOverframeFromNextData } from "../lib/overframe/import"
import { requireUser } from "../lib/session"
import { parseJsonBody } from "../lib/validate"
import { rateLimitUser } from "../middleware/rate-limit"

export const imports = new Hono()

// __NEXT_DATA__ for a build page is large (sibling/related builds ride along).
// 1.5MB covers it while still bounding a storage-fill / DoS attempt.
const MAX_NEXT_DATA_BYTES = 1.5 * 1024 * 1024

// Paste/bookmarklet path: the caller hands us the __NEXT_DATA__ object lifted
// from their own (already-challenge-cleared) Overframe tab, so there's no
// server-side fetch and no 403. `url` is optional context for the source.
imports.post("/overframe/raw", rateLimitUser("import"), async (c) => {
  // Sign-in-only: keeps the heavy 1.5MB parse + tree-walk off the anon surface
  // (rateLimitUser is a no-op without a session, so this is the real gate).
  await requireUser(c)

  const { nextData, url } = await parseJsonBody(c, {
    maxBytes: MAX_NEXT_DATA_BYTES,
  })
  if (!nextData || typeof nextData !== "object") {
    return c.json({ error: "missing_next_data" }, 400)
  }

  try {
    const result = scrapeOverframeFromNextData(
      nextData,
      typeof url === "string" ? url : undefined,
    )
    return c.json(result)
  } catch (err) {
    console.error("overframe raw import failed:", err)
    return c.json({ error: "scrape_failed" }, 500)
  }
})

const OVERFRAME_ID = /^\d{1,12}$/

// The caller's builds of the imported item (`?item=` uniqueName) that an
// import of Overframe build `:id` can update, with the variant it's linked to
// on the linked one. Unlinked ones are listed so a build made before linking
// can be picked once. `?category=` tells apart items that share a uniqueName
// (Vinquibus as rifle or melee, Kitgun chambers as primary or secondary).
imports.get("/overframe/:id/targets", async (c) => {
  const user = await requireUser(c)
  const id = c.req.param("id")
  if (!OVERFRAME_ID.test(id)) return c.json({ error: "invalid_id" }, 400)
  const item = c.req.query("item")
  if (!item) return c.json({ error: "missing_item" }, 400)
  const category = c.req.query("category")
  if (category !== undefined && !isValidCategory(category))
    return c.json({ error: "invalid_category" }, 400)
  const [rows, link] = await Promise.all([
    prisma.build.findMany({
      where: { userId: user.id, itemUniqueName: item, itemCategory: category },
      select: { id: true, slug: true, name: true },
      orderBy: { updatedAt: "desc" },
      take: 50,
    }),
    prisma.overframeLink.findUnique({
      where: {
        userId_overframeBuildId: { userId: user.id, overframeBuildId: id },
      },
      select: { buildId: true, variantId: true },
    }),
  ])
  return c.json({
    builds: rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      linkedVariantId: link?.buildId === r.id ? link.variantId : null,
    })),
  } satisfies OverframeTargetsResponse)
})

// Point Overframe build `:id` at a variant of one of the caller's builds,
// replacing where it pointed before so a re-import finds exactly one.
imports.put("/overframe/:id/link", rateLimitUser("mutate"), async (c) => {
  const user = await requireUser(c)
  const id = c.req.param("id")
  if (!OVERFRAME_ID.test(id)) return c.json({ error: "invalid_id" }, 400)
  const { slug, variantId } = await parseJsonBody(c, { maxBytes: 1024 })
  if (typeof slug !== "string") return c.json({ error: "missing_slug" }, 400)
  if (typeof variantId !== "string" || !variantId || variantId.length > 64)
    return c.json({ error: "invalid_variant" }, 400)
  const build = await prisma.build.findUnique({
    where: { slug },
    select: { id: true, userId: true },
  })
  if (!build) return c.json({ error: "not_found" }, 404)
  if (build.userId !== user.id) return c.json({ error: "forbidden" }, 403)
  const target = { buildId: build.id, variantId }
  await prisma.overframeLink.upsert({
    where: {
      userId_overframeBuildId: { userId: user.id, overframeBuildId: id },
    },
    create: { userId: user.id, overframeBuildId: id, ...target },
    update: target,
  })
  return c.body(null, 204)
})
