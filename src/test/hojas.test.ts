import { describe, expect, it } from "vitest";
import { Calc, FErr, shiftRefs, translate } from "@/apps/hojas/lib/formula";
import { parseInput } from "@/apps/hojas/lib/format";
import { sheetFrom, type Workbook } from "@/apps/hojas/lib/model";
import { fill, shiftAxis, sortRect } from "@/apps/hojas/lib/ops";

const book = (...sheets: ReturnType<typeof sheetFrom>[]): Workbook => ({ id: "b", title: "t", sheets, active: 0, createdAt: "", updatedAt: "" });
const calc1 = (data: (string | number | null)[][]) => new Calc(book(sheetFrom("Hoja1", data)));
const ev = (f: string, data: (string | number | null)[][] = []) => new Calc(book(sheetFrom("Hoja1", data))).evaluate(f, 0);

describe("Cajal · fórmulas", () => {
  it("aritmética con precedencia de Excel", () => {
    expect(ev("=1+2*3")).toBe(7);
    expect(ev("=(1+2)*3")).toBe(9);
    expect(ev("=-2^2")).toBe(4);
    expect(ev("=2^3^2")).toBe(64);
    expect(ev("=50%")).toBe(0.5);
    expect(ev('="a"&"b"&1')).toBe("ab1");
    expect(ev("=1/0")).toEqual(new FErr("#DIV/0!"));
  });
  it("referencias, rangos y funciones en español e inglés", () => {
    const d = [[1, 2, 3], [4, 5, 6], ["x", null, "=SUMA(A1:C2)"]];
    const c = calc1(d);
    expect(c.value(0, 2, 2)).toBe(21);
    expect(ev("=SUM(A1:C1)", d)).toBe(6);
    expect(ev("=PROMEDIO(A1:A2;B1)", d)).toBeCloseTo(7 / 3);
    expect(ev("=CONTAR(A1:A3)", d)).toBe(2);
    expect(ev("=CONTARA(A1:C3)", d)).toBe(8);
    expect(ev("=SI(A1>0;\"sí\";\"no\")", d)).toBe("sí");
    expect(ev("=IF(A1>5,1,2)", d)).toBe(2);
    expect(ev("=SUM(A:A)", d)).toBe(5);
    expect(ev("=$A$1+B$2", d)).toBe(6);
  });
  it("búsquedas y condicionales", () => {
    const d = [["pan", 2], ["leche", 1.5], ["pan", 3], ["café", 7]];
    expect(ev('=BUSCARV("leche";A1:B4;2;FALSO)', d)).toBe(1.5);
    expect(ev('=SUMAR.SI(A1:A4;"pan";B1:B4)', d)).toBe(5);
    expect(ev('=CONTAR.SI(B1:B4;">2")', d)).toBe(2);
    expect(ev('=INDICE(B1:B4;COINCIDIR("café";A1:A4;0))', d)).toBe(7);
    expect(ev('=BUSCARX("pan";A1:A4;B1:B4)', d)).toBe(2);
    expect(ev('=SI.ERROR(BUSCARV("té";A1:B4;2;0);"—")', d)).toBe("—");
    expect(ev('=CONTAR.SI(A1:A4;"p*")', d)).toBe(2);
  });
  it("referencias a otras hojas y circulares", () => {
    const b = book(sheetFrom("Datos", [[10, 20]]), sheetFrom("Mi resumen", [["=Datos!A1+Datos!B1", "='Mi resumen'!A1*2", "=C1"]]));
    const c = new Calc(b);
    expect(c.value(1, 0, 0)).toBe(30);
    expect(c.value(1, 0, 1)).toBe(60);
    expect(c.value(1, 0, 2)).toEqual(new FErr("#CIRC!"));
    expect(c.evaluate("=NOEXISTE(1)", 0)).toEqual(new FErr("#NAME?"));
  });
  it("fechas y texto", () => {
    expect(ev("=FECHA(2026;1;1)")).toBe(46023);
    expect(ev("=AÑO(46023)")).toBe(2026);
    expect(ev('=MAYUSC("ñandú")')).toBe("ÑANDÚ");
    expect(ev('=EXTRAE("Gremio";2;3)')).toBe("rem");
    expect(ev("=REDONDEAR(2,345;2)".replace("2,345", "2.345"))).toBe(2.35);
  });
  it("copiar desplaza referencias relativas", () => {
    expect(translate("=A1+$B$1+C$2+$D3", 2, 1)).toBe("=B3+$B$1+D$2+$D5");
    expect(translate("=A1", -1, 0)).toBe("=#REF!");
    expect(translate("=SUMA(Datos!A1:A3)", 1, 0)).toBe("=SUMA(Datos!A2:A4)");
  });
  it("insertar y borrar filas ajusta las fórmulas", () => {
    expect(shiftRefs("=SUM(A1:A5)+B7", "H", "H", "r", 2, 1)).toBe("=SUM(A1:A6)+B8");
    expect(shiftRefs("=A3", "H", "H", "r", 2, -1)).toBe("=#REF!");
    expect(shiftRefs("=SUM(A1:A5)", "H", "H", "r", 2, -2)).toBe("=SUM(A1:A3)");
    const b = shiftAxis(book(sheetFrom("H", [[1], [2], ["=A1+A2"]])), 0, "r", 0, 1);
    expect(b.sheets[0].cells["3,0"].v).toBe("=A2+A3");
    expect(new Calc(b).value(0, 3, 0)).toBe(3);
  });
  it("rellenar series y ordenar", () => {
    const s = sheetFrom("H", [[1], [2]]);
    fill(s, { r0: 0, c0: 0, r1: 1, c1: 0 }, { r0: 0, c0: 0, r1: 4, c1: 0 });
    expect(s.cells["4,0"].v).toBe("5");
    const t = sheetFrom("H", [["b", 2], ["a", 1], ["c", 3]]);
    const b = book(t);
    sortRect(t, { r0: 0, c0: 0, r1: 2, c1: 1 }, 0, true, new Calc(b), 0);
    expect(t.cells["0,0"].v).toBe("a");
    expect(t.cells["2,1"].v).toBe("3");
  });
  it("lee números en formato español", () => {
    expect(parseInput("1.234,5")).toEqual({ v: "1234.5", fmt: undefined });
    expect(parseInput("15 %")).toEqual({ v: "0.15", fmt: "percent" });
    expect(parseInput("20 €")).toEqual({ v: "20", fmt: "currency" });
    expect(parseInput("3/4/2026").fmt).toBe("date");
    expect(parseInput("hola")).toEqual({ v: "hola" });
  });
});

