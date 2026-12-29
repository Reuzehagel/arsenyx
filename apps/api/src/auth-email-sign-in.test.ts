import { afterEach, beforeEach, expect, it, vi } from "vitest"

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv("NODE_ENV", "development")
})
afterEach(() => vi.unstubAllEnvs())

const emailSignIn = async () =>
  (await import("./auth")).auth.options.emailAndPassword.enabled

it("allows email sign-in on a local dev server", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:8787")
  expect(await emailSignIn()).toBe(true)
})

// A bundle built beside a local .env has NODE_ENV "development" compiled in.
it("refuses email sign-in on an https origin, whatever NODE_ENV says", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://api.arsenyx.com")
  expect(await emailSignIn()).toBe(false)
})
