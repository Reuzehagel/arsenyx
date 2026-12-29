import { describe, expect, it } from "vitest"

import { webOrigins } from "../env"
import {
  issueBody,
  neutralizeMentions,
  parseContext,
  parseReportInput,
} from "./reports"

const valid = {
  kind: "bug",
  title: "Mod search drops results",
  description: "Searching for Serration shows nothing.",
}

const errorCode = (fn: () => unknown) => {
  try {
    fn()
  } catch (err) {
    return (err as { res?: Response }).res?.status
  }
  return "no error"
}

describe("parseReportInput", () => {
  it("accepts a valid report and collapses title whitespace", () => {
    expect(
      parseReportInput({ ...valid, title: "  Mod   search\ndrops results " }),
    ).toEqual({ ...valid, pageUrl: null, context: {} })
  })

  it("rejects an unknown kind, short title or short description", () => {
    expect(errorCode(() => parseReportInput({ ...valid, kind: "spam" }))).toBe(
      400,
    )
    expect(errorCode(() => parseReportInput({ ...valid, title: "hi" }))).toBe(
      400,
    )
    expect(
      errorCode(() => parseReportInput({ ...valid, description: "x" })),
    ).toBe(400)
  })

  it("accepts only page links on the site itself", () => {
    const own = `${webOrigins[0]}/builds/abc`
    expect(parseReportInput({ ...valid, pageUrl: own }).pageUrl).toBe(own)
    expect(
      errorCode(() =>
        parseReportInput({ ...valid, pageUrl: "https://evil.example/x" }),
      ),
    ).toBe(400)
    expect(
      errorCode(() => parseReportInput({ ...valid, pageUrl: "javascript:1" })),
    ).toBe(400)
  })

  it("normalises the page link, so nothing can follow it on its line", () => {
    const { pageUrl } = parseReportInput({
      ...valid,
      pageUrl: `${webOrigins[0]}/browse\n\n# Heading @someone <b>`,
    })
    expect(pageUrl).toBe(
      `${webOrigins[0]}/browse#%20Heading%20@someone%20%3Cb%3E`,
    )
  })

  it("measures the normalised page link against the limit", () => {
    const pageUrl = `${webOrigins[0]}/${"é".repeat(200)}`
    expect(errorCode(() => parseReportInput({ ...valid, pageUrl }))).toBe(400)
  })
})

describe("neutralizeMentions", () => {
  // GitHub links mentions in the rendered text, so what surrounds the @ in the
  // Markdown can't be trusted to disarm it.
  it.each([
    ["ping @someone and @org/team", "ping @\u200bsomeone and @\u200borg/team"],
    ["@lead", "@\u200blead"],
    ["`@x`", "`@\u200bx`"],
    ["`@x never closed", "`@\u200bx never closed"],
    ["_@x_ and __@x__", "_@\u200bx_ and __@\u200bx__"],
    ["&#64;x &#x40;x &commat;x", "@\u200bx @\u200bx @\u200bx"],
    ["@&#111;ctocat &#64;&#x6f;x", "@\u200b&#111;ctocat @\u200b&#x6f;x"],
  ])("breaks the mentions in %j", (text, out) => {
    expect(neutralizeMentions(text)).toBe(out)
  })

  it("leaves email addresses alone", () => {
    const text = "me@example.com, first_last+tag@example.com"
    expect(neutralizeMentions(text)).toBe(text)
  })
})

describe("issueBody", () => {
  it("credits the reporter's GitHub login and links the page", () => {
    const body = issueBody(
      { ...parseReportInput(valid), pageUrl: `${webOrigins[0]}/browse` },
      { githubLogin: "Reporter", username: "reporter" },
    )
    expect(body).toContain("Reported from the website by @Reporter")
    expect(body).toContain(`${webOrigins[0]}/profile/reporter`)
    expect(body).toContain(`Page: <${webOrigins[0]}/browse>`)
  })

  it("falls back to no mention when the login is unknown", () => {
    const body = issueBody(parseReportInput(valid), {
      githubLogin: null,
      username: null,
    })
    expect(body).toContain("Reported from the website by a user.")
  })
})

describe("parseContext", () => {
  it("keeps well-formed fields and drops the rest", () => {
    expect(
      parseContext({
        userAgent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0",
        viewport: "1280x900",
        dataVersion: "2026-11-15",
        appBuild: "index-Dk3a9_Q",
        extra: "ignored",
      }),
    ).toEqual({
      userAgent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0",
      viewport: "1280x900",
      dataVersion: "2026-11-15",
      appBuild: "index-Dk3a9_Q",
    })
    expect(
      parseContext({
        userAgent: "evil | `x`",
        viewport: "huge",
        dataVersion: "a\nb",
        appBuild: 5,
      }),
    ).toEqual({})
    expect(parseContext("nope")).toEqual({})
  })

  it("renders the context as a collapsed table", () => {
    const body = issueBody(
      parseReportInput({ ...valid, context: { viewport: "390x844" } }),
      { githubLogin: null, username: null },
    )
    expect(body).toContain("<details><summary>Context</summary>")
    expect(body).toContain("| Viewport | `390x844` |")
    expect(body).not.toContain("Browser")
  })
})
