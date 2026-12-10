/**
 * Motor de fórmulas de Cajal: analizador léxico, analizador sintáctico (con la precedencia de
 * Excel) y evaluador perezoso con detección de referencias circulares.
 *
 * - Referencias A1, $A$1, rangos A1:B5, columnas A:A, filas 1:3 y otras hojas (Hoja2!A1,
 *   'Mi hoja'!A1:B2).
 * - Funciones con su nombre en inglés y en español (SUM / SUMA, IF / SI, VLOOKUP / BUSCARV…).
 * - Los argumentos se separan con «,» o con «;» (como en el Excel en español).
 * - Errores de Excel: #DIV/0!, #REF!, #NAME?, #VALUE!, #N/A, #NUM! y #CIRC! (circular).
 */
import { colIndex, colName, key, type Sheet, type Workbook } from "./model";
import { fileCode, formatCode } from "./numfmt";
import { locale } from "@/suite/i18n";

/* ───────────── Valores ───────────── */

export class FErr {
  constructor(public code: string) {}
  toString() { return this.code; }
}
export type Scalar = number | string | boolean | null | FErr;
export type Matrix = Scalar[][];
type Val = Scalar | Matrix;

export const ERR = {
  div: () => new FErr("#DIV/0!"),
  ref: () => new FErr("#REF!"),
  name: () => new FErr("#NAME?"),
  value: () => new FErr("#VALUE!"),
  na: () => new FErr("#N/A"),
  num: () => new FErr("#NUM!"),
  circ: () => new FErr("#CIRC!"),
};
const isErr = (v: unknown): v is FErr => v instanceof FErr;
const isMat = (v: Val): v is Matrix => Array.isArray(v);

/* ───────────── Léxico ───────────── */

export type Tok =
  | { t: "num"; v: number; s: string }
  | { t: "str"; v: string; s: string }
  | { t: "ref"; s: string; sheet?: string; a: RefPart; b?: RefPart }
  | { t: "fn"; v: string; s: string }
  | { t: "id"; v: string; s: string }
  | { t: "err"; v: string; s: string }
  | { t: "op"; v: string; s: string }
  | { t: "ws"; s: string };

/** Parte de una referencia: fila y/o columna (ausente en A:A o 1:1) y si son absolutas. */
export type RefPart = { r?: number; c?: number; ra?: boolean; ca?: boolean };

const CELL = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})/;
const COL = /^(\$?)([A-Za-z]{1,3})(?![A-Za-z0-9_(.!])/;
const ROW = /^(\$?)(\d{1,7})/;

function readPart(src: string, i: number, kind: "cell" | "col" | "row"): [RefPart, number] | null {
  const rest = src.slice(i);
  if (kind === "cell") {
    const m = CELL.exec(rest);
    if (!m || /[A-Za-z0-9_(]/.test(rest[m[0].length] ?? "")) return null;
    return [{ c: colIndex(m[2]), ca: !!m[1], r: Number(m[4]) - 1, ra: !!m[3] }, i + m[0].length];
  }
  if (kind === "col") {
    const m = COL.exec(rest);
    return m ? [{ c: colIndex(m[2]), ca: !!m[1] }, i + m[0].length] : null;
  }
  const m = ROW.exec(rest);
  return m && !/[A-Za-z.]/.test(rest[m[0].length] ?? "") ? [{ r: Number(m[2]) - 1, ra: !!m[1] }, i + m[0].length] : null;
}

/** Intenta leer una referencia (con hoja opcional) desde la posición i. */
function readRef(src: string, i: number): [Tok, number] | null {
  let j = i;
  let sheet: string | undefined;
  if (src[j] === "'") {
    let k = j + 1, name = "";
    while (k < src.length) {
      if (src[k] === "'" && src[k + 1] === "'") { name += "'"; k += 2; continue; }
      if (src[k] === "'") break;
      name += src[k++];
    }
    if (src[k] !== "'" || src[k + 1] !== "!") return null;
    sheet = name; j = k + 2;
  } else {
    const m = /^([\p{L}_][\p{L}\p{N}_.]*)!/u.exec(src.slice(j));
    if (m) { sheet = m[1]; j += m[0].length; }
  }
  for (const kind of ["cell", "col", "row"] as const) {
    const a = readPart(src, j, kind);
    if (!a) continue;
    const pa = a[0];
    let k = a[1];
    if (src[k] === ":") {
      const b = readPart(src, k + 1, kind);
      if (b) { k = b[1]; return [{ t: "ref", s: src.slice(i, k), sheet, a: pa, b: b[0] }, k]; }
    }
    if (kind !== "cell") continue; // A o 1 solos no son referencias
    return [{ t: "ref", s: src.slice(i, k), sheet, a: pa }, k];
  }
  return null;
}

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { let j = i; while (j < src.length && /\s/.test(src[j])) j++; out.push({ t: "ws", s: src.slice(i, j) }); i = j; continue; }
    if (ch === '"') {
      let j = i + 1, v = "";
      while (j < src.length) {
        if (src[j] === '"' && src[j + 1] === '"') { v += '"'; j += 2; continue; }
        if (src[j] === '"') break;
        v += src[j++];
      }
      out.push({ t: "str", v, s: src.slice(i, j + 1) }); i = j + 1; continue;
    }
    if (ch === "#") {
      const m = /^#(DIV\/0!|REF!|NAME\?|VALUE!|N\/A|NUM!|NULL!|CIRC!|¡?[A-ZÁÉÍÓÚ/]+[!?])/i.exec(src.slice(i));
      if (m) { out.push({ t: "err", v: m[0].toUpperCase(), s: m[0] }); i += m[0].length; continue; }
    }
    const prev = [...out].reverse().find((t) => t.t !== "ws");
    const afterValue = prev && (prev.t === "num" || prev.t === "str" || prev.t === "ref" || prev.t === "id" || (prev.t === "op" && (prev.v === ")" || prev.v === "%")));
    if (/[0-9.]/.test(ch)) {
      // 1:3 es un rango de filas, no un número
      const ref = !afterValue ? readRef(src, i) : null;
      if (ref && ref[0].t === "ref" && ref[0].b) { out.push(ref[0]); i = ref[1]; continue; }
      const m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
      if (m) { out.push({ t: "num", v: Number(m[0]), s: m[0] }); i += m[0].length; continue; }
    }
    if (ch === "'" || /[\p{L}$_]/u.test(ch)) {
      const ref = readRef(src, i);
      if (ref) { out.push(ref[0]); i = ref[1]; continue; }
      const m = /^[\p{L}_][\p{L}\p{N}_.]*/u.exec(src.slice(i));
      if (m) {
        const j = i + m[0].length;
        let k = j; while (/\s/.test(src[k] ?? "")) k++;
        out.push(src[k] === "(" ? { t: "fn", v: m[0].toUpperCase(), s: m[0] } : { t: "id", v: m[0].toUpperCase(), s: m[0] });
        i = j; continue;
      }
    }
    const two = src.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "<>") { out.push({ t: "op", v: two, s: two }); i += 2; continue; }
    if ("+-*/^&=<>(),;%:{}".includes(ch)) { out.push({ t: "op", v: ch === ";" ? "," : ch, s: ch }); i++; continue; }
    throw new Error(`Carácter inesperado «${ch}»`);
  }
  return out;
}

/* ───────────── Sintaxis ───────────── */

export type Node =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "bool"; v: boolean }
  | { k: "err"; v: string }
  | { k: "ref"; sheet?: string; a: RefPart; b?: RefPart }
  | { k: "fn"; name: string; args: Node[] }
  | { k: "bin"; op: string; l: Node; r: Node }
  | { k: "neg"; e: Node }
  | { k: "pct"; e: Node }
  | { k: "arr"; rows: Node[][] }
  | { k: "name"; v: string };

const BOOLS: Record<string, boolean> = { TRUE: true, FALSE: false, VERDADERO: true, FALSO: false };

export function parse(src: string): Node {
  const toks = tokenize(src).filter((t) => t.t !== "ws");
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => { const t = toks[p]; return t?.t === "op" && t.v === v; };
  const expect = (v: string) => { if (!isOp(v)) throw new Error(`Falta «${v}»`); p++; };

  const LEVELS = [["=", "<>", "<", ">", "<=", ">="], ["&"], ["+", "-"], ["*", "/"], ["^"]];
  function bin(level: number): Node {
    if (level === LEVELS.length) return unary();
    let l = bin(level + 1);
    while (peek()?.t === "op" && LEVELS[level].includes((peek() as { v: string }).v)) {
      const op = (toks[p++] as { v: string }).v;
      l = { k: "bin", op, l, r: bin(level + 1) };
    }
    return l;
  }
  function unary(): Node {
    if (isOp("-")) { p++; return { k: "neg", e: unary() }; }
    if (isOp("+")) { p++; return unary(); }
    return postfix();
  }
  function postfix(): Node {
    let e = primary();
    while (isOp("%")) { p++; e = { k: "pct", e }; }
    return e;
  }
  function primary(): Node {
    const t = toks[p++];
    if (!t) throw new Error("Fórmula incompleta");
    if (t.t === "num") return { k: "num", v: t.v };
    if (t.t === "str") return { k: "str", v: t.v };
    if (t.t === "err") return { k: "err", v: t.v };
    if (t.t === "ref") return { k: "ref", sheet: t.sheet, a: t.a, b: t.b };
    if (t.t === "id") return t.v in BOOLS ? { k: "bool", v: BOOLS[t.v] } : { k: "name", v: t.v };
    if (t.t === "fn") {
      expect("(");
      const args: Node[] = [];
      if (!isOp(")")) {
        for (;;) {
          // argumento vacío: SI(A1;;2)
          if (isOp(",") || isOp(")")) args.push({ k: "str", v: "" });
          else args.push(bin(0));
          if (isOp(",")) { p++; continue; }
          break;
        }
      }
      expect(")");
      return { k: "fn", name: t.v, args };
    }
    if (t.t === "op" && t.v === "(") { const e = bin(0); expect(")"); return e; }
    if (t.t === "op" && t.v === "{") {
      const rows: Node[][] = [[]];
      for (;;) {
        rows[rows.length - 1].push(bin(0));
        if (isOp(",")) { p++; continue; }
        // «;» dentro de una matriz se convierte en «,» al leer: aquí solo hay columnas
        break;
      }
      expect("}");
      return { k: "arr", rows };
    }
    throw new Error(`No se esperaba «${t.s}»`);
  }
  const n = bin(0);
  if (p < toks.length) throw new Error(`No se esperaba «${toks[p].s}»`);
  return n;
}

