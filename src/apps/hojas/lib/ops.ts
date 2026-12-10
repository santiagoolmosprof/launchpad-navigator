/**
 * Operaciones sobre el libro (puras: devuelven copias). Insertar o borrar filas y columnas
 * ajusta las fórmulas de todas las hojas; copiar y rellenar desplaza las referencias relativas.
 */
import { literal, shiftRefs, translate, Calc, type Scalar } from "./formula";
import { key, newRuleId, parseRange, rectAddr, unkey, type CellData, type CondRule, type Rect, type Sheet, type Validation, type Workbook } from "./model";

export const cloneSheet = (s: Sheet): Sheet => ({
  ...s, cells: { ...s.cells }, colW: { ...s.colW }, rowH: { ...s.rowH },
  ...(s.charts ? { charts: s.charts.map((c) => ({ ...c })) } : {}),
  ...(s.merges ? { merges: [...s.merges] } : {}),
  ...(s.cond ? { cond: s.cond.map((c) => ({ ...c, style: c.style && { ...c.style }, colors: c.colors && [...c.colors] })) } : {}),
  ...(s.filter ? { filter: { range: s.filter.range, hide: { ...s.filter.hide } } } : {}),
  ...(s.valid ? { valid: s.valid.map((v) => ({ ...v })) } : {}),
  ...(s.hideR ? { hideR: [...s.hideR] } : {}),
  ...(s.hideC ? { hideC: [...s.hideC] } : {}),
  ...(s.print ? { print: { ...s.print } } : {}),
});

export function withSheet(book: Workbook, si: number, f: (s: Sheet) => Sheet): Workbook {
  return { ...book, sheets: book.sheets.map((s, i) => (i === si ? f(cloneSheet(s)) : s)) };
}

/**
 * Bloque de celdas copiado: contenido y formato relativos a su esquina, más las celdas
 * combinadas, las reglas de formato condicional y las validaciones que caen dentro.
 */
export type Clip = {
  rows: number; cols: number; cells: (CellData | null)[][]; origin: [number, number]; cut?: boolean; sheet?: number;
  merges?: Rect[]; cond?: CondRule[]; valid?: Validation[];
};

const overlap = (a: Rect, b: Rect): Rect | null => {
  const q = { r0: Math.max(a.r0, b.r0), c0: Math.max(a.c0, b.c0), r1: Math.min(a.r1, b.r1), c1: Math.min(a.c1, b.c1) };
  return q.r0 <= q.r1 && q.c0 <= q.c1 ? q : null;
};
const shift = (q: Rect, dr: number, dc: number): Rect => ({ r0: q.r0 + dr, c0: q.c0 + dc, r1: q.r1 + dr, c1: q.c1 + dc });

export function copyRect(s: Sheet, q: Rect): Clip {
  const cells: (CellData | null)[][] = [];
  for (let r = q.r0; r <= q.r1; r++) {
    const row: (CellData | null)[] = [];
    for (let c = q.c0; c <= q.c1; c++) row.push(s.cells[key(r, c)] ?? null);
    cells.push(row);
  }
  const rel = (x: Rect) => shift(x, -q.r0, -q.c0);
  const merges = (s.merges ?? []).map((m) => parseRange(m)).filter((m): m is Rect => !!m && m.r0 >= q.r0 && m.r1 <= q.r1 && m.c0 >= q.c0 && m.c1 <= q.c1).map(rel);
  const clipRule = <T extends { range: string }>(x: T): T[] => { const o = parseRange(x.range); const i = o && overlap(o, q); return i ? [{ ...x, range: rectAddr(rel(i)) }] : []; };
  const cond = (s.cond ?? []).flatMap(clipRule);
  const valid = (s.valid ?? []).flatMap(clipRule);
  return { rows: q.r1 - q.r0 + 1, cols: q.c1 - q.c0 + 1, cells, origin: [q.r0, q.c0], ...(merges.length ? { merges } : {}), ...(cond.length ? { cond } : {}), ...(valid.length ? { valid } : {}) };
}

