import { describe, expect, it } from "vitest";
import { mathError, renderMath } from "@/apps/folio/lib/math-render";

describe("ecuaciones", () => {
  it("LaTeX pasa a SVG autónomo con medidas en ex", () => {
    const r = renderMath("\\frac{a}{b} + \\sqrt{x^2}", false);
    expect(r.svg.startsWith("<svg")).toBe(true);
    expect(r.svg).toContain("xmlns=\"http://www.w3.org/2000/svg\"");
    expect(r.svg).not.toContain("<use");
    expect(r.width).toBeGreaterThan(3);
    expect(r.valign).toBeLessThan(0);
  });
  it("las fórmulas mal escritas dan un error legible", () => {
    expect(mathError("\\frac{a}{b}")).toBeNull();
    expect(mathError("\\frac{a")).toMatch(/./);
    expect(mathError("\\noexiste")).toMatch(/noexiste/);
  });
});
