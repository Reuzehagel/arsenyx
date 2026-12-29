// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest"

import { afterLoad } from "./after-load"

afterEach(() => vi.restoreAllMocks())

it("waits for the page to load, and can be cancelled before that", async () => {
  const readyState = vi
    .spyOn(document, "readyState", "get")
    .mockReturnValue("interactive")
  const task = vi.fn<() => void>()
  const cancelled = vi.fn<() => void>()
  afterLoad(task)
  afterLoad(cancelled)()
  await new Promise((r) => setTimeout(r, 300))
  expect(task).not.toHaveBeenCalled()

  readyState.mockReturnValue("complete")
  window.dispatchEvent(new Event("load"))
  await vi.waitFor(() => expect(task).toHaveBeenCalledOnce())
  expect(cancelled).not.toHaveBeenCalled()
})
