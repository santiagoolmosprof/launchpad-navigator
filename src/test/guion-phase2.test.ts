import { describe, expect, it } from "vitest";
import { A4_LINES, layoutOf, paginateBlocks, PAGE_LINES } from "@/apps/guion/lib/paginate";
import { parseFDX, parseFountain, toFDX, toFountain } from "@/apps/guion/lib/io";
import { blankDocument, tvDocument } from "@/apps/guion/lib/store";
import { guionFromAtelier, guionToAtelier } from "@/apps/guion/lib/atelier";
import type { ScriptBlock } from "@/apps/guion/lib/types";

let n = 0;
const b = (type: ScriptBlock["type"], text: string, extra: Partial<ScriptBlock> = {}): ScriptBlock => ({ id: `b${n++}`, type, text, ...extra });
const actions = (k: number) => Array.from({ length: k }, (_, i) => b("action", `Acción ${i}.`));

describe("Guion: paginación A4 y multicámara", () => {
  it("A4 admite más líneas por página que carta", () => {
    expect(layoutOf({ paper: "a4", format: "film" }).lines).toBe(A4_LINES);
    expect(layoutOf({ format: "film" }).lines).toBe(PAGE_LINES);
    const blocks = actions(40); // 40 acciones = 79 líneas con separación
    expect(paginateBlocks(blocks).length).toBeGreaterThan(paginateBlocks(blocks, layoutOf({ paper: "a4", format: "film" })).length - 1);
    const letterFirst = paginateBlocks(blocks)[0].lines.length;
    const a4First = paginateBlocks(blocks, { lines: A4_LINES, double: false })[0].lines.length;
    expect(a4First).toBeGreaterThan(letterFirst);
  });

  it("multicámara dobla el espacio del diálogo", () => {
    const speech = [b("character", "ANA"), b("dialogue", "Una línea."), b("character", "LUIS"), b("dialogue", "Otra.")];
    const single = paginateBlocks(speech)[0].lines.length;
    const double = paginateBlocks(speech, layoutOf({ format: "multicam" }))[0].lines.length;
    expect(double).toBeGreaterThan(single);
  });
});

describe("Guion: diálogo simultáneo", () => {
  const speech = () => [
    b("action", "Se miran."),
    b("character", "ANA"), b("dialogue", "¡Ahora!"),
    b("character", "LUIS", { dual: true }), b("dialogue", "¡No, espera!"),
    b("action", "Silencio."),
  ];

  it("la segunda intervención se dibuja en la misma fila que la primera", () => {
    const blocks = speech();
    const lines = paginateBlocks(blocks)[0].lines;
    const ana = lines.find((l) => l.blockId === blocks[1].id && l.first)!;
    expect(ana.col).toBe("l");
    expect(ana.right?.blockId).toBe(blocks[3].id);
    expect(ana.right?.col).toBe("r");
    // LUIS no ocupa filas propias.
    expect(lines.some((l) => l.blockId === blocks[3].id)).toBe(false);
  });

  it("ocupa menos filas que dos intervenciones seguidas", () => {
    const dual = paginateBlocks(speech())[0].lines.length;
    const plain = paginateBlocks(speech().map((x) => ({ ...x, dual: undefined })))[0].lines.length;
    expect(dual).toBeLessThan(plain);
  });

  it("Fountain conserva el «^»", () => {
    const doc = { ...blankDocument("Dual"), blocks: speech() };
    const src = toFountain(doc);
    expect(src).toContain("LUIS ^");
    const back = parseFountain(src).blocks;
    expect(back.find((x) => x.text === "LUIS")?.dual).toBe(true);
    expect(back.find((x) => x.text === "ANA")?.dual).toBeFalsy();
  });

  it("Final Draft usa <DualDialogue> y vuelve igual", () => {
    const doc = { ...blankDocument("Dual"), blocks: speech() };
    const xml = toFDX(doc);
    expect(xml).toContain("<DualDialogue>");
    const back = parseFDX(xml).blocks;
    expect(back.map((x) => x.type)).toEqual(["action", "character", "dialogue", "character", "dialogue", "action"]);
    expect(back[3].dual).toBe(true);
  });
});

describe("Guion: plantillas de TV y .atelier", () => {
  it("serie de una hora: teaser y cuatro actos", () => {
    const d = tvDocument("hour");
    expect(d.blocks.filter((x) => x.type === "section").map((x) => x.text)).toEqual(["TEASER", "ACTO UNO", "ACTO DOS", "ACTO TRES", "ACTO CUATRO"]);
    expect(d.format).toBe("film");
  });

  it("multicámara conserva formato y papel en .atelier", () => {
    const d = { ...tvDocument("multicam"), paper: "a4" as const };
    const back = guionFromAtelier(guionToAtelier(d));
    expect(back.format).toBe("multicam");
    expect(back.paper).toBe("a4");
  });
});
