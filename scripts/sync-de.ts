/**
 * Sync DE PublicExport into `data/raw/de/`.
 *
 * 1. Download `index_en.txt.lzma`, LZMA-decompress to get the index text.
 * 2. The index lists `<name>!<hash>` lines, one per `Export*.json` blob.
 * 3. For each entry: fetch `/PublicExport/Manifest/<name>!<hash>` — these
 *    are served as plain JSON, not LZMA. Sanitize stray NUL bytes (DE
 *    occasionally embeds 0x00 inside string values), validate as JSON, write
 *    pretty-printed to disk.
 *
 * URL pattern: DE serves each blob at
 * `https://content.warframe.com/PublicExport/Manifest/<entry>` where
 * `<entry>` is the full `name!hash` index line.
 *
 * Network-only. The build never calls this; it reads from the on-disk mirror.
 * Run via `bun run scripts/sync-de.ts` or as part of `bun run data:sync`.
 */

import { mkdir, writeFile } from "node:fs/promises"
import { basename, resolve } from "node:path"

import { fetchBytes, fetchText } from "./build/http"
import { lzmaDecompressText } from "./build/lzma"
import { RAW_DE_DIR as OUT_DIR } from "./build/paths"

const INDEX_URL = "https://content.warframe.com/PublicExport/index_en.txt.lzma"
const BLOB_URL = (entry: string) =>
  `https://content.warframe.com/PublicExport/Manifest/${entry}`

async function main() {
  console.log(`Fetching DE PublicExport index...`)
  const indexBytes = await fetchBytes(INDEX_URL)
  const indexText = await lzmaDecompressText(indexBytes)

  const entries = indexText
    .trim()
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .map((line) => {
      const idx = line.indexOf("!")
      if (idx < 0) throw new Error(`Malformed index line: ${line}`)
      return {
        entry: line,
        name: line.slice(0, idx),
      }
    })

  console.log(`Index has ${entries.length} entries. Mirroring to ${OUT_DIR}...`)
  await mkdir(OUT_DIR, { recursive: true })

  for (const { entry, name } of entries) {
    process.stdout.write(`  ${name}... `)
    // Blobs at /Manifest/ are plain JSON, not LZMA-compressed. Only the index
    // itself uses LZMA.
    const raw = await fetchText(BLOB_URL(entry))
    // DE's exports occasionally contain literal NUL bytes inside string values
    // -- strip them so JSON.parse doesn't choke.
    const clean = raw.replaceAll("\x00", "")
    // Round-trip to validate the payload and pretty-print it for grepping.
    const parsed = JSON.parse(clean)
    const pretty = JSON.stringify(parsed, null, 2) + "\n"
    // The index name is trusted (DE-controlled), but make the trust boundary
    // explicit: a `name` with path separators would escape OUT_DIR.
    if (basename(name) !== name) {
      throw new Error(`Unexpected path separator in index entry name: ${name}`)
    }
    await writeFile(resolve(OUT_DIR, name), pretty, "utf8")
    process.stdout.write(`${(pretty.length / 1024).toFixed(1)} KB\n`)
  }

  console.log(`\n  OK  ${entries.length} files -> data/raw/de/`)
}

// Force exit on success. The `lzma` package (used to decode the PublicExport
// index) leaves a dangling worker/timer handle that keeps the event loop alive
// indefinitely, so the process never exits on its own once main() resolves —
// which hangs `data:sync` (`&&` never advances) and `data:refresh` (spawnSync
// never returns) right after the DE step. All disk writes are awaited inside
// main(), so exiting here is safe.
main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
