/**
 * Modelo de Cajal: un libro con varias hojas. Cada celda guarda lo que escribió el usuario
 * (`v`: texto, número o fórmula que empieza por «=») y su formato. Los valores calculados no
 * se guardan: se recalculan al abrir.
 */
export type HAlign = "left" | "center" | "right";
export type NumFmt = "general" | "number" | "currency" | "percent" | "date" | "time" | "datetime" | "scientific" | "fraction" | "accounting" | "text" | "custom";
export type VAlign = "top" | "middle" | "bottom";
/** Estilo de un lado del borde: grosor/tipo y, opcionalmente, color («thin», «thick #C6413A»). */
export type BorderLine = string;
export const BORDER_KINDS = ["thin", "medium", "thick", "dashed", "dotted", "double"] as const;

export interface CellStyle {
  b?: boolean;
  i?: boolean;
  u?: boolean;
  s?: boolean;
  align?: HAlign;
  color?: string;
  bg?: string;
  fmt?: NumFmt;
  /** Decimales para los formatos número, moneda y porcentaje. */
  dec?: number;
  wrap?: boolean;
  /** Borde inferior (para líneas de totales y cabeceras). Equivale a `bd.b = "thin"`. */
  border?: boolean;
  /** Bordes por lado: arriba, derecha, abajo, izquierda. */
  bd?: { t?: BorderLine; r?: BorderLine; b?: BorderLine; l?: BorderLine };
  /** Alineación vertical (por defecto, abajo, como Excel). */
  va?: VAlign;
  /** Tamaño de letra en puntos (por defecto 10). */
  fs?: number;
  /** Familia de letra: sin serifa (por defecto), con serifa o monoespaciada. */
  ff?: "serif" | "mono";
  /** Código de formato propio (fmt = "custom"), con la sintaxis de Excel: «#.##0,00 €;[Rojo]-#.##0,00 €». */
  code?: string;
}

export interface PrintSetup {
  landscape?: boolean;
  /** Ajustar al ancho de la página o a una sola página. */
  fit?: "none" | "width" | "page";
  /** Imprimir la cuadrícula y las cabeceras de filas y columnas. */
  grid?: boolean;
  headings?: boolean;
  /** Filas que se repiten arriba en cada página (desde la primera). */
  repeat?: number;
  /** Área de impresión («A1:F40»); sin ella, el rango usado. */
  area?: string;
  margins?: "normal" | "narrow" | "wide";
  center?: boolean;
  header?: string;
  footer?: string;
}

/** Celda: lo escrito (`v`), su formato y, si la tiene, una nota. */
export interface CellData { v: string; st?: CellStyle; n?: string }

export type ChartType = "column" | "bar" | "line" | "area" | "pie";

/** Gráfico flotante sobre la hoja. Posición y tamaño en píxeles de la hoja al 100 %. */
export interface Chart {
  id: string;
  type: ChartType;
  /** Rango de datos en la misma hoja («A1:C7»). */
  range: string;
  title?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Series en filas en lugar de en columnas. */
  byRow?: boolean;
  stacked?: boolean;
  /** Ocultar la leyenda (con dos o más series se muestra por defecto). */
  noLegend?: boolean;
}

/** Estilo que aplica una regla de formato condicional. */
export interface CondStyle { bg?: string; color?: string; b?: boolean }

export type CondType =
  | "gt" | "lt" | "between" | "eq" | "neq" | "contains" | "notContains" | "blank" | "notBlank"
  | "dup" | "unique" | "top" | "bottom" | "above" | "below" | "scale" | "bar";

/** Regla de formato condicional sobre un rango. `a` y `b` son números, textos o fórmulas («=B2»). */
export interface CondRule {
  id: string;
  range: string;
  type: CondType;
  a?: string;
  b?: string;
  style?: CondStyle;
  /** Escalas de color: colores del mínimo, (punto medio) y máximo. Barras: un solo color. */
  colors?: string[];
}

/** Autofiltro: rango con la fila de cabecera y los valores ocultos por columna (desplazamiento desde la primera). */
export interface SheetFilter { range: string; hide: Record<number, string[]> }

export type ValidType = "list" | "number" | "integer" | "date" | "length";