/* ───────────── Traducir referencias (copiar, rellenar, insertar filas) ───────────── */

function partText(pt: RefPart) {
  return `${pt.c !== undefined ? `${pt.ca ? "$" : ""}${colName(pt.c)}` : ""}${pt.r !== undefined ? `${pt.ra ? "$" : ""}${pt.r + 1}` : ""}`;
}
const quoteSheet = (s: string) => (/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(s) && !/^[A-Za-z]{1,3}\d+$/.test(s) ? s : `'${s.replace(/'/g, "''")}'`);

function rewrite(formula: string, f: (tok: Extract<Tok, { t: "ref" }>) => string): string {
  if (!formula.startsWith("=")) return formula;
  let toks: Tok[];
  try { toks = tokenize(formula.slice(1)); } catch { return formula; }
  return `=${toks.map((t) => (t.t === "ref" ? f(t) : t.s)).join("")}`;
}
const refText = (sheet: string | undefined, a: RefPart, b?: RefPart) => `${sheet !== undefined ? `${quoteSheet(sheet)}!` : ""}${partText(a)}${b ? `:${partText(b)}` : ""}`;

/** Desplaza las referencias relativas (al copiar una fórmula dr filas y dc columnas). */
export function translate(formula: string, dr: number, dc: number): string {
  return rewrite(formula, (t) => {
    const mv = (pt: RefPart): RefPart | null => {
      const r = pt.r === undefined || pt.ra ? pt.r : pt.r + dr;
      const c = pt.c === undefined || pt.ca ? pt.c : pt.c + dc;
      if ((r !== undefined && r < 0) || (c !== undefined && c < 0)) return null;
      return { ...pt, r, c };
    };
    const a = mv(t.a), b = t.b ? mv(t.b) : undefined;
    if (!a || b === null) return "#REF!";
    return refText(t.sheet, a, b);
  });
}

/**
 * Ajusta las referencias al insertar (n > 0) o eliminar (n < 0) filas o columnas en `at` de
 * la hoja `target`. `own` es el nombre de la hoja donde está la fórmula.
 */
export function shiftRefs(formula: string, own: string, target: string, axis: "r" | "c", at: number, n: number): string {
  return rewrite(formula, (t) => {
    const sheet = t.sheet ?? own;
    if (sheet.toLowerCase() !== target.toLowerCase()) return t.s;
    const mv = (pt: RefPart, end: boolean): RefPart | null => {
      const v = pt[axis];
      if (v === undefined) return pt;
      if (n > 0) return v >= at ? { ...pt, [axis]: v + n } : pt;
      const del = -n;
      if (v < at) return pt;
      if (v >= at + del) return { ...pt, [axis]: v - del };
      // la celda borrada: en un rango, el borde se ajusta al límite
      if (!t.b) return null;
      return { ...pt, [axis]: end ? at - 1 : at };
    };
    const a = mv(t.a, false), b = t.b ? mv(t.b, true) : undefined;
    if (!a || b === null) return "#REF!";
    if (b && a[axis] !== undefined && b[axis] !== undefined && (b[axis] as number) < (a[axis] as number)) return "#REF!";
    return refText(t.sheet, a, b);
  });
}

/** Cambia el nombre de una hoja en las referencias. */
export function renameSheetRefs(formula: string, from: string, to: string): string {
  return rewrite(formula, (t) => (t.sheet && t.sheet.toLowerCase() === from.toLowerCase() ? refText(to, t.a, t.b) : t.s));
}

/* ───────────── Coerción ───────────── */

/** Número escrito en una celda: admite «1.234,5», «1234.5», «12 %» y «-3». */
export function parseNumberLiteral(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  if (/^[-+]?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(t)) return Number(t);
  return null;
}

function toNum(v: Scalar): number {
  if (isErr(v)) throw v;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v === null || v === "") return 0;
  const n = parseNumberLiteral(v);
  if (n === null) throw ERR.value();
  return n;
}
function toStr(v: Scalar): string {
  if (isErr(v)) throw v;
  if (v === null) return "";
  if (typeof v === "boolean") return v ? "VERDADERO" : "FALSO";
  if (typeof v === "number") return numText(v);
  return v;
}
function toBool(v: Scalar): boolean {
  if (isErr(v)) throw v;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (v === null || v === "") return false;
  const u = v.toUpperCase();
  if (u === "TRUE" || u === "VERDADERO") return true;
  if (u === "FALSE" || u === "FALSO") return false;
  throw ERR.value();
}
export const numText = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(15))));

const scalar = (v: Val): Scalar => (isMat(v) ? (v[0]?.[0] ?? null) : v);
const flat = (v: Val): Scalar[] => (isMat(v) ? v.flat() : [v]);

/** Números de los argumentos: en rangos se saltan textos y vacíos; los escritos se convierten. */
function nums(args: Val[]): number[] {
  const out: number[] = [];
  for (const a of args) {
    if (isMat(a)) { for (const v of a.flat()) { if (isErr(v)) throw v; if (typeof v === "number") out.push(v); } }
    else if (a !== null) out.push(toNum(a));
  }
  return out;
}

/* ───────────── Criterios (SUMAR.SI, CONTAR.SI…) ───────────── */

function criterion(c: Scalar): (v: Scalar) => boolean {
  if (typeof c === "number" || typeof c === "boolean") return (v) => cmp(v, c) === 0 && typeof v === typeof c;
  const s = toStr(c);
  const m = /^(<=|>=|<>|=|<|>)?(.*)$/s.exec(s)!;
  const op = m[1] ?? "=";
  const rhsText = m[2];
  const rhsNum = parseNumberLiteral(rhsText);
  if (rhsNum !== null) {
    const n = rhsNum;
    return (v) => {
      if (typeof v !== "number") return op === "<>";
      return op === "=" ? v === n : op === "<>" ? v !== n : op === "<" ? v < n : op === ">" ? v > n : op === "<=" ? v <= n : v >= n;
    };
  }
  if (op === "=" || op === "<>") {
    const re = new RegExp(`^${rhsText.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/~\*/g, "\uE000").replace(/~\?/g, "\uE001").replace(/\*/g, ".*").replace(/\?/g, ".").replace(/\uE000/g, "\\*").replace(/\uE001/g, "\\?")}$`, "is");
    const test = (v: Scalar) => (rhsText === "" ? v === null || v === "" : re.test(v === null ? "" : toStr(v)));
    return op === "=" ? test : (v) => !test(v);
  }
  return (v) => { const r = cmp(v, rhsText); return op === "<" ? r < 0 : op === ">" ? r > 0 : op === "<=" ? r <= 0 : r >= 0; };
}

/** Comparación al estilo de Excel: números < textos < lógicos; los textos sin distinguir mayúsculas. */
function cmp(a: Scalar, b: Scalar): number {
  if (isErr(a)) throw a;
  if (isErr(b)) throw b;
  const rank = (v: Scalar) => (typeof v === "number" || v === null ? 0 : typeof v === "string" ? 1 : 2);
  const A = a === null ? (typeof b === "string" ? "" : typeof b === "boolean" ? false : 0) : a;
  const B = b === null ? (typeof a === "string" ? "" : typeof a === "boolean" ? false : 0) : b;
  const ra = rank(A), rb = rank(B);
  if (ra !== rb) return ra - rb;
  if (typeof A === "string") return A.localeCompare(B as string, "es", { sensitivity: "base" });
  return Number(A) - Number(B);
}

/* ───────────── Fechas (número de serie de Excel) ───────────── */

const EPOCH = Date.UTC(1899, 11, 30);
export const toSerial = (y: number, m: number, d: number) => (Date.UTC(y, m - 1, d) - EPOCH) / 86400000;
export const fromSerial = (n: number) => new Date(EPOCH + Math.round(n * 86400000));
const todaySerial = () => { const d = new Date(); return toSerial(d.getFullYear(), d.getMonth() + 1, d.getDate()); };

/* ───────────── Funciones ───────────── */

type Area = { si: number; r0: number; c0: number; r1: number; c1: number };
type Ctx = {
  ev: (n: Node) => Val; evS: (n: Node) => Scalar;
  /** Celda que se está calculando. */
  here: { si: number; r: number; c: number };
  /** Rango al que apunta un argumento (referencia o nombre), sin leer sus valores. */
  ref: (n: Node) => Area | null;
  /** Valores de un rango. */
  area: (a: Area) => Val;
  /** Rango escrito como texto («B2», «Hoja2!A1:C3»), para INDIRECTO. */
  parseRef: (text: string) => Area | null;
  sheetName: (si: number) => string;
  /** Lo escrito en una celda (para ESFORMULA). */
  raw: (si: number, r: number, c: number) => string;
};
type Fn = { lazy?: false; f: (a: Val[]) => Val } | { lazy: true; f: (a: Node[], c: Ctx) => Val };
const F: Record<string, Fn> = {};
/** Nombre en inglés (el que se guarda en XLSX) de cada nombre de función admitido. */
const CANON: Record<string, string> = {};
const reg = (names: string, fn: Fn) => { const all = names.split(" "); all.forEach((n) => { F[n] = fn; CANON[n] = all[0]; }); };
const def = (names: string, f: (a: Val[]) => Val) => reg(names, { f });
const lazy = (names: string, f: (a: Node[], c: Ctx) => Val) => reg(names, { lazy: true, f });
const need = (a: unknown[], min: number, max = min) => { if (a.length < min || a.length > max) throw ERR.value(); };
const S = (v: Val) => scalar(v);
const round = (n: number, d: number, mode: "round" | "up" | "down") => {
  const p = 10 ** d;
  const x = Math.abs(n) * p;
  const r = mode === "round" ? Math.round(Number(x.toPrecision(15))) : mode === "up" ? Math.ceil(Number(x.toPrecision(15))) : Math.floor(Number(x.toPrecision(15)));
  return (Math.sign(n) * r) / p;
};

