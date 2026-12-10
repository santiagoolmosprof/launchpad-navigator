import { describe, expect, it } from "vitest";
import { shapePath, union, hit } from "@/apps/diapositivas/lib/geom";
import { clean } from "@/apps/diapositivas/lib/sanitize";
import { newDeck, toAtelier, fromAtelier } from "@/apps/diapositivas/lib/store";
import { bullets, cloneEls, color, expandGroups, layoutEls, newSlide, para, plain, slideTitle, text, themeOf, THEMES, type TextEl } from "@/apps/diapositivas/lib/model";
import { findAll, replace } from "@/apps/diapositivas/lib/find";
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

describe("Clara: buscar, grupos y temas", () => {
  const tx = (id: string, html: string, extra: Partial<TextEl> = {}): TextEl => ({ ...text(0, 0, 100, 100, html, {}), id, ...extra });
  const deck = () => newDeck("Prueba", [
    { ...newSlide("content"), els: [tx("t1", "<p>Hola mundo, hola Clara</p>"), tx("t2", "<p>Holanda</p>")], notes: "Decir hola al público" },
  ]);
  it("encuentra en textos y notas, con palabra completa y mayúsculas", () => {
    const d = deck();
    expect(findAll(d, "hola", {}).length).toBe(4);
    expect(findAll(d, "hola", { wholeWord: true }).length).toBe(3);
    expect(findAll(d, "Hola", { matchCase: true }).length).toBe(2);
    expect(findAll(d, "hola", {}).some((h) => h.notes)).toBe(true);
  });
  it("reemplaza todo sin romper el HTML", () => {
    const d = replace(deck(), "hola", "adiós", { wholeWord: true });
    const html = (d.slides[0].els[0] as TextEl).html;
    expect(html).toBe("<p>adiós mundo, adiós Clara</p>");
    expect((d.slides[0].els[1] as TextEl).html).toBe("<p>Holanda</p>");
    expect(d.slides[0].notes).toBe("Decir adiós al público");
  });
  it("amplía la selección a grupos completos y las copias forman un grupo nuevo", () => {
    const els = [tx("a", "", { group: "g1" }), tx("b", "", { group: "g1" }), tx("c", "")];
    expect(expandGroups(["a"], els).sort()).toEqual(["a", "b"]);
    expect(expandGroups(["c"], els)).toEqual(["c"]);
    const copy = cloneEls(els.slice(0, 2));
    expect(copy[0].group).toBeTruthy();
    expect(copy[0].group).toBe(copy[1].group);
    expect(copy[0].group).not.toBe("g1");
    expect(copy[0].id).not.toBe("a");
  });
  it("resuelve el tema propio de un archivo importado", () => {
    const custom = { ...THEMES.papel, id: "custom", name: "Mío" };
    expect(themeOf({ theme: "custom", custom }).name).toBe("Mío");
    expect(themeOf({ theme: "noche" }).id).toBe("noche");
    expect(themeOf({ theme: "custom" }).id).toBeTruthy();
  });
});

