import { describe, expect, it } from "vitest";
import { shapePath, union, hit } from "@/apps/diapositivas/lib/geom";
import { clean } from "@/apps/diapositivas/lib/sanitize";
import { newDeck, toAtelier, fromAtelier } from "@/apps/diapositivas/lib/store";
import { bullets, color, layoutEls, newSlide, para, plain, slideTitle, text, THEMES, type TextEl } from "@/apps/diapositivas/lib/model";
import { applyLayout } from "@/apps/diapositivas/components/Panels";
import { TEMPLATES } from "@/apps/diapositivas/lib/templates";

describe("Clara: geometría", () => {
  it("genera trazados cerrados para las formas", () => {
    for (const k of ["rect", "round", "ellipse", "triangle", "quarter", "half", "diamond", "arrow"] as const) {
      const d = shapePath(k, 200, 100);
      expect(d.length).toBeGreaterThan(5);
      expect(d).not.toMatch(/NaN/);
    }
  });
  it("orienta el cuarto de círculo según flip", () => {
    const a = shapePath("quarter", 100, 100, 0), b = shapePath("quarter", 100, 100, 2);
    expect(a).not.toBe(b);
  });
  it("calcula unión y solape de cajas", () => {
    expect(union([{ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 5, w: 10, h: 20 }])).toEqual({ x: 0, y: 0, w: 30, h: 25 });
    expect(hit({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 })).toBe(true);
    expect(hit({ x: 0, y: 0, w: 10, h: 10 }, { x: 11, y: 0, w: 5, h: 5 })).toBe(false);
  });
});

describe("Clara: saneado y texto", () => {
  it("quita scripts, atributos de evento y estilos no permitidos", () => {
    const out = clean('<p onclick="x()">Hola <b>mundo</b><script>alert(1)</script><span style="color:red;position:fixed">r</span></p>');
    expect(out).not.toMatch(/script|onclick|position/);
    expect(out).toMatch(/<b>mundo<\/b>/);
    expect(out).toMatch(/color/);
  });
  it("extrae texto plano y el título de la diapositiva", () => {
    expect(plain(para("Uno", "Dos"))).toBe("Uno\nDos");
    expect(plain(bullets("a", "b & c"))).toContain("b & c");
    const s = newSlide("title", { title: "Mi portada", sub: "fecha" });
    expect(slideTitle(s)).toBe("Mi portada");
  });
  it("resuelve los colores del tema", () => {
    const t = THEMES.gremio;
    expect(color("@a1", t)).toBe(t.a[0]);
    expect(color("@ink", t)).toBe(t.ink);
    expect(color("#123456", t)).toBe("#123456");
  });
});

describe("Clara: diseños", () => {
  it("cada diseño crea elementos válidos", () => {
    for (const id of ["title", "content", "section", "two", "image", "quote", "number", "titleOnly", "blank"] as const) {
      const els = layoutEls(id);
      for (const e of els) { expect(e.w).toBeGreaterThan(0); expect(e.h).toBeGreaterThan(0); }
    }
    expect(layoutEls("blank")).toHaveLength(0);
  });
  it("cambiar de diseño conserva los textos y lo añadido a mano", () => {
    const s = newSlide("content", { title: "Agenda", body: "punto" });
    const extra = text(10, 10, 200, 80, para("nota a mano"), {});
    const out = applyLayout({ ...s, els: [...s.els, extra] }, "two");
    expect(out.layout).toBe("two");
    expect(slideTitle(out)).toBe("Agenda");
    expect(out.els.some((e) => e.kind === "text" && plain((e as TextEl).html) === "nota a mano")).toBe(true);
  });
});

describe("Clara: archivos", () => {
  it("ida y vuelta por .gremio", () => {
    const d = newDeck("Prueba", [newSlide("title", { title: "Hola" }), newSlide("content")], "noche");
    const f = JSON.parse(JSON.stringify(toAtelier(d)));
    const back = fromAtelier(f);
    expect(back.title).toBe("Prueba");
    expect(back.theme).toBe("noche");
    expect(back.slides).toHaveLength(2);
    expect(slideTitle(back.slides[0])).toBe("Hola");
  });
  it("rechaza un archivo sin diapositivas", () => {
    const f = toAtelier(newDeck("x", [newSlide()]));
    expect(() => fromAtelier({ ...f, payload: { slides: [] } })).toThrow();
  });
  it("las plantillas crean presentaciones con diapositivas", () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(7);
    for (const t of TEMPLATES) {
      const slides = t.build();
      expect(slides.length).toBeGreaterThan(0);
    }
  });
});