def("SUM SUMA", (a) => nums(a).reduce((s, n) => s + n, 0));
def("AVERAGE PROMEDIO", (a) => { const n = nums(a); if (!n.length) throw ERR.div(); return n.reduce((s, x) => s + x, 0) / n.length; });
def("MIN", (a) => { const n = nums(a); return n.length ? Math.min(...n) : 0; });
def("MAX", (a) => { const n = nums(a); return n.length ? Math.max(...n) : 0; });
def("COUNT CONTAR", (a) => a.reduce<number>((s, v) => s + (isMat(v) ? v.flat().filter((x) => typeof x === "number").length : typeof v === "number" || (typeof v === "string" && parseNumberLiteral(v) !== null) ? 1 : 0), 0));
def("COUNTA CONTARA", (a) => a.reduce<number>((s, v) => s + flat(v).filter((x) => x !== null && x !== "").length, 0));
def("COUNTBLANK CONTAR.BLANCO", (a) => a.reduce<number>((s, v) => s + flat(v).filter((x) => x === null || x === "").length, 0));
def("PRODUCT PRODUCTO", (a) => nums(a).reduce((s, n) => s * n, 1));
def("MEDIAN MEDIANA", (a) => { const n = nums(a).sort((x, y) => x - y); if (!n.length) throw ERR.num(); const m = n.length >> 1; return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2; });
def("STDEV DESVEST STDEV.S DESVEST.M", (a) => { const n = nums(a); if (n.length < 2) throw ERR.div(); const m = n.reduce((s, x) => s + x, 0) / n.length; return Math.sqrt(n.reduce((s, x) => s + (x - m) ** 2, 0) / (n.length - 1)); });
def("LARGE K.ESIMO.MAYOR", (a) => { need(a, 2); const n = nums([a[0]]).sort((x, y) => y - x); const k = toNum(S(a[1])); if (k < 1 || k > n.length) throw ERR.num(); return n[Math.ceil(k) - 1]; });
def("SMALL K.ESIMO.MENOR", (a) => { need(a, 2); const n = nums([a[0]]).sort((x, y) => x - y); const k = toNum(S(a[1])); if (k < 1 || k > n.length) throw ERR.num(); return n[Math.ceil(k) - 1]; });
def("ROUND REDONDEAR", (a) => { need(a, 1, 2); return round(toNum(S(a[0])), a[1] ? toNum(S(a[1])) : 0, "round"); });
def("ROUNDUP REDONDEAR.MAS", (a) => { need(a, 1, 2); return round(toNum(S(a[0])), a[1] ? toNum(S(a[1])) : 0, "up"); });
def("ROUNDDOWN REDONDEAR.MENOS TRUNC TRUNCAR", (a) => { need(a, 1, 2); return round(toNum(S(a[0])), a[1] ? toNum(S(a[1])) : 0, "down"); });
def("INT ENTERO", (a) => { need(a, 1); return Math.floor(toNum(S(a[0]))); });
def("ABS", (a) => { need(a, 1); return Math.abs(toNum(S(a[0]))); });
def("SQRT RAIZ", (a) => { need(a, 1); const n = toNum(S(a[0])); if (n < 0) throw ERR.num(); return Math.sqrt(n); });
def("POWER POTENCIA", (a) => { need(a, 2); return toNum(S(a[0])) ** toNum(S(a[1])); });
def("MOD RESIDUO", (a) => { need(a, 2); const d = toNum(S(a[1])); if (d === 0) throw ERR.div(); const n = toNum(S(a[0])); return n - d * Math.floor(n / d); });
def("PI", () => Math.PI);
def("RAND ALEATORIO", () => Math.random());
def("RANDBETWEEN ALEATORIO.ENTRE", (a) => { need(a, 2); const lo = Math.ceil(toNum(S(a[0]))), hi = Math.floor(toNum(S(a[1]))); return lo + Math.floor(Math.random() * (hi - lo + 1)); });
def("SUMPRODUCT SUMAPRODUCTO", (a) => {
  const ms = a.map((v) => (isMat(v) ? v : [[v]]));
  const rows = ms[0].length, cols = ms[0][0]?.length ?? 0;
  if (ms.some((m) => m.length !== rows || (m[0]?.length ?? 0) !== cols)) throw ERR.value();
  let s = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) s += ms.reduce((p, m) => { const v = m[r][c]; if (isErr(v)) throw v; return p * (typeof v === "number" ? v : 0); }, 1);
  return s;
});

lazy("IF SI", (a, c) => {
  if (a.length < 2 || a.length > 3) throw ERR.value();
  return toBool(c.evS(a[0])) ? c.ev(a[1]) : a[2] ? c.ev(a[2]) : false;
});
lazy("IFS SI.CONJUNTO", (a, c) => {
  for (let i = 0; i + 1 < a.length; i += 2) if (toBool(c.evS(a[i]))) return c.ev(a[i + 1]);
  throw ERR.na();
});
lazy("IFERROR SI.ERROR", (a, c) => {
  if (a.length !== 2) throw ERR.value();
  try { const v = c.ev(a[0]); if (isErr(scalar(v))) return c.ev(a[1]); return v; } catch (e) { if (isErr(e)) return c.ev(a[1]); throw e; }
});
lazy("ISERROR ESERROR", (a, c) => { try { return isErr(c.evS(a[0])); } catch (e) { if (isErr(e)) return true; throw e; } });
lazy("ISNA ESNOD", (a, c) => { try { const v = c.evS(a[0]); return isErr(v) && v.code === "#N/A"; } catch (e) { if (isErr(e)) return e.code === "#N/A"; throw e; } });
def("AND Y", (a) => a.flatMap(flat).filter((v) => v !== null).every((v) => toBool(v)));
def("OR O", (a) => a.flatMap(flat).filter((v) => v !== null).some((v) => toBool(v)));
def("NOT NO", (a) => { need(a, 1); return !toBool(S(a[0])); });
def("ISBLANK ESBLANCO", (a) => { need(a, 1); return S(a[0]) === null; });
def("ISNUMBER ESNUMERO", (a) => { need(a, 1); return typeof S(a[0]) === "number"; });
def("ISTEXT ESTEXTO", (a) => { need(a, 1); return typeof S(a[0]) === "string"; });
def("CHOOSE ELEGIR", (a) => { const i = Math.floor(toNum(S(a[0]))); if (i < 1 || i >= a.length) throw ERR.value(); return a[i]; });

def("CONCAT CONCATENATE CONCATENAR", (a) => a.flatMap(flat).map(toStr).join(""));
def("TEXTJOIN UNIRCADENAS", (a) => { const sep = toStr(S(a[0])); const skip = toBool(S(a[1])); return a.slice(2).flatMap(flat).map(toStr).filter((s) => !skip || s !== "").join(sep); });
def("LEN LARGO", (a) => { need(a, 1); return toStr(S(a[0])).length; });
def("UPPER MAYUSC", (a) => { need(a, 1); return toStr(S(a[0])).toLocaleUpperCase("es"); });
def("LOWER MINUSC", (a) => { need(a, 1); return toStr(S(a[0])).toLocaleLowerCase("es"); });
def("PROPER NOMPROPIO", (a) => { need(a, 1); return toStr(S(a[0])).toLocaleLowerCase("es").replace(/(^|[^\p{L}])(\p{L})/gu, (_, p, l) => p + l.toLocaleUpperCase("es")); });
def("LEFT IZQUIERDA", (a) => { need(a, 1, 2); return toStr(S(a[0])).slice(0, a[1] ? toNum(S(a[1])) : 1); });
def("RIGHT DERECHA", (a) => { need(a, 1, 2); const s = toStr(S(a[0])); const n = a[1] ? toNum(S(a[1])) : 1; return n <= 0 ? "" : s.slice(-n); });
def("MID EXTRAE", (a) => { need(a, 3); const st = toNum(S(a[1])); if (st < 1) throw ERR.value(); return toStr(S(a[0])).substr(st - 1, toNum(S(a[2]))); });
def("TRIM ESPACIOS", (a) => { need(a, 1); return toStr(S(a[0])).trim().replace(/ {2,}/g, " "); });
def("SUBSTITUTE SUSTITUIR", (a) => { need(a, 3, 4); const s = toStr(S(a[0])), f = toStr(S(a[1])), t = toStr(S(a[2])); if (!f) return s; if (a[3] === undefined) return s.split(f).join(t); let n = toNum(S(a[3])), i = -1; while (n-- > 0) { i = s.indexOf(f, i + 1); if (i < 0) return s; } return s.slice(0, i) + t + s.slice(i + f.length); });
def("REPT REPETIR", (a) => { need(a, 2); return toStr(S(a[0])).repeat(Math.max(0, Math.floor(toNum(S(a[1]))))); });
def("FIND ENCONTRAR", (a) => { need(a, 2, 3); const i = toStr(S(a[1])).indexOf(toStr(S(a[0])), (a[2] ? toNum(S(a[2])) : 1) - 1); if (i < 0) throw ERR.value(); return i + 1; });
def("SEARCH HALLAR", (a) => { need(a, 2, 3); const i = toStr(S(a[1])).toLowerCase().indexOf(toStr(S(a[0])).toLowerCase(), (a[2] ? toNum(S(a[2])) : 1) - 1); if (i < 0) throw ERR.value(); return i + 1; });
def("VALUE VALOR", (a) => { need(a, 1); return toNum(S(a[0])); });
def("TEXT TEXTO", (a) => {
  need(a, 2);
  const v = S(a[0]);
  const code = toStr(S(a[1]));
  const es = locale() === "es";
  // En español los códigos se escriben con coma decimal («#.##0,00»), como en Excel en español
  const fc = es ? fileCode(code, true) : code;
  const x = typeof v === "number" ? v : typeof v === "string" && parseNumberLiteral(v) !== null ? Number(v) : v === null ? 0 : typeof v === "boolean" ? toStr(v) : v;
  if (isErr(x)) throw x;
  return formatCode(x, fc, es).text;
});

def("TODAY HOY", () => todaySerial());
def("NOW AHORA", () => { const d = new Date(); return todaySerial() + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; });
def("DATE FECHA", (a) => { need(a, 3); return toSerial(toNum(S(a[0])), toNum(S(a[1])), toNum(S(a[2]))); });
def("YEAR AÑO", (a) => { need(a, 1); return fromSerial(toNum(S(a[0]))).getUTCFullYear(); });
def("MONTH MES", (a) => { need(a, 1); return fromSerial(toNum(S(a[0]))).getUTCMonth() + 1; });
def("DAY DIA DÍA", (a) => { need(a, 1); return fromSerial(toNum(S(a[0]))).getUTCDate(); });
def("WEEKDAY DIASEM", (a) => { need(a, 1, 2); const d = fromSerial(toNum(S(a[0]))).getUTCDay(); const t = a[1] ? toNum(S(a[1])) : 1; return t === 2 ? ((d + 6) % 7) + 1 : t === 3 ? (d + 6) % 7 : d + 1; });
def("DAYS DIAS DÍAS", (a) => { need(a, 2); return Math.round(toNum(S(a[0])) - toNum(S(a[1]))); });
def("PMT PAGO", (a) => { need(a, 3, 5); const r = toNum(S(a[0])), n = toNum(S(a[1])), pv = toNum(S(a[2])), fv = a[3] ? toNum(S(a[3])) : 0, t = a[4] ? toNum(S(a[4])) : 0; if (r === 0) return -(pv + fv) / n; const q = (1 + r) ** n; return -(r * (pv * q + fv)) / ((1 + r * t) * (q - 1)); });