describe("Cajal · XLSX", () => {
  it("exporta e importa fórmulas, valores y formatos", async () => {
    const { buildXlsx, importXlsx } = await import("@/apps/hojas/lib/xlsx");
    const b = book(sheetFrom("Ventas", [["Mes", "Importe"], ["Enero", 1200], ["Febrero", 0.15], ["Total", "=SUMA(B2:B3)"], ["", "=SI(B4>1000;VERDADERO;FALSO)"]], { "A1:B1": { b: true, bg: "#DCE5CD" }, B3: { fmt: "percent" } }));
    const z = await buildXlsx(b);
    const buf = await z.generateAsync({ type: "arraybuffer" });
    const xml = await z.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(xml).toContain("<f>SUM(B2:B3)</f><v>1200.15</v>");
    expect(xml).toContain("<f>IF(B4&gt;1000,TRUE,FALSE)</f>");
    const back = await importXlsx(buf, "x");
    const s = back.sheets[0];
    expect(s.name).toBe("Ventas");
    expect(s.cells["3,1"].v).toBe("=SUM(B2:B3)");
    expect(s.cells["0,0"].st?.b).toBe(true);
    expect(s.cells["0,0"].st?.bg).toBe("#DCE5CD");
    expect(s.cells["2,1"].st?.fmt).toBe("percent");
    expect(new Calc(back).value(0, 3, 1)).toBeCloseTo(1200.15);
  });
});

import { chartData, currentRegion, niceTicks } from "@/apps/hojas/lib/chart";

describe("Cajal · gráficos", () => {
  const data = [["Mes", "Libros", "Guiones"], ["Enero", 10, 4], ["Febrero", 12, "=B3/2"], ["Marzo", null, 7]];
  it("lee cabeceras, categorías y fórmulas del rango", () => {
    const b = book(sheetFrom("Datos", data));
    const d = chartData({ id: "g", type: "column", range: "A1:C4", x: 0, y: 0, w: 400, h: 300 }, b.sheets[0], 0, new Calc(b))!;
    expect(d.categories).toEqual(["Enero", "Febrero", "Marzo"]);
    expect(d.series.map((s) => s.name)).toEqual(["Libros", "Guiones"]);
    expect(d.series[1].values).toEqual([4, 6, 7]);
    expect(d.series[0].values[2]).toBeNull();
  });
  it("series en filas, región actual y escala", () => {
    const b = book(sheetFrom("Datos", data));
    const d = chartData({ id: "g", type: "line", range: "A1:C4", byRow: true, x: 0, y: 0, w: 400, h: 300 }, b.sheets[0], 0, new Calc(b))!;
    expect(d.categories).toEqual(["Libros", "Guiones"]);
    expect(d.series.map((s) => s.name)).toEqual(["Enero", "Febrero", "Marzo"]);
    expect(currentRegion(b.sheets[0], 1, 1)).toEqual({ r0: 0, c0: 0, r1: 3, c1: 2 });
    expect(niceTicks(0, 13)).toEqual([0, 5, 10, 15]);
  });
  it("al insertar filas el rango del gráfico se desplaza", () => {
    const s = sheetFrom("Datos", data);
    s.charts = [{ id: "g", type: "column", range: "A1:C4", x: 0, y: 0, w: 400, h: 300 }];
    const b2 = shiftAxis(book(s), 0, "r", 0, 2);
    expect(b2.sheets[0].charts![0].range).toBe("A3:C6");
  });
});

