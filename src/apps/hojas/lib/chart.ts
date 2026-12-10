/**
 * Datos de un gráfico a partir de su rango: categorías (primera columna o fila de textos) y
 * series (una por columna, o por fila), con la cabecera como nombre de cada serie.
 */
import { tt } from "@/suite/i18n";
import { FErr, type Calc, type Scalar } from "./formula";
import { display } from "./format";
import { key, parseRange, type Chart, type Rect, type Sheet } from "./model";

/**
 * Paleta de series validada (daltonismo, contraste y separación entre vecinos), en orden fijo:
 * azul, naranja, verde agua, ocre, rosa, verde, violeta y rojo. Tonos Bauhaus más vivos que los
 * de las apps para que las series se distingan.
 */
export const SERIES_LIGHT = ["#2F6BC4", "#E5732E", "#00A88A", "#E2A300", "#D86C9C", "#2E8A2A", "#6A52C9", "#D2403A"];
export const SERIES_DARK = ["#4A86DE", "#E5732E", "#00A88A", "#C38A08", "#D0669A", "#2FA43A", "#9887EF", "#E05A55"];
export const MAX_SERIES = 8;

export type ChartData = {
  categories: string[];
  series: { name: string; values: (number | null)[]; idx?: number }[];
  folded: boolean;
  /** Cómo se leyó el rango: cabecera, columna de categorías e índice de cada serie (para exportar referencias). */
  layout: { header: boolean; catCol: boolean };
};

export function chartData(chart: Chart, sheet: Sheet, si: number, calc: Calc): ChartData | null {
  const q = parseRange(chart.range);
  if (!q) return null;
  let m: { v: Scalar; t: string }[][] = [];
  for (let r = q.r0; r <= Math.min(q.r1, q.r0 + 500); r++) {
    const row: { v: Scalar; t: string }[] = [];
    for (let c = q.c0; c <= Math.min(q.c1, q.c0 + 60); c++) { const v = calc.value(si, r, c); row.push({ v, t: display(v, sheet.cells[key(r, c)]?.st) }); }
    m.push(row);
  }
  if (chart.byRow) m = m[0].map((_, c) => m.map((row) => row[c]));
  if (!m.length || !m[0].length) return null;
  const isNum = (x: { v: Scalar }) => typeof x.v === "number";
  const isText = (x: { v: Scalar }) => typeof x.v === "string" && x.v !== "";
  const dateCol = sheet.cells[key(q.r0 + 1, q.c0)]?.st?.fmt === "date";
  // ¿La primera fila es cabecera? Si tiene textos y debajo hay números
  const header = m.length > 1 && m[0].some(isText) && m.slice(1).some((row) => row.some(isNum));
  const body = header ? m.slice(1) : m;
  // ¿La primera columna son categorías? Si son textos (o fechas) y hay más columnas
  const catCol = m[0].length > 1 && (body.every((row) => !isNum(row[0]) || dateCol) || (header && m[0][0].t === ""));
  const categories = body.map((row, i) => (catCol ? row[0].t : String(i + 1)));
  const first = catCol ? 1 : 0;
  let series = [];
  for (let c = first; c < m[0].length; c++) {
    const values = body.map((row) => (typeof row[c]?.v === "number" ? (row[c].v as number) : null));
    if (values.every((v) => v === null)) continue;
    series.push({ name: header ? m[0][c].t || tt("Serie {0}", c + 1 - first) : tt("Serie {0}", c + 1 - first), values, idx: c });
  }
  let folded = false;
  if (series.length > MAX_SERIES) {
    // Más de ocho series: el resto se agrupa en «Otras» (nunca se inventan colores)
    const rest = series.slice(MAX_SERIES - 1);
    series = [...series.slice(0, MAX_SERIES - 1), { name: tt("Otras"), values: categories.map((_, i) => rest.reduce((s, x) => s + (x.values[i] ?? 0), 0)) }];
    folded = true;
  }
  return series.length ? { categories, series, folded, layout: { header, catCol } } : null;
}

/** Bloque de datos contiguo alrededor de una celda (como Ctrl+A en Excel). */
export function currentRegion(sheet: Sheet, r: number, c: number): Rect {
  const has = (rr: number, cc: number) => rr >= 0 && cc >= 0 && !!sheet.cells[key(rr, cc)]?.v;
  const q = { r0: r, c0: c, r1: r, c1: c };
  let grew = true;
  while (grew) {
    grew = false;
    const rowHas = (rr: number) => { for (let cc = q.c0 - 1; cc <= q.c1 + 1; cc++) if (has(rr, cc)) return true; return false; };
    const colHas = (cc: number) => { for (let rr = q.r0 - 1; rr <= q.r1 + 1; rr++) if (has(rr, cc)) return true; return false; };
    if (q.r0 > 0 && rowHas(q.r0 - 1)) { q.r0--; grew = true; }
    if (rowHas(q.r1 + 1)) { q.r1++; grew = true; }
    if (q.c0 > 0 && colHas(q.c0 - 1)) { q.c0--; grew = true; }
    if (colHas(q.c1 + 1)) { q.c1++; grew = true; }
    if (q.r1 - q.r0 > 2000 || q.c1 - q.c0 > 200) break;
  }
  return q;
}

/** Valores «bonitos» para el eje: 0, 500, 1.000, 1.500… */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (min === max) { max = min + 1; if (min > 0) min = 0; }
  const span = max - min;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= step0) ?? 10 * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

export const isErrValue = (v: Scalar) => v instanceof FErr;
