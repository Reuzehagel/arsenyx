import {
  type SlotId,
  type VariantMode,
  slotKind,
} from "@arsenyx/shared/warframe/build-data"
import { getBlockedByConflict } from "@arsenyx/shared/warframe/mods"
import { isRivenMod, rivenClassFor } from "@arsenyx/shared/warframe/rivens"
import type { Mod } from "@arsenyx/shared/warframe/types"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useCallback, useMemo, useRef, useState } from "react"
import { toast } from "sonner"

import { BuildSurface } from "@/components/build-loadout/build-surface"
import { DragController } from "@/components/build-loadout/drag-controller"
import {
  RankHoverProvider,
  rankTargetsEqual,
  type RankHoverApi,
  type RankHoverTarget,
} from "@/components/build-loadout/rank-hover"
import { useBuildDerived } from "@/components/build-loadout/use-build-derived"
import { authClient } from "@/lib/auth-client"
import { plexusPickerState } from "@/lib/build/plexus"
import { canBeAlternate } from "@/lib/build/slot-kind"
import { HOTKEYS, useHotkey } from "@/lib/hooks/hotkeys"
import { useStableHandlers } from "@/lib/hooks/use-stable-handlers"
import { myOrgsQuery } from "@/lib/queries/org-query"
import { cn } from "@/lib/util/utils"

import { AutoFormaDialog } from "./auto-forma-dialog"
import { EditorHeader } from "./editor-header"
import { EditorVariantBar } from "./editor-variant-bar"
import { GuideEditor } from "./guide-editor"
import { KeyboardHintBanner, KeyboardHintsStrip } from "./keyboard-hints"
import { MergeBuildsDialog } from "./merge-builds-dialog"
import { PublishDialog, type PublishSettings } from "./publish-dialog"
import { SearchPanel } from "./search-panel"
import { useAutoFormaPlanner } from "./use-auto-forma-planner"
import { useBuildSave } from "./use-build-save"
import { useEditorStore, type EditorShellSearch } from "./use-editor-store"
import { useSlotKeyboardNav } from "./use-keyboard-nav"
import { useRivenDialog } from "./use-riven-dialog"
import { VariantModeDialog } from "./variant-mode-dialog"

export type { EditorShellSearch }

const KEYBOARD_HINTS = <KeyboardHintsStrip className="mt-auto" />

/**
 * Composition root for the build editor: renders the editor surface over the
 * session state in `useEditorStore`, plus the save / publish / auto-forma /
 * hotkey wiring that needs the router, the session or derived capacity.
 *
 * The caller keys this on the build being edited; `onResetToSaved` asks it to
 * re-key (a fresh session) after the draft is discarded.
 */
