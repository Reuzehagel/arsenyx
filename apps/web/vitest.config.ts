import { mergeConfig } from "vitest/config"

import { sharedWorkerProjects } from "../../packages/shared/vitest.shared.mts"
import viteConfig from "./vite.config.ts"

export default mergeConfig(viteConfig, {
  test: sharedWorkerProjects(import.meta.dirname, ["src", "worker", "scripts"]),
})
