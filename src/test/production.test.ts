import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { createSampleDocument } from "@/apps/guion/lib/sample";
import { breakdownSheets, callSheet, castList, dood, stripKind } from "@/apps/guion/lib/production-docs";
import { allReports, doodSheet } from "@/apps/guion/lib/reports";
import { deriveScenes } from "@/apps/guion/lib/utils";
import type { ScreenplayDocument } from "@/apps/guion/lib/types";
import { toCsv, xlsxBlob } from "@/suite/sheets";

/** Documento de ejemplo con tres jornadas en días consecutivos y cada escena en una sola jornada. */
function doc3(): ScreenplayDocument {
  const doc = createSampleDocument();
  const ids = deriveScenes(doc).map((s) => s.id);
  return { ...doc, days: [
    { id: "d1", name: "J1", date: "2027-03-01", callTime: "07:00", location: "", notes: "", sceneIds: [ids[0]] },
    { id: "d2", name: "J2", date: "2027-03-02", callTime: "08:00", location: "", notes: "", sceneIds: [ids[1]] },
    { id: "d3", name: "J3", date: "2027-03-03", callTime: "09:00", location: "", notes: "", sceneIds: [ids[2]] },
  ] };
}

describe("documentos de producción", () => {
  it("clasifica las tiras en los cuatro colores estándar", () => {
    expect(stripKind({ intExt: "INT", dayNight: "DÍA" })).toBe("int-day");
    expect(stripKind({ intExt: "EXT", dayNight: "DÍA" })).toBe("ext-day");
    expect(stripKind({ intExt: "INT", dayNight: "NOCHE" })).toBe("int-night");
    expect(stripKind({ intExt: "EXT", dayNight: "ANOCHECER" })).toBe("ext-night");
  });

  it("numera el reparto por número de escenas", () => {
    const cast = castList(createSampleDocument());
    expect(cast.length).toBeGreaterThan(0);
    expect(cast.map((c) => c.id)).toEqual(cast.map((_, i) => i + 1));
    for (let i = 1; i < cast.length; i++) expect(cast[i - 1].scenes).toBeGreaterThanOrEqual(cast[i].scenes);
  });

  it("hace una hoja de desglose por escena con el reparto numerado", () => {
    const doc = createSampleDocument();
    const sheets = breakdownSheets(doc);
    expect(sheets).toHaveLength(deriveScenes(doc).length);
    const withCast = sheets.find((s) => s.cast.length)!;
    expect(withCast.items.Reparto[0]).toMatch(/^\d+\. /);
  });

  it("calcula los códigos del DOOD (SW, W, WF, SWF, H)", () => {
    const doc = doc3();
    const { days, rows } = dood(doc);
    expect(days).toHaveLength(3);
    for (const r of rows) {
      const worked = r.codes.map((c, i) => (c && c !== "H" ? i : -1)).filter((i) => i >= 0);
      expect(worked.length).toBe(r.work);
      if (worked.length === 1) expect(r.codes[worked[0]]).toBe("SWF");
      else if (worked.length > 1) {
        expect(r.codes[worked[0]]).toBe("SW");
        expect(r.codes[worked.at(-1)!]).toBe("WF");
        for (let i = worked[0] + 1; i < worked.at(-1)!; i++) expect(["W", "H"]).toContain(r.codes[i]);
      }
      expect(r.total).toBe(r.work + r.hold);
    }
  });

  it("monta la hoja de citación con horas por defecto y personalizadas", () => {
    const doc = doc3();
    const first = callSheet(doc, "d1")!;
    expect(first.dayNumber).toBe(1);
    expect(first.totalDays).toBe(3);
    expect(first.next?.day.id).toBe("d2");
    if (first.cast.length) {
      const name = first.cast[0].member.name;
      expect(first.cast[0].call).toBe("07:00");
      const edited = { ...doc, days: doc.days.map((d) => (d.id === "d1" ? { ...d, calls: { [name]: { call: "06:15" } } } : d)) };
      expect(callSheet(edited, "d1")!.cast[0].call).toBe("06:15");
    }
    expect(callSheet(doc, "no-existe")).toBeNull();
  });
});

describe("hojas de cálculo", () => {
  it("genera un XLSX válido con una hoja por informe", async () => {
    const doc = doc3();
    const books = allReports(doc);
    expect(books.map((b) => b.name)).toEqual(["Escenas", "Personajes", "Localizaciones", "Desglose", "Plan de rodaje", "DOOD"]);
    const blob = await xlsxBlob(books);
    const buf = await new Promise<ArrayBuffer>((ok) => { const r = new FileReader(); r.onload = () => ok(r.result as ArrayBuffer); r.readAsArrayBuffer(blob); });
    const zip = await JSZip.loadAsync(buf);
    const wb = await zip.file("xl/workbook.xml")!.async("string");
    expect(wb).toContain('name="Plan de rodaje"');
    const sheet6 = await zip.file("xl/worksheets/sheet6.xml")!.async("string");
    expect(sheet6).toMatch(/SW/);
    expect(await zip.file("[Content_Types].xml")!.async("string")).toContain("spreadsheetml");
    expect(doodSheet(doc).rows.every((r) => typeof r[0] === "number")).toBe(true);
  });

  it("escapa el CSV con punto y coma y BOM", () => {
    const csv = toCsv({ name: "x", headers: ["a", "b"], rows: [["uno; dos", 'di "hola"'], [1, null]] });
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('a;b\r\n"uno; dos";"di ""hola"""\r\n1;');
  });
});