export interface Validation {
  id: string;
  range: string;
  type: ValidType;
  /** Lista: valores separados por comas, o un rango («=$F$1:$F$5»). */
  list?: string;
  min?: string;
  max?: string;
  /** true: rechaza lo que no cumple; false: solo avisa. */
  strict: boolean;
  /** Mensaje de error propio. */
  msg?: string;
}

export interface Sheet {
  id: string;
  name: string;
  /** Clave «fila,columna» con índices desde 0. */
  cells: Record<string, CellData>;
  colW: Record<number, number>;
  rowH: Record<number, number>;
  /** Filas y columnas inmovilizadas. */
  freezeR?: number;
  freezeC?: number;
  rows: number;
  cols: number;
  charts?: Chart[];
  /** Celdas combinadas («A1:C1»). */
  merges?: string[];
  cond?: CondRule[];
  filter?: SheetFilter;
  valid?: Validation[];
  /** Filas y columnas ocultas a mano. */
  hideR?: number[];
  hideC?: number[];
  /** Color de la pestaña. */
  tab?: string;
  print?: PrintSetup;
}

export interface Workbook {
  id: string;
  title: string;
  sheets: Sheet[];
  active: number;
  /** Rangos con nombre: nombre → referencia («Ventas!$B$2:$B$13»). */
  names?: Record<string, string>;
  /** Sala de colaboración en tiempo real. */
  collab?: { room: string; server?: string; host: boolean };
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_W = 100;
export const DEFAULT_H = 24;
export const HEAD_W = 46;
export const HEAD_H = 24;

export const key = (r: number, c: number) => `${r},${c}`;
export const unkey = (k: string): [number, number] => { const [r, c] = k.split(","); return [Number(r), Number(c)]; };

export function colName(c: number) {
  let s = "";
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
export function colIndex(name: string) {
  let n = 0;
  for (const ch of name.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
export const addr = (r: number, c: number) => `${colName(c)}${r + 1}`;

export function parseAddr(a: string): [number, number] | null {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(a.trim());
  if (!m) return null;
  return [Number(m[2]) - 1, colIndex(m[1])];
}

export type Rect = { r0: number; c0: number; r1: number; c1: number };
export const norm = (a: [number, number], b: [number, number]): Rect => ({ r0: Math.min(a[0], b[0]), c0: Math.min(a[1], b[1]), r1: Math.max(a[0], b[0]), c1: Math.max(a[1], b[1]) });
export const rectAddr = (q: Rect) => (q.r0 === q.r1 && q.c0 === q.c1 ? addr(q.r0, q.c0) : `${addr(q.r0, q.c0)}:${addr(q.r1, q.c1)}`);

export const newSheetId = () => `s${Math.random().toString(36).slice(2, 9)}`;
export const newRuleId = () => `r${Math.random().toString(36).slice(2, 9)}`;
export const newChartId = () => `g${Math.random().toString(36).slice(2, 9)}`;

export function parseRange(a: string): Rect | null {
  const [p, q] = a.replace(/^=/, "").split(":");
  const A = parseAddr(p ?? ""), B = parseAddr(q ?? p ?? "");
  return A && B ? norm(A, B) : null;
}

export function blankSheet(name: string, rows = 200, cols = 26): Sheet {
  return { id: newSheetId(), name, cells: {}, colW: {}, rowH: {}, rows, cols };
}

/** Construye una hoja a partir de filas de texto (para plantillas y pruebas). */
export function sheetFrom(name: string, data: (string | number | null)[][], styles?: Record<string, CellStyle>): Sheet {
  const s = blankSheet(name, Math.max(200, data.length + 50), Math.max(26, ...data.map((r) => r.length + 4)));
  data.forEach((row, r) => row.forEach((v, c) => { if (v !== null && v !== "") s.cells[key(r, c)] = { v: String(v) }; }));
  for (const [a, st] of Object.entries(styles ?? {})) {
    const [p, q] = a.split(":");
    const A = parseAddr(p), B = parseAddr(q ?? p);
    if (!A || !B) continue;
    const R = norm(A, B);
    for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) {
      const k = key(r, c);
      s.cells[k] = { v: s.cells[k]?.v ?? "", st: { ...s.cells[k]?.st, ...st } };
    }
  }
  return s;
}

export const colW = (s: Sheet, c: number) => s.colW[c] ?? DEFAULT_W;
export const rowH = (s: Sheet, r: number) => s.rowH[r] ?? DEFAULT_H;
