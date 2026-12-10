/**
 * Celdas combinadas, formato condicional, filtros y validación de datos: lo que se calcula a partir
 * de la hoja para dibujarla y para comprobar lo que escribe el usuario.
 */
import { tt } from "@/suite/i18n";
import { display, parseInput } from "./format";
import { FErr, type Calc, type Scalar } from "./formula";
import { key, parseRange, type CondRule, type CondStyle, type Rect, type Sheet, type Validation } from "./model";
import { usedRange } from "./ops";

/* ───────────── Celdas combinadas ───────────── */

export type MergeMap = { at: Map<string, Rect>; covered: Map<string, Rect>; list: Rect[] };

export function mergeMap(sheet: Sheet): MergeMap {
  const at = new Map<string, Rect>(), covered = new Map<string, Rect>(), list: Rect[] = [];
  for (const m of sheet.merges ?? []) {
    const q = parseRange(m);
    if (!q || (q.r0 === q.r1 && q.c0 === q.c1)) continue;
    list.push(q);
    at.set(key(q.r0, q.c0), q);
    for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) if (r !== q.r0 || c !== q.c0) covered.set(key(r, c), q);
  }
  return { at, covered, list };
}

/** Amplía un rango para que contenga enteras las celdas combinadas que toca. */
export function expandToMerges(q: Rect, list: Rect[]): Rect {
  let r = { ...q }, changed = true;
  while (changed) {
    changed = false;
    for (const m of list) {
      if (m.r1 < r.r0 || m.r0 > r.r1 || m.c1 < r.c0 || m.c0 > r.c1) continue;
      const n = { r0: Math.min(r.r0, m.r0), c0: Math.min(r.c0, m.c0), r1: Math.max(r.r1, m.r1), c1: Math.max(r.c1, m.c1) };
      if (n.r0 !== r.r0 || n.c0 !== r.c0 || n.r1 !== r.r1 || n.c1 !== r.c1) { r = n; changed = true; }
    }
  }
  return r;
}

/* ───────────── Rangos de uso ───────────── */

/** Recorta un rango (que puede ser enorme, como «A:A» o «A1:Z1000») a la zona con datos. */
function clampToUsed(q: Rect, sheet: Sheet): Rect | null {
  const u = usedRange(sheet);
  if (!u) return null;
  const r = { r0: q.r0, c0: q.c0, r1: Math.min(q.r1, u.r1), c1: Math.min(q.c1, u.c1) };
  return r.r1 < r.r0 || r.c1 < r.c0 ? null : r;
}

const num = (v: Scalar): number | null => (typeof v === "number" ? v : typeof v === "boolean" ? null : null);
const text = (v: Scalar) => (v === null ? "" : v instanceof FErr ? v.code : typeof v === "number" ? String(v) : String(v));

/** Valor de un parámetro de regla: número, texto o fórmula evaluada en la hoja. */
function operand(a: string | undefined, si: number, calc: Calc): Scalar {
  if (a === undefined || a === "") return null;
  if (a.startsWith("=")) return calc.evaluate(a, si);
  const n = parseInput(a, undefined).v;
  return /^-?\d+(\.\d+)?$/.test(n) ? Number(n) : a;
}

/* ───────────── Formato condicional ───────────── */

export type CondResult = CondStyle & { bar?: { frac: number; zero: number; color: string } };

const mix = (a: string, b: string, t: number) => {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return `#${A.map((x, i) => Math.round(x + (B[i] - x) * t).toString(16).padStart(2, "0")).join("")}`;
};

