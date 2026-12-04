import type { ReactNode } from "react"

import { Footer } from "@/components/footer"
import { Header } from "@/components/header"
import { FixtureToggle } from "@/dev/fixtures"

/** Site header + footer around a page. Rendered once by the `_app` layout
 *  route so the header survives navigation; the root not-found/error pages,
 *  which render outside that layout, wrap themselves in it. */
export function AppChrome({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <Header />
      {/* min-h-svh parks the footer below the fold while a route's loader is
          pending on first load, so the page arriving doesn't shove it down (CLS). */}
      <main className="flex min-h-svh flex-1 flex-col">{children}</main>
      <Footer />
      <FixtureToggle />
    </div>
  )
}