const asMat = (v: Val): Matrix => (isMat(v) ? v : [[v]]);
def("SUMIF SUMAR.SI", (a) => {
  need(a, 2, 3);
  const rng = asMat(a[0]), sum = a[2] ? asMat(a[2]) : rng, test = criterion(S(a[1]));
  let s = 0;
  rng.forEach((row, r) => row.forEach((v, c) => { if (test(v)) { const x = sum[r]?.[c]; if (isErr(x)) throw x; if (typeof x === "number") s += x; } }));
  return s;
});
def("COUNTIF CONTAR.SI", (a) => { need(a, 2); const test = criterion(S(a[1])); return asMat(a[0]).flat().filter(test).length; });
def("AVERAGEIF PROMEDIO.SI", (a) => {
  need(a, 2, 3);
  const rng = asMat(a[0]), sum = a[2] ? asMat(a[2]) : rng, test = criterion(S(a[1]));
  const xs: number[] = [];
  rng.forEach((row, r) => row.forEach((v, c) => { if (test(v)) { const x = sum[r]?.[c]; if (typeof x === "number") xs.push(x); } }));
  if (!xs.length) throw ERR.div();
  return xs.reduce((s, x) => s + x, 0) / xs.length;
});
const multi = (pairs: Val[]) => {
  const tests: { m: Matrix; t: (v: Scalar) => boolean }[] = [];
  for (let i = 0; i + 1 < pairs.length; i += 2) tests.push({ m: asMat(pairs[i]), t: criterion(S(pairs[i + 1])) });
  return (r: number, c: number) => tests.every(({ m, t }) => t(m[r]?.[c] ?? null));
};
def("SUMIFS SUMAR.SI.CONJUNTO", (a) => { const sum = asMat(a[0]); const ok = multi(a.slice(1)); let s = 0; sum.forEach((row, r) => row.forEach((x, c) => { if (ok(r, c) && typeof x === "number") s += x; })); return s; });
def("COUNTIFS CONTAR.SI.CONJUNTO", (a) => { const m = asMat(a[0]); const ok = multi(a); let n = 0; m.forEach((row, r) => row.forEach((_, c) => { if (ok(r, c)) n++; })); return n; });
def("AVERAGEIFS PROMEDIO.SI.CONJUNTO", (a) => { const sum = asMat(a[0]); const ok = multi(a.slice(1)); const xs: number[] = []; sum.forEach((row, r) => row.forEach((x, c) => { if (ok(r, c) && typeof x === "number") xs.push(x); })); if (!xs.length) throw ERR.div(); return xs.reduce((s, x) => s + x, 0) / xs.length; });

/** Posición (desde 0) de v en una lista: exacta (0), menor o igual en lista ordenada (1) o mayor o igual (-1). */
function lookupIndex(list: Scalar[], v: Scalar, mode: number): number {
  if (mode === 0) {
    const test = typeof v === "string" ? criterion(v) : (x: Scalar) => x !== null && cmp(x, v) === 0;
    return list.findIndex((x) => test(x));
  }
  let best = -1;
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    if (x === null || typeof x !== typeof v) continue;
    const r = cmp(x, v);
    if (mode === 1 ? r <= 0 : r >= 0) best = i;
    else if (mode === 1) break;
  }
  return best;
}
def("VLOOKUP BUSCARV", (a) => {
  need(a, 3, 4);
  const m = asMat(a[1]); const col = Math.floor(toNum(S(a[2]))) - 1;
  if (col < 0 || col >= (m[0]?.length ?? 0)) throw ERR.ref();
  const exact = a[3] !== undefined && !toBool(S(a[3]));
  const i = lookupIndex(m.map((r) => r[0]), S(a[0]), exact ? 0 : 1);
  if (i < 0) throw ERR.na();
  return m[i][col];
});
def("HLOOKUP BUSCARH", (a) => {
  need(a, 3, 4);
  const m = asMat(a[1]); const row = Math.floor(toNum(S(a[2]))) - 1;
  if (row < 0 || row >= m.length) throw ERR.ref();
  const exact = a[3] !== undefined && !toBool(S(a[3]));
  const i = lookupIndex(m[0], S(a[0]), exact ? 0 : 1);
  if (i < 0) throw ERR.na();
  return m[row][i];
});
def("MATCH COINCIDIR", (a) => {
  need(a, 2, 3);
  const m = asMat(a[1]); const list = m.length === 1 ? m[0] : m.map((r) => r[0]);
  const i = lookupIndex(list, S(a[0]), a[2] === undefined ? 1 : toNum(S(a[2])));
  if (i < 0) throw ERR.na();
  return i + 1;
});
def("INDEX INDICE ÍNDICE", (a) => {
  need(a, 2, 3);
  const m = asMat(a[0]);
  let r = Math.floor(toNum(S(a[1]))), c = a[2] !== undefined ? Math.floor(toNum(S(a[2]))) : 1;
  if (m.length === 1 && a[2] === undefined) { c = r; r = 1; }
  if (r < 1 || c < 1 || r > m.length || c > (m[0]?.length ?? 0)) throw ERR.ref();
  return m[r - 1][c - 1];
});
def("XLOOKUP BUSCARX", (a) => {
  need(a, 3, 4);
  const look = asMat(a[1]), ret = asMat(a[2]);
  const vertical = look.length > 1;
  const list = vertical ? look.map((r) => r[0]) : look[0];
  const i = lookupIndex(list, S(a[0]), 0);
  if (i < 0) { if (a[3] !== undefined && S(a[3]) !== "") return a[3]; throw ERR.na(); }
  return vertical ? ret[i]?.[0] ?? null : ret[0]?.[i] ?? null;
});
def("ROWS FILAS", (a) => { need(a, 1); return asMat(a[0]).length; });
def("COLUMNS COLUMNAS", (a) => { need(a, 1); return asMat(a[0])[0]?.length ?? 0; });


/* ───────────── Más funciones ───────────── */

const num1 = (a: Val[], i: number, d?: number) => (a[i] === undefined || S(a[i]) === "" ? (d === undefined ? toNum(S(a[i] ?? null)) : d) : toNum(S(a[i])));
const mean = (n: number[]) => n.reduce((s, x) => s + x, 0) / n.length;
const variance = (n: number[], pop: boolean) => { if (n.length < (pop ? 1 : 2)) throw ERR.div(); const m = mean(n); return n.reduce((s, x) => s + (x - m) ** 2, 0) / (n.length - (pop ? 0 : 1)); };
const gcd2 = (x: number, y: number): number => (y ? gcd2(y, x % y) : x);
const pairs = (a: Val, b: Val) => { const x = flat(a), y = flat(b); if (x.length !== y.length) throw ERR.na(); const px: number[] = [], py: number[] = []; x.forEach((v, i) => { const w = y[i]; if (typeof v === "number" && typeof w === "number") { px.push(v); py.push(w); } }); return [px, py] as const; };
const percentile = (n: number[], k: number) => { if (!n.length || k < 0 || k > 1) throw ERR.num(); const s = [...n].sort((x, y) => x - y); const h = (s.length - 1) * k; const lo = Math.floor(h); return s[lo] + (h - lo) * ((s[lo + 1] ?? s[lo]) - s[lo]); };
const allA = (a: Val[]) => a.flatMap((v) => (isMat(v) ? v.flat().filter((x) => x !== null).map((x) => (typeof x === "number" ? x : typeof x === "boolean" ? (x ? 1 : 0) : isErr(x) ? (() => { throw x; })() : 0)) : v === null ? [] : [toNum(v)]));