/** Calcula, celda a celda, el estilo que aplican las reglas (la primera regla que cumple gana en cada propiedad). */
export function evalCond(sheet: Sheet, si: number, calc: Calc): Map<string, CondResult> {
  const out = new Map<string, CondResult>();
  for (const rule of sheet.cond ?? []) {
    const q0 = parseRange(rule.range);
    const q = q0 && clampToUsed(q0, sheet);
    if (!q) continue;
    const cells: { k: string; v: Scalar }[] = [];
    for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) cells.push({ k: key(r, c), v: calc.value(si, r, c) });
    const nums = cells.map((x) => num(x.v)).filter((x): x is number => x !== null);
    const apply = (k: string, st: CondResult) => {
      const cur = out.get(k) ?? {};
      out.set(k, { bg: cur.bg ?? st.bg, color: cur.color ?? st.color, b: cur.b ?? st.b, bar: cur.bar ?? st.bar });
    };
    const style = rule.style ?? {};
    const a = operand(rule.a, si, calc), b = operand(rule.b, si, calc);

    if (rule.type === "scale" || rule.type === "bar") {
      if (!nums.length) continue;
      const lo = Math.min(...nums), hi = Math.max(...nums);
      const colors = rule.colors?.length ? rule.colors : rule.type === "bar" ? ["#2F6BC4"] : ["#F8696B", "#FFEB84", "#63BE7B"];
      for (const x of cells) {
        const n = num(x.v);
        if (n === null) continue;
        const t = hi === lo ? 1 : (n - lo) / (hi - lo);
        if (rule.type === "bar") {
          const base = Math.min(0, lo), top = Math.max(0, hi), span = top - base || 1;
          apply(x.k, { bar: { frac: (n - base) / span, zero: (0 - base) / span, color: colors[0] } });
        } else if (colors.length >= 3) apply(x.k, { bg: t < 0.5 ? mix(colors[0], colors[1], t * 2) : mix(colors[1], colors[2], (t - 0.5) * 2) });
        else apply(x.k, { bg: mix(colors[0], colors[1] ?? colors[0], t) });
      }
      continue;
    }

    let test: (v: Scalar) => boolean;
    const sorted = [...nums].sort((x, y) => y - x);
    const avg = nums.length ? nums.reduce((s, x) => s + x, 0) / nums.length : 0;
    const counts = new Map<string, number>();
    if (rule.type === "dup" || rule.type === "unique") for (const x of cells) { const t = text(x.v).toLowerCase(); if (t) counts.set(t, (counts.get(t) ?? 0) + 1); }
    const cmp = (v: Scalar, w: Scalar) => {
      if (typeof v === "number" && typeof w === "number") return v - w;
      return text(v).localeCompare(text(w), undefined, { sensitivity: "base" });
    };
    const N = Math.max(1, Math.floor(typeof a === "number" ? a : 10));
    switch (rule.type) {
      case "gt": test = (v) => v !== null && a !== null && cmp(v, a) > 0; break;
      case "lt": test = (v) => v !== null && a !== null && cmp(v, a) < 0; break;
      case "between": test = (v) => typeof v === "number" && typeof a === "number" && typeof b === "number" && v >= Math.min(a, b) && v <= Math.max(a, b); break;
      case "eq": test = (v) => v !== null && cmp(v, a) === 0; break;
      case "neq": test = (v) => v !== null && cmp(v, a) !== 0; break;
      case "contains": test = (v) => !!a && text(v).toLowerCase().includes(text(a).toLowerCase()); break;
      case "notContains": test = (v) => v !== null && !text(v).toLowerCase().includes(text(a).toLowerCase()); break;
      case "blank": test = (v) => v === null || v === ""; break;
      case "notBlank": test = (v) => v !== null && v !== ""; break;
      case "dup": test = (v) => (counts.get(text(v).toLowerCase()) ?? 0) > 1; break;
      case "unique": test = (v) => (counts.get(text(v).toLowerCase()) ?? 0) === 1; break;
      case "top": { const lim = sorted[Math.min(N, sorted.length) - 1]; test = (v) => typeof v === "number" && v >= lim; break; }
      case "bottom": { const lim = sorted[Math.max(0, sorted.length - N)]; test = (v) => typeof v === "number" && v <= lim; break; }
      case "above": test = (v) => typeof v === "number" && v > avg; break;
      case "below": test = (v) => typeof v === "number" && v < avg; break;
      default: test = () => false;
    }
    for (const x of cells) if (test(x.v)) apply(x.k, style);
  }
  return out;
}

