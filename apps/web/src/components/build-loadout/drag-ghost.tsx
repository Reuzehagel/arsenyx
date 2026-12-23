import type { ReactNode, RefObject } from "react"
import { createPortal } from "react-dom"

import { cn } from "@/lib/util/utils"

/** The floating copy that follows the pointer. `useDragGesture` moves it
 *  through `ghostRef`; it waits off-screen until the first frame. */
export function DragGhost({
  ghostRef,
  className,
  children,
}: {
  ghostRef: RefObject<HTMLDivElement | null>
  className?: string
  children: ReactNode
}) {
  return createPortal(
    <div
      ref={ghostRef}
      className={cn("pointer-events-none fixed top-0 left-0 z-50", className)}
      style={{
        transform: "translate3d(-9999px, -9999px, 0)",
        boxShadow: "0 8px 18px rgba(0,0,0,0.55)",
        willChange: "transform",
      }}
    >
      {children}
    </div>,
    document.body,
  )
}