/** Pega un bloque en (r, c). Si el destino es mayor que el bloque y múltiplo, lo repite. */
export function pasteClip(s: Sheet, clip: Clip, at: Rect, mode: "all" | "values" | "formats" = "all", calc?: Calc, si = 0): Sheet {
  const reps = { r: Math.max(1, Math.floor((at.r1 - at.r0 + 1) / clip.rows)), c: Math.max(1, Math.floor((at.c1 - at.c0 + 1) / clip.cols)) };
  for (let rr = 0; rr < reps.r; rr++) for (let cc = 0; cc < reps.c; cc++) {
    for (let i = 0; i < clip.rows; i++) for (let j = 0; j < clip.cols; j++) {
      const r = at.r0 + rr * clip.rows + i, c = at.c0 + cc * clip.cols + j;
      const src = clip.cells[i][j];
      const k = key(r, c);
      const prev = s.cells[k];
      if (mode === "formats") { if (src?.st || prev) s.cells[k] = { v: prev?.v ?? "", st: src?.st }; continue; }
      let v = src?.v ?? "";
      if (mode === "values" && v.startsWith("=") && calc) { const x = calc.value(clip.sheet ?? si, clip.origin[0] + i, clip.origin[1] + j); v = scalarText(x); }
      else if (v.startsWith("=") && !clip.cut) v = translate(v, r - (clip.origin[0] + i), c - (clip.origin[1] + j));
      const st = mode === "values" ? prev?.st : src?.st;
      if (!v && !st) delete s.cells[k];
      else s.cells[k] = st ? { v, st } : { v };
    }
  }
  if (mode !== "values") {
    const dest = { r0: at.r0, c0: at.c0, r1: at.r0 + reps.r * clip.rows - 1, c1: at.c0 + reps.c * clip.cols - 1 };
    const blocks: [number, number][] = [];
    for (let rr = 0; rr < reps.r; rr++) for (let cc = 0; cc < reps.c; cc++) blocks.push([at.r0 + rr * clip.rows, at.c0 + cc * clip.cols]);
    const toAbs = (range: string, r: number, c: number) => rectAddr(shift(parseRange(range)!, r, c));
    // las combinaciones del destino se sustituyen por las del bloque
    const keep = (s.merges ?? []).filter((m) => { const q = parseRange(m); return !q || !overlap(q, dest); });
    const added = blocks.flatMap(([r, c]) => (clip.merges ?? []).map((m) => rectAddr(shift(m, r, c))));
    if (keep.length + added.length) s.merges = [...keep, ...added]; else delete s.merges;
    if (clip.cond?.length) s.cond = [...blocks.flatMap(([r, c]) => clip.cond!.map((x) => ({ ...x, id: newRuleId(), range: toAbs(x.range, r, c) }))), ...(s.cond ?? [])];
    if (clip.valid?.length) {
      const rest = (s.valid ?? []).filter((v) => { const q = parseRange(v.range); return !q || !overlap(q, dest) || !(q.r0 >= dest.r0 && q.r1 <= dest.r1 && q.c0 >= dest.c0 && q.c1 <= dest.c1); });
      s.valid = [...blocks.flatMap(([r, c]) => clip.valid!.map((x) => ({ ...x, id: newRuleId(), range: toAbs(x.range, r, c) }))), ...rest];
    }
  }
  s.rows = Math.max(s.rows, at.r0 + reps.r * clip.rows + 20);
  s.cols = Math.max(s.cols, at.c0 + reps.c * clip.cols + 2);
  return s;
}

export const scalarText = (x: Scalar) => (x === null ? "" : typeof x === "object" ? x.code : typeof x === "boolean" ? (x ? "TRUE" : "FALSE") : String(x));

export function clearRect(s: Sheet, q: Rect, what: "content" | "all" = "content"): Sheet {
  for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) {
    const k = key(r, c);
    const cell = s.cells[k];
    if (!cell) continue;
    if (what === "all" || !cell.st) delete s.cells[k];
    else s.cells[k] = { v: "", st: cell.st };
  }
  return s;
}

