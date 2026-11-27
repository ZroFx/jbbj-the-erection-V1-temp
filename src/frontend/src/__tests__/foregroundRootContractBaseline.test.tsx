import "@testing-library/jest-dom/vitest";
import { act, cleanup, screen, within } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ASCENSION_CONFIG } from "../lib/ascension/config";
import { deriveAscension } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
  translateY,
} from "./testUtils";

/**
 * Characterization of the ForegroundLayer root contract that must survive the
 * fog -> WebGL swimmer-world swap. Deliberately says nothing about the layer's
 * decorative content (fog blobs, bands, rings, canvas, swimmers).
 */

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
  resetSpatialNav();
});
afterEach(() => cleanup());

/** Leaves the default JBBJ tab (where the hero wrapper is pinned) for MISSION. */
function showMission() {
  act(() => {
    useSpatialNavStore.getState().setSection("mission");
  });
}

async function renderAscension(): Promise<HTMLElement> {
  renderWithRouter(AscensionPage);
  return screen.findByTestId("layer-foreground");
}

function setProgress(p: number) {
  act(() => {
    useAscensionStore.setState({ target: p, progress: p });
  });
}

function depthEl(fg: HTMLElement, id: string): HTMLElement {
  const el = fg.querySelector<HTMLElement>(`[data-depth="${id}"]`);
  if (!el) throw new Error(`missing data-depth=${id}`);
  return el;
}

describe("ForegroundLayer root contract (characterized baseline)", () => {
  it("exposes the root as an input-transparent foreground layer", async () => {
    const fg = await renderAscension();
    // Not aria-hidden: it contains the focusable logo zones.
    expect(fg).not.toHaveAttribute("aria-hidden", "true");
    expect(fg).toHaveClass("pointer-events-none");
    expect(fg).toHaveAttribute("data-ocid", "layer.foreground.section");
  });

  it("contains exactly three depth wrappers: near, mid and far", async () => {
    const fg = await renderAscension();
    const ids = Array.from(
      fg.querySelectorAll<HTMLElement>("[data-depth]"),
    ).map((el) => el.dataset.depth);
    expect([...ids].sort()).toEqual(["far", "mid", "near"]);
  });

  it("keeps the whole hero (logo, title) inside the near sub-layer only, with no slogan", async () => {
    const fg = await renderAscension();
    const near = depthEl(fg, "near");
    for (const id of ["hero-title", "hero-logo"]) {
      expect(within(near).getByTestId(id)).toBeInTheDocument();
    }
    expect(within(fg).queryByTestId("hero-slogan")).toBeNull();
    for (const other of ["mid", "far"]) {
      const layer = depthEl(fg, other);
      expect(within(layer).queryByTestId("hero-title")).toBeNull();
      expect(within(layer).queryByTestId("hero-logo")).toBeNull();
    }
  });

  it("offers no focusable content except the three clickable logo zones", async () => {
    const fg = await renderAscension();
    // The inflated logo zones (JBBJ / MISSION / ERECTION) and the two MISSION /
    // ERECTION title links are the intentional exceptions; the RACE NOW button
    // no longer lives on the JBBJ hero.
    const interactive = Array.from(
      fg.querySelectorAll<HTMLElement>(
        "a, button, input, select, textarea, [tabindex]",
      ),
    );
    expect(
      interactive.map((el) => el.dataset.testid ?? el.dataset.ocid).sort(),
    ).toEqual([
      "hover-zone-erection",
      "hover-zone-jbbj",
      "hover-zone-mission",
      "jbbj.erection.link",
      "jbbj.mission.link",
    ]);
    for (const el of interactive.filter((e) =>
      e.dataset.testid?.startsWith("hover-zone"),
    ))
      expect(el).toHaveAttribute("role", "button");
    expect(fg.querySelectorAll("a, input, select, textarea")).toHaveLength(0);
  });

  it("moves each depth wrapper from the shared progress with ordered speeds", async () => {
    const fg = await renderAscension();
    showMission();
    setProgress(0.5);
    const near = translateY(depthEl(fg, "near"));
    const mid = translateY(depthEl(fg, "mid"));
    const far = translateY(depthEl(fg, "far"));
    expect(near).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);

    const [slow, normal, fast] = ASCENSION_CONFIG.parallaxDepthSpeeds;
    expect(mid / near).toBeCloseTo(normal / fast, 6);
    expect(far / near).toBeCloseTo(slow / fast, 6);
    expect(near).toBeCloseTo(
      deriveAscension(
        0.5,
        window.innerHeight,
        ASCENSION_CONFIG.parallaxMultiplier,
      ).parallaxOffset,
      3,
    );
  });

  it("pins the hero (near) wrapper to the origin on the JBBJ tab whatever the camera does, and releases it on other tabs", async () => {
    const fg = await renderAscension();
    setProgress(0.6);
    const near = depthEl(fg, "near");
    expect(near.style.transform).toBe("translate3d(0, 0px, 0)");
    // The logo stays mounted and visible on JBBJ regardless of camera progress.
    const hero = within(fg).getByTestId("hero-title");
    expect(hero).toBeInTheDocument();
    expect(
      (within(fg).getByTestId("jbbj-tab").parentElement as HTMLElement).style
        .opacity,
    ).toBe("1");

    showMission();
    expect(translateY(near)).toBeGreaterThan(0);

    act(() => {
      useSpatialNavStore.getState().setSection("jbbj");
    });
    expect(near.style.transform).toBe("translate3d(0, 0px, 0)");
  });

  it("returns every depth wrapper to its start offset when progress returns to 0", async () => {
    const fg = await renderAscension();
    showMission();
    const ids = ["near", "mid", "far"];
    const start = ids.map((id) => translateY(depthEl(fg, id)));
    setProgress(0.7);
    expect(translateY(depthEl(fg, "near"))).toBeGreaterThan(start[0]);
    setProgress(0);
    expect(ids.map((id) => translateY(depthEl(fg, id)))).toEqual(start);
  });

  it("leaves the stationary background alongside it and no timeline on the centre plane", async () => {
    const fg = await renderAscension();
    setProgress(0.6);
    const bg = screen.getByTestId("layer-background");
    expect(bg.style.transform).toBe("");
    expect(bg).toHaveClass("pointer-events-none");
    expect(screen.queryByTestId("layer-timeline")).toBeNull();
    expect(fg).toBeInTheDocument();
  });
});
