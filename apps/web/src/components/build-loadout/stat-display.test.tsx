// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { StatLine } from "./stat-display"

afterEach(cleanup)

it("shows flat additions after the multiplier, as they are counted", async () => {
  render(
    <StatLine
      label="Shield"
      digits={0}
      value={{
        base: 555,
        modified: 372,
        contributions: [
          { name: "Redirection", amount: 100, operation: "percent_add" },
          { name: "Azure Shard", amount: 150, operation: "flat_add" },
          { name: "Catalyzing Shields", amount: 0.2, operation: "multiply" },
        ],
      }}
    />,
  )
  fireEvent.click(screen.getByText("Shield"))
  await screen.findByText("Azure Shard")
  expect(document.body.textContent).toContain("555 × (1 + 1) × 0.2 + 150")
})
