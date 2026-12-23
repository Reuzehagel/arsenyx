// @vitest-environment happy-dom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { Pagination } from "./pagination"

afterEach(cleanup)

it("links each page on the current route, keeping the other search params", async () => {
  const root = createRootRoute()
  const list = createRoute({
    getParentRoute: () => root,
    path: "/list",
    component: () => <Pagination page={3} total={70} limit={10} />,
  })
  const router = createRouter({
    routeTree: root.addChildren([list]),
    history: createMemoryHistory({ initialEntries: ["/list?q=ash&page=3"] }),
  })
  render(<RouterProvider router={router as never} />)

  const href = (el: Element) => el.getAttribute("href")
  expect(href(await screen.findByText("1"))).toBe("/list?q=ash")
  expect(href(screen.getByText("5"))).toBe("/list?q=ash&page=5")
  expect(href(screen.getByLabelText("Go to next page"))).toBe(
    "/list?q=ash&page=4",
  )
  const current = document.querySelectorAll('[aria-current="page"]')
  expect([...current].map((el) => el.textContent)).toEqual(["3"])
})
