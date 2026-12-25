import { defineConfig } from "vitest/config"

import { sharedWorkerProjects } from "./vitest.shared.mts"

export default defineConfig({
  test: sharedWorkerProjects(import.meta.dirname, ["src"]),
})
