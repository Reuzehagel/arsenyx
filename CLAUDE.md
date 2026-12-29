# CLAUDE.md — Arsenyx

Bun workspaces monorepo: apps/web (Vite SPA), apps/api (Hono on Cloudflare Workers + Prisma), packages/shared. Never use npm/npx.

- `bun run check` before claiming done; it is the full gate.
- After an edit, for fast feedback: `bun run lint --format agent` (lint + type errors, ~1.5s) and, in the workspace you touched, `bun run test --changed` (tests that import changed files, or the whole workspace when a file in `FULL_RUN_TRIGGERS` changes). When a test reads a new path from disk, add it to that list in `packages/shared/vitest.shared.mts`.
- Own work is tracked in Tack (private), project `ARX`. GitHub Issues is for reports from users.
- Ask before adding dependencies.
- Check Warframe game mechanics against wiki.warframe.com or apps/web/public/data/, never memory.

Not covered by the ablation evals (they ran coding tasks only), kept on judgment:

- Write PR bodies with the `pr` skill. Never name outside people, forks or sites in PR text, commits, `changelog.ts` or issue comments ("a fork", "a partner site"): the repo is public.
- Ask before schema changes that drop/rename columns or add required fields.
- Merging: when the owner says to merge, `gh pr merge <number> --squash --auto`. GitHub then merges once `check` and `changelog` pass, which `main` requires, so don't wait for CI yourself, and never pass `--admin`. A PR that breaks `main` only together with another is fixed with a new PR.
- Deploys: CI deploys both Workers on push to `main`; writes to prod Cloudflare resources need the owner's OK.
