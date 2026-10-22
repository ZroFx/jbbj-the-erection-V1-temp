import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The navigation hover enlargement is pure CSS (`.nav-item` in src/index.css),
 * so jsdom never applies it and a rendered-DOM assertion cannot see it. This
 * suite reads the stylesheet as text and asserts the accepted contract on the
 * actual rule, which is the only place the behavior lives.
 *
 * Vitest runs with cwd = app/src/frontend (the package that owns the script).
 */
const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");

/** Extracts the body of the first rule whose selector list matches `selector`. */
function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A selector starts at the beginning of a line (optionally after a comment)
  // and is followed by `{`. `[^{}]*` keeps the match inside one rule.
  const match = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(
    css,
  );
  expect(match, `no CSS rule found for ${selector}`).not.toBeNull();
  return match?.[1] ?? "";
}

describe("navigation hover scale (CSS contract)", () => {
  it("enlarges the hovered nav item to 1.08x with a 200ms ease-out transition", () => {
    const base = ruleBody(".nav-item");
    expect(base).toMatch(/transform-origin:\s*center/);
    expect(base).toMatch(/transition:[^;]*transform\s+200ms\s+ease-out/);

    const hover = ruleBody(".nav-item:hover");
    expect(hover).toMatch(/transform:\s*scale\(1\.08\)/);
  });

  it("keeps the pink hover colour and does not reintroduce underlines", () => {
    const base = ruleBody(".nav-item");
    const hover = ruleBody(".nav-item:hover");
    expect(hover).toMatch(/color:\s*oklch\(var\(--primary\)\)/);
    expect(base).not.toMatch(/text-decoration:\s*underline/);
    expect(hover).not.toMatch(/text-decoration:\s*underline/);
  });

  it("uses a transform-supporting display on the nav link class", () => {
    // The class string applied to every nav <Link> must include a display that
    // supports transforms (inline-flex), otherwise scale() has no effect.
    const layout = readFileSync(
      resolve(process.cwd(), "src/components/Layout.tsx"),
      "utf8",
    );
    expect(layout).toMatch(/nav-item inline-flex/);
  });

  it("disables the hover scale under prefers-reduced-motion", () => {
    const reduced =
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\s*\}/.exec(
        css,
      );
    expect(reduced).not.toBeNull();
    expect(reduced?.[1]).toMatch(/\.nav-item:hover\s*\{[^}]*transform:\s*none/);
  });
});
