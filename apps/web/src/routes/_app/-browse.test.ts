import { expect, it } from "vitest"

import { Route } from "./browse"

const validate = Route.options.validateSearch as (s: object) => {
  mastery?: number
}

it.each([
  [0, 0],
  [8, 8],
  ["29", 29],
  [30, undefined],
  [-1, undefined],
  ["x", undefined],
  [undefined, undefined],
])("?mastery=%j → %j", (mastery, expected) => {
  expect(validate({ mastery }).mastery).toBe(expected)
})
