/**
 * Global Vitest setup (see vitest.config.js).
 *
 * - No test may reach the real network: `fetch` rejects unless a test installs
 *   its own stub (the live market layer is driven through `setMarketClient`).
 * - jsdom has no ResizeObserver; the PriceChart layout hook needs one.
 */
if (typeof globalThis.ResizeObserver === "undefined") {
  class NoopResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  Object.defineProperty(globalThis, "ResizeObserver", {
    configurable: true,
    writable: true,
    value: NoopResizeObserver,
  });
}

globalThis.fetch = (() =>
  Promise.reject(
    new Error("network disabled in tests"),
  )) as unknown as typeof fetch;
