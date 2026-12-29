// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { API_URL } from "@/lib/util/constants"

import { initialOf, UserAvatar } from "./user-avatar"

afterEach(cleanup)

describe("initialOf", () => {
  it.each([
    ["dana", "D"],
    ["  Sam Lee ", "S"],
    ["🦊 Fox Den", "F"],
    ["👩🏽‍💻 Priya", "P"],
    ["Ólafur", "Ó"],
    ["王秀英", "王"],
    ["نور", "ن"],
    ["🦊", "🦊"],
    ["", "?"],
  ])("%j → %j", (name, initial) => {
    expect(initialOf(name)).toBe(initial)
  })
})

describe("UserAvatar", () => {
  const proxied = (u: string) => `${API_URL}/img?u=${encodeURIComponent(u)}`
  const srcOf = (src: string | null | undefined) =>
    render(<UserAvatar src={src} fallback="Dana" />)
      .container.querySelector("img")
      ?.getAttribute("src")

  it.each([
    ["?v=4", "?v=4&s=160"],
    ["", "?s=160"],
    ["?s=460&v=4", "?s=160&v=4"],
    ["?s=460&s=80", "?s=160"],
  ])("asks GitHub for a small avatar: %j → %j", (query, sized) => {
    const url = "https://avatars.githubusercontent.com/u/1"
    expect(srcOf(url + query)).toBe(proxied(url + sized))
  })

  it.each([
    "https://avatars.githubusercontent.com.evil.com/u/1?v=4",
    "https://evil.com/avatars.githubusercontent.com?v=4",
    "https://a.com/logo.png?s=460",
    "https://",
  ])("proxies %j unchanged", (url) => {
    expect(srcOf(url)).toBe(proxied(url))
  })

  it("still proxies a protocol-relative URL", () => {
    expect(srcOf("//avatars.githubusercontent.com/u/1")).toBe(
      proxied("https://avatars.githubusercontent.com/u/1"),
    )
  })

  it.each(["/img/x.png", "x.png", "data:image/png;base64,AA"])(
    "leaves %j alone",
    (url) => {
      expect(srcOf(url)).toBe(url)
    },
  )

  it.each([null, undefined, ""])("shows the initial for %j", (src) => {
    const { container } = render(<UserAvatar src={src} fallback="Dana" />)
    expect(container.textContent).toBe("D")
  })

  it("falls back to the initial on error, and retries for a new URL", () => {
    const avatar = (id: number) => (
      <UserAvatar
        src={`https://avatars.githubusercontent.com/u/${id}?v=4`}
        fallback="Dana"
      />
    )
    const { container, rerender } = render(avatar(1))
    fireEvent.error(container.querySelector("img")!)
    expect(container.querySelector("img")).toBeNull()
    expect(container.textContent).toBe("D")

    rerender(avatar(2))
    expect(container.querySelector("img")).not.toBeNull()
  })
})
