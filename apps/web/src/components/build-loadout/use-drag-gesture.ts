import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react"

// Pointer-drag gesture engine: activation, ghost positioning, target lookup,
// cancel. Callers supply how to find a target at (x, y), the class a dragged
// source gets, and what a drop does.

/** px the pointer must travel before a press becomes a drag, so a plain click
 *  still reaches the source's onClick. */
const ACTIVATION_DISTANCE = 4

interface PendingDrag<TSource> {
  source: TSource
  sourceEl: HTMLElement
  startX: number
  startY: number
  pointerId: number
}

interface PointerCapture {
  el: HTMLElement
  pointerId: number
}

interface UseDragGestureOptions<TSource, TTarget> {
  /** Resolve the drop target under the cursor, or null if none. */
  findTargetAt: (x: number, y: number) => TTarget | null
  /** Commit a completed drop. Called on pointerup with a non-null target. */
  onCommit: (source: TSource, target: TTarget) => void
  /** Class toggled on the source element while a drag is active. */
  sourceClass: string
}

interface UseDragGesture<TSource, TTarget> {
  /** Begin a candidate drag from a pointerdown. No-op for non-primary /
   * touch pointers; activation is deferred to the first qualifying move. */
  startDrag: (source: TSource, e: ReactPointerEvent) => void
  /** The active drag source, or null when no drag is in progress. */
  activeSource: TSource | null
  /** The current drop target under the cursor, or null. */
  target: TTarget | null
  /** Attach to the floating ghost element; positioned via direct DOM
   * `transform` mutation so React doesn't re-render on every tick. */
  ghostRef: RefObject<HTMLDivElement | null>
}

