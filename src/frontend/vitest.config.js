import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.js";

/**
 * Test-runner configuration: reuses the app's Vite config (aliases, plugins)
 * and adds a setup file that keeps every test offline and fills the jsdom gaps
 * (ResizeObserver) that production components rely on in real browsers.
 */
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      setupFiles: ["./src/__tests__/setup.ts"],
    },
  }),
);