describe("Clara: tamaños, patrón y fuentes", () => {
  it("adapta los elementos a un tamaño nuevo y conserva las proporciones de lo redondo", async () => {
    const { resizeEls } = await import("@/apps/diapositivas/lib/model");
    const els = [
      { id: "a", kind: "shape", shape: "ellipse", x: 0, y: 0, w: 200, h: 200, fill: "@a1" },
      { id: "b", kind: "shape", shape: "rect", x: 960, y: 540, w: 960, h: 540, fill: "@a1" },
    ] as never;
    const out = resizeEls(els, [1920, 1080], [1080, 1920]) as { x: number; y: number; w: number; h: number }[];
    expect(out[0].w).toBe(out[0].h);
    expect(out[1].x).toBeCloseTo(540, 0);
    expect(out[1].y).toBeCloseTo(960, 0);
    expect(out[1].x + out[1].w).toBeLessThanOrEqual(1081);
  });
  it("cambia el tamaño de toda la presentación, patrón incluido", async () => {
    const { resizeDeck, frameOf } = await import("@/apps/diapositivas/lib/model");
    const d = newDeck("T", [newSlide("title")]);
    d.master = { els: [{ id: "m", kind: "shape", shape: "rect", x: 1800, y: 0, w: 120, h: 1080, fill: "@a1" }] as never };
    const r = resizeDeck(d, "4:3");
    expect(frameOf(r).w).toBe(1440);
    expect(r.size).toBe("4:3");
    expect((r.master!.els[0] as { x: number }).x + (r.master!.els[0] as { w: number }).w).toBeLessThanOrEqual(1441);
    expect(resizeDeck(r, "16:9").size).toBeUndefined();
  });
  it("dibuja el patrón detrás salvo en las diapositivas que lo ocultan", async () => {
    const { underOf, bgOf, frameOf } = await import("@/apps/diapositivas/lib/model");
    const d = newDeck("T", [newSlide("title"), { ...newSlide("blank"), noMaster: true }]);
    d.master = { els: [{ id: "m", kind: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10, fill: "@a1" }] as never, bg: "#123456" };
    const f = frameOf(d);
    expect(underOf(d.slides[0], f)).toHaveLength(1);
    expect(underOf(d.slides[1], f)).toHaveLength(0);
    expect(bgOf(d.slides[0], f)).toBe("#123456");
    expect(bgOf({ ...d.slides[0], bg: "#ffffff" }, f)).toBe("#ffffff");
  });
  it("guarda tamaño, patrón y fuentes en el archivo", () => {
    const d = newDeck("T", [newSlide("title")]);
    d.size = "9:16";
    d.master = { els: [], bg: "#000000" };
    d.fonts = [{ name: "Mía", src: "data:font/woff2;base64,AAAA", weight: 400, style: "normal" }];
    const back = fromAtelier(JSON.parse(JSON.stringify(toAtelier(d))));
    expect(back.size).toBe("9:16");
    expect(back.master?.bg).toBe("#000000");
    expect(back.fonts?.[0].name).toBe("Mía");
  });
  it("lee el nombre y el estilo de un archivo de fuente", async () => {
    const { readFileSync, existsSync } = await import("node:fs");
    const { fontInfo } = await import("@/apps/diapositivas/lib/fonts");
    const p = "/usr/share/fonts/truetype/crosextra/Carlito-BoldItalic.ttf";
    if (!existsSync(p)) return;
    const b = readFileSync(p);
    const info = fontInfo(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    expect(info.family).toBe("Carlito");
    expect(info.weight).toBe(700);
    expect(info.italic).toBe(true);
  });
});

describe("Clara: tamaño propio, varios patrones y fuentes para PowerPoint", () => {
  it("acepta un tamaño propio y lo limita a lo que admite PowerPoint", async () => {
    const { resizeDeck, frameOf, MAX_SIDE } = await import("@/apps/diapositivas/lib/model");
    const d = resizeDeck(newDeck("T", [newSlide("title")]), "custom", { w: 1000, h: 99999 });
    expect(d.size).toBe("custom");
    expect(frameOf(d)).toMatchObject({ w: 1000, h: MAX_SIDE });
    const back = fromAtelier(JSON.parse(JSON.stringify(toAtelier(d))));
    expect(frameOf(back).h).toBe(MAX_SIDE);
  });
  it("al pasar a vertical el texto no queda diminuto", async () => {
    const { resizeEls } = await import("@/apps/diapositivas/lib/model");
    const t = { id: "t", kind: "text", x: 100, y: 100, w: 1200, h: 200, html: "<p>Hola</p>", style: { size: 100 } } as never;
    const [fit] = resizeEls([t], [1920, 1080], [1080, 1920]) as { style: { size: number } }[];
    const [max] = resizeEls([t], [1920, 1080], [1080, 1920], "max") as { style: { size: number } }[];
    expect(fit.style.size).toBeGreaterThan(56);
    expect(max.style.size).toBeGreaterThan(fit.style.size);
  });
  it("cada diapositiva usa su patrón", async () => {
    const { underOf, bgOf, frameOf, getMaster, putMaster } = await import("@/apps/diapositivas/lib/model");
    let d = newDeck("T", [newSlide("title"), { ...newSlide("blank"), master: "m2" }, { ...newSlide("blank"), noMaster: true }]);
    d.master = { els: [{ id: "a", kind: "shape", shape: "rect", x: 0, y: 0, w: 1, h: 1, fill: "@a1" }] as never };
    d.masters = [{ id: "m2", name: "Portada", els: [], bg: "#000000" }];
    d = putMaster(d, "m2", { els: [{ id: "b", kind: "shape", shape: "rect", x: 0, y: 0, w: 1, h: 1, fill: "@a1" }] as never, bg: "#111111" });
    const f = frameOf(d);
    expect(underOf(d.slides[0], f).map((e) => e.id)).toEqual(["a"]);
    expect(underOf(d.slides[1], f).map((e) => e.id)).toEqual(["b"]);
    expect(bgOf(d.slides[1], f)).toBe("#111111");
    expect(underOf(d.slides[2], f)).toEqual([]);
    expect(getMaster(d, "m2").els).toHaveLength(1);
  });
  it("envuelve una fuente TrueType en EOT y la recupera", async () => {
    const { readFileSync, existsSync } = await import("node:fs");
    const { toEot, fromFntdata } = await import("@/apps/diapositivas/lib/fonts");
    const p = "/usr/share/fonts/truetype/crosextra/Carlito-Regular.ttf";
    if (!existsSync(p)) return;
    const ttf = new Uint8Array(readFileSync(p));
    const eot = toEot(ttf, { family: "Carlito", style: "Regular" })!;
    expect(eot).not.toBeNull();
    const v = new DataView(eot.buffer, eot.byteOffset, eot.byteLength);
    expect(v.getUint32(0, true)).toBe(eot.length);
    expect(v.getUint16(34, true)).toBe(0x504c);
    const back = fromFntdata(eot)!;
    expect(back.length).toBe(ttf.length);
    expect(back[100]).toBe(ttf[100]);
  });
});
