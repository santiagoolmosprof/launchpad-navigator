import { describe, expect, it } from "vitest";
import { fitPoints, freePath, simplify } from "@/apps/diapositivas/lib/geom";
import { cleanEmbed, cleanIcon } from "@/apps/diapositivas/lib/sanitize";
import { checkDeck, contrast, readingOrder } from "@/apps/diapositivas/lib/a11y";
import { newDeck } from "@/apps/diapositivas/lib/store";
import { newSlide, syncPlaceholders, text, type Deck, type TextEl } from "@/apps/diapositivas/lib/model";
import { videoLength } from "@/apps/diapositivas/lib/export";
import { snapshot } from "@/apps/diapositivas/components/Review";
import { TEMPLATES } from "@/apps/diapositivas/lib/templates";

describe("Clara: forma libre", () => {
  it("simplifica el trazo sin perder los extremos", () => {
    const pts = Array.from({ length: 200 }, (_, i) => ({ x: i, y: Math.sin(i / 10) * 0.5 }));
    const s = simplify(pts, 2);
    expect(s.length).toBeLessThan(10);
    expect(s[0]).toEqual(pts[0]);
    expect(s[s.length - 1]).toEqual(pts[pts.length - 1]);
  });
  it("conserva un lazo cerrado", () => {
    const loop = Array.from({ length: 100 }, (_, i) => ({ x: 100 + 50 * Math.cos((i / 99) * Math.PI * 2), y: 100 + 50 * Math.sin((i / 99) * Math.PI * 2) }));
    expect(simplify(loop, 3).length).toBeGreaterThan(4);
  });
  it("ajusta la caja y genera un trazado válido", () => {
    const { box, pts } = fitPoints([{ x: 10, y: 20 }, { x: 110, y: 20 }, { x: 60, y: 120 }]);
    expect(box).toMatchObject({ x: 10, y: 20, w: 100, h: 100 });
    for (const smooth of [false, true]) {
      const d = freePath(pts, box.w, box.h, true, smooth);
      expect(d).toMatch(/^M/);
      expect(d).not.toMatch(/NaN/);
    }
  });
});

describe("Clara: saneado", () => {
  it("quita scripts y atributos de eventos de los iconos e incrustaciones", () => {
    const icon = cleanIcon('<path d="M0 0L10 10" onclick="alert(1)"/><script>alert(1)</script><circle cx="5" cy="5" r="2"/>');
    expect(icon).not.toMatch(/script|onclick/i);
    expect(icon).toMatch(/<path/);
    const emb = cleanEmbed('<img src="javascript:alert(1)" onerror="x()"><p onclick="y()">Hola</p>');
    expect(emb).not.toMatch(/javascript|onerror|onclick/i);
  });
});

describe("Clara: accesibilidad", () => {
  it("calcula el contraste WCAG con colores de 6 y 3 cifras", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrast("#1E1E1C", "#F1EADB")).toBeGreaterThan(13);
    expect(contrast("#fff", "#fff")).toBeCloseTo(1, 5);
  });
  it("no da falsos avisos de contraste en las plantillas", () => {
    for (const t of TEMPLATES) {
      const d = newDeck(t.title, t.build(), t.theme);
      expect(checkDeck(d).filter((i) => i.kind === "contrast" && i.level === "error")).toEqual([]);
    }
  });
  it("avisa de imágenes sin texto alternativo y de diapositivas sin título", () => {
    const s = newSlide("blank");
    s.els.push({ id: "im", kind: "image", src: "data:image/png;base64,AA==", x: 0, y: 0, w: 10, h: 10 });
    const d = newDeck("x", [s]);
    const kinds = checkDeck(d).map((i) => i.kind);
    expect(kinds).toContain("alt");
    expect(kinds).toContain("title");
    s.els[0] = { ...s.els[0], decorative: true };
    expect(checkDeck(newDeck("x", [s])).map((i) => i.kind)).not.toContain("alt");
  });
  it("respeta el orden de lectura guardado", () => {
    const s = newSlide("title", { title: "Uno", sub: "Dos" });
    const ids = s.els.map((e) => e.id).reverse();
    expect(readingOrder({ ...s, readOrder: ids }).map((e) => e.id)).toEqual(ids);
  });
});

describe("Clara: marcadores de posición", () => {
  it("las diapositivas siguen la posición del marcador del patrón", () => {
    const ph: TextEl = { ...text(100, 100, 800, 120, "<p>Título</p>", { size: 60 }), ph: "title" };
    const el: TextEl = { ...text(0, 0, 10, 10, "<p>Hola</p>", { size: 20 }), ph: "title" };
    const local: TextEl = { ...el, id: "b", phLocal: true };
    const d = { ...newDeck("x", [{ ...newSlide("blank"), els: [el, local] }]), master: { els: [ph] } } as Deck;
    const out = syncPlaceholders(d);
    const [a, b] = out.slides[0].els as TextEl[];
    expect([a.x, a.y, a.w, a.h]).toEqual([100, 100, 800, 120]);
    expect(a.html).toBe("<p>Hola</p>");
    expect(b.x).toBe(0);
  });
});

describe("Clara: versiones y vídeo", () => {
  it("la instantánea no incluye las versiones ni los comentarios", () => {
    const d = { ...newDeck("x", [newSlide("blank")]), comments: [{ id: "c", slide: "s", author: "A", date: "", text: "t" }], versions: [{ id: "v", name: "n", date: "", data: "{}" }] } as Deck;
    const snap = JSON.parse(snapshot(d));
    expect(snap.versions).toBeUndefined();
    expect(snap.comments).toBeUndefined();
    expect(snap.slides.length).toBe(1);
  });
  it("calcula la duración del vídeo con tiempos y narración", () => {
    const a = { ...newSlide("blank"), auto: 8 };
    const b = { ...newSlide("blank"), narration: { src: "data:audio/webm;base64,", mime: "audio/webm", dur: 12 } };
    const c = { ...newSlide("blank"), hidden: true };
    const d = newDeck("x", [a, b, c]);
    expect(videoLength(d, { perSlide: 5, useTimings: true, narration: true })).toBeCloseTo(8 + 12.6, 5);
    expect(videoLength(d, { perSlide: 5, useTimings: false, narration: false })).toBe(10);
  });
});
