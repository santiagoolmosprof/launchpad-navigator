import { describe, expect, it } from "vitest";
import { Calc, FErr, FUNCTION_NAMES } from "@/apps/hojas/lib/formula";
import { sheetFrom, type Workbook } from "@/apps/hojas/lib/model";
import { copyRect, dedupeRect, pasteClip, shiftAxis, sortRectBy } from "@/apps/hojas/lib/ops";
import { applyBorders } from "@/apps/hojas/components/BorderMenu";
import { FUNCTIONS } from "@/apps/hojas/lib/fninfo";
import { nameError } from "@/apps/hojas/components/Dialogs";

const book = (...sheets: ReturnType<typeof sheetFrom>[]): Workbook => ({ id: "b", title: "t", sheets, active: 0, createdAt: "", updatedAt: "" });
const ev = (f: string, data: (string | number | null)[][] = [], b?: Partial<Workbook>) => new Calc({ ...book(sheetFrom("Hoja1", data)), ...b }).evaluate(f, 0);

describe("Cajal · funciones nuevas", () => {
  it("matemáticas, estadística y texto", () => {
    expect(ev("=REDONDEAR.MAS(2.1;0)")).toBe(3);
    expect(ev("=MULTIPLO.SUPERIOR(7;5)")).toBe(10);
    expect(ev("=M.C.D(12;18)")).toBe(6);
    expect(ev("=NUMERO.ROMANO(2026)")).toBe("MMXXVI");
    expect(ev("=MEDIANA(1;3;2;10)")).toBe(2.5);
    expect(ev('=TEXTOANTES("ana@gremio.app";"@")')).toBe("ana");
    expect(ev('=TEXTO(0.256;"0,0%")')).toBe("25,6%");
    expect(ev("=SUBTOTALES(9;A1:A3)", [[1], [2], [3]])).toBe(6);
  });
  it("fechas, finanzas y búsqueda", () => {
    expect(ev("=DIA(FECHA.MES(FECHA(2026;1;31);1))")).toBe(28);
    expect(ev("=DIAS.LAB(FECHA(2026;3;2);FECHA(2026;3;6))")).toBe(5);
    expect(ev("=PAGO(0;12;-1200)")).toBeCloseTo(100);
    expect(ev("=TIR(A1:A3)", [[-100], [60], [60]])).toBeCloseTo(0.1307, 3);
    expect(ev("=DESREF(A1;1;1)", [[1, 2], [3, 4]])).toBe(4);
    expect(ev('=INDIRECTO("B2")', [[1, 2], [3, 4]])).toBe(4);
    expect(ev("=SI.ND(1/0;0)")).toEqual(new FErr("#DIV/0!"));
  });
  it("rangos con nombre", () => {
    const d = [[10], [20], [30]];
    expect(ev("=SUMA(Ventas)", d, { names: { Ventas: "=Hoja1!$A$1:$A$3" } })).toBe(60);
    expect(ev("=Ventas2", d)).toEqual(new FErr("#NAME?"));
    expect(nameError("A1", [])).not.toBeNull();
    expect(nameError("Ventas 2026", [])).not.toBeNull();
    expect(nameError("Ventas_2026", ["ventas_2026"])).not.toBeNull();
    expect(nameError("Ventas_2026", [])).toBeNull();
  });
  it("el catálogo solo lista funciones que existen", () => {
    const known = new Set(FUNCTION_NAMES);
    for (const f of FUNCTIONS) { expect(known.has(f.es), f.es).toBe(true); expect(known.has(f.en), f.en).toBe(true); }
  });
});

