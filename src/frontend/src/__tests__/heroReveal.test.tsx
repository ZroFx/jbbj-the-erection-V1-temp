import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { HeroBranding } from "../components/ascension/HeroBranding";
import { ReadingHud } from "../components/ascension/ReadingHud";
import { timelineReveal } from "../components/ascension/TimelineLayer";
import { MAJOR_TICKS } from "../lib/ascension/config";
import { formatMcFull } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { resetMarketStore } from "../lib/market/marketStore";
import AscensionPage from "../pages/Ascension";
import {
  installFakeClient,
  makeFakeClient,
  tokenJson,
} from "./marketTestUtils";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetInfra();
});
afterEach(() => {
  cleanup();
  resetMarketStore();
});

function setProgress(p: number): void {
  act(() => {
    useAscensionStore.setState({ target: p, progress: p });
  });
}

async function renderAscension(): Promise<void> {
  renderWithRouter(AscensionPage);
  await screen.findByTestId("layer-foreground");
}

/** Product of every inline opacity from `el` up to (excluding) `stop`. */
function effectiveOpacity(el: HTMLElement, stop: HTMLElement): number {
  let opacity = 1;
  let cur: HTMLElement | null = el;
  while (cur && cur !== stop) {
    if (cur.style.opacity !== "") opacity *= Number(cur.style.opacity);
    cur = cur.parentElement;
  }
  return opacity;
}

describe("timelineReveal", () => {
  it("is clamp01(progress / 0.05)", () => {
    expect(timelineReveal(0)).toBe(0);
    expect(timelineReveal(0.025)).toBeCloseTo(0.5, 10);
    expect(timelineReveal(0.05)).toBe(1);
    expect(timelineReveal(0.5)).toBe(1);
    expect(timelineReveal(-0.2)).toBe(0);
  });
});

describe("HeroBranding fade", () => {
  it("shows the exact branding at progress 0 with the cue fully visible", () => {
    const { container } = render(<HeroBranding progress={0} />);
    const root = container.firstElementChild as HTMLElement;
    expect(Number(root.style.opacity)).toBe(1);
    expect(screen.getByTestId("hero-title")).toHaveAccessibleName(
      "JBBJ: THE ERECTION",
    );
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    // The tagline subtitle was intentionally removed from the hero.
    expect(screen.queryByTestId("hero-subtitle")).toBeNull();
    expect(Number(screen.getByTestId("ascend-cue").style.opacity)).toBe(1);
  });

  it("fades the hero out over the first 5% of progress and the cue by 1.5%", () => {
    const { container, rerender } = render(<HeroBranding progress={0.025} />);
    const root = container.firstElementChild as HTMLElement;
    expect(Number(root.style.opacity)).toBeCloseTo(0.5, 6);
    // The cue is already gone halfway through the hero fade.
    expect(Number(screen.getByTestId("ascend-cue").style.opacity)).toBe(0);

    rerender(<HeroBranding progress={0.0075} />);
    const cue = Number(screen.getByTestId("ascend-cue").style.opacity);
    expect(cue).toBeGreaterThan(0);
    expect(cue).toBeLessThan(1);

    rerender(<HeroBranding progress={0.015} />);
    expect(Number(screen.getByTestId("ascend-cue").style.opacity)).toBe(0);
    expect(Number(root.style.opacity)).toBeGreaterThan(0);

    rerender(<HeroBranding progress={0.05} />);
    expect(Number(root.style.opacity)).toBe(0);
  });
});

