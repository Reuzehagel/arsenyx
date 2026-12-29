import type { BuildChange } from "@arsenyx/shared/warframe/build-diff"
import { describe, expect, it } from "vitest"

import {
  describeEdit,
  foldRevisions,
  RESTORED_LABEL,
  type RevisionRow,
} from "./_build-revisions"

const editor = (id: string) => ({
  id,
  name: id,
  username: id,
  displayUsername: id,
  image: null,
})

const MIN = 60_000
const base = new Date("2026-08-14T12:00:00Z").getTime()

/** Rows come out of the query newest-first; `agoMin` mirrors that. */
function row(
  id: string,
  agoMin: number,
  editorId: string | null,
  changes: BuildChange[] = [],
  extra: Partial<RevisionRow> = {},
): RevisionRow {
  return {
    id,
    createdAt: new Date(base - agoMin * MIN),
    kind: "EDITED",
    note: null,
    changes,
    editor: editorId ? editor(editorId) : null,
    ...extra,
  }
}

describe("foldRevisions", () => {
  it("folds a burst of same-editor saves into one entry", () => {
    const folded = foldRevisions([
      row("r3", 1, "cyn", [{ op: "add", label: "Serration" }]),
      row("r2", 5, "cyn", []),
      row("r1", 9, "cyn", []),
    ])
    expect(folded).toHaveLength(1)
    expect(folded[0].saves).toBe(3)
    expect(folded[0].id).toBe("r3")
    expect(folded[0].changes).toEqual([{ op: "add", label: "Serration" }])
  })

  it("keeps different editors apart even back to back", () => {
    const folded = foldRevisions([row("r2", 1, "reuze"), row("r1", 2, "cyn")])
    expect(folded.map((f) => f.saves)).toEqual([1, 1])
  })

  it("breaks the fold once the window is exceeded", () => {
    const folded = foldRevisions([
      row("r3", 0, "cyn"),
      row("r2", 20, "cyn"),
      // 45 min from the group head — outside the 30 min window.
      row("r1", 45, "cyn"),
    ])
    expect(folded.map((f) => f.saves)).toEqual([2, 1])
  })

  it("never folds the CREATED entry into an edit", () => {
    const folded = foldRevisions([
      row("r2", 1, "cyn"),
      row("r1", 2, "cyn", [], { kind: "CREATED" }),
    ])
    expect(folded).toHaveLength(2)
    expect(folded[1].kind).toBe("CREATED")
  })

  it("merges the burst's change lists, cancelling in-then-out edits", () => {
    const folded = foldRevisions([
      row("r2", 1, "cyn", [{ op: "remove", label: "Reach" }]),
      row("r1", 3, "cyn", [{ op: "add", label: "Reach" }]),
    ])
    expect(folded[0].changes).toEqual([
      { op: "info", label: "No loadout changes" },
    ])
  })

  it("collects the notes of a folded burst, newest first, deduped", () => {
    const folded = foldRevisions([
      row("r3", 1, "cyn", [], { note: "fixed duration" }),
      row("r2", 3, "cyn", []),
      row("r1", 5, "cyn", [], { note: "fixed duration" }),
    ])
    expect(folded[0].notes).toEqual(["fixed duration"])
  })

  it("groups anonymous (deleted-account) rows together, not with named ones", () => {
    const folded = foldRevisions([
      row("r3", 1, null),
      row("r2", 2, null),
      row("r1", 3, "cyn"),
    ])
    expect(folded.map((f) => f.saves)).toEqual([2, 1])
    expect(folded[0].editor).toBeNull()
  })

  it("returns nothing for an empty log", () => {
    expect(foldRevisions([])).toEqual([])
  })
})

