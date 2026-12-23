import { Link } from "@tanstack/react-router"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  Pagination as PaginationRoot,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
} from "@/components/ui/pagination"

// Compact page range with ellipses around the current window. For pages ≤ 7
// returns [1..pages]; otherwise keeps first, last, current±1 and fills gaps
// with "…" markers. Stable, order-preserving.
function pageRange(current: number, pages: number): Array<number | "ellipsis"> {
  if (pages <= 7) {
    return Array.from({ length: pages }, (_, i) => i + 1)
  }
  const out: Array<number | "ellipsis"> = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(pages - 1, current + 1)
  if (start > 2) out.push("ellipsis")
  for (let i = start; i <= end; i++) out.push(i)
  if (end < pages - 1) out.push("ellipsis")
  out.push(pages)
  return out
}

/** Page links for a list whose route keeps the page in `?page`, absent on
 *  page 1. */
export function Pagination({
  page,
  total,
  limit,
  replace,
}: {
  page: number
  total: number
  limit: number
  /** Replace the history entry instead of adding one. */
  replace?: boolean
}) {
  const pages = Math.max(1, Math.ceil(total / limit))
  if (pages <= 1) return null

  const link = (p: number) => (
    <Link
      to="."
      search={(s) => ({ ...s, page: p > 1 ? p : undefined })}
      replace={replace}
      activeOptions={{ exact: true }}
      // Hovering along the page numbers would spend the anonymous API budget.
      preload={false}
    />
  )
  const step = (p: number, label: string, children: ReactNode) => {
    const disabled = p < 1 || p > pages
    return (
      <Button
        variant="ghost"
        nativeButton={false}
        aria-label={label}
        aria-disabled={disabled}
        className={disabled ? "pointer-events-none opacity-50" : ""}
        render={disabled ? <a /> : link(p)}
      >
        {children}
      </Button>
    )
  }

  return (
    <PaginationRoot>
      <PaginationContent>
        <PaginationItem>
          {step(
            page - 1,
            "Go to previous page",
            <>
              <ChevronLeftIcon data-icon="inline-start" />
              <span className="hidden sm:block">Previous</span>
            </>,
          )}
        </PaginationItem>
        {pageRange(page, pages).map((it, i) =>
          it === "ellipsis" ? (
            <PaginationItem key={`e${i}`}>
              <PaginationEllipsis />
            </PaginationItem>
          ) : (
            <PaginationItem key={it}>
              <Button
                variant={it === page ? "outline" : "ghost"}
                size="icon"
                nativeButton={false}
                aria-current={it === page ? "page" : undefined}
                render={link(it)}
              >
                {it}
              </Button>
            </PaginationItem>
          ),
        )}
        <PaginationItem>
          {step(
            page + 1,
            "Go to next page",
            <>
              <span className="hidden sm:block">Next</span>
              <ChevronRightIcon data-icon="inline-end" />
            </>,
          )}
        </PaginationItem>
      </PaginationContent>
    </PaginationRoot>
  )
}
