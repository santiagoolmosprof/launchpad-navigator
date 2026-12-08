import { describe, expect, it } from "vitest";
import { fillFields, layoutPages, splitChrome } from "@/apps/folio/lib/pagination";
import { folioFromAtelier, folioToAtelier } from "@/apps/folio/lib/io";

const block = (pos: number, height: number, extra: Partial<{ top: number; bottom: number; forced: boolean; notes: string[] }> = {}) =>
  ({ pos, height, top: 0, bottom: 0, forced: false, notes: [] as string[], ...extra });

describe("Folio: paginación", () => {
  it("corta cuando el siguiente bloque no cabe y rellena el resto exacto", () => {
    const lay = layoutPages([block(0, 400), block(1, 400), block(2, 400)], 1000, 600);
    expect(lay.pages).toBe(2);
    expect(lay.breaks).toHaveLength(1);
    expect(lay.breaks[0].pos).toBe(2);
    expect(lay.breaks[0].fill).toBe(1000 - 800 - 1);
    expect(lay.blockPage.get(2)).toBe(2);
  });

  it("los márgenes entre bloques se solapan y el margen final cuenta", () => {
    const lay = layoutPages([block(0, 480, { bottom: 20 }), block(1, 480, { top: 10, bottom: 20 })], 1000, 600);
    // 480 + max(20,10) + 480 + 20 = 1000: cabe justo.
    expect(lay.pages).toBe(1);
  });

  it("un salto manual fuerza página nueva", () => {
    const lay = layoutPages([block(0, 100), block(5, 0, { forced: true }), block(6, 100)], 1000, 600);
    expect(lay.pages).toBe(2);
    expect(lay.breaks[0].pos).toBe(5);
  });

  it("las notas al pie se numeran en orden y van a la página de su llamada", () => {
    const lay = layoutPages([block(0, 900, { notes: ["Uno"] }), block(1, 900, { notes: ["Dos", "Tres"] })], 1000, 600);
    expect(lay.breaks[0].notes).toEqual([{ n: 1, text: "Uno" }]);
    expect(lay.endNotes.map((x) => x.n)).toEqual([2, 3]);
  });

  it("reserva sitio para las notas: el bloque con nota que no cabe pasa a la siguiente página", () => {
    const lay = layoutPages([block(0, 500), block(1, 480, { notes: ["Una nota larga ".repeat(10)] })], 1000, 600);
    expect(lay.pages).toBe(2);
  });
});

describe("Folio: encabezados y pies", () => {
  it("rellena campos", () => {
    expect(fillFields("Página {página} de {páginas} · {título}", { page: 2, pages: 7, title: "Informe" })).toBe("Página 2 de 7 · Informe");
  });
  it("reparte por «|»", () => {
    expect(splitChrome("{página}")).toEqual(["", "{página}", ""]);
    expect(splitChrome("A | B")).toEqual(["A", "", "B"]);
    expect(splitChrome("A | B | C")).toEqual(["A", "B", "C"]);
  });
  it(".atelier conserva encabezado y pie y descarta campos extraños", () => {
    const now = new Date().toISOString();
    const doc = { id: "d1", title: "T", content: "<p>Hola<sup data-footnote=\"Nota\"></sup></p><div data-page-break=\"\"></div><div data-toc=\"\"></div>", createdAt: now, updatedAt: now,
      pageSettings: { size: "a4" as const, orientation: "portrait" as const, margins: "normal" as const, header: "{título}", footer: "{página}", differentFirst: true } };
    const f = folioToAtelier(doc);
    (f.payload as unknown as { pageSettings: Record<string, unknown> }).pageSettings = { ...doc.pageSettings, evil: "<script>" };
    const back = folioFromAtelier(f);
    expect(back.pageSettings).toEqual({ size: "a4", orientation: "portrait", margins: "normal", header: "{título}", footer: "{página}", differentFirst: true });
    expect(back.content).toContain('data-footnote="Nota"');
    expect(back.content).toContain("data-page-break");
    expect(back.content).toContain("data-toc");
  });
});

describe("Folio: títulos con el texto siguiente", () => {
  it("un título no se queda solo al pie de la página", () => {
    const lay = layoutPages([block(0, 800), { ...block(1, 40), keepNext: true }, block(2, 300, { notes: ["n"] })], 1000, 600);
    expect(lay.breaks[0].pos).toBe(1);
    expect(lay.blockPage.get(1)).toBe(2);
    expect(lay.endNotes).toEqual([{ n: 1, text: "n" }]);
  });
});

import { cleanStyles, resolveStyle, stylesCss } from "@/apps/folio/lib/styles";
describe("Folio: estilos con nombre", () => {
  it("solo acepta campos y valores válidos", () => {
    const st = cleanStyles({ h1: { size: 30, color: "#b42318", font: "x;}</style><script>", bold: "sí" }, otro: { size: 9 }, h2: { size: 9999 } });
    expect(st).toEqual({ h1: { size: 30, color: "#b42318" } });
    expect(resolveStyle("h1", st).size).toBe(30);
    expect(resolveStyle("h2", st).size).toBe(15.5);
  });
  it("el CSS queda limitado a la hoja", () => {
    const css = stylesCss(".folio-sheet", { normal: { size: 12 } });
    expect(css).toContain(".folio-sheet .folio-editor h1");
    expect(css).toContain("font-size: 12pt");
    expect(css).not.toMatch(/<|\}\s*\{/);
  });
});
