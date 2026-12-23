// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest"

import {
  buildBookmarklet,
  isBookmarkletPayload,
  parsePastedOverframe,
} from "./paste"

describe("isBookmarkletPayload", () => {
  it("accepts only the bookmarklet's tagged payload", () => {
    expect(
      isBookmarkletPayload('{"source":"arsenyx-overframe","nextData":{}}'),
    ).toBe(true)
    expect(isBookmarkletPayload("https://overframe.gg/build/1/")).toBe(false)
    expect(isBookmarkletPayload('{"props":1}')).toBe(false)
    expect(isBookmarkletPayload("null")).toBe(false)
  })
})

describe("parsePastedOverframe", () => {
  it("unwraps the bookmarklet payload", () => {
    const text = JSON.stringify({
      source: "arsenyx-overframe",
      url: "https://overframe.gg/build/1",
      nextData: { props: 1 },
    })
    expect(parsePastedOverframe(text)).toEqual({
      nextData: { props: 1 },
      url: "https://overframe.gg/build/1",
    })
  })

  it("accepts a bare __NEXT_DATA__ blob", () => {
    expect(parsePastedOverframe(' {"props":1} ')).toEqual({
      nextData: { props: 1 },
    })
  })

  it("rejects non-objects", () => {
    expect(() => parsePastedOverframe("42")).toThrow()
    expect(() => parsePastedOverframe("null")).toThrow()
  })

  it("reads back what the bookmarklet writes", () => {
    const next = document.createElement("script")
    next.id = "__NEXT_DATA__"
    next.type = "application/json"
    next.textContent = '{"props":1}'
    document.body.append(next)
    let copied = ""
    document.execCommand = () => {
      copied = document.querySelector("textarea")!.value
      return true
    }
    vi.spyOn(window, "open").mockReturnValue(window)
    const code = buildBookmarklet("https://x.test").slice("javascript:".length)
    // oxlint-disable-next-line typescript/no-implied-eval
    new Function(code)()
    expect(parsePastedOverframe(copied)).toEqual({
      nextData: { props: 1 },
      url: location.href,
    })
  })
})