// Matemáticas
def("CEILING MULTIPLO.SUPERIOR CEILING.MATH MULTIPLO.SUPERIOR.MAT", (a) => { need(a, 1, 3); const n = toNum(S(a[0])), m = Math.abs(num1(a, 1, 1)) || 0; return m === 0 ? 0 : Math.ceil(Number((n / m).toPrecision(15))) * m; });
def("FLOOR MULTIPLO.INFERIOR FLOOR.MATH MULTIPLO.INFERIOR.MAT", (a) => { need(a, 1, 3); const n = toNum(S(a[0])), m = Math.abs(num1(a, 1, 1)) || 0; return m === 0 ? 0 : Math.floor(Number((n / m).toPrecision(15))) * m; });
def("MROUND REDOND.MULT", (a) => { need(a, 2); const n = toNum(S(a[0])), m = toNum(S(a[1])); if (m === 0) return 0; if (Math.sign(n) * Math.sign(m) < 0) throw ERR.num(); return Math.round(Number((n / m).toPrecision(15))) * m; });
def("SIGN SIGNO", (a) => { need(a, 1); return Math.sign(toNum(S(a[0]))); });
def("EXP", (a) => { need(a, 1); return Math.exp(toNum(S(a[0]))); });
def("LN", (a) => { need(a, 1); const n = toNum(S(a[0])); if (n <= 0) throw ERR.num(); return Math.log(n); });
def("LOG", (a) => { need(a, 1, 2); const n = toNum(S(a[0])), b = num1(a, 1, 10); if (n <= 0 || b <= 0 || b === 1) throw ERR.num(); return Math.log(n) / Math.log(b); });
def("LOG10", (a) => { need(a, 1); const n = toNum(S(a[0])); if (n <= 0) throw ERR.num(); return Math.log10(n); });
def("EVEN REDONDEA.PAR", (a) => { need(a, 1); const n = toNum(S(a[0])); const r = Math.ceil(Math.abs(n) / 2) * 2; return n < 0 ? -r : r; });
def("ODD REDONDEA.IMPAR", (a) => { need(a, 1); const n = toNum(S(a[0])); let r = Math.ceil(Math.abs(n)); if (r % 2 === 0) r++; return n < 0 ? -r : r; });
def("FACT FACT", (a) => { need(a, 1); const n = Math.floor(toNum(S(a[0]))); if (n < 0) throw ERR.num(); let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; });
def("GCD M.C.D", (a) => nums(a).map((x) => Math.floor(Math.abs(x))).reduce((g, x) => gcd2(g, x), 0));
def("LCM M.C.M", (a) => nums(a).map((x) => Math.floor(Math.abs(x))).reduce((l, x) => (l === 0 || x === 0 ? 0 : (l * x) / gcd2(l, x)), 1));
def("QUOTIENT COCIENTE", (a) => { need(a, 2); const d = toNum(S(a[1])); if (d === 0) throw ERR.div(); return Math.trunc(toNum(S(a[0])) / d); });
def("SUMSQ SUMA.CUADRADOS", (a) => nums(a).reduce((s, x) => s + x * x, 0));
def("RADIANS RADIANES", (a) => { need(a, 1); return (toNum(S(a[0])) * Math.PI) / 180; });
def("DEGREES GRADOS", (a) => { need(a, 1); return (toNum(S(a[0])) * 180) / Math.PI; });
def("SIN SENO", (a) => { need(a, 1); return Math.sin(toNum(S(a[0]))); });
def("COS", (a) => { need(a, 1); return Math.cos(toNum(S(a[0]))); });
def("TAN", (a) => { need(a, 1); return Math.tan(toNum(S(a[0]))); });
def("ASIN ASENO", (a) => { need(a, 1); const n = toNum(S(a[0])); if (Math.abs(n) > 1) throw ERR.num(); return Math.asin(n); });
def("ACOS", (a) => { need(a, 1); const n = toNum(S(a[0])); if (Math.abs(n) > 1) throw ERR.num(); return Math.acos(n); });
def("ATAN", (a) => { need(a, 1); return Math.atan(toNum(S(a[0]))); });
def("ATAN2", (a) => { need(a, 2); const x = toNum(S(a[0])), y = toNum(S(a[1])); if (x === 0 && y === 0) throw ERR.div(); return Math.atan2(y, x); });
def("COMBIN COMBINAT", (a) => { need(a, 2); const n = Math.floor(toNum(S(a[0]))), k = Math.floor(toNum(S(a[1]))); if (n < 0 || k < 0 || k > n) throw ERR.num(); let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return Math.round(r); });
def("PERMUT PERMUTACIONES", (a) => { need(a, 2); const n = Math.floor(toNum(S(a[0]))), k = Math.floor(toNum(S(a[1]))); if (n < 0 || k < 0 || k > n) throw ERR.num(); let r = 1; for (let i = 0; i < k; i++) r *= n - i; return r; });
def("ROMAN NUMERO.ROMANO", (a) => { need(a, 1, 2); let n = Math.floor(toNum(S(a[0]))); if (n < 0 || n > 3999) throw ERR.value(); const t: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]]; let out = ""; for (const [v, l] of t) while (n >= v) { out += l; n -= v; } return out; });
def("ARABIC NUMERO.ARABE", (a) => { need(a, 1); const s = toStr(S(a[0])).toUpperCase().trim(); const m: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }; let t = 0; for (let i = 0; i < s.length; i++) { const v = m[s[i]]; if (!v) throw ERR.value(); t += v < (m[s[i + 1]] ?? 0) ? -v : v; } return t; });
def("SUBTOTAL SUBTOTALES", (a) => {
  const f = Math.floor(toNum(S(a[0]))) % 100, rest = a.slice(1);
  const n = nums(rest);
  switch (f) {
    case 1: if (!n.length) throw ERR.div(); return mean(n);
    case 2: return n.length;
    case 3: return rest.reduce<number>((s, v) => s + flat(v).filter((x) => x !== null && x !== "").length, 0);
    case 4: return n.length ? Math.max(...n) : 0;
    case 5: return n.length ? Math.min(...n) : 0;
    case 6: return n.reduce((s, x) => s * x, 1);
    case 7: return Math.sqrt(variance(n, false));
    case 8: return Math.sqrt(variance(n, true));
    case 9: return n.reduce((s, x) => s + x, 0);
    case 10: return variance(n, false);
    case 11: return variance(n, true);
    default: throw ERR.value();
  }
});

// Estadística
def("AVERAGEA PROMEDIOA", (a) => { const n = allA(a); if (!n.length) throw ERR.div(); return mean(n); });
def("MAXA", (a) => { const n = allA(a); return n.length ? Math.max(...n) : 0; });
def("MINA", (a) => { const n = allA(a); return n.length ? Math.min(...n) : 0; });
def("MODE MODA MODE.SNGL MODA.UNO", (a) => { const n = nums(a); const c = new Map<number, number>(); let best: number | null = null, bc = 1; for (const x of n) { const k = (c.get(x) ?? 0) + 1; c.set(x, k); if (k > bc) { bc = k; best = x; } } if (best === null) throw ERR.na(); return best; });
def("VAR VAR.S", (a) => variance(nums(a), false));
def("VARP VAR.P", (a) => variance(nums(a), true));
def("STDEVP DESVESTP STDEV.P DESVEST.P", (a) => Math.sqrt(variance(nums(a), true)));
def("RANK JERARQUIA RANK.EQ JERARQUIA.EQV", (a) => { need(a, 2, 3); const v = toNum(S(a[0])); const n = nums([a[1]]); if (!n.includes(v)) throw ERR.na(); const asc = a[2] !== undefined && toNum(S(a[2])) !== 0; return 1 + n.filter((x) => (asc ? x < v : x > v)).length; });
def("PERCENTILE PERCENTIL PERCENTILE.INC PERCENTIL.INC", (a) => { need(a, 2); return percentile(nums([a[0]]), toNum(S(a[1]))); });
def("QUARTILE CUARTIL QUARTILE.INC CUARTIL.INC", (a) => { need(a, 2); const q = Math.floor(toNum(S(a[1]))); if (q < 0 || q > 4) throw ERR.num(); return percentile(nums([a[0]]), q / 4); });
def("CORREL COEF.DE.CORREL", (a) => { need(a, 2); const [x, y] = pairs(a[0], a[1]); if (x.length < 2) throw ERR.div(); const mx = mean(x), my = mean(y); let sxy = 0, sxx = 0, syy = 0; x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; syy += (y[i] - my) ** 2; }); if (!sxx || !syy) throw ERR.div(); return sxy / Math.sqrt(sxx * syy); });
def("SLOPE PENDIENTE", (a) => { need(a, 2); const [y, x] = pairs(a[0], a[1]); const mx = mean(x), my = mean(y); let sxy = 0, sxx = 0; x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; }); if (!sxx) throw ERR.div(); return sxy / sxx; });
def("INTERCEPT INTERSECCION.EJE", (a) => { need(a, 2); const [y, x] = pairs(a[0], a[1]); const mx = mean(x), my = mean(y); let sxy = 0, sxx = 0; x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; }); if (!sxx) throw ERR.div(); return my - (sxy / sxx) * mx; });
def("FORECAST PRONOSTICO FORECAST.LINEAR PRONOSTICO.LINEAL", (a) => { need(a, 3); const t = toNum(S(a[0])); const [y, x] = pairs(a[1], a[2]); const mx = mean(x), my = mean(y); let sxy = 0, sxx = 0; x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; }); if (!sxx) throw ERR.div(); const b = sxy / sxx; return my - b * mx + b * t; });
def("GEOMEAN MEDIA.GEOM", (a) => { const n = nums(a); if (!n.length || n.some((x) => x <= 0)) throw ERR.num(); return Math.exp(n.reduce((s, x) => s + Math.log(x), 0) / n.length); });
def("HARMEAN MEDIA.ARMO", (a) => { const n = nums(a); if (!n.length || n.some((x) => x <= 0)) throw ERR.num(); return n.length / n.reduce((s, x) => s + 1 / x, 0); });
def("AVEDEV DESVPROM", (a) => { const n = nums(a); if (!n.length) throw ERR.num(); const m = mean(n); return mean(n.map((x) => Math.abs(x - m))); });
def("MAXIFS MAX.SI.CONJUNTO", (a) => { const m = asMat(a[0]); const ok = multi(a.slice(1)); const xs: number[] = []; m.forEach((row, r) => row.forEach((x, c) => { if (ok(r, c) && typeof x === "number") xs.push(x); })); return xs.length ? Math.max(...xs) : 0; });
def("MINIFS MIN.SI.CONJUNTO", (a) => { const m = asMat(a[0]); const ok = multi(a.slice(1)); const xs: number[] = []; m.forEach((row, r) => row.forEach((x, c) => { if (ok(r, c) && typeof x === "number") xs.push(x); })); return xs.length ? Math.min(...xs) : 0; });

// Lógicas e información
def("XOR XO", (a) => a.flatMap(flat).filter((v) => v !== null).reduce<boolean>((x, v) => x !== toBool(v), false));
lazy("IFNA SI.ND", (a, c) => { if (a.length !== 2) throw ERR.value(); try { const v = c.ev(a[0]); const sv = scalar(v); return isErr(sv) && sv.code === "#N/A" ? c.ev(a[1]) : v; } catch (e) { if (isErr(e) && e.code === "#N/A") return c.ev(a[1]); throw e; } });
lazy("SWITCH CAMBIAR", (a, c) => { if (a.length < 3) throw ERR.value(); const v = c.evS(a[0]); let i = 1; for (; i + 1 < a.length; i += 2) if (cmp(v, c.evS(a[i])) === 0) return c.ev(a[i + 1]); if (i < a.length) return c.ev(a[i]); throw ERR.na(); });
def("TRUE VERDADERO", () => true);
def("FALSE FALSO", () => false);
lazy("ISERR ESERR", (a, c) => { try { const v = c.evS(a[0]); return isErr(v) && v.code !== "#N/A"; } catch (e) { if (isErr(e)) return e.code !== "#N/A"; throw e; } });
def("ISLOGICAL ESLOGICO", (a) => { need(a, 1); return typeof S(a[0]) === "boolean"; });
def("ISNONTEXT ESNOTEXTO", (a) => { need(a, 1); return typeof S(a[0]) !== "string"; });
def("ISEVEN ES.PAR", (a) => { need(a, 1); return Math.floor(Math.abs(toNum(S(a[0])))) % 2 === 0; });
def("ISODD ES.IMPAR", (a) => { need(a, 1); return Math.floor(Math.abs(toNum(S(a[0])))) % 2 === 1; });
lazy("ISREF ESREF", (a, c) => !!c.ref(a[0]));
def("NA ND", () => { throw ERR.na(); });
def("N", (a) => { need(a, 1); const v = S(a[0]); return typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : isErr(v) ? (() => { throw v; })() : 0; });
def("T", (a) => { need(a, 1); const v = S(a[0]); return typeof v === "string" ? v : isErr(v) ? (() => { throw v; })() : ""; });