/** Descripción corta de una regla para la lista del panel. */
export function describeRule(r: CondRule): string {
  const a = r.a ?? "", b = r.b ?? "";
  switch (r.type) {
    case "gt": return tt("Mayor que {0}", a);
    case "lt": return tt("Menor que {0}", a);
    case "between": return tt("Entre {0} y {1}", a, b);
    case "eq": return tt("Igual a {0}", a);
    case "neq": return tt("Distinto de {0}", a);
    case "contains": return tt("Contiene «{0}»", a);
    case "notContains": return tt("No contiene «{0}»", a);
    case "blank": return tt("Vacía");
    case "notBlank": return tt("No vacía");
    case "dup": return tt("Valores duplicados");
    case "unique": return tt("Valores únicos");
    case "top": return tt("Los {0} mayores", a || "10");
    case "bottom": return tt("Los {0} menores", a || "10");
    case "above": return tt("Por encima de la media");
    case "below": return tt("Por debajo de la media");
    case "scale": return tt("Escala de color");
    case "bar": return tt("Barras de datos");
  }
}

/* ───────────── Filtros ───────────── */

/** Rango efectivo del filtro: el guardado, ampliado hacia abajo mientras haya datos debajo. */
export function filterRange(sheet: Sheet): Rect | null {
  const q = sheet.filter && parseRange(sheet.filter.range);
  if (!q) return null;
  let r1 = q.r1;
  const has = (r: number) => { for (let c = q.c0; c <= q.c1; c++) if (sheet.cells[key(r, c)]?.v) return true; return false; };
  while (has(r1 + 1) && r1 - q.r1 < 100000) r1++;
  // una fila final de totales no se filtra ni se ordena con los datos
  if (r1 - q.r0 > 1 && /^(total|totales|suma|sum)\b/i.test((sheet.cells[key(r1, q.c0)]?.v ?? "").trim())) r1--;
  return { ...q, r1 };
}

/** Texto con el que se compara cada celda en el filtro (el valor tal como se ve). */
export const filterText = (sheet: Sheet, si: number, calc: Calc, r: number, c: number) => display(calc.value(si, r, c), sheet.cells[key(r, c)]?.st);

export function hiddenRows(sheet: Sheet, si: number, calc: Calc, skipOff?: number): Set<number> {
  const out = new Set<number>();
  const q = filterRange(sheet);
  const hide = sheet.filter?.hide ?? {};
  const cols = Object.entries(hide).filter(([k, v]) => v.length && Number(k) !== skipOff).map(([k, v]) => [Number(k), new Set(v)] as const);
  if (!q || !cols.length) return out;
  for (let r = q.r0 + 1; r <= q.r1; r++) {
    for (const [off, set] of cols) if (set.has(filterText(sheet, si, calc, r, q.c0 + off))) { out.add(r); break; }
  }
  return out;
}

/**
 * Valores distintos de una columna del filtro, con cuántas veces aparecen.
 * Con `visibleOnly`, como en Excel, solo cuentan las filas que dejan ver los filtros de las otras columnas.
 */
export function columnValues(sheet: Sheet, si: number, calc: Calc, c: number, visibleOnly = false): { text: string; n: number; num: number | null }[] {
  const q = filterRange(sheet);
  if (!q) return [];
  const skip = visibleOnly ? hiddenRows(sheet, si, calc, c - q.c0) : null;
  const m = new Map<string, { n: number; num: number | null }>();
  for (let r = q.r0 + 1; r <= q.r1; r++) {
    if (skip?.has(r)) continue;
    const t = filterText(sheet, si, calc, r, c);
    const v = calc.value(si, r, c);
    const e = m.get(t);
    if (e) e.n++; else m.set(t, { n: 1, num: typeof v === "number" ? v : null });
  }
  return [...m.entries()].map(([text, x]) => ({ text, ...x })).sort((a, b) => (a.text === "" ? 1 : b.text === "" ? -1 : a.num !== null && b.num !== null ? a.num - b.num : a.text.localeCompare(b.text, undefined, { numeric: true })));
}