describe("timeline reveal on the Ascension page", () => {
  it("hides the timeline at progress 0 but keeps it mounted", async () => {
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.05"),
        ledger: { totalSupply: 800_000_000_000_000n, decimals: 8 },
      }),
    );
    await renderAscension();
    const layer = screen.getByTestId("layer-timeline");
    expect(layer.style.opacity).toBe("0");
    expect(layer.style.visibility).toBe("hidden");
    expect(layer).not.toBeVisible();

    // DOM remains mounted: ticks, the current-MC marker and the track exist.
    expect(screen.getByTestId("timeline-track")).toBeInTheDocument();
    for (const mc of MAJOR_TICKS) {
      expect(screen.getByTestId(`tick-${mc}`)).toBeInTheDocument();
    }
    expect(await screen.findByTestId("jbbj-here-marker")).toBeInTheDocument();
    expect(screen.getByTestId("tick-0")).not.toBeVisible();
  });

  it("fades the timeline in and is fully visible by 5% progress", async () => {
    await renderAscension();
    const layer = screen.getByTestId("layer-timeline");

    setProgress(0.025);
    expect(Number(layer.style.opacity)).toBeCloseTo(0.5, 6);
    expect(layer.style.visibility).toBe("visible");

    setProgress(0.05);
    expect(layer.style.opacity).toBe("1");
    expect(layer).toBeVisible();
    expect(screen.getByTestId("tick-0")).toBeVisible();
    expect(screen.getByTestId("tick-10000000")).toBeVisible();

    setProgress(0.4);
    expect(layer.style.opacity).toBe("1");
  });

  it("hands over from hero to timeline: hero visible at 0 and gone by 5%, timeline the reverse", async () => {
    await renderAscension();
    const fg = screen.getByTestId("layer-foreground");
    const title = screen.getByTestId("hero-title");
    const timeline = screen.getByTestId("layer-timeline");

    expect(effectiveOpacity(title, fg)).toBe(1);
    expect(timeline).not.toBeVisible();

    setProgress(0.05);
    expect(effectiveOpacity(title, fg)).toBe(0);
    expect(timeline).toBeVisible();

    // Returning to the top restores the hero and hides the timeline again.
    setProgress(0);
    expect(effectiveOpacity(title, fg)).toBe(1);
    expect(timeline).not.toBeVisible();
    expect(screen.getByTestId("tick-0")).toBeInTheDocument();
  });
});

describe("ReadingHud", () => {
  it("keeps the current-mc reading unchanged and always visible", () => {
    const { rerender } = render(<ReadingHud mc={0} progress={0} />);
    const output = screen.getByTestId("current-mc");
    expect(output).toHaveTextContent(formatMcFull(0));
    expect(output).toBeVisible();
    expect(
      screen.getByRole("status", { name: "Current market cap reading" }),
    ).toBe(output);

    rerender(<ReadingHud mc={420_000} progress={0.5} />);
    expect(screen.getByTestId("current-mc")).toHaveTextContent(
      formatMcFull(420_000),
    );
    expect(screen.getByTestId("current-mc")).toBeVisible();
  });

  it("is labelled 'ERECTION LEVEL' (not Timeline level or the old Altitude text) and keeps its status role", () => {
    render(<ReadingHud mc={0} progress={0} />);
    expect(screen.getByText("ERECTION LEVEL")).toBeInTheDocument();
    expect(screen.queryByText("Timeline level")).toBeNull();
    expect(screen.queryByText(/Altitude/)).toBeNull();
    expect(
      screen.getByRole("status", { name: "Current market cap reading" }),
    ).toBe(screen.getByTestId("current-mc"));
  });

  it("hides the reticle at progress 0 and shows it once the ascent begins", () => {
    const { container, rerender } = render(<ReadingHud mc={0} progress={0} />);
    const reticle = container.querySelector<HTMLElement>(
      '[aria-hidden="true"]',
    );
    expect(reticle).not.toBeNull();
    expect(reticle?.style.visibility).toBe("hidden");
    expect(reticle?.style.opacity).toBe("0");

    rerender(<ReadingHud mc={1000} progress={0.05} />);
    expect(reticle?.style.visibility).toBe("visible");
    expect(reticle?.style.opacity).toBe("1");
  });

  it("shows the reading on the page at progress 0 while the timeline is hidden", async () => {
    await renderAscension();
    expect(screen.getByTestId("current-mc")).toHaveTextContent(formatMcFull(0));
    expect(screen.getByTestId("current-mc")).toBeVisible();
  });
});
