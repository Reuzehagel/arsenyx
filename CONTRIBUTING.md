# Contributing

Thanks for poking around. Arsenyx is a Bun workspaces monorepo — no npm, no npx.

## Repo layout

- [`apps/web/`](apps/web/) — the SPA (Vite + React 19 + TanStack Router)
- [`apps/api/`](apps/api/) — the Hono API (Cloudflare Workers + Prisma 7)
- [`packages/shared/`](packages/shared/) — types and codecs shared by both

Game data is **static** and served as JSON from `apps/web/public/data/`. User data (builds, votes, favorites, guides) is **dynamic** and lives in Postgres behind the API.

## Running locally

Requires Bun 1.3.13+ and Docker (for a local Postgres).

```bash
bun install
bun run setup    # starts a local Postgres container, gives this checkout its own
                 # database, generates an auth secret, pushes the schema, seeds an
                 # admin user + sample builds.
bun run dev      # web on :5173, api on :8787 (wrangler cold-start is ~10s)
bun run db:reset # wipe and rebuild this checkout's database at any time
```

Sign in at `http://localhost:5173/auth/signin`: the dev form is prefilled with the admin that setup created.

GitHub OAuth is optional locally — fill `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` in `apps/api/.env` if you want to test the real OAuth flow. **In production, GitHub OAuth is the only sign-in method**; email+password is dev-only.

[docs/commands.md](docs/commands.md) lists the commands and covers the build, database, and data-sync workflows.

## Agent-assisted work

Start with [CLAUDE.md](CLAUDE.md).
