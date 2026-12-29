// Bodies of the inline <head> scripts that vite.config.ts injects into index.html and
// embed.html, sharing their constants with the app. Import-free: vite.config
// loads this file directly.

export const THEME_STORAGE_KEY = "arsenyx-theme"

/** A static-data file's fetched URL: `?v=<data version>` lets the CDN serve
 *  `/data/*` immutable while a catalog regeneration busts it. */
export function versionedDataUrl(path: string, version: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}v=${version}`
}

/** Applies the stored theme before React mounts (no wrong-theme flash). In
 *  the embed iframe this reads the site's own storage, so an embed matches
 *  the theme the visitor picked on Arsenyx. Mirrors ThemeProvider. */
export function themeInitScript(): string {
  return `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})||"system";if(t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}})()`
}

/** "1" while the last session check found a signed-in user. */
export const SIGNED_IN_STORAGE_KEY = "arsenyx-signed-in"
/** On <html> when that key is set; styled with `in-data-signed-in:`. */
export const SIGNED_IN_ATTR = "data-signed-in"

/** Applies the remembered sign-in state before first paint, so the header can
 *  reserve the right width while the session loads (see user-menu.tsx). An
 *  attribute, because the page frame's HTML is the same for every visitor. */
export function signedInInitScript(): string {
  return `(function(){try{if(localStorage.getItem(${JSON.stringify(SIGNED_IN_STORAGE_KEY)})==="1")document.documentElement.setAttribute(${JSON.stringify(SIGNED_IN_ATTR)},"")}catch(e){}})()`
}

/** Starts the fetches a route waits on in parallel with the JS bundle, instead
 *  of after it: static data its loader reads, and its code-split `.js` chunks
 *  (as modulepreload — the router would otherwise request them only once the
 *  whole eager bundle has run). Keys are exact pathnames, or a prefix ending in
 *  `/*` (which needs at least one more character); a `*` in a prefix's URL
 *  stands for that rest of the path. `skip` lists exact paths that
 *  preload nothing (another route under a prefix). Each data href must equal
 *  staticDataQuery's URL or the preload is wasted. */
export function routePreloadScript(
  byPath: Record<string, string[]>,
  skip: string[] = [],
): string {
  return `(function(){var p=location.pathname,m=${JSON.stringify(byPath)};if(${JSON.stringify(skip)}.indexOf(p)>=0)return;for(var k in m){var w=k.slice(-2)==="/*",b=w?k.slice(0,-1):k;if(w?p.indexOf(b)===0&&p.length>b.length:p===b)m[k].forEach(function(h){h=h.replace("*",p.slice(b.length));var l=document.createElement("link");if(/\\.js$/.test(h))l.rel="modulepreload";else{l.rel="preload";l.as="fetch"}l.crossOrigin="anonymous";l.href=h;document.head.appendChild(l)})}})()`
}

/** Origin of the API, from VITE_API_URL. */
export function apiBaseUrl(env: string | undefined): string {
  return env?.replace(/\/$/, "") ?? "http://localhost:8787"
}

/** Starts the page's main API read before the JS bundle downloads; the app
 *  picks the response up in lib/util/early-api.ts. Each path must equal the one
 *  the page's own query requests, or the page sends two requests
 *  (src/early-api.test.tsx pins them), so URLs whose request depends on the query
 *  string or on decoding the slug are left to the app. A fetch, not a preload
 *  link: a browser that doesn't reuse the preload would count a second build
 *  view. `reserved` lists the `/builds/*` paths that aren't builds. */
export function earlyApiScript(apiUrl: string, reserved: string[]): string {
  return `(function(){var p=location.pathname,a;if(p==="/")a="/builds?sort=trending&limit=6";else if(p==="/builds"){if(!location.search)a="/builds?sort=updated"}else if(/^\\/builds\\/[\\w-]+$/.test(p)&&${JSON.stringify(reserved)}.indexOf(p.toLowerCase())<0)a=p;if(a){var r=fetch(${JSON.stringify(apiUrl)}+a,{credentials:"include"});r.catch(function(){});window.__earlyApi={path:a,response:r}}})()`
}
