# CLAUDE.md — Arsenyx

Bun workspaces monorepo: apps/web (Vite SPA), apps/api (Hono on Cloudflare Workers + Prisma), packages/shared. Never use npm/npx.

- `just check` before claiming done; it is the only gate that typechecks.
- Ask before adding dependencies.
- No AI attribution in commits, PR bodies or comments.
- Check Warframe game mechanics against wiki.warframe.com or apps/web/public/data/, never memory.

Not covered by the ablation eval (it ran coding tasks only), kept on judgment:

- Write PR bodies with the `pr` skill. Never name outside people, forks or sites in PR text, commits, `changelog.ts` or issue comments ("a fork", "a partner site"): the repo is public.
- Ask before schema changes that drop/rename columns or add required fields.
- In `apps/api/src` and `apps/web/worker`, module scope holds settled values only: a promise or DB client shared across requests hangs (Workers ties I/O to its request).
- Deploys: CI deploys both Workers on push to `main`; writes to prod Cloudflare resources need the owner's OK.

Runbooks, read when the task needs one (not yet ablation-tested): [GLOSSARY.md](GLOSSARY.md), [docs/commands.md](docs/commands.md), [docs/gotchas.md](docs/gotchas.md), [docs/reviewing-prs.md](docs/reviewing-prs.md), [docs/search.md](docs/search.md), [docs/usage-analytics.md](docs/usage-analytics.md), [docs/verify-build-editor.md](docs/verify-build-editor.md), [docs/web-perf.md](docs/web-perf.md).