export function EditorShell({
  search,
  onResetToSaved,
  onCreated,
}: {
  search: EditorShellSearch
  onResetToSaved: () => void
  onCreated: (slug: string) => void
}) {
  const navigate = useNavigate()
  // Alternate mode: the picker sets this slot's Alternate instead of placing
  // a mod. Derived to null once the slot empties (removed, swapped away), so a
  // stale target can't swallow the next pick.
  const [alternateForRaw, setAlternateFor] = useState<SlotId | null>(null)
  const store = useEditorStore({
    search,
    onResetToSaved,
    onActivate: (i) => {
      setAlternateFor(null)
      void navigate({
        to: ".",
        search: (s) => ({ ...s, v: i === 0 ? undefined : i }),
        replace: true,
      })
    },
    onAdopted: () =>
      void navigate({
        to: ".",
        search: (s) => ({ ...s, share: undefined, draft: undefined }),
        replace: true,
      }),
  })
  const {
    item,
    category,
    slug,
    buildSlug,
    existingBuild,
    allMods,
    allArcanes,
    conflictMap,
    isUpdate,
    variants,
    setVariants,
    clampedActiveIndex,
    formAxis: {
      activeFormIndex,
      formNames,
      formVariants,
      formActiveLocalIndex,
    },
    effectiveItem,
    layout,
    slots,
    arcanes,
    extras,
    setExtras,
    displayImageName,
    buildName,
    setBuildName,
    guide,
    history,
    capture,
    hasDraft,
    resetToSaved,
    beginSave,
    variantActions,
    variantMode,
    applyVariantMode,
  } = store

  const [polarityView, setPolarityView] = useState(false)
  const [mergeOpen, setMergeOpen] = useState(false)
  // Mode switch awaiting confirmation; null = no dialog.
  const [pendingVariantMode, setPendingVariantMode] =
    useState<VariantMode | null>(null)
  const changeVariantMode = (next: VariantMode) => {
    // Confirm only once some variant has forma or shards to affect.
    const hasForma = capture
      .captureVariants()
      .some(
        (v) =>
          Object.values(v.formaPolarities ?? {}).some(Boolean) ||
          (v.shards ?? []).some(Boolean),
      )
    if (hasForma) setPendingVariantMode(next)
    else applyVariantMode(next)
  }
  const { normalSlotCount, auraSlotCount } = layout
  useSlotKeyboardNav({ slots, layout })

  const alternateFor =
    alternateForRaw && slots.placed[alternateForRaw] ? alternateForRaw : null
  // The slot the picker filters for: the Alternate's slot in alternate mode.
  const pickerSlot = alternateFor ?? slots.selected
  const searchPanelRef = useRef<HTMLDivElement>(null)
  const startAlternatePick = (id: SlotId) => {
    setAlternateFor(id)
    // On narrow screens the picker sits below the loadout; bring it into view.
    searchPanelRef.current?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    })
  }

  // uniqueNames the picker should dim: mods mutually exclusive with one
  // already equipped (e.g. a second Serration variant).
  const conflictUniqueNames = useMemo(
    () =>
      getBlockedByConflict(
        Object.values(slots.placed)
          .filter((p) => p != null)
          .map((p) => p.mod.uniqueName),
        conflictMap,
      ),
    [slots.placed, conflictMap],
  )

  // Escape deselects the active mod/arcane slot, mirroring click-outside.
  // An open Base UI dialog consumes its own Escape before it reaches this
  // window listener; the editable-target guard in useHotkey covers text fields.
  useHotkey(
    HOTKEYS.deselect,
    () => {
      if (alternateFor) {
        setAlternateFor(null)
        return
      }
      slots.select(null)
      arcanes.select(null)
    },
    { preventDefault: false },
  )

  // The rank keys' target; arcanes rank on hover only.
  const hoveredRankRef = useRef<RankHoverTarget | null>(null)
  const rankHover = useMemo<RankHoverApi>(
    () => ({
      set: (target) => {
        hoveredRankRef.current = target
      },
      clear: (target) => {
        if (
          hoveredRankRef.current &&
          rankTargetsEqual(hoveredRankRef.current, target)
        ) {
          hoveredRankRef.current = null
        }
      },
    }),
    [],
  )
  const changePolarityView = useCallback((on: boolean) => {
    // Slots stop reporting mouse-leave once their mod is hidden.
    if (on) hoveredRankRef.current = null
    setPolarityView(on)
  }, [])
  // `-`/`+` (shifted or not) step the hovered (or selected) rank.
  useHotkey(HOTKEYS.rank, (e) => {
    const delta = e.key === "-" || e.key === "_" ? -1 : 1
    const hovered = hoveredRankRef.current
    if (hovered?.kind === "alternate") {
      const alt = slots.placed[hovered.id]?.alternate
      if (alt) slots.setAlternateRank(hovered.id, alt.rank + delta)
      return
    }
    if (hovered?.kind === "mod") {
      const placed = slots.placed[hovered.id]
      if (placed) slots.setRank(hovered.id, placed.rank + delta)
      return
    }
    if (hovered?.kind === "arcane") {
      const placed = arcanes.placed[hovered.index]
      if (placed) arcanes.setRank(hovered.index, placed.rank + delta)
      return
    }
    // Nothing hovered → act on the selected mod slot (keyboard-nav path),
    // unless the polarity view is hiding its mod.
    if (slots.selected && !polarityView) {
      const placed = slots.placed[slots.selected]
      if (placed) slots.setRank(slots.selected, placed.rank + delta)
    }
  })

  const { data: session } = authClient.useSession()

  const [publish, setPublish] = useState<PublishSettings>({
    visibility: existingBuild?.visibility ?? "PUBLIC",
    organizationId: existingBuild?.organization?.id ?? null,
    hideAuthor: existingBuild?.hideAuthor ?? false,
  })
  const [publishOpen, setPublishOpen] = useState(false)

  // Fetched up front (it's small) so the publish dialog never opens on a
  // false "No organizations" while the list loads.
  const { data: myOrgs, isPending: orgsPending } = useQuery({
    ...myOrgsQuery(),
    enabled: !!session?.user,
  })
  const organizations = myOrgs?.memberships.map((m) => m.organization) ?? []
  // Moving a build out of its org takes the same right as deleting it (org
  // admins, or its author within the grace period or when the org lets
  // members delete their own: the API's canDeleteBuild),
  // so without it the "Publish as" choice is fixed.
  const organizationLocked =
    isUpdate && existingBuild?.organization != null && !existingBuild.canDelete

  const riven = useRivenDialog({
    slots,
    normalSlotCount,
    rivenClass: rivenClassFor(category, item),
  })

  // Returns whether the pick landed, so the search keeps the query on a miss.
  const handleModSelect = (mod: Mod): boolean => {
    setPolarityView(false)
    if (alternateFor) {
      if (!canBeAlternate(mod, alternateFor)) {
        toast.error(
          isRivenMod(mod)
            ? "A Riven can't be an Alternate"
            : "That mod doesn't fit this slot",
        )
        return false
      }
      slots.setAlternate(alternateFor, mod)
      setAlternateFor(null)
      return true
    }
    const placed = isRivenMod(mod) ? riven.openForPlacement() : slots.place(mod)
    if (!placed) {
      toast.error(`No free slot for ${mod.name}. Remove a mod first.`, {
        id: "no-free-slot",
      })
    }
    return placed
  }

  const handlePoolDrop = (id: SlotId, mod: Mod) => {
    if (id === alternateFor) handleModSelect(mod)
    else if (isRivenMod(mod)) riven.openForPlacement(id)
    else slots.placeAt(id, mod)
  }

  const {
    arcaneConfig,
    totalEndoCost,
    formaCount,
    capacity,
    capacitySharedInputs,
  } = useBuildDerived({
    item: effectiveItem,
    category,
    layout,
    placed: slots.placed,
    formaPolarities: slots.formaPolarities,
    allArcanes,
    hasReactor: extras.hasReactor,
  })

  // In linked mode the planner considers every variant of the active form
  // together (they share forma).
  const autoForma = useAutoFormaPlanner({
    variantMode,
    variants,
    clampedActiveIndex,
    layout,
    slots,
    capacity,
    capacitySharedInputs,
    setVariants,
  })

  // Typing in the guide or the build's name re-renders this component. The
  // loadout and the mod search are memoized and big, so everything they get
  // from here keeps its identity until it changes.
  const on = useStableHandlers({
    selectMod: handleModSelect,
    cancelAlternate: () => setAlternateFor(null),
    addAlternate: startAlternatePick,
    editRiven: riven.openForEdit,
    autoForma: autoForma.handleAutoForma,
    reduceForma: autoForma.handleReduceForma,
    switchVariant: (local: number) =>
      variantActions.switchVariant(formVariants[local].globalIndex),
    addVariant: variantActions.addVariant,
    addFromBuilds: () => setMergeOpen(true),
    duplicateVariant: variantActions.duplicateActive,
    deleteVariant: variantActions.deleteActive,
    renameVariant: variantActions.renameActive,
    switchForm: variantActions.switchForm,
    changeVariantMode,
  })
  const loadout = useMemo(
    () => ({
      placed: slots.placed,
      formaPolarities: slots.formaPolarities,
      arcanes: arcanes.placed,
    }),
    [slots.placed, slots.formaPolarities, arcanes.placed],
  )
  const autoFormaCount = autoForma.reactiveAutoFormaPlan?.steps.length ?? 0
  const { noFixFound, reducing } = autoForma
  const sidebarProps = useMemo(
    () => ({
      extras,
      capacity,
      edit: {
        update: setExtras,
        autoForma: {
          count: autoFormaCount,
          noFix: noFixFound,
          reducing,
          onClick: on.autoForma,
          onReduce: formaCount > 0 ? on.reduceForma : undefined,
        },
      },
    }),
    [
      extras,
      capacity,
      setExtras,
      autoFormaCount,
      noFixFound,
      reducing,
      formaCount,
      on,
    ],
  )
  const topBar = useMemo(
    () => (
      <EditorVariantBar
        variants={formVariants.map((f) => f.v)}
        activeIndex={formActiveLocalIndex}
        onSwitch={on.switchVariant}
        onAdd={on.addVariant}
        onAddFromBuilds={on.addFromBuilds}
        onDuplicate={on.duplicateVariant}
        onDelete={on.deleteVariant}
        onRename={on.renameVariant}
        formNames={formNames}
        activeFormIndex={activeFormIndex}
        onSwitchForm={on.switchForm}
        variantMode={variantMode}
        onVariantModeChange={on.changeVariantMode}
      />
    ),
    [
      formVariants,
      formActiveLocalIndex,
      formNames,
      activeFormIndex,
      variantMode,
      on,
    ],
  )
  const loadoutEdit = useMemo(
    () => ({
      slots,
      arcanes,
      onEditRiven: on.editRiven,
      onAddAlternate: on.addAlternate,
    }),
    [slots, arcanes, on],
  )
  const plexus = useMemo(
    () =>
      category === "railjack"
        ? plexusPickerState(
            pickerSlot,
            slots.placed,
            normalSlotCount,
            auraSlotCount,
          )
        : undefined,
    [category, pickerSlot, slots.placed, normalSlotCount, auraSlotCount],
  )
  const alternateForName = alternateFor && slots.placed[alternateFor]!.mod.name
  const alternateMode = useMemo(
    () =>
      alternateForName
        ? { forModName: alternateForName, onCancel: on.cancelAlternate }
        : undefined,
    [alternateForName, on],
  )

  const save = useBuildSave({
    item,
    category,
    slug,
    existingBuild,
    isUpdate,
    beginSave,
    onCreated,
    buildName,
    guide,
    publish,
    openPublishDialog: () => setPublishOpen(true),
    layout,
    displayImageName,
    clampedActiveIndex,
    capture,
  })

  return (
    <RankHoverProvider value={rankHover}>
      <EditorHeader
        item={item}
        category={category}
        slug={slug}
        buildSlug={buildSlug}
        totalEndoCost={totalEndoCost}
        formaCount={formaCount}
        buildName={buildName}
        displayImageName={displayImageName}
        onBuildNameChange={setBuildName}
        onSave={save.handleSaveClick}
        saveStatus={save.saveStatus}
        isSignedIn={!!session?.user}
        history={{
          canUndo: history.canUndo,
          canRedo: history.canRedo,
          onUndo: history.undo,
          onRedo: history.redo,
        }}
        draft={
          hasDraft
            ? {
                label: isUpdate ? "Reset to saved" : "Discard draft",
                onReset: resetToSaved,
              }
            : undefined
        }
        settings={
          isUpdate
            ? {
                visibility: publish.visibility,
                onEdit: () => setPublishOpen(true),
              }
            : undefined
        }
        onShare={save.handleShare}
      />

      <DragController slots={slots} onPoolDrop={handlePoolDrop}>
        {/*
          `select-none` on the editor body prevents the browser's native
          text-selection / image-drag from hijacking pointer gestures that
          aren't on a draggable mod. The guide editor below opts back in
          via `select-text` so the markdown textarea behaves normally.
        */}
        <div className="flex flex-col gap-4 select-none">
          <KeyboardHintBanner />
          <BuildSurface
            item={effectiveItem}
            category={category}
            layout={layout}
            loadout={loadout}
            arcaneConfig={arcaneConfig}
            sidebarProps={sidebarProps}
            polarityView={polarityView}
            onPolarityViewChange={changePolarityView}
            topBarLayout="row"
            topBar={topBar}
            edit={loadoutEdit}
            footer={KEYBOARD_HINTS}
            conflicts={conflictMap}
            createdAt={existingBuild?.createdAt}
          />

          <div
            ref={searchPanelRef}
            className={cn(
              "bg-card scroll-mt-4 rounded-lg border p-4",
              alternateFor && "border-primary/60",
            )}
          >
            <SearchPanel
              item={item}
              category={category}
              usedModNames={slots.usedNames}
              conflictUniqueNames={conflictUniqueNames}
              onSelect={on.selectMod}
              helminth={extras.helminth}
              // Plexus pools are governed by the group tabs, not the generic
              // aura/exilus/stance predicates (no Plexus mod is an AURA).
              selectedSlotKind={
                category !== "railjack" && pickerSlot
                  ? slotKind(pickerSlot)
                  : undefined
              }
              selectedSlot={pickerSlot}
              plexus={plexus}
              alternateMode={alternateMode}
            />
          </div>

          <div className="bg-card rounded-lg border p-4 select-text">
            <GuideEditor
              {...guide.editorProps}
              buildSlug={isUpdate ? existingBuild?.slug : undefined}
              formNames={formNames}
            />
          </div>
        </div>
      </DragController>

      <PublishDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        settings={publish}
        owner={{
          name: session?.user?.name ?? "You",
          username: session?.user?.username ?? null,
          image: session?.user?.image ?? null,
        }}
        organizations={organizations}
        organizationsLoading={!!session?.user && orgsPending}
        settingsOnly={isUpdate}
        organizationLocked={organizationLocked}
        onConfirm={(settings) => {
          setPublish(settings)
          setPublishOpen(false)
          if (!isUpdate) void save.performSave(settings)
        }}
      />

      {riven.dialog}

      {mergeOpen && (
        <MergeBuildsDialog
          item={item}
          category={category}
          currentVariants={capture.captureVariants()}
          currentExtras={extras}
          sharesForma={variantMode === "linked"}
          allMods={allMods}
          allArcanes={allArcanes}
          onAdd={variantActions.addVariants}
          onClose={() => setMergeOpen(false)}
        />
      )}

      <VariantModeDialog
        target={pendingVariantMode}
        activeLabel={variants[clampedActiveIndex]?.label ?? "this variant"}
        twinFrame={formNames !== undefined}
        onCancel={() => setPendingVariantMode(null)}
        onConfirm={() => {
          if (pendingVariantMode) applyVariantMode(pendingVariantMode)
          setPendingVariantMode(null)
        }}
      />

      {autoForma.pendingPlans.length > 0 && (
        <AutoFormaDialog
          open={autoForma.dialogOpen}
          onOpenChange={autoForma.onDialogOpenChange}
          options={autoForma.pendingPlans}
          variants={variants.map((v, i) => ({
            label: v.label,
            placed: autoForma.formVariantSlots[i],
            formaPolarities: autoForma.variantForma[i],
          }))}
          activeIndex={clampedActiveIndex}
          innates={capacitySharedInputs.innates}
          layout={layout}
          onApply={autoForma.applyPlan}
        />
      )}
    </RankHoverProvider>
  )
}