/* ───────────── Validación de datos ───────────── */

export function validationAt(sheet: Sheet, r: number, c: number): Validation | null {
  for (const v of sheet.valid ?? []) { const q = parseRange(v.range); if (q && r >= q.r0 && r <= q.r1 && c >= q.c0 && c <= q.c1) return v; }
  return null;
}

/** Opciones de una lista: escritas a mano o tomadas de un rango. */
export function listOptions(v: Validation, sheet: Sheet, si: number, calc: Calc): string[] {
  const src = (v.list ?? "").trim();
  if (src.startsWith("=")) {
    const q = parseRange(src.replace(/\$/g, "").replace(/^=.*!/, "="));
    if (!q) return [];
    const out: string[] = [];
    for (let r = q.r0; r <= Math.min(q.r1, q.r0 + 500); r++) for (let c = q.c0; c <= q.c1; c++) { const t = filterText(sheet, si, calc, r, c); if (t && !out.includes(t)) out.push(t); }
    return out;
  }
  return src.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
}

/** Comprueba un valor ya calculado. Devuelve el motivo del error o null si es válido. */
export function checkValue(v: Validation, value: Scalar, shown: string, sheet: Sheet, si: number, calc: Calc): string | null {
  if (value === null || value === "") return null;
  const lim = (x?: string) => { if (!x) return null; const o = operand(x, si, calc); return typeof o === "number" ? o : null; };
  const min = lim(v.min), max = lim(v.max);
  const range = (n: number) => (min !== null && n < min) || (max !== null && n > max);
  const between = () => (min !== null && max !== null ? tt("entre {0} y {1}", v.min!, v.max!) : min !== null ? tt("mayor o igual que {0}", v.min!) : max !== null ? tt("menor o igual que {0}", v.max!) : "");
  switch (v.type) {
    case "list": {
      const opts = listOptions(v, sheet, si, calc);
      return opts.some((o) => o.toLowerCase() === shown.toLowerCase() || o.toLowerCase() === text(value).toLowerCase()) ? null : v.msg || tt("Elige un valor de la lista: {0}.", opts.slice(0, 6).join(", ") + (opts.length > 6 ? "…" : ""));
    }
    case "number": return typeof value !== "number" || range(value) ? v.msg || tt("Escribe un número {0}.", between()).replace(" .", ".") : null;
    case "integer": return typeof value !== "number" || !Number.isInteger(value) || range(value) ? v.msg || tt("Escribe un número entero {0}.", between()).replace(" .", ".") : null;
    case "date": return typeof value !== "number" || range(value) ? v.msg || tt("Escribe una fecha {0}.", between()).replace(" .", ".") : null;
    case "length": { const n = text(value).length; return range(n) ? v.msg || tt("El texto debe tener una longitud {0}.", between()) : null; }
  }
}

/** Celdas con datos que no cumplen su validación (se marcan en la cuadrícula). */
export function invalidCells(sheet: Sheet, si: number, calc: Calc): Set<string> {
  const out = new Set<string>();
  for (const v of sheet.valid ?? []) {
    const q0 = parseRange(v.range);
    const q = q0 && clampToUsed(q0, sheet);
    if (!q) continue;
    for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) {
      if (!sheet.cells[key(r, c)]?.v) continue;
      const val = calc.value(si, r, c);
      if (checkValue(v, val, filterText(sheet, si, calc, r, c), sheet, si, calc)) out.add(key(r, c));
    }
  }
  return out;
}
