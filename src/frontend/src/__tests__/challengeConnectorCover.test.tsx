import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ChallengeConnector } from "../components/ascension/ChallengeMarker";
import type { PlacedPreview } from "../lib/ascension/previewLayout";
import { useAscensionStore } from "../lib/ascension/store";
import { resetAscensionStore } from "./testUtils";

/**
 * Each timeline connector is ONE straight diagonal segment with butt caps from
 * the rail (x = 0) to the card attachment dot (x = ±offset, y = 0 in the
 * connector's own frame). Geometry is read from the SVG attributes in jsdom;
 * nothing here is a browser paint.
 */

const TOTAL = 4000;
const PARALLAX = 0.12;

const placed = (over: Partial<PlacedPreview> = {}): PlacedPreview => ({
  id: "c1",
  y: 1500,
  side: "right",
  column: 0,
  top: 1300,
  height: 300,
  offset: 100,
  dy: -50,
  ...over,
});

function renderConnector(p: PlacedPreview, selected = false) {
  return render(
    <ChallengeConnector
      placed={p}
      parallax={PARALLAX}
      totalLength={TOTAL}
      completed={false}
      selected={selected}
    />,
  );
}

const path = () =>
  screen
    .getByTestId("challenge-connector-c1")
    .querySelector("path") as SVGPathElement;

/** Parses `M<x0> <y0>L<x1> <y1>`. */
function points(d: string) {
  const m = /^M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)$/.exec(d);
  expect(m, `unexpected path ${d}`).not.toBeNull();
  const n = (m as RegExpExecArray).slice(1).map(Number);
  return { x0: n[0], y0: n[1], x1: n[2], y1: n[3] };
}

beforeEach(() => resetAscensionStore());
afterEach(() => cleanup());

describe("challenge connector geometry", () => {
  it("draws a single straight segment from the rail centre to the card dot with butt caps", () => {
    renderConnector(placed());
    const p = path();
    expect(p.getAttribute("stroke-linecap")).toBe("butt");
    expect(p.getAttribute("fill")).toBe("none");
    // One move + one line command: no elbow, no extra segments.
    const d = p.getAttribute("d") ?? "";
    expect(d.match(/[MLHVCQZ]/gi)).toEqual(["M", "L"]);
    const { x0, y1, x1 } = points(d);
    expect(x0).toBe(0);
    expect(x1).toBe(100);
    expect(y1).toBe(0);
  });

  it("ends exactly on the attachment dot, so nothing extends past it", () => {
    renderConnector(placed());
    const circle = screen
      .getByTestId("challenge-connector-c1")
      .querySelector("circle") as SVGCircleElement;
    const { x1, y1 } = points(path().getAttribute("d") ?? "");
    expect(Number(circle.getAttribute("cx"))).toBe(x1);
    expect(Number(circle.getAttribute("cy"))).toBe(y1);
  });

  it("mirrors to the left side for left cards", () => {
    renderConnector(placed({ side: "left" }));
    const { x0, x1 } = points(path().getAttribute("d") ?? "");
    expect(x0).toBe(0);
    expect(x1).toBe(-100);
  });

  it("keeps the rail end on the milestone while parallax moves the card end", () => {
    renderConnector(placed());
    const before = points(path().getAttribute("d") ?? "");
    act(() => useAscensionStore.getState().advance(0.5, 0.5));
    const after = points(path().getAttribute("d") ?? "");
    // Still one straight segment ending on the dot and starting at the rail.
    expect(after.x0).toBe(0);
    expect(after.x1).toBe(100);
    expect(after.y1).toBe(0);
    // Only the rail end's vertical offset changes with scroll.
    expect(after.y0).not.toBe(before.y0);
  });

  it("is click-through and decorative", () => {
    renderConnector(placed());
    const svg = screen.getByTestId("challenge-connector-c1");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg.getAttribute("class")).toContain("pointer-events-none");
  });
});