// Texto
def("CHAR CARACTER", (a) => { need(a, 1); return String.fromCharCode(Math.floor(toNum(S(a[0])))); });
def("CODE CODIGO", (a) => { need(a, 1); const s = toStr(S(a[0])); if (!s) throw ERR.value(); return s.charCodeAt(0); });
def("UNICHAR UNICAR", (a) => { need(a, 1); return String.fromCodePoint(Math.floor(toNum(S(a[0])))); });
def("UNICODE", (a) => { need(a, 1); const s = toStr(S(a[0])); if (!s) throw ERR.value(); return s.codePointAt(0)!; });
def("EXACT IGUAL", (a) => { need(a, 2); return toStr(S(a[0])) === toStr(S(a[1])); });
// eslint-disable-next-line no-control-regex
def("CLEAN LIMPIAR", (a) => { need(a, 1); return toStr(S(a[0])).replace(/[\x00-\x1f]/g, ""); });
def("REPLACE REEMPLAZAR", (a) => { need(a, 4); const s = toStr(S(a[0])); const st = Math.floor(toNum(S(a[1]))), n = Math.floor(toNum(S(a[2]))); if (st < 1 || n < 0) throw ERR.value(); return s.slice(0, st - 1) + toStr(S(a[3])) + s.slice(st - 1 + n); });
def("TEXTBEFORE TEXTOANTES", (a) => { need(a, 2, 3); const s = toStr(S(a[0])), d = toStr(S(a[1])); let n = Math.floor(num1(a, 2, 1)); let i = -1; if (n > 0) { while (n-- > 0) { i = s.indexOf(d, i + 1); if (i < 0) throw ERR.na(); } } else { i = s.length; while (n++ < 0) { i = s.lastIndexOf(d, i - 1); if (i < 0) throw ERR.na(); } } return s.slice(0, i); });
def("TEXTAFTER TEXTODESPUES", (a) => { need(a, 2, 3); const s = toStr(S(a[0])), d = toStr(S(a[1])); let n = Math.floor(num1(a, 2, 1)); let i = -1; if (n > 0) { while (n-- > 0) { i = s.indexOf(d, i + 1); if (i < 0) throw ERR.na(); } } else { i = s.length; while (n++ < 0) { i = s.lastIndexOf(d, i - 1); if (i < 0) throw ERR.na(); } } return s.slice(i + d.length); });
def("FIXED DECIMAL", (a) => { need(a, 1, 3); const d = Math.floor(num1(a, 1, 2)); const noSep = a[2] !== undefined && toBool(S(a[2])); return round(toNum(S(a[0])), d, "round").toLocaleString(locale() === "es" ? "es-ES" : "en-GB", { minimumFractionDigits: Math.max(0, d), maximumFractionDigits: Math.max(0, d), useGrouping: noSep ? false : ("always" as unknown as boolean) }); });
def("DOLLAR MONEDA", (a) => { need(a, 1, 2); const d = Math.floor(num1(a, 1, 2)); return round(toNum(S(a[0])), d, "round").toLocaleString(locale() === "es" ? "es-ES" : "en-GB", { style: "currency", currency: "EUR", minimumFractionDigits: Math.max(0, d), maximumFractionDigits: Math.max(0, d), useGrouping: "always" as unknown as boolean }); });
def("NUMBERVALUE VALOR.NUMERO", (a) => { need(a, 1, 3); let s = toStr(S(a[0])).replace(/\s/g, ""); const dec = a[1] !== undefined ? toStr(S(a[1])) : locale() === "es" ? "," : "."; const grp = a[2] !== undefined ? toStr(S(a[2])) : dec === "," ? "." : ","; s = s.split(grp).join(""); if (dec !== ".") s = s.replace(dec, "."); let pct = 0; while (s.endsWith("%")) { pct++; s = s.slice(0, -1); } const n = Number(s); if (!s || Number.isNaN(n)) throw ERR.value(); return n / 100 ** pct; });
def("HYPERLINK HIPERVINCULO", (a) => { need(a, 1, 2); return a[1] !== undefined ? S(a[1]) : toStr(S(a[0])); });

// Fechas y horas
const ymd = (n: number) => { const d = fromSerial(n); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()] as const; };
const addMonths = (n: number, m: number, end: boolean) => { const [y, mo, d] = ymd(n); const last = new Date(Date.UTC(y, mo - 1 + m + 1, 0)).getUTCDate(); return toSerial(y, mo + m, end ? last : Math.min(d, last)); };
const isWork = (n: number, hol: Set<number>) => { const wd = fromSerial(n).getUTCDay(); return wd !== 0 && wd !== 6 && !hol.has(Math.floor(n)); };
const holidays = (v?: Val) => new Set(v === undefined ? [] : flat(v).filter((x): x is number => typeof x === "number").map(Math.floor));
def("EDATE FECHA.MES", (a) => { need(a, 2); return addMonths(Math.floor(toNum(S(a[0]))), Math.trunc(toNum(S(a[1]))), false); });
def("EOMONTH FIN.MES", (a) => { need(a, 2); return addMonths(Math.floor(toNum(S(a[0]))), Math.trunc(toNum(S(a[1]))), true); });
def("NETWORKDAYS DIAS.LAB", (a) => { need(a, 2, 3); let s = Math.floor(toNum(S(a[0]))), e = Math.floor(toNum(S(a[1]))); const sign = e < s ? -1 : 1; if (sign < 0) [s, e] = [e, s]; const hol = holidays(a[2]); let n = 0; for (let d = s; d <= e; d++) if (isWork(d, hol)) n++; return n * sign; });
def("WORKDAY DIA.LAB", (a) => { need(a, 2, 3); let d = Math.floor(toNum(S(a[0]))); let k = Math.trunc(toNum(S(a[1]))); const hol = holidays(a[2]); const st = k < 0 ? -1 : 1; while (k !== 0) { d += st; if (isWork(d, hol)) k -= st; } return d; });
def("HOUR HORA", (a) => { need(a, 1); return Math.floor(((toNum(S(a[0])) % 1) * 24) + 1e-9); });
def("MINUTE MINUTO", (a) => { need(a, 1); return Math.floor(((toNum(S(a[0])) * 1440) % 60) + 1e-7) % 60; });
def("SECOND SEGUNDO", (a) => { need(a, 1); return Math.round((toNum(S(a[0])) * 86400) % 60) % 60; });
def("TIME NSHORA", (a) => { need(a, 3); const t = (toNum(S(a[0])) * 3600 + toNum(S(a[1])) * 60 + toNum(S(a[2]))) / 86400; return t - Math.floor(t); });
def("DATEDIF SIFECHA", (a) => {
  need(a, 3);
  const s = Math.floor(toNum(S(a[0]))), e = Math.floor(toNum(S(a[1]))), u = toStr(S(a[2])).toUpperCase();
  if (e < s) throw ERR.num();
  const [y1, m1, d1] = ymd(s), [y2, m2, d2] = ymd(e);
  const months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  switch (u) {
    case "D": return e - s;
    case "M": return months;
    case "Y": return Math.floor(months / 12);
    case "YM": return months % 12;
    case "MD": return d2 >= d1 ? d2 - d1 : e - toSerial(y2, m2 - 1, d1);
    case "YD": { let base = toSerial(y2, m1, d1); if (base > e) base = toSerial(y2 - 1, m1, d1); return e - base; }
    default: throw ERR.num();
  }
});
def("WEEKNUM NUM.DE.SEMANA", (a) => { need(a, 1, 2); const n = Math.floor(toNum(S(a[0]))); const t = num1(a, 1, 1); const [y] = ymd(n); const jan1 = toSerial(y, 1, 1); const start = t === 2 || t === 11 ? 1 : 0; const wd = (fromSerial(jan1).getUTCDay() - start + 7) % 7; return Math.floor((n - jan1 + wd) / 7) + 1; });
def("ISOWEEKNUM ISO.NUM.DE.SEMANA", (a) => { need(a, 1); const n = Math.floor(toNum(S(a[0]))); const d = fromSerial(n); const wd = (d.getUTCDay() + 6) % 7; const thu = n - wd + 3; const [y] = ymd(thu); return Math.floor((thu - toSerial(y, 1, 1)) / 7) + 1; });
def("DATEVALUE FECHANUMERO", (a) => {
  need(a, 1);
  const s = toStr(S(a[0])).trim();
  let m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(s);
  if (m) { let y = Number(m[3]); if (y < 100) y += 2000; return toSerial(y, Number(m[2]), Number(m[1])); }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return toSerial(Number(m[1]), Number(m[2]), Number(m[3]));
  throw ERR.value();
});
def("TIMEVALUE HORANUMERO", (a) => { need(a, 1); const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i.exec(toStr(S(a[0]))); if (!m) throw ERR.value(); let h = Number(m[1]); if (m[4]?.toLowerCase() === "pm" && h < 12) h += 12; if (m[4]?.toLowerCase() === "am" && h === 12) h = 0; return (h * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0)) / 86400; });
def("DAYS360 DIAS360", (a) => { need(a, 2, 3); const [y1, m1, d1a] = ymd(Math.floor(toNum(S(a[0])))), [y2, m2, d2a] = ymd(Math.floor(toNum(S(a[1])))); let d1 = d1a, d2 = d2a; if (d1 === 31) d1 = 30; if (d2 === 31 && d1 >= 30) d2 = 30; return (y2 - y1) * 360 + (m2 - m1) * 30 + (d2 - d1); });
def("YEARFRAC FRAC.AÑO", (a) => {
  need(a, 2, 3);
  const s0 = Math.floor(toNum(S(a[0]))), e0 = Math.floor(toNum(S(a[1]))), b = num1(a, 2, 0);
  const s1 = Math.min(s0, e0), e1 = Math.max(s0, e0), d = e1 - s1;
  if (b === 1) return d / 365.25;
  if (b === 2) return d / 360;
  if (b === 3) return d / 365;
  const [y1, m1, d1a] = ymd(s1), [y2, m2, d2a] = ymd(e1);
  let d1 = d1a, d2 = d2a;
  if (d1 === 31) d1 = 30;
  if (d2 === 31 && (b === 4 || d1 >= 30)) d2 = 30;
  return ((y2 - y1) * 360 + (m2 - m1) * 30 + (d2 - d1)) / 360;
});

