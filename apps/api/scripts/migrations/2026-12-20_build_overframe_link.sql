-- Links a variant of a user's build to the Overframe build it is re-synced
-- from (routes/imports.ts). Must exist before the API that reads it deploys.
--
-- Additive only: one new table, no existing table is touched.
--
-- Run from apps/api/ with DATABASE_URL pointing at prod:
--   bunx prisma db execute --file scripts/migrations/2026-12-20_build_overframe_link.sql

CREATE TABLE IF NOT EXISTS "overframe_links" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "overframeBuildId" TEXT NOT NULL,
  "buildId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "overframe_links_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "overframe_links_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "overframe_links_buildId_fkey" FOREIGN KEY ("buildId")
    REFERENCES "builds"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "overframe_links_userId_overframeBuildId_key"
  ON "overframe_links" ("userId", "overframeBuildId");
CREATE INDEX IF NOT EXISTS "overframe_links_buildId_idx"
  ON "overframe_links" ("buildId");