export function useDragGesture<TSource, TTarget>(
  options: UseDragGestureOptions<TSource, TTarget>,
): UseDragGesture<TSource, TTarget> {
  const { findTargetAt, onCommit, sourceClass } = options

  const [activeSource, setActiveSource] = useState<TSource | null>(null)
  const [target, setTarget] = useState<TTarget | null>(null)

  const activeRef = useRef<TSource | null>(null)
  const targetRef = useRef<TTarget | null>(null)

  // Latest-callback refs so the window listeners (bound once on mount) always
  // see current props without re-binding.
  const findTargetAtRef = useRef(findTargetAt)
  const onCommitRef = useRef(onCommit)
  const sourceClassRef = useRef(sourceClass)

  // Sync refs after every render. The refs feed pointer-event listeners
  // attached on drag activation; those listeners always fire after this
  // effect has committed, so they see fresh values without re-binding.
  useEffect(() => {
    activeRef.current = activeSource
    targetRef.current = target
    findTargetAtRef.current = findTargetAt
    onCommitRef.current = onCommit
    sourceClassRef.current = sourceClass
  })

  const pendingRef = useRef<PendingDrag<TSource> | null>(null)
  const sourceElRef = useRef<HTMLElement | null>(null)
  const ghostRef = useRef<HTMLDivElement | null>(null)
  /** False until the ghost has first been moved under the pointer. */
  const ghostPlacedRef = useRef(false)
  const captureRef = useRef<PointerCapture | null>(null)
  // Click-swallow listener armed at drag activation so the trailing `click`
  // from the same pointer sequence doesn't fire the source's onClick (which
  // would otherwise also place / open the picker).
  const clickSwallowRef = useRef<((e: MouseEvent) => void) | null>(null)

  const armClickSwallow = useCallback(() => {
    if (clickSwallowRef.current) return
    const fn = (e: MouseEvent) => {
      e.stopPropagation()
      e.preventDefault()
      document.removeEventListener("click", fn, true)
      clickSwallowRef.current = null
    }
    clickSwallowRef.current = fn
    document.addEventListener("click", fn, true)
  }, [])

  const disarmClickSwallow = useCallback(() => {
    if (!clickSwallowRef.current) return
    document.removeEventListener("click", clickSwallowRef.current, true)
    clickSwallowRef.current = null
  }, [])

  const cleanup = useCallback(() => {
    pendingRef.current = null
    // Disarm any still-armed click-swallow after the trailing click has had a
    // chance to fire. Without this the listener leaks if no click follows
    // pointerup (e.g., release over a pointer-events:none element).
    if (clickSwallowRef.current) {
      const fn = clickSwallowRef.current
      setTimeout(() => {
        if (clickSwallowRef.current === fn) {
          document.removeEventListener("click", fn, true)
          clickSwallowRef.current = null
        }
      }, 0)
    }
    if (sourceElRef.current) {
      sourceElRef.current.classList.remove(sourceClassRef.current)
      sourceElRef.current = null
    }
    if (captureRef.current) {
      const { el, pointerId } = captureRef.current
      try {
        if (el.hasPointerCapture(pointerId)) {
          el.releasePointerCapture(pointerId)
        }
      } catch {
        // No-op: capture may have been released by the browser already.
      }
      captureRef.current = null
    }
    ghostPlacedRef.current = false
    activeRef.current = null
    targetRef.current = null
    setActiveSource(null)
    setTarget(null)
  }, [])

  useEffect(() => {
    let rafId = 0
    let lastX = 0
    let lastY = 0
    let pendingMove = false

    const positionGhost = (x: number, y: number) => {
      const g = ghostRef.current
      if (!g) return
      ghostPlacedRef.current = true
      // translate3d hints to the compositor; rotate adds the "lifted" tilt so
      // the ghost reads distinctly from anything underneath.
      g.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) rotate(-2deg)`
    }

    const flushMove = () => {
      rafId = 0
      pendingMove = false
      if (!activeRef.current) return
      positionGhost(lastX, lastY)
      const next = findTargetAtRef.current(lastX, lastY)
      if (next !== targetRef.current) {
        targetRef.current = next
        setTarget(next)
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const pending = pendingRef.current
      if (pending && !activeRef.current) {
        if (pending.pointerId !== e.pointerId) return
        const dx = e.clientX - pending.startX
        const dy = e.clientY - pending.startY
        if (dx * dx + dy * dy < ACTIVATION_DISTANCE * ACTIVATION_DISTANCE) {
          return
        }
        sourceElRef.current = pending.sourceEl
        pending.sourceEl.classList.add(sourceClassRef.current)
        activeRef.current = pending.source
        lastX = e.clientX
        lastY = e.clientY
        const t = findTargetAtRef.current(lastX, lastY)
        targetRef.current = t
        // Take pointer capture only once the drag actually activates.
        // Capturing on pointerdown redirects the synthesized click to the
        // wrapper element, bypassing the inner onClick.
        try {
          pending.sourceEl.setPointerCapture(pending.pointerId)
          captureRef.current = {
            el: pending.sourceEl,
            pointerId: pending.pointerId,
          }
        } catch {
          // Capture is best-effort; window listeners still receive events.
        }
        setActiveSource(pending.source)
        setTarget(t)
        armClickSwallow()
        requestAnimationFrame(() => positionGhost(lastX, lastY))
        return
      }
      if (!activeRef.current) return
      // rAF-coalesce: pointermove can fire 500+/sec on high-Hz devices, but we
      // only need to update ghost position and target once per frame.
      lastX = e.clientX
      lastY = e.clientY
      if (pendingMove) return
      pendingMove = true
      rafId = requestAnimationFrame(flushMove)
    }

    // A cancelled drag flies a copy of the ghost back to where the card came
    // from, so the card is seen returning rather than vanishing. A detached
    // clone, so cleanup and React state stay exactly as before.
    const flyBack = () => {
      const g = ghostRef.current
      const src = sourceElRef.current
      // Not yet moved under the cursor (released within the activation
      // frame): the ghost is still parked off-screen, nothing to fly back.
      if (!g || !src || !ghostPlacedRef.current) return
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return
      const r = src.getBoundingClientRect()
      const clone = g.cloneNode(true) as HTMLDivElement
      document.body.append(clone)
      // `finished` rejects if the animation is cancelled; remove the clone either way.
      const remove = () => clone.remove()
      void clone
        .animate(
          [
            { transform: g.style.transform, opacity: 1 },
            {
              transform: `translate3d(${r.left + r.width / 2}px, ${r.top + r.height / 2}px, 0) translate(-50%, -50%)`,
              opacity: 0,
            },
          ],
          { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
        )
        .finished.then(remove, remove)
    }

    const onPointerUp = () => {
      const a = activeRef.current
      if (a != null) {
        const t = targetRef.current
        if (t != null) onCommitRef.current(a, t)
        else flyBack()
      }
      cleanup()
    }

    // Also the path for a touch drag the browser takes over to scroll.
    const onPointerCancel = () => {
      if (activeRef.current != null) flyBack()
      disarmClickSwallow()
      cleanup()
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && activeRef.current) {
        // Escape cancels the drag and nothing else: without this the
        // editor's window-level Escape also deselects the slot.
        e.stopImmediatePropagation()
        disarmClickSwallow()
        flyBack()
        cleanup()
      }
    }

    // Wheel-scrolling mid-drag moves the page under a still pointer, so the
    // target has to be re-read or the drop lands where the cursor used to be.
    const onScroll = () => {
      if (!activeRef.current || pendingMove) return
      pendingMove = true
      rafId = requestAnimationFrame(flushMove)
    }

    window.addEventListener("pointermove", onPointerMove, { passive: true })
    window.addEventListener("pointerup", onPointerUp)
    window.addEventListener("pointercancel", onPointerCancel)
    // Capture phase so the cancel runs before (and can stop) the editor's
    // own window keydown listeners.
    window.addEventListener("keydown", onKeyDown, { capture: true })
    window.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    })
    // Alt-tabbing mid-drag may never send pointercancel; treat it as one.
    window.addEventListener("blur", onPointerCancel)
    return () => {
      window.removeEventListener("pointermove", onPointerMove)
      window.removeEventListener("pointerup", onPointerUp)
      window.removeEventListener("pointercancel", onPointerCancel)
      window.removeEventListener("keydown", onKeyDown, { capture: true })
      window.removeEventListener("scroll", onScroll, { capture: true })
      window.removeEventListener("blur", onPointerCancel)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [cleanup, armClickSwallow, disarmClickSwallow])

  const startDrag = useCallback((source: TSource, e: ReactPointerEvent) => {
    if (e.button !== 0) return
    // Defer touch — touch-scroll inside the editor needs the gesture for
    // itself. Click-to-place / arrow-key nav still cover touch users.
    if (e.pointerType === "touch") return
    // Don't preventDefault here — doing so on pointerdown suppresses the
    // synthesized click event (per the Pointer Events spec), which breaks
    // click-to-place when the gesture stays under the activation distance.
    pendingRef.current = {
      source,
      sourceEl: e.currentTarget as HTMLElement,
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
    }
    // Pointer capture is deferred to drag activation (see onPointerMove).
    // Window-level pointermove/pointerup listeners cover the pre-activation
    // window without redirecting the click target.
  }, [])

  return { startDrag, activeSource, target, ghostRef }
}
