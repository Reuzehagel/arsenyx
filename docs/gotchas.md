# Gotchas

Non-obvious pitfalls no check can catch. Add to this file when you hit one; if a check could catch it, write the check instead.

- **`gh issue view N` can print nothing and still exit 0** on this machine. Read issues with `gh issue view N --json title,body,comments,state`.
- **Git Bash rewrites arguments that start with `/`** into Windows paths (`/` → `C:/Program Files/Git/`), so `bun script.ts /builds/x` receives garbage. Prefix the command with `MSYS_NO_PATHCONV=1` when passing URL paths.
- **PowerShell doesn't support `<` redirection** — wrap in `bash -c '...'` for Docker stdin (e.g. piping SQL into `psql`).
- **Reading a dependency's source:** Bun's isolated install puts packages at `node_modules/.bun/<pkg>@<ver>/node_modules/<pkg>/`, not `node_modules/<pkg>/`.
- **`bun add` fails with `InstallFailed extracting tarball` while dev servers run.** They hold files in `node_modules` open on Windows. Stop them (`just stop`, or `preview_stop`), install, restart.
- **React rendering tests:** opt a file into the DOM with `// @vitest-environment happy-dom`. Node's own `localStorage` global (undefined without a flag) shadows happy-dom's, so stub it — see [use-editor-store.test.tsx](../apps/web/src/components/build-editor/use-editor-store.test.tsx). Run tests with `bun run test`, not `bunx --bun vitest` (its worker crashes).
- **cssstudio is OFF by default in dev.** Append `?cssstudio=1` to enable, `?cssstudio=0` to disable; the flag persists in `localStorage.arsenyx.cssstudio`.
- **shadcn CLI** errors with `monorepo_root` unless run from `apps/web` with `-c .`. On dep conflicts with our customised `button` / `input`: `view` the component, write it into `apps/web/src/components/ui/` by hand, rewrite `@/registry/base-nova/...` imports to `@/lib/util/utils` and `@/components/ui/...`.
