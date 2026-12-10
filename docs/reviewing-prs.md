# Reviewing and merging PRs

Merge blockers to check on every PR, beyond what CI catches. A reviewer subagent gets this file, not a hand-written checklist.

## Before reviewing

- `git worktree list` for the PR's `headRefName`. A local worktree may be ahead of the PR head; review that and report unpushed commits (`git log --oneline <pr-head>..HEAD`).

## Before opening a PR

- `git log --oneline origin/main..HEAD` lists only this task's commits. Worktrees branch from local `main`, which can hold unpushed commits that would ride into the PR unreviewed; rebase those away with `git rebase --onto origin/main <last-foreign-commit>`. Pushing local `main` is the owner's call.

## Blockers

CI and `just check` catch the data stamp, changelog, migration file and `schema-applied` label. Judge these yourself:

- **Bindings before merge** — a new KV / R2 / Hyperdrive binding in `apps/*/wrangler.toml` must already exist in Cloudflare (`bunx wrangler kv namespace list`, etc.) with a matching id.
- **Saved builds still decode** — a codec change in `packages/shared/` reads every older build format.
- **Game rules sourced** — a hardcoded slot, compatibility, or mechanic rule is backed by the wiki or a data file; report what couldn't be verified.
- **Visibility** — new read paths (caches, raw SQL, snapshots) serve PRIVATE builds only to their owner, and every write path that changes what anon readers see invalidates them.

## Merging a batch

GitHub auto-merge is disabled and `main` is unprotected, so CI on each PR ran against the `main` it branched from.

1. Merge one: `gh pr merge N --squash --delete-branch`.
2. Before the next, wait for its `mergeStateStatus` to be `CLEAN` (`gh pr view N --json mergeStateStatus`).
3. After the last: fast-forward local `main`, run `just check`, then `just prune-worktrees` (dry run; `--go` once the user confirms). On Windows `--delete-branch` leaves the worktree folder and local branch behind.

Stacked PRs: merge the child first, or retarget it (`gh pr edit <child> --base main`) before merging the parent. Deleting the parent's branch closes the child, and a closed PR whose base is gone can't be reopened or retargeted.
