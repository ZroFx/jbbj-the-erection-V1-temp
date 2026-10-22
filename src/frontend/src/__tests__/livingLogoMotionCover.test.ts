import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The Living Logo motion is pure CSS keyframes (src/index.css), so jsdom never
 * plays it. This reads the stylesheet text and pins the contract that makes the
 * motion visible and intensity-scaled: every amplitude is multiplied by --ll-i
 * (so 0 is still, higher is larger) and the base amplitudes are large enough to
 * see. It is not a browser paint check.
 */
const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");

function keyframes(name: string): string {
  const start = css.indexOf(`@keyframes ${name}`);
  expect(start, `no @keyframes ${name}`).toBeGreaterThanOrEqual(0);
  let depth = 0;
  let i = css.indexOf("{", start);
  const open = i;
  for (; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) break;
  }
  return css.slice(open, i + 1);
}

/** Every numeric length/angle literal in a keyframes body, with its unit. */
function amplitudes(body: string): Array<{ value: number; unit: string }> {
  return Array.from(
    body.matchAll(/var\(--ll-i\)\s*\*\s*(-?\d*\.?\d+)(px|deg)/g),
  ).map((m) => ({ value: Math.abs(Number(m[1])), unit: m[2] }));
}

describe("living logo keyframes (CSS contract)", () => {
  for (const name of [
    "living-logo-bob",
    "living-logo-rock",
    "living-logo-wobble",
  ]) {
    it(`${name} scales every transform amount by --ll-i`, () => {
      const body = keyframes(name);
      // No transform amount may be a bare literal: strip the scaled ones and
      // check that no px/deg literal remains.
      const stripped = body.replace(
        /var\(--ll-i\)\s*\*\s*-?\d*\.?\d+(px|deg)/g,
        "",
      );
      expect(stripped).not.toMatch(/-?\d*\.?\d+(px|deg)/);
      expect(amplitudes(body).length).toBeGreaterThanOrEqual(2);
    });
  }

  it("bobs at least 3px each way and rocks at least 1deg each way at intensity 1", () => {
    const bob = amplitudes(keyframes("living-logo-bob")).map((a) => a.value);
    const rock = amplitudes(keyframes("living-logo-rock")).map((a) => a.value);
    expect(Math.max(...bob)).toBeGreaterThanOrEqual(3);
    expect(Math.max(...rock)).toBeGreaterThanOrEqual(1);
  });

  it("runs the three layers on infinite alternating animations", () => {
    expect(css).toMatch(/animation-iteration-count:\s*infinite/);
    expect(css).toMatch(/animation-direction:\s*alternate/);
    for (const name of ["bob", "rock", "wobble"]) {
      expect(css).toMatch(
        new RegExp(`animation-name:\\s*living-logo-${name}\\s*;`),
      );
    }
  });

  it("stops the motion entirely under prefers-reduced-motion", () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.living-logo-layer\s*\{[^}]*animation:\s*none/,
    );
  });
});
