import "@testing-library/jest-dom/vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { AutoscrollIndicator } from "../components/ascension/AutoscrollIndicator";
import { DebugOverlay } from "../components/ascension/DebugOverlay";
import { TimelineLayer } from "../components/ascension/TimelineLayer";
import {
  ATTRACT_RADIUS_PX,
  spermAttractDebug,
  spermPointer,
} from "../components/ascension/sperm/spermPointer";
import { milestoneEntries } from "../lib/ascension/challenges";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import { deriveAscension } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import {
  QueryWrapper,
  installDomShims,
  makeQueryClient,
  resetInfra,
} from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Cover for the new observable pieces around scroll feel: the store fields the
 * controller/field publish, the autoscroll marker, the timeline blur boost and
 * streak, the exported cursor-attraction debug state and the TEMPORARY
 * DIAGNOSTICS section. Component coverage in jsdom with hand-written store
 * snapshots; nothing here paints pixels or runs WebGL.
 */

const get = () => useAscensionStore.getState();
const noop = () => {};

beforeAll(() => {
  installDomShims();
});
beforeEach(() => {
  installMatchMedia(false);
  resetAscensionStore();
  resetInfra();
  spermPointer.x = 0;
  spermPointer.y = 0;
  spermPointer.active = false;
  spermAttractDebug.enabled = false;
  spermAttractDebug.strength = 0;
  spermAttractDebug.uCursorX = 0;
  spermAttractDebug.uCursorY = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("store fields", () => {
  it("starts at rest with a neutral boost, no attraction and no autoscroll", () => {
    expect(get().blurBoost).toBe(1);
    expect(get().attractedCount).toBe(0);
    expect(get().autoscroll).toEqual({
      active: false,
      anchorX: 0,
      anchorY: 0,
      offsetY: 0,
    });
    expect(get().lastWheel).toEqual({ deltaY: 0, deltaMode: 0, px: 0 });
  });

  it("clamps blurBoost to 1..6", () => {
    act(() => get().setBlurBoost(0));
    expect(get().blurBoost).toBe(1);
    act(() => get().setBlurBoost(4));
    expect(get().blurBoost).toBe(4);
    act(() => get().setBlurBoost(99));
    expect(get().blurBoost).toBe(6);
  });

  it("publishes attractedCount and merges autoscroll partials", () => {
    act(() => get().setAttractedCount(7));
    expect(get().attractedCount).toBe(7);
    act(() => get().setAutoscroll({ active: true, anchorX: 10, anchorY: 20 }));
    act(() => get().setAutoscroll({ offsetY: -30 }));
    expect(get().autoscroll).toEqual({
      active: true,
      anchorX: 10,
      anchorY: 20,
      offsetY: -30,
    });
  });
});

describe("cursor attraction debug export", () => {
  it("exports the live attraction state with a 300px radius", () => {
    expect(ATTRACT_RADIUS_PX).toBe(300);
    expect(Object.keys(spermAttractDebug).sort()).toEqual([
      "enabled",
      "strength",
      "uCursorX",
      "uCursorY",
    ]);
  });
});

describe("AutoscrollIndicator", () => {
  it("renders nothing while autoscroll is inactive", () => {
    const { container } = render(<AutoscrollIndicator />);
    expect(container).toBeEmptyDOMElement();
  });

  it("appears at the anchor and lights only the arrow in the scroll direction", () => {
    const { container } = render(<AutoscrollIndicator />);
    act(() =>
      get().setAutoscroll({ active: true, anchorX: 120, anchorY: 340 }),
    );
    const marker = container.querySelector<HTMLElement>(
      '[data-ocid="ascension.autoscroll.canvas_target"]',
    );
    expect(marker).not.toBeNull();
    expect(marker).toHaveAttribute("aria-hidden", "true");
    expect(marker?.style.transform).toBe("translate3d(120px, 340px, 0)");

    const arrows = () => {
      const [up, down] = Array.from(container.querySelectorAll("svg"));
      return {
        up: up.getAttribute("class") ?? "",
        down: down.getAttribute("class") ?? "",
      };
    };
    // Inside the dead zone neither arrow is lit.
    act(() => get().setAutoscroll({ offsetY: C.autoscrollDeadZone - 1 }));
    expect(arrows().up).toContain("text-muted-foreground");
    expect(arrows().down).toContain("text-muted-foreground");
    // Above the anchor scrolls up the page's progress: up arrow lit.
    act(() => get().setAutoscroll({ offsetY: -60 }));
    expect(arrows().up).toContain("text-primary");
    expect(arrows().down).toContain("text-muted-foreground");
    act(() => get().setAutoscroll({ offsetY: 60 }));
    expect(arrows().down).toContain("text-primary");
    expect(arrows().up).toContain("text-muted-foreground");

    act(() => get().setAutoscroll({ active: false }));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("timeline is never blurred or streaked", () => {
  function renderTimeline() {
    return render(
      <TimelineLayer
        viewportHeight={800}
        entries={milestoneEntries}
        selectedId={null}
        onSelect={noop}
        onKeyboardFocus={noop}
      />,
      { wrapper: QueryWrapper },
    );
  }
  const filteredCount = () =>
    Array.from(document.querySelectorAll<HTMLElement>("*")).filter(
      (el) => el.style.filter !== "",
    ).length;

  it("pins the retuned timeline blur size", () => {
    expect(C.timelineBlurPx).toBe(10);
  });

  it("renders no streak element and no SVG blur filter, at rest or scrolling", () => {
    renderTimeline();
    act(() => get().advance(0.3, 0.3));
    expect(screen.queryByTestId("timeline-streak")).toBeNull();
    expect(document.querySelector("feGaussianBlur")).toBeNull();
    expect(filteredCount()).toBe(0);

    act(() => get().advance(0.3, 0.4, 0.2, 0.5));
    expect(screen.queryByTestId("timeline-streak")).toBeNull();
    expect(document.querySelector("feGaussianBlur")).toBeNull();
    expect(filteredCount()).toBe(0);
  });

  it("stays unfiltered at any blurBoost and under reduced motion", () => {
    installMatchMedia(true);
    renderTimeline();

    for (const boost of [1, 4, 6]) {
      act(() => get().setBlurBoost(boost));
      act(() => get().advance(0.3, 0.4, 0.5, 1));
      expect(filteredCount()).toBe(0);
      expect(screen.queryByTestId("timeline-streak")).toBeNull();
    }
    // The layer itself is still shown and positioned (sharp, not removed).
    expect(screen.getByTestId("layer-timeline").style.visibility).toBe(
      "visible",
    );
  });
});

describe("DebugOverlay TEMPORARY DIAGNOSTICS", () => {
  function renderOverlay() {
    return render(
      <QueryClientProvider client={makeQueryClient()}>
        <DebugOverlay
          open
          snapshot={deriveAscension(0, 800)}
          target={0}
          onToggle={noop}
        />
      </QueryClientProvider>,
    );
  }
  const text = (id: string) => screen.getByTestId(id).textContent;

  it("shows the section with the requested live readouts", () => {
    renderOverlay();
    const section = screen.getByTestId("debug-diagnostics");
    expect(section).toHaveTextContent("TEMPORARY DIAGNOSTICS");
    for (const id of [
      "diag-wheel-delta-y",
      "diag-target",
      "diag-progress",
      "diag-velocity",
      "diag-cursor",
      "diag-attracted",
      "diag-blur",
      "diag-blur-boost",
      "debug-exaggerate-blur",
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it("refreshes the readouts from the store and the cursor on its interval", () => {
    vi.useFakeTimers();
    renderOverlay();
    expect(text("diag-attracted")).toBe("0");

    act(() => {
      get().setLastWheel({ deltaY: -120, deltaMode: 0, px: -120 });
      get().advance(0.2, 0.25, 0.1, 0.5);
      get().setAttractedCount(7);
      spermPointer.x = 400;
      spermPointer.y = 300;
      spermPointer.active = true;
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });

    expect(text("diag-wheel-delta-y")).toBe("-120.00");
    expect(text("diag-target")).toBe("0.25000");
    expect(text("diag-progress")).toBe("0.20000");
    expect(text("diag-lead")).toBe("0.05000");
    expect(text("diag-velocity")).toBe("0.1000");
    expect(text("diag-cursor")).toBe("400, 300");
    expect(text("diag-cursor-active")).toBe("true");
    expect(text("diag-attracted")).toBe("7");
    // Motion blur is removed: the store never publishes a blur amount.
    expect(text("diag-blur")).toBe("0.000");
    expect(text("diag-blur-px")).toBe("0.00");
  });

  it("reports reduced-motion / coarse flags without gating anything", () => {
    installMatchMedia(true);
    renderOverlay();
    expect(text("diag-reduced-motion")).toBe("true");
  });

  it("toggles Exaggerate blur between blurBoost 4 and 1", () => {
    vi.useFakeTimers();
    renderOverlay();
    const button = screen.getByTestId("debug-exaggerate-blur");
    expect(button).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(button);
    expect(get().blurBoost).toBe(4);
    expect(button).toHaveAttribute("aria-pressed", "true");
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(text("diag-blur-boost")).toBe("4.0x");

    fireEvent.click(button);
    expect(get().blurBoost).toBe(1);
    expect(button).toHaveAttribute("aria-pressed", "false");
  });
});
