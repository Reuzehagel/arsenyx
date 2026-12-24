set dotenv-load := true
# Windows uses PowerShell; other platforms fall back to the default `sh`.
set windows-shell := ["pwsh", "-NoLogo", "-NoProfile", "-Command"]

# Run API + web together (default). Uses concurrently for clean Ctrl+C on Windows.
dev:
    bunx concurrently -k -n api,web -c blue,green "just api" "just web"

# Sign in to the local API as the dev admin and print a Cookie header:
#   curl -H "$(just dev-login)" http://localhost:8787/auth/get-session
dev-login:
    @bun scripts/pass-env.mjs apps/api/.env bun --env-file=apps/api/.env scripts/dev-login.ts

# Run only the Hono API. Needs apps/api/.env (`just setup`). The dev-db preflight
# starts the container and stops a checkout whose .env points anywhere else.
[working-directory('apps/api')]
api:
    bun ../../scripts/dev-db.ts ensure
    bun run dev

# Run only the Vite SPA frontend.
[working-directory('apps/web')]
web:
    bun run dev

# Deploy the web app to Cloudflare Workers (Static Assets). Requires `wrangler login`.
[working-directory('apps/web')]
deploy-web:
    bun run deploy

# Deploy the API Worker.
[working-directory('apps/api')]
deploy-api:
    bun run deploy

# Kill dev servers on ports 5173/5174 (Vite + fallback), 8787 (Hono).
[unix]
stop:
    #!/usr/bin/env sh
    for port in 5173 5174 8787; do
        if fuser -k "$port/tcp" >/dev/null 2>&1; then
            echo "Stopped port $port"
        else
            echo "Port $port already free"
        fi
    done

# Kill dev servers on ports 5173/5174 (Vite + fallback), 8787 (Hono).
[windows]
stop:
    @foreach ($port in 5173, 5174, 8787) { $pids = (Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue).OwningProcess | Select-Object -Unique; if ($pids) { Write-Host "Stopping port $port (PID $($pids -join ', '))"; $pids | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } } else { Write-Host "Port $port already free" } }

# First-run setup. Points apps/api/.env at a local Docker Postgres DB, generates a
# BETTER_AUTH_SECRET, pushes the schema, and seeds an admin user with a fresh
# random password (printed to stdout — copy it). Safe to re-run.
setup:
    bun scripts/pass-env.mjs apps/api/.env bun run scripts/setup.ts

# Refresh the two generated artifacts the type check reads: apps/web's route tree
# and the Prisma client. Both are gitignored, so a fresh checkout has neither —
# and, more often, a `git pull` that adds a route or edits schema.prisma leaves
# a stale one behind. Stale artifacts surface as type errors in files you never
# touched.
gen: deps gen-routes gen-prisma

# Missing or stale node_modules (fresh worktree, or a pull that added a
# package) fails the type check in files you never touched, or gen-routes while it
# loads the Vite config. Always sync: ~1.5s when already up to date.
deps:
    @bun install --frozen-lockfile --silent
    @bun run scripts/check-singleton-deps.ts

# ~1.5s, so it always runs rather than trying to outsmart the schema mtime.
[working-directory('apps/api')]
gen-prisma:
    @bunx prisma generate

# Loads the Vite config (~2s), so this one is gated on the route tree being older
# than anything under src/routes. The tree is stamped afterwards because the
# plugin skips the write when the content is unchanged, which would otherwise
# leave it permanently older than its inputs and rebuild on every run.
[unix]
[working-directory('apps/web')]
gen-routes:
    #!/usr/bin/env sh
    tree=src/routeTree.gen.ts
    if [ ! -f "$tree" ] || [ -n "$(find src/routes -newer "$tree" -print -quit)" ]; then
        bun scripts/gen-routes.ts && touch "$tree"
    fi

[windows]
[working-directory('apps/web')]
gen-routes:
    @$tree = 'src/routeTree.gen.ts'; $stale = -not (Test-Path $tree); if (-not $stale) { $stamp = (Get-Item $tree).LastWriteTimeUtc; $stale = [bool](@(Get-Item src/routes) + @(Get-ChildItem src/routes -Recurse -Force) | Where-Object { $_.LastWriteTimeUtc -gt $stamp } | Select-Object -First 1) }; if ($stale) { bun scripts/gen-routes.ts; if ($LASTEXITCODE) { exit $LASTEXITCODE }; (Get-Item $tree).LastWriteTimeUtc = (Get-Date).ToUniversalTime() }

# Tests, lint + types, format, and the repo guards CI also runs. CI adds the two
# that need a built apps/web/dist: check:dev-leak and check:wrangler. Formatting
# goes first: it fails most often and needs no generated files.
check: deps fmt-check gen && test
    bun run lint
    bun run check:static
    bun run check:changelog

[private]
fmt-check:
    bun run fmt:check

# Auto-fix lint + format.
fix:
    bun run lint:fix
    bun run fmt

# Vitest across the workspaces plus the scripts/ tests (bun test) — the
# root `test` script, which CI runs too.
test: deps
    bun run test

# After merging PRs, or when asked where some work went: lists unshipped work
# (dirty worktrees, branches not on main), orphan .claude/worktrees folders and
# branches whose remote is gone. --go deletes only the last two.
prune-worktrees *args:
    bun run scripts/prune-worktrees.ts {{args}}

# Wipe this checkout's local DB and rebuild it from scratch
# + schema push, search migration, fresh admin password, sample data.
db-reset:
    bun run scripts/dev-db.ts reset
    bun scripts/pass-env.mjs apps/api/.env bun run scripts/setup.ts