describe("Cajal · datos", () => {
  it("ordena por varias columnas y quita duplicados", () => {
    const s = sheetFrom("Hoja1", [["Zona", "Ventas"], ["Sur", 5], ["Norte", 7], ["Sur", 9], ["Norte", 7]]);
    const b = book(s);
    sortRectBy(s, { r0: 0, c0: 0, r1: 4, c1: 1 }, [{ col: 0, asc: true }, { col: 1, asc: false }], new Calc(b), 0, true);
    expect([1, 2, 3, 4].map((r) => `${s.cells[`${r},0`].v}${s.cells[`${r},1`].v}`)).toEqual(["Norte7", "Norte7", "Sur9", "Sur5"]);
    const n = dedupeRect(s, { r0: 0, c0: 0, r1: 4, c1: 1 }, [0, 1], new Calc(b), 0, true);
    expect(n).toBe(1);
    expect(s.cells["4,0"]).toBeUndefined();
  });
  it("copiar y pegar lleva combinaciones, reglas y validaciones", () => {
    const s = sheetFrom("Hoja1", [["a", null], [1, 2]]);
    s.merges = ["A1:B1"];
    s.cond = [{ id: "r", range: "A2:B2", type: "gt", a: "1", style: { bg: "#FF0000" } }];
    s.valid = [{ id: "v", range: "A2", type: "number", strict: true }];
    const clip = copyRect(s, { r0: 0, c0: 0, r1: 1, c1: 1 });
    pasteClip(s, clip, { r0: 5, c0: 2, r1: 5, c1: 2 }, "all");
    expect(s.merges).toContain("C6:D6");
    expect(s.cond?.some((r) => r.range === "C7:D7")).toBe(true);
    expect(s.valid?.some((v) => v.range === "C7")).toBe(true);
  });
  it("los filtros y las filas ocultas siguen a sus columnas al insertar", () => {
    const s = sheetFrom("Hoja1", [["A", "B", "C"], [1, 2, 3]]);
    s.filter = { range: "A1:C2", hide: { 2: ["3"] } };
    s.hideC = [2];
    s.hideR = [1];
    const b = shiftAxis(book(s), 0, "c", 1, 1);
    expect(b.sheets[0].filter?.hide[3]).toEqual(["3"]);
    expect(b.sheets[0].hideC).toEqual([3]);
    const b2 = shiftAxis(b, 0, "r", 0, 2);
    expect(b2.sheets[0].hideR).toEqual([3]);
  });
  it("bordes: exterior, interiores y quitar", () => {
    const s = sheetFrom("Hoja1", [[1, 2], [3, 4]]);
    applyBorders(s, { r0: 0, c0: 0, r1: 1, c1: 1 }, "outer", "thick #C6413A");
    expect(s.cells["0,0"].st?.bd).toMatchObject({ t: "thick #C6413A", l: "thick #C6413A" });
    expect(s.cells["0,0"].st?.bd?.r).toBeUndefined();
    applyBorders(s, { r0: 0, c0: 0, r1: 1, c1: 1 }, "inner", "thin");
    expect(s.cells["0,0"].st?.bd?.r).toBe("thin");
    applyBorders(s, { r0: 0, c0: 0, r1: 1, c1: 1 }, "none", "thin");
    expect(s.cells["1,1"].st?.bd).toBeUndefined();
  });
});

describe("Cajal · XLSX ampliado", () => {
  it("ida y vuelta de bordes, fuentes, notas, ocultas, pestaña, página, nombres y gráficos", async () => {
    const { buildXlsx, importXlsx } = await import("@/apps/hojas/lib/xlsx");
    const s = sheetFrom("Datos", [["Mes", "Ventas"], ["Ene", 10], ["Feb", 20], ["Mar", 30]]);
    s.cells["0,0"].st = { b: true, fs: 14, ff: "serif", va: "middle", bd: { b: "double #2F6BC4", t: "thin" } };
    s.cells["1,1"] = { ...s.cells["1,1"], n: "Revisar" };
    s.hideR = [2]; s.hideC = [3]; s.tab = "#2E8A2A";
    s.print = { landscape: true, fit: "width", grid: true, repeat: 1, area: "A1:B4", header: "Informe", footer: "Página {página} de {páginas}" };
    s.charts = [{ id: "c", type: "column", range: "A1:B4", title: "Ventas", x: 300, y: 20, w: 400, h: 260 }];
    const b: Workbook = { ...book(s), names: { Ventas: "=Datos!$B$2:$B$4" } };
    const z = await buildXlsx(b);
    expect(Object.keys(z.files)).toEqual(expect.arrayContaining(["xl/charts/chart1.xml", "xl/drawings/drawing1.xml", "xl/comments1.xml", "xl/drawings/vmlDrawing1.vml"]));
    const back = await importXlsx(await z.generateAsync({ type: "arraybuffer" }), "x");
    const t = back.sheets[0];
    expect(t.cells["0,0"].st).toMatchObject({ b: true, fs: 14, ff: "serif", va: "middle", bd: { b: "double #2F6BC4", t: "thin" } });
    expect(t.cells["1,1"].n).toBe("Revisar");
    expect(t.hideR).toEqual([2]);
    expect(t.hideC).toEqual([3]);
    expect(t.tab).toBe("#2E8A2A");
    expect(t.print).toMatchObject({ landscape: true, fit: "width", grid: true, repeat: 1, area: "A1:B4", header: "Informe", footer: "Página {página} de {páginas}" });
    expect(back.names).toEqual({ Ventas: "=Datos!$B$2:$B$4" });
    expect(t.charts?.[0]).toMatchObject({ type: "column", range: "A1:B4", title: "Ventas" });
    expect(new Calc(back).evaluate("=SUMA(Ventas)", 0)).toBe(60);
  });
});
