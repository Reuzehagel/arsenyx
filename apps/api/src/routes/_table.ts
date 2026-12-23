import type { Hono } from "hono"

import { admin } from "./admin"
import { builds } from "./builds"
import { img } from "./img"
import { imports } from "./imports"
import { me } from "./me"
import { orgs } from "./orgs"
import { reports } from "./reports"
import { users } from "./users"

/** Every router index.ts mounts. Each gets the origin and ban guards;
 *  `anonRead` marks the public read surfaces, which also get the anonymous
 *  read throttle. */
export const ROUTES: { path: string; router: Hono; anonRead?: true }[] = [
  { path: "/admin", router: admin },
  { path: "/builds", router: builds, anonRead: true },
  { path: "/img", router: img, anonRead: true },
  { path: "/imports", router: imports },
  { path: "/me", router: me },
  { path: "/orgs", router: orgs, anonRead: true },
  { path: "/reports", router: reports },
  { path: "/users", router: users, anonRead: true },
]
