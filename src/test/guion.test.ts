import { describe, expect, it } from "vitest";
import { PAGE_LINES, paginateBlocks, wrapBlockOffsets } from "@/apps/guion/lib/paginate";
import { parseFountain, toFountain } from "@/apps/guion/lib/io";
import { blankDocument } from "@/apps/guion/lib/store";
import type { ScriptBlock } from "@/apps/guion/lib/types";

const b = (id: string, type: ScriptBlock["type"], text: string): ScriptBlock => ({ id, type, text });
const long = "palabra ".repeat(60).trim();

describe("Guion: paginación", () => {
  it("las líneas guardan su posición en el texto", () => {
    const lines = wrapBlockOffsets({ type: "dialogue", text: long });
    for (const l of lines) expect(long.slice(l.start, l.start + l.text.length)).toBe(l.text);
    expect(lines.every((l) => l.text.length <= 35)).toBe(true);
  });

  it("ninguna página supera las 55 líneas ni acaba con el nombre de un personaje", () => {
    const blocks: ScriptBlock[] = [];
    for (let i = 0; i < 30; i++) blocks.push(b(`h${i}`, "sceneHeading", `INT. CASA ${i} - DÍA`), b(`a${i}`, "action", "Acción breve de la escena."), b(`c${i}`, "character", "ANA"), b(`p${i}`, "parenthetical", "(bajo)"), b(`d${i}`, "dialogue", long));
    const pages = paginateBlocks(blocks);
    expect(pages.length).toBeGreaterThan(3);
    for (const page of pages) {
      expect(page.lines.length).toBeLessThanOrEqual(PAGE_LINES);
      const last = page.lines.filter((l) => l.text !== "").at(-1)!;
      expect(["character", "parenthetical", "sceneHeading"]).not.toContain(last.type);
    }
  });

  it("los diálogos partidos llevan (MORE) y (CONT'D)", () => {
    const blocks = [b("a", "action", Array(50).fill("Línea.").join("\n")), b("c", "character", "ANA"), b("d", "dialogue", long)];
    const pages = paginateBlocks(blocks);
    expect(pages[0].lines.at(-1)?.text).toBe("(MORE)");
    expect(pages[1].lines[0].text).toBe("ANA (CONT'D)");
  });
});

describe("Guion: Fountain", () => {
  it("ida y vuelta conserva los elementos", () => {
    const doc = { ...blankDocument("Prueba"), blocks: [b("1", "sceneHeading", "INT. FARO - NOCHE"), b("2", "action", "Mara entra."), b("3", "character", "MARA"), b("4", "parenthetical", "(baja)"), b("5", "dialogue", "Hola."), b("6", "transition", "CORTE A:"), b("7", "note", "Revisar")] };
    const parsed = parseFountain(toFountain(doc));
    expect(parsed.title).toBe("Prueba");
    expect(parsed.blocks.map((x) => [x.type, x.text])).toEqual(doc.blocks.map((x) => [x.type, x.text]));
  });
});