describe("describeEdit", () => {
  const existing = {
    buildData: { variants: [{ id: "v1", label: "A", slots: {} }] },
    name: "Old name",
    visibility: "PUBLIC" as const,
    organizationId: null,
    buildGuide: { summary: "s", description: "d" },
  }

  it("records a rename that touched no slots", () => {
    expect(describeEdit(existing, { name: "New name" })).toEqual([
      { op: "modify", label: "Renamed", detail: "Old name → New name" },
    ])
  })

  it("records a visibility change", () => {
    expect(describeEdit(existing, { visibility: "PRIVATE" })).toEqual([
      { op: "modify", label: "Visibility", detail: "PUBLIC → PRIVATE" },
    ])
  })

  it("drops the no-op placeholder when a real change rode along", () => {
    const changes = describeEdit(existing, {
      buildData: existing.buildData,
      name: "New name",
    })
    expect(changes).toEqual([
      { op: "modify", label: "Renamed", detail: "Old name → New name" },
    ])
  })

  it("keeps the no-op line when genuinely nothing changed", () => {
    expect(describeEdit(existing, { buildData: existing.buildData })).toEqual([
      { op: "info", label: "No loadout changes" },
    ])
  })

  it("falls back to a generic line for an edit it can't describe", () => {
    expect(describeEdit(existing, { hasShards: true })).toEqual([
      { op: "info", label: "Updated" },
    ])
  })

  // The editor sends `guide` on every save, so presence means nothing.
  it("ignores a guide resent unchanged", () => {
    expect(
      describeEdit(existing, {
        buildData: existing.buildData,
        guide: { summary: "s", description: "d" },
      }),
    ).toEqual([{ op: "info", label: "No loadout changes" }])
  })

  it("records a guide whose content actually moved", () => {
    expect(
      describeEdit(existing, {
        buildData: existing.buildData,
        guide: { summary: "s", description: "rewritten" },
      }),
    ).toEqual([{ op: "info", label: "Guide updated" }])
  })

  // Same trap as the guide: the editor sends organizationId on every save.
  it("ignores an organizationId resent unchanged", () => {
    expect(
      describeEdit(existing, {
        buildData: existing.buildData,
        organizationId: null,
      }),
    ).toEqual([{ op: "info", label: "No loadout changes" }])
  })

  it("records an organization that actually moved", () => {
    expect(
      describeEdit(existing, {
        buildData: existing.buildData,
        organizationId: "org_1",
      }),
    ).toEqual([{ op: "info", label: "Organization changed" }])
  })

  it("reports the loadout diff when buildData moved", () => {
    const after = {
      variants: [
        {
          id: "v1",
          label: "A",
          slots: { n0: { mod: { name: "Serration" }, rank: 10 } },
        },
      ],
    }
    expect(describeEdit(existing, { buildData: after })).toEqual([
      { op: "add", scope: "A", label: "Serration", detail: "rank 10" },
    ])
  })
})

describe("foldRevisions revert targets", () => {
  it("offers the snapshot on the entry's oldest save", () => {
    const folded = foldRevisions(
      [row("r3", 1, "vandal"), row("r2", 5, "vandal"), row("r1", 90, "cyn")],
      new Set(["r2", "r1"]),
    )
    expect(folded.map((e) => e.revert?.id)).toEqual(["r2", "r1"])
  })

  it("goes back to before the entry when a later save in it took one too", () => {
    const folded = foldRevisions(
      [row("r2", 1, "cyn"), row("r1", 5, "cyn")],
      new Set(["r2", "r1"]),
    )
    expect(folded.map((e) => e.revert?.id)).toEqual(["r1"])
  })

  it("keeps a restore apart from the same editor's saves, so it can be undone", () => {
    const restored: BuildChange[] = [{ op: "info", label: RESTORED_LABEL }]
    const folded = foldRevisions(
      [
        row("after", 1, "admin"),
        row("restore", 3, "admin", restored),
        row("before", 5, "admin"),
      ],
      new Set(["after", "restore", "before"]),
    )
    expect(folded.map((e) => e.revert?.id)).toEqual([
      "after",
      "restore",
      "before",
    ])
  })

  it("falls back to an earlier snapshot when the oldest save took none", () => {
    // r2 and r1 are one editor's session split by the fold window; only the
    // session's first save (r1) stored a snapshot.
    const folded = foldRevisions(
      [row("r3", 1, "cyn"), row("r2", 29, "cyn"), row("r1", 40, "cyn")],
      new Set(["r1"]),
    )
    expect(folded.map((e) => e.revert?.id)).toEqual(["r1", "r1"])
  })

  it("offers nothing without a snapshot, or on the CREATED entry", () => {
    const folded = foldRevisions(
      [row("r2", 1, "cyn"), row("r1", 90, "cyn", [], { kind: "CREATED" })],
      new Set(["r1"]),
    )
    expect(folded.map((e) => e.revert)).toEqual([undefined, undefined])
  })
})