// Finanzas
const fvOf = (r: number, n: number, p: number, pv: number, t: number) => (r === 0 ? -(pv + p * n) : -(pv * (1 + r) ** n + (p * (1 + r * t) * ((1 + r) ** n - 1)) / r));
def("FV VF", (a) => { need(a, 3, 5); return fvOf(toNum(S(a[0])), toNum(S(a[1])), toNum(S(a[2])), num1(a, 3, 0), num1(a, 4, 0)); });
def("PV VA", (a) => { need(a, 3, 5); const r = toNum(S(a[0])), n = toNum(S(a[1])), p = toNum(S(a[2])), fv = num1(a, 3, 0), t = num1(a, 4, 0); if (r === 0) return -(fv + p * n); return -(fv + (p * (1 + r * t) * ((1 + r) ** n - 1)) / r) / (1 + r) ** n; });
def("NPV VNA", (a) => { const r = toNum(S(a[0])); return nums(a.slice(1)).reduce((s, x, i) => s + x / (1 + r) ** (i + 1), 0); });
def("IRR TIR", (a) => {
  need(a, 1, 2);
  const cf = nums([a[0]]);
  if (!cf.some((x) => x > 0) || !cf.some((x) => x < 0)) throw ERR.num();
  let r = a[1] !== undefined ? toNum(S(a[1])) : 0.1;
  for (let i = 0; i < 100; i++) {
    let f = 0, df = 0;
    cf.forEach((x, k) => { f += x / (1 + r) ** k; df -= (k * x) / (1 + r) ** (k + 1); });
    if (Math.abs(df) < 1e-14) break;
    const nr = r - f / df;
    if (Math.abs(nr - r) < 1e-10) return nr;
    r = nr;
  }
  throw ERR.num();
});
def("RATE TASA", (a) => {
  need(a, 3, 6);
  const n = toNum(S(a[0])), p = toNum(S(a[1])), pv = toNum(S(a[2])), fv = num1(a, 3, 0), t = num1(a, 4, 0);
  let r = num1(a, 5, 0.1);
  for (let i = 0; i < 200; i++) {
    const f = (x: number) => (Math.abs(x) < 1e-12 ? pv + p * n + fv : pv * (1 + x) ** n + (p * (1 + x * t) * ((1 + x) ** n - 1)) / x + fv);
    const y = f(r), d = (f(r + 1e-7) - y) / 1e-7;
    if (!d) break;
    const nr = r - y / d;
    if (Math.abs(nr - r) < 1e-10) return nr;
    r = nr;
  }
  throw ERR.num();
});
def("NPER", (a) => { need(a, 3, 5); const r = toNum(S(a[0])), p = toNum(S(a[1])), pv = toNum(S(a[2])), fv = num1(a, 3, 0), t = num1(a, 4, 0); if (r === 0) { if (p === 0) throw ERR.num(); return -(pv + fv) / p; } const z = p * (1 + r * t) / r; const v = (z - fv) / (pv + z); if (v <= 0) throw ERR.num(); return Math.log(v) / Math.log(1 + r); });
const pmtOf = (r: number, n: number, pv: number, fv: number, t: number) => { if (r === 0) return -(pv + fv) / n; const q = (1 + r) ** n; return -(r * (pv * q + fv)) / ((1 + r * t) * (q - 1)); };
def("IPMT PAGOINT", (a) => { need(a, 4, 6); const r = toNum(S(a[0])), per = toNum(S(a[1])), n = toNum(S(a[2])), pv = toNum(S(a[3])), fv = num1(a, 4, 0), t = num1(a, 5, 0); const pmt = pmtOf(r, n, pv, fv, t); if (per === 1 && t === 1) return 0; const bal = -fvOf(r, per - 1, pmt, pv, t); const ip = -bal * r; return t === 1 ? ip / (1 + r) : ip; });
def("PPMT PAGOPRIN", (a) => { need(a, 4, 6); const r = toNum(S(a[0])), per = toNum(S(a[1])), n = toNum(S(a[2])), pv = toNum(S(a[3])), fv = num1(a, 4, 0), t = num1(a, 5, 0); const pmt = pmtOf(r, n, pv, fv, t); const bal = -fvOf(r, per - 1, pmt, pv, t); let ip = -bal * r; if (t === 1) ip = per === 1 ? 0 : ip / (1 + r); return pmt - ip; });
def("SLN SLN", (a) => { need(a, 3); const life = toNum(S(a[2])); if (!life) throw ERR.div(); return (toNum(S(a[0])) - toNum(S(a[1]))) / life; });

// Búsqueda y referencia
lazy("ROW FILA", (a, c) => { if (!a.length) return c.here.r + 1; const q = c.ref(a[0]); if (!q) throw ERR.value(); return q.r0 + 1; });
lazy("COLUMN COLUMNA", (a, c) => { if (!a.length) return c.here.c + 1; const q = c.ref(a[0]); if (!q) throw ERR.value(); return q.c0 + 1; });
lazy("OFFSET DESREF", (a, c) => {
  if (a.length < 3 || a.length > 5) throw ERR.value();
  const q = c.ref(a[0]);
  if (!q) throw ERR.value();
  const dr = Math.trunc(toNum(c.evS(a[1]))), dc = Math.trunc(toNum(c.evS(a[2])));
  const h = a[3] !== undefined && c.evS(a[3]) !== "" ? Math.trunc(toNum(c.evS(a[3]))) : q.r1 - q.r0 + 1;
  const w = a[4] !== undefined && c.evS(a[4]) !== "" ? Math.trunc(toNum(c.evS(a[4]))) : q.c1 - q.c0 + 1;
  const r0 = q.r0 + dr, c0 = q.c0 + dc;
  if (r0 < 0 || c0 < 0 || h < 1 || w < 1) throw ERR.ref();
  return c.area({ si: q.si, r0, c0, r1: r0 + h - 1, c1: c0 + w - 1 });
});
lazy("INDIRECT INDIRECTO", (a, c) => { if (a.length < 1 || a.length > 2) throw ERR.value(); const q = c.parseRef(toStr(c.evS(a[0]))); if (!q) throw ERR.ref(); return c.area(q); });
lazy("ADDRESS DIRECCION", (a, c) => {
  if (a.length < 2) throw ERR.value();
  const r = Math.trunc(toNum(c.evS(a[0]))), col = Math.trunc(toNum(c.evS(a[1])));
  if (r < 1 || col < 1) throw ERR.value();
  const abs = a[2] !== undefined ? Math.trunc(toNum(c.evS(a[2]))) : 1;
  const sheet = a[4] !== undefined ? toStr(c.evS(a[4])) : "";
  const ref = `${abs === 1 || abs === 3 ? "$" : ""}${colName(col - 1)}${abs === 1 || abs === 2 ? "$" : ""}${r}`;
  return sheet ? `${quoteSheet(sheet)}!${ref}` : ref;
});
lazy("ISFORMULA ESFORMULA", (a, c) => { const q = c.ref(a[0]); if (!q) throw ERR.value(); return c.raw(q.si, q.r0, q.c0).startsWith("="); });
def("LOOKUP BUSCAR", (a) => {
  need(a, 2, 3);
  const look = asMat(a[1]);
  const vertical = look.length >= (look[0]?.length ?? 0);
  const list = vertical ? look.map((r) => r[0]) : look[0];
  const i = lookupIndex(list, S(a[0]), 1);
  if (i < 0) throw ERR.na();
  if (a[2] !== undefined) { const res = asMat(a[2]); return res.length > 1 ? res[i]?.[0] ?? null : res[0]?.[i] ?? null; }
  return vertical ? look[i][look[i].length - 1] : look[look.length - 1][i];
});
// Matrices (dentro de otras funciones: SUMA(FILTRAR(…)), CONTARA(UNICOS(…)))
def("TRANSPOSE TRANSPONER", (a) => { need(a, 1); const m = asMat(a[0]); return m[0].map((_, c) => m.map((row) => row[c])); });
def("UNIQUE UNICOS", (a) => { need(a, 1, 3); const m = asMat(a[0]); const seen = new Set<string>(); const out: Matrix = []; for (const row of m) { const k = JSON.stringify(row.map((v) => (typeof v === "string" ? v.toLowerCase() : isErr(v) ? v.code : v))); if (!seen.has(k)) { seen.add(k); out.push(row); } } return out.length ? out : [[ERR.value()]]; });
def("FILTER FILTRAR", (a) => { need(a, 2, 3); const m = asMat(a[0]), inc = asMat(a[1]); const out = m.filter((_, r) => { const v = inc.length === m.length ? inc[r][0] : inc[0]?.[r]; return v !== null && toBool(v as Scalar); }); if (!out.length) { if (a[2] !== undefined) return a[2]; throw ERR.value(); } return out; });
def("SORT ORDENAR", (a) => { need(a, 1, 4); const m = asMat(a[0]).map((r) => [...r]); const idx = Math.max(1, Math.floor(num1(a, 1, 1))) - 1; const ord = num1(a, 2, 1); m.sort((x, y) => cmp(x[idx] ?? null, y[idx] ?? null) * (ord < 0 ? -1 : 1)); return m; });
def("SEQUENCE SECUENCIA", (a) => { need(a, 1, 4); const rows = Math.floor(toNum(S(a[0]))), cols = Math.floor(num1(a, 1, 1)), st = num1(a, 2, 1), step = num1(a, 3, 1); if (rows < 1 || cols < 1 || rows * cols > 1e6) throw ERR.value(); return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => st + (r * cols + c) * step)); });

/** Nombres de función conocidos (para autocompletar). */
export const FUNCTION_NAMES = Object.keys(F).sort();

/** Funciones que Excel guarda con el prefijo _xlfn. (posteriores a Excel 2007). */
const XLFN = new Set(["IFS", "XLOOKUP", "CONCAT", "TEXTJOIN", "STDEV.S", "STDEV.P", "VAR.S", "VAR.P", "DAYS", "IFNA", "SWITCH", "XOR", "MAXIFS", "MINIFS", "CEILING.MATH", "FLOOR.MATH", "MODE.SNGL", "RANK.EQ", "PERCENTILE.INC", "QUARTILE.INC", "FORECAST.LINEAR", "ISOWEEKNUM", "NUMBERVALUE", "UNICHAR", "UNICODE", "ARABIC", "TEXTBEFORE", "TEXTAFTER", "ISFORMULA", "UNIQUE", "FILTER", "SORT", "SEQUENCE"]);