import { checkValue, evalCond, expandToMerges, hiddenRows, mergeMap } from "@/apps/hojas/lib/features";

describe("Cajal · combinar, formato condicional, filtros y validación", () => {
  const datos = [["Mes", "Ventas"], ["Enero", 10], ["Febrero", 30], ["Marzo", 20], ["Abril", 30]];
  it("celdas combinadas y selección ampliada", () => {
    const s = sheetFrom("H", datos);
    s.merges = ["A1:B1"];
    const m = mergeMap(s);
    expect(m.covered.has("0,1")).toBe(true);
    expect(expandToMerges({ r0: 0, c0: 1, r1: 2, c1: 1 }, m.list)).toEqual({ r0: 0, c0: 0, r1: 2, c1: 1 });
  });
  it("reglas: mayor que, duplicados, los N mayores y escala", () => {
    const s = sheetFrom("H", datos);
    s.cond = [
      { id: "1", range: "B2:B5", type: "gt", a: "15", style: { bg: "#FF0000" } },
      { id: "2", range: "B2:B5", type: "dup", style: { b: true } },
      { id: "3", range: "B2:B5", type: "top", a: "1", style: { color: "#00FF00" } },
      { id: "4", range: "B2:B5", type: "scale", colors: ["#000000", "#FFFFFF"] },
    ];
    const b = book(s);
    const out = evalCond(s, 0, new Calc(b));
    expect(out.get("1,1")?.bg).toBe("#000000");
    expect(out.get("2,1")).toMatchObject({ bg: "#FF0000", b: true, color: "#00FF00" });
    expect(out.get("3,1")?.bg).toBe("#FF0000");
    expect(out.get("3,1")?.b).toBeUndefined();
  });
  it("el filtro oculta filas y la validación comprueba valores", () => {
    const s = sheetFrom("H", datos);
    s.filter = { range: "A1:B5", hide: { 0: ["Febrero", "Abril"] } };
    const calc = new Calc(book(s));
    expect([...hiddenRows(s, 0, calc)].sort()).toEqual([2, 4]);
    const lista = { id: "v", range: "C2:C5", type: "list" as const, list: "Sí, No", strict: true };
    expect(checkValue(lista, "sí", "sí", s, 0, calc)).toBeNull();
    expect(checkValue(lista, "Quizá", "Quizá", s, 0, calc)).toMatch(/Sí, No/);
    const num = { id: "n", range: "C2:C5", type: "integer" as const, min: "1", max: "10", strict: true };
    expect(checkValue(num, 5, "5", s, 0, calc)).toBeNull();
    expect(checkValue(num, 5.5, "5,5", s, 0, calc)).not.toBeNull();
    expect(checkValue(num, 11, "11", s, 0, calc)).not.toBeNull();
  });
  it("todo ello pasa por XLSX y vuelve", async () => {
    const { buildXlsx, importXlsx } = await import("@/apps/hojas/lib/xlsx");
    const s = sheetFrom("H", [["Título"], ...datos]);
    s.merges = ["A1:B1"];
    s.filter = { range: "A2:B6", hide: { 0: ["Marzo"] } };
    s.cond = [{ id: "1", range: "B3:B6", type: "between", a: "15", b: "25", style: { bg: "#FBDDDA", color: "#9C1C14" } }, { id: "2", range: "B3:B6", type: "bar", colors: ["#2F6BC4"] }];
    s.valid = [{ id: "v", range: "C3:C6", type: "list", list: "Pendiente, Hecho", strict: false, msg: "Elige una" }];
    const z = await buildXlsx(book(s));
    const xml = await z.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(xml).toContain('<mergeCell ref="A1:B1"/>');
    expect(xml).toContain('<autoFilter ref="A2:B6">');
    expect(xml).toContain('hidden="1"');
    expect(xml).toContain('operator="between"');
    expect(xml).toContain("<formula1>&quot;Pendiente,Hecho&quot;</formula1>");
    const back = (await importXlsx(await z.generateAsync({ type: "arraybuffer" }), "x")).sheets[0];
    expect(back.merges).toEqual(["A1:B1"]);
    expect(back.filter).toEqual({ range: "A2:B6", hide: { 0: ["Marzo"] } });
    expect(back.cond?.map((c) => c.type)).toEqual(["between", "bar"]);
    expect(back.cond?.[0]).toMatchObject({ a: "15", b: "25", style: { bg: "#FBDDDA", color: "#9C1C14" } });
    expect(back.valid?.[0]).toMatchObject({ type: "list", list: "Pendiente, Hecho", strict: false, msg: "Elige una" });
  });
});
