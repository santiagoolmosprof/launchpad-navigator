import { describe, expect, it } from "vitest";
import { comicNumbering, renumberComic, isHidden, keyElements } from "@/apps/guion/lib/formats";
import { paginateBlocks, wrapBlock } from "@/apps/guion/lib/paginate";
import { templateBeats, timelineColumns, toggleThread, partOf } from "@/apps/guion/lib/beats";
import type { ScriptBlock } from "@/apps/guion/lib/types";

const b = (type: ScriptBlock["type"], text: string, id = Math.random().toString(36).slice(2)): ScriptBlock => ({ id, type, text });

describe("cómic", () => {
  it("numera páginas y viñetas y conserva lo escrito detrás", () => {
    const blocks = [b("sceneHeading", "", "p1"), b("panel", "VIÑETA", "v1"), b("action", "Una calle."), b("character", "ANA", "c1"), b("dialogue", "Hola."),
      b("caption", "Mientras tanto…", "k1"), b("panel", "VIÑETA 7 (GRANDE)", "v2"), b("sfx", "BOOM", "s1"), b("sceneHeading", "PÁGINA 9 (SPLASH)", "p2"), b("panel", "", "v3")];
    const n = comicNumbering(blocks);
    expect(n.rename.get("p1")).toBe("PÁGINA 1");
    expect(n.rename.get("v1")).toBe("VIÑETA 1");
    expect(n.rename.get("v2")).toBe("VIÑETA 2 (GRANDE)");
    expect(n.rename.get("p2")).toBe("PÁGINA 2 (SPLASH)");
    expect(n.rename.get("v3")).toBe("VIÑETA 1");
    expect(n.panels.get("p1")).toBe(2);
    expect([n.balloons.get("c1"), n.balloons.get("k1"), n.balloons.get("s1")]).toEqual([1, 2, 3]);
    const again = comicNumbering(renumberComic(blocks));
    expect(again.rename.size).toBe(0);
  });

  it("al cambiar una viñeta a página cambia el rótulo", () => {
    expect(comicNumbering([b("sceneHeading", "VIÑETA 3", "x")]).rename.get("x")).toBe("PÁGINA 1");
  });

  it("no toca encabezados con otro texto", () => {
    expect(comicNumbering([b("sceneHeading", "PORTADA", "x")]).rename.size).toBe(0);
  });
});

describe("teatro", () => {
  it("el acto se imprime y el parlamento ocupa todo el ancho", () => {
    expect(isHidden("theatre", "section")).toBe(false);
    expect(isHidden("film", "section")).toBe(true);
    const long = "palabra ".repeat(12).trim();
    expect(wrapBlock({ type: "dialogue", text: long }, false, "theatre")).toHaveLength(2);
    expect(wrapBlock({ type: "dialogue", text: long }).length).toBeGreaterThan(2);
    const pages = paginateBlocks([b("section", "ACTO I", "a"), b("sceneHeading", "ESCENA 1", "e"), b("action", "Salón.")], { lines: 55, double: false, format: "theatre" });
    expect(pages[0]!.lines.some((l) => l.blockId === "a")).toBe(true);
  });

  it("cada formato tiene sus atajos de elementos", () => {
    expect(keyElements("comic")).toContain("panel");
    expect(keyElements("theatre")[0]).toBe("section");
    expect(keyElements("film")).toHaveLength(9);
  });
});

describe("beat board y línea de tiempo", () => {
  it("las plantillas se colocan en la parte de la historia que les toca, debajo de lo que hay", () => {
    const beats = templateBeats("three-acts", []);
    expect(beats).toHaveLength(8);
    expect(partOf(beats[0]!)).toBe(0);
    expect(partOf(beats.at(-1)!)).toBe(3);
    const more = templateBeats("hero", beats);
    expect(Math.min(...more.map((x) => x.y))).toBeGreaterThan(Math.max(...beats.map((x) => x.y)));
  });

  it("las columnas miden según la duración, con un mínimo", () => {
    const cols = timelineColumns([{ id: "a", eighths: 8 }, { id: "b", eighths: 1 }, { id: "c", eighths: 16 }], 10, 26);
    expect(cols.map((c) => c.w)).toEqual([80, 26, 160]);
    expect(cols[2]!.x).toBe(106);
  });

  it("activar una trama dos veces la quita", () => {
    expect(toggleThread(toggleThread(undefined, "t"), "t")).toEqual([]);
  });
});