/** Fórmula tal como la guarda Excel: funciones en inglés, «,» como separador y TRUE/FALSE. */
export function toExcelFormula(formula: string): string {
  const body = formula.startsWith("=") ? formula.slice(1) : formula;
  let toks: Tok[];
  try { toks = tokenize(body); } catch { return body; }
  return toks.map((t) => {
    if (t.t === "fn") { const c = CANON[t.v] ?? t.v; return XLFN.has(c) ? `_xlfn.${c}` : c; }
    if (t.t === "op" && t.v === ",") return ",";
    if (t.t === "id" && t.v in BOOLS) return BOOLS[t.v] ? "TRUE" : "FALSE";
    return t.s;
  }).join("");
}

/** Fórmula leída de un XLSX: se quita el prefijo _xlfn. */
export const fromExcelFormula = (f: string) => `=${f.replace(/_xlfn\./gi, "")}`;

/* ───────────── Evaluación ───────────── */

/** Valor literal de una celda (no fórmula): número, lógico o texto. */
export function literal(v: string): Scalar {
  if (v === "") return null;
  const n = parseNumberLiteral(v);
  if (n !== null) return n;
  const u = v.toUpperCase();
  if (u === "TRUE" || u === "VERDADERO") return true;
  if (u === "FALSE" || u === "FALSO") return false;
  if (/^#(DIV\/0!|REF!|NAME\?|VALUE!|N\/A|NUM!)$/.test(u)) return new FErr(u);
  return v.startsWith("'") ? v.slice(1) : v;
}

/**
 * Calculadora de un libro: calcula cada celda la primera vez que se pide y guarda el
 * resultado. Se crea una nueva cada vez que cambia el libro.
 */
export class Calc {
  private memo = new Map<string, Scalar>();
  private stack = new Set<string>();
  private ast = new Map<string, Node | Error>();
  private byName = new Map<string, number>();
  private names = new Map<string, string>();
  private here = { si: 0, r: 0, c: 0 };
  constructor(private book: Workbook) {
    book.sheets.forEach((s, i) => this.byName.set(s.name.toLowerCase(), i));
    for (const [n, ref] of Object.entries(book.names ?? {})) this.names.set(n.toUpperCase(), ref.startsWith("=") ? ref : `=${ref}`);
  }

  /** Rango de un nodo referencia o nombre. */
  private refArea(n: Node, own: number): Area | null {
    if (n.k === "name") { const t = this.names.get(n.v); if (!t) return null; const node = this.parsed(t); return node.k === "name" ? null : this.refArea(node, own); }
    if (n.k !== "ref") return null;
    const si = this.sheetIndex(n.sheet, own);
    const sheet = this.book.sheets[si];
    if (!sheet) return null;
    const b = n.b ?? n.a;
    return {
      si,
      r0: n.a.r === undefined ? 0 : Math.min(n.a.r, b.r ?? n.a.r), r1: n.a.r === undefined ? sheet.rows - 1 : Math.max(n.a.r, b.r ?? n.a.r),
      c0: n.a.c === undefined ? 0 : Math.min(n.a.c, b.c ?? n.a.c), c1: n.a.c === undefined ? sheet.cols - 1 : Math.max(n.a.c, b.c ?? n.a.c),
    };
  }
  private areaVal(q: Area): Val {
    if (!this.book.sheets[q.si]) throw ERR.ref();
    if (q.r0 === q.r1 && q.c0 === q.c1) return this.value(q.si, q.r0, q.c0);
    if ((q.r1 - q.r0 + 1) * (q.c1 - q.c0 + 1) > 2e6) throw ERR.num();
    const m: Matrix = [];
    for (let r = q.r0; r <= q.r1; r++) { const row: Scalar[] = []; for (let c = q.c0; c <= q.c1; c++) row.push(this.value(q.si, r, c)); m.push(row); }
    return m;
  }
  /** ¿Existe el nombre? (para el cuadro de nombres). */
  hasName(n: string) { return this.names.has(n.toUpperCase()); }

  sheetIndex(name?: string, own = 0) {
    if (name === undefined) return own;
    return this.byName.get(name.toLowerCase()) ?? -1;
  }

  value(si: number, r: number, c: number): Scalar {
    const sheet = this.book.sheets[si];
    if (!sheet) return ERR.ref();
    const id = `${si}:${r},${c}`;
    const hit = this.memo.get(id);
    if (hit !== undefined) return hit;
    const raw = sheet.cells[key(r, c)]?.v ?? "";
    if (!raw.startsWith("=") || raw.length === 1) { const v = literal(raw); this.memo.set(id, v); return v; }
    if (this.stack.has(id)) return ERR.circ();
    this.stack.add(id);
    const prevHere = this.here;
    this.here = { si, r, c };
    let out: Scalar;
    try {
      const node = this.parsed(raw);
      out = scalar(this.eval(node, si));
      if (typeof out === "number" && !Number.isFinite(out)) out = ERR.num();
    } catch (e) {
      out = isErr(e) ? e : ERR.name();
    }
    this.here = prevHere;
    this.stack.delete(id);
    this.memo.set(id, out);
    return out;
  }

  /** Evalúa una fórmula suelta (sin guardarla) en el contexto de una hoja. */
  evaluate(formula: string, si: number): Scalar {
    try { return scalar(this.eval(this.parsed(formula), si)); } catch (e) { return isErr(e) ? e : ERR.name(); }
  }

  private parsed(raw: string): Node {
    let n = this.ast.get(raw);
    if (!n) { try { n = parse(raw.slice(1)); } catch (e) { n = e as Error; } this.ast.set(raw, n); }
    if (n instanceof Error) throw ERR.name();
    return n;
  }

  private range(n: Extract<Node, { k: "ref" }>, own: number): Val {
    const si = this.sheetIndex(n.sheet, own);
    const sheet: Sheet | undefined = this.book.sheets[si];
    if (!sheet) throw ERR.ref();
    if (!n.b) {
      if (n.a.r === undefined || n.a.c === undefined) throw ERR.ref();
      return this.value(si, n.a.r, n.a.c);
    }
    const r0 = Math.min(n.a.r ?? 0, n.b.r ?? 0), r1 = n.a.r === undefined ? sheet.rows - 1 : Math.max(n.a.r, n.b.r ?? 0);
    const c0 = Math.min(n.a.c ?? 0, n.b.c ?? 0), c1 = n.a.c === undefined ? sheet.cols - 1 : Math.max(n.a.c, n.b.c ?? 0);
    // Rangos de columna o fila completos: se recortan a las celdas con contenido
    let rEnd = r1, cEnd = c1;
    if (n.a.r === undefined || n.a.c === undefined) {
      let mr = -1, mc = -1;
      for (const k of Object.keys(sheet.cells)) { const [r, c] = k.split(",").map(Number); if (r > mr) mr = r; if (c > mc) mc = c; }
      rEnd = Math.min(r1, mr); cEnd = Math.min(c1, mc);
    }
    const m: Matrix = [];
    for (let r = r0; r <= rEnd; r++) { const row: Scalar[] = []; for (let c = c0; c <= cEnd; c++) row.push(this.value(si, r, c)); m.push(row); }
    return m.length ? m : [[null]];
  }

  private eval(n: Node, si: number): Val {
    switch (n.k) {
      case "num": return n.v;
      case "str": return n.v;
      case "bool": return n.v;
      case "err": return new FErr(n.v);
      case "name": {
        const t = this.names.get(n.v);
        if (!t) throw ERR.name();
        const node = this.parsed(t);
        if (node.k === "name" && node.v === n.v) throw ERR.circ();
        return this.eval(node, si);
      }
      case "ref": return this.range(n, si);
      case "arr": return n.rows.map((row) => row.map((x) => scalar(this.eval(x, si))));
      case "neg": return -toNum(scalar(this.eval(n.e, si)));
      case "pct": return toNum(scalar(this.eval(n.e, si))) / 100;
      case "fn": {
        const fn = F[n.name] ?? F[n.name.replace(/^_XLFN\./, "")];
        if (!fn) throw ERR.name();
        if (fn.lazy) return fn.f(n.args, {
          ev: (x) => this.eval(x, si), evS: (x) => scalar(this.eval(x, si)),
          here: this.here,
          ref: (x) => this.refArea(x, si),
          area: (q) => this.areaVal(q),
          parseRef: (text) => { try { const node = parse(text.replace(/^=/, "")); return this.refArea(node, si); } catch { return null; } },
          sheetName: (i) => this.book.sheets[i]?.name ?? "",
          raw: (i, r, c) => this.book.sheets[i]?.cells[key(r, c)]?.v ?? "",
        });
        return (fn.f as (a: Val[]) => Val)(n.args.map((x) => this.eval(x, si)));
      }
      case "bin": {
        const l = scalar(this.eval(n.l, si)), r = scalar(this.eval(n.r, si));
        switch (n.op) {
          case "+": return toNum(l) + toNum(r);
          case "-": return toNum(l) - toNum(r);
          case "*": return toNum(l) * toNum(r);
          case "/": { const d = toNum(r); const x = toNum(l); if (d === 0) throw ERR.div(); return x / d; }
          case "^": return toNum(l) ** toNum(r);
          case "&": return toStr(l) + toStr(r);
          case "=": return cmp(l, r) === 0;
          case "<>": return cmp(l, r) !== 0;
          case "<": return cmp(l, r) < 0;
          case ">": return cmp(l, r) > 0;
          case "<=": return cmp(l, r) <= 0;
          case ">=": return cmp(l, r) >= 0;
        }
      }
    }
    throw ERR.value();
  }
}

/** Referencias que aparecen en una fórmula (para resaltarlas al editar). */
export function formulaRefs(formula: string): { sheet?: string; r0: number; c0: number; r1: number; c1: number; start: number; end: number }[] {
  if (!formula.startsWith("=")) return [];
  let toks: Tok[];
  try { toks = tokenize(formula.slice(1)); } catch { return []; }
  const out: ReturnType<typeof formulaRefs> = [];
  let pos = 1;
  for (const t of toks) {
    if (t.t === "ref" && t.a.r !== undefined && t.a.c !== undefined) {
      const b = t.b ?? t.a;
      out.push({ sheet: t.sheet, r0: Math.min(t.a.r, b.r ?? t.a.r), c0: Math.min(t.a.c, b.c ?? t.a.c), r1: Math.max(t.a.r, b.r ?? t.a.r), c1: Math.max(t.a.c, b.c ?? t.a.c), start: pos, end: pos + t.s.length });
    }
    pos += t.s.length;
  }
  return out;
}