/** Inserta (n > 0) o borra (n < 0) filas o columnas y ajusta las fórmulas de todo el libro. */
export function shiftAxis(book: Workbook, si: number, axis: "r" | "c", at: number, n: number): Workbook {
  const target = book.sheets[si].name;
  const sheets = book.sheets.map((sh, i) => {
    const s = cloneSheet(sh);
    const cells: Record<string, CellData> = {};
    for (const [k, cell] of Object.entries(s.cells)) {
      let [r, c] = unkey(k);
      const v = cell.v.startsWith("=") ? shiftRefs(cell.v, sh.name, target, axis, at, n) : cell.v;
      const next = { ...cell, v };
      if (i === si) {
        const pos = axis === "r" ? r : c;
        if (n < 0 && pos >= at && pos < at - n) continue;
        if (pos >= at) { if (axis === "r") r += n; else c += n; }
      }
      cells[key(r, c)] = next;
    }
    s.cells = cells;
    if (i === si) {
      const sizes = axis === "r" ? s.rowH : s.colW;
      const moved: Record<number, number> = {};
      for (const [p, w] of Object.entries(sizes)) {
        const pos = Number(p);
        if (n < 0 && pos >= at && pos < at - n) continue;
        moved[pos >= at ? pos + n : pos] = w;
      }
      if (axis === "r") { s.rowH = moved; s.rows = Math.max(1, s.rows + n); } else { s.colW = moved; s.cols = Math.max(1, s.cols + n); }
      // los gráficos siguen a sus datos
      if (s.charts) s.charts = s.charts.map((ch) => { const r = shiftRefs(`=${ch.range}`, sh.name, target, axis, at, n).slice(1); return r.includes("#REF!") ? ch : { ...ch, range: r }; });
      // y también las celdas combinadas, el formato condicional, el filtro y la validación
      const mv = (range: string) => { const r = shiftRefs(`=${range}`, sh.name, target, axis, at, n).slice(1); return r.includes("#REF!") ? null : r; };
      if (s.merges) s.merges = s.merges.map(mv).filter((x): x is string => !!x && x.includes(":"));
      if (s.cond) s.cond = s.cond.flatMap((c) => { const r = mv(c.range); return r ? [{ ...c, range: r }] : []; });
      if (s.valid) s.valid = s.valid.flatMap((c) => { const r = mv(c.range); return r ? [{ ...c, range: r }] : []; });
      if (s.filter) {
        const old = parseRange(s.filter.range);
        const r = mv(s.filter.range);
        if (!r || !old) delete s.filter;
        else {
          // los criterios de cada columna siguen a su columna
          const hide: Record<number, string[]> = {};
          for (const [off, vals] of Object.entries(s.filter.hide)) {
            const col = old.c0 + Number(off);
            let nc = col;
            if (axis === "c") { if (n < 0 && col >= at && col < at - n) continue; if (col >= at) nc = col + n; }
            hide[nc - parseRange(r)!.c0] = vals;
          }
          s.filter = { range: r, hide };
        }
      }
      // filas y columnas ocultas
      const mvList = (list: number[] | undefined) => list?.flatMap((x) => (n < 0 && x >= at && x < at - n ? [] : [x >= at ? x + n : x]));
      if (axis === "r" && s.hideR) { s.hideR = mvList(s.hideR); if (!s.hideR?.length) delete s.hideR; }
      if (axis === "c" && s.hideC) { s.hideC = mvList(s.hideC); if (!s.hideC?.length) delete s.hideC; }
    }
    return s;
  });
  return { ...book, sheets };
}

/** Rellena hacia abajo o a la derecha desde la primera fila/columna; las series numéricas continúan. */
export function fill(s: Sheet, src: Rect, dst: Rect): Sheet {
  const down = dst.r1 > src.r1 || dst.r0 < src.r0;
  if (down) {
    for (let c = src.c0; c <= src.c1; c++) {
      const seed: (CellData | null)[] = [];
      for (let r = src.r0; r <= src.r1; r++) seed.push(s.cells[key(r, c)] ?? null);
      const nums = seed.map((x) => (x && !x.v.startsWith("=") ? literal(x.v) : null));
      const series = seed.length >= 1 && nums.every((x) => typeof x === "number");
      const step = series && seed.length > 1 ? (nums[nums.length - 1] as number) - (nums[nums.length - 2] as number) : series ? 0 : 0;
      for (let r = dst.r0; r <= dst.r1; r++) {
        if (r >= src.r0 && r <= src.r1) continue;
        const idx = ((r - src.r0) % seed.length + seed.length) % seed.length;
        const from = seed[idx];
        const k = key(r, c);
        if (!from) { delete s.cells[k]; continue; }
        let v = from.v;
        if (v.startsWith("=")) v = translate(v, r - (src.r0 + idx), 0);
        else if (series && seed.length > 1) v = String(Number(((nums[seed.length - 1] as number) + step * (r - src.r1)).toPrecision(15)));
        s.cells[k] = { ...from, v };
      }
    }
  } else {
    for (let r = src.r0; r <= src.r1; r++) {
      const seed: (CellData | null)[] = [];
      for (let c = src.c0; c <= src.c1; c++) seed.push(s.cells[key(r, c)] ?? null);
      const nums = seed.map((x) => (x && !x.v.startsWith("=") ? literal(x.v) : null));
      const series = seed.length > 1 && nums.every((x) => typeof x === "number");
      const step = series ? (nums[nums.length - 1] as number) - (nums[nums.length - 2] as number) : 0;
      for (let c = dst.c0; c <= dst.c1; c++) {
        if (c >= src.c0 && c <= src.c1) continue;
        const idx = ((c - src.c0) % seed.length + seed.length) % seed.length;
        const from = seed[idx];
        const k = key(r, c);
        if (!from) { delete s.cells[k]; continue; }
        let v = from.v;
        if (v.startsWith("=")) v = translate(v, 0, c - (src.c0 + idx));
        else if (series) v = String(Number(((nums[seed.length - 1] as number) + step * (c - src.c1)).toPrecision(15)));
        s.cells[k] = { ...from, v };
      }
    }
  }
  s.rows = Math.max(s.rows, dst.r1 + 20);
  s.cols = Math.max(s.cols, dst.c1 + 2);
  return s;
}

/** Ordena las filas de un rango por una columna (los vacíos siempre al final). */
export function sortRect(s: Sheet, q: Rect, col: number, asc: boolean, calc: Calc, si: number, header = false): Sheet {
  return sortRectBy(s, q, [{ col, asc }], calc, si, header);
}

/** Ordena las filas de un rango por varias columnas (orden estable; las vacías, al final). */
export function sortRectBy(s: Sheet, q: Rect, keys: { col: number; asc: boolean }[], calc: Calc, si: number, header = false): Sheet {
  const r0 = header ? q.r0 + 1 : q.r0;
  const rows: { v: Scalar[]; cells: (CellData | undefined)[]; r: number }[] = [];
  for (let r = r0; r <= q.r1; r++) {
    const cells: (CellData | undefined)[] = [];
    for (let c = q.c0; c <= q.c1; c++) cells.push(s.cells[key(r, c)]);
    rows.push({ v: keys.map((k) => calc.value(si, r, k.col)), cells, r });
  }
  const rank = (v: Scalar) => (v === null || v === "" ? 3 : typeof v === "number" ? 0 : typeof v === "string" ? 1 : 2);
  const cmp = (x: Scalar, y: Scalar, asc: boolean) => {
    const ra = rank(x), rb = rank(y);
    if (ra === 3 || rb === 3) return ra - rb;
    if (ra !== rb) return asc ? ra - rb : rb - ra;
    const d = typeof x === "number" ? x - (y as number) : String(x).localeCompare(String(y), "es", { numeric: true, sensitivity: "base" });
    return asc ? d : -d;
  };
  rows.sort((a, b) => { for (let i = 0; i < keys.length; i++) { const d = cmp(a.v[i], b.v[i], keys[i].asc); if (d) return d; } return a.r - b.r; });
  rows.forEach((row, i) => {
    const r = r0 + i;
    row.cells.forEach((cell, j) => {
      const k = key(r, q.c0 + j);
      if (!cell) { delete s.cells[k]; return; }
      s.cells[k] = cell.v.startsWith("=") ? { ...cell, v: translate(cell.v, r - row.r, 0) } : cell;
    });
  });
  return s;
}

/** Quita las filas repetidas de un rango (se queda la primera). Devuelve cuántas quitó. */
export function dedupeRect(s: Sheet, q: Rect, cols: number[], calc: Calc, si: number, header = false): number {
  const r0 = header ? q.r0 + 1 : q.r0;
  const seen = new Set<string>();
  const keep: (CellData | undefined)[][] = [];
  let removed = 0;
  for (let r = r0; r <= q.r1; r++) {
    const id = cols.map((c) => { const v = calc.value(si, r, c); return typeof v === "string" ? v.trim().toLowerCase() : String(v ?? ""); }).join("\u0001");
    if (seen.has(id)) { removed++; continue; }
    seen.add(id);
    const row: (CellData | undefined)[] = [];
    for (let c = q.c0; c <= q.c1; c++) row.push(s.cells[key(r, c)]);
    keep.push(row);
  }
  for (let r = r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) {
    const cell = keep[r - r0]?.[c - q.c0];
    const k = key(r, c);
    if (cell) s.cells[k] = cell; else delete s.cells[k];
  }
  return removed;
}

/** Última fila y columna con contenido. */
export function usedRange(s: Sheet): Rect | null {
  let r1 = -1, c1 = -1;
  for (const [k, cell] of Object.entries(s.cells)) { if (!cell.v) continue; const [r, c] = unkey(k); if (r > r1) r1 = r; if (c > c1) c1 = c; }
  return r1 < 0 ? null : { r0: 0, c0: 0, r1, c1 };
}
