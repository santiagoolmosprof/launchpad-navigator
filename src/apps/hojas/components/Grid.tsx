/**
 * Cuadrícula de Cajal, dibujada en un <canvas> (como las hojas de cálculo de escritorio):
 * solo se pintan las celdas visibles, así que una hoja grande se mueve igual de fluida.
 *
 * Encima del lienzo hay una capa con el editor de celda y una «textarea» oculta que recibe el
 * teclado (para que copiar, pegar y los acentos funcionen en todos los navegadores).
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FErr, formulaRefs, type Calc } from "../lib/formula";
import { display, displayColor } from "../lib/format";
import { addr, colName, colW, HEAD_H, HEAD_W, key, norm, rowH, type BorderLine, type CellStyle, type Rect, type Sheet } from "../lib/model";
import { PALETTES } from "@/suite/brand/palette";
import { expandToMerges, type CondResult, type MergeMap } from "../lib/features";

export type Sel = { anchor: [number, number]; focus: [number, number] };
export const selRect = (s: Sel) => norm(s.anchor, s.focus);

export type GridHandle = { focus: () => void; scrollTo: (r: number, c: number) => void };

type Props = {
  sheet: Sheet;
  si: number;
  calc: Calc;
  sel: Sel;
  onSel: (s: Sel) => void;
  /** Texto en edición (null si no se edita). */
  edit: string | null;
  onEditStart: (text: string | null, mode: "enter" | "edit") => void;
  onEditChange: (text: string) => void;
  onEditEnd: (commit: boolean, move?: [number, number]) => void;
  /** Modo de edición: «enter» (las flechas confirman) o «edit» (las flechas mueven el cursor). */
  editMode: "enter" | "edit";
  onKey: (e: React.KeyboardEvent) => boolean;
  onColWidth: (c: number, w: number | null) => void;
  onRowHeight: (r: number, h: number | null) => void;
  onFill: (src: Rect, dst: Rect) => void;
  onContext: (x: number, y: number) => void;
  marquee: Rect | null;
  zoom: number;
  grid: boolean;
  dark: boolean;
  /** Insertar una referencia en la fórmula que se está escribiendo. */
  onRefPick: (ref: string, replaceLast: boolean) => void;
  onCopy: (e: ClipboardEvent, cut: boolean) => void;
  onPaste: (e: ClipboardEvent) => void;
  /** Capa sobre las celdas (gráficos). Recibe el desplazamiento y el zoom. */
  overlay?: (scroll: { x: number; y: number }, z: number) => React.ReactNode;
  merges: MergeMap;
  cond: Map<string, CondResult>;
  hidden: Set<number>;
  invalid: Set<string>;
  /** Fila de cabecera del filtro y columnas con criterio activo. */
  filterHead: { r: number; c0: number; c1: number; active: Set<number> } | null;
  /** La celda activa tiene una lista desplegable. */
  listAt: boolean;
  onFilterClick: (c: number, x: number, y: number) => void;
  onListClick: (x: number, y: number) => void;
  /** Columnas ocultas a mano (las filas ocultas van en `hidden`). */
  hiddenC: Set<number>;
  /** Selección de otras personas (colaboración). */
  others?: { name: string; color: string; sel: Rect; sheet: number }[];
};

/** Fuente de una celda (tamaño en puntos: 10 pt = 13 px). */
export const cellFont = (st: CellStyle | undefined, z: number, bold = false) =>
  `${st?.i ? "italic " : ""}${st?.b || bold ? "600" : "400"} ${(st?.fs ?? 10) * 1.3 * z}px ${st?.ff === "serif" ? "Georgia, 'Times New Roman', serif" : st?.ff === "mono" ? "'JetBrains Mono', ui-monospace, Menlo, monospace" : "Inter, system-ui, sans-serif"}`;

/** Lados del borde de un estilo (la «línea inferior» antigua cuenta como borde inferior fino). */
export function borders(st?: CellStyle): { t?: BorderLine; r?: BorderLine; b?: BorderLine; l?: BorderLine } | null {
  if (!st?.bd && !st?.border) return null;
  return { ...st.bd, ...(st.border && !st.bd?.b ? { b: "thin" } : {}) };
}

const REF_COLORS = ["#2F6FD0", "#C6413A", "#3E8E4F", "#8B4FC7", "#D07A1F", "#16858F"];
const tones = PALETTES.hojas;
const measure = typeof document !== "undefined" ? document.createElement("canvas") : ({ getContext: () => null } as unknown as HTMLCanvasElement);

/** Posiciones acumuladas de filas o columnas. */
function offsets(n: number, size: (i: number) => number) {
  const a = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) a[i + 1] = a[i] + size(i);
  return a;
}
const find = (a: Float64Array, x: number) => { let lo = 0, hi = a.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= x) lo = m; else hi = m - 1; } return lo; };

export const Grid = forwardRef<GridHandle, Props>(function Grid(p, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const sink = useRef<HTMLTextAreaElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [scroll, setScroll] = useState({ x: 0, y: 0 });
  const [extra, setExtra] = useState({ r: 0, c: 0 });
  const drag = useRef<null | { kind: "sel" | "fill" | "col" | "row" | "ref"; start: number; orig: number; idx: number; rect?: Rect; dst?: Rect; refStart?: [number, number] }>(null);
  const [fillDst, setFillDst] = useState<Rect | null>(null);
  const [tip, setTip] = useState<{ r: number; c: number } | null>(null);
  const z = p.zoom;

  const rows = Math.max(p.sheet.rows, 100) + extra.r;
  const cols = Math.max(p.sheet.cols, 26) + extra.c;
  const X = useMemo(() => offsets(cols, (c) => (p.hiddenC.has(c) ? 0 : colW(p.sheet, c) * z)), [cols, p.sheet, z, p.hiddenC]);
  const Y = useMemo(() => offsets(rows, (r) => (p.hidden.has(r) ? 0 : rowH(p.sheet, r) * z)), [rows, p.sheet, z, p.hidden]);
  const M = p.merges;
  const hw = HEAD_W * z, hh = HEAD_H * z;
  const fr = Math.min(p.sheet.freezeR ?? 0, rows), fc = Math.min(p.sheet.freezeC ?? 0, cols);
  const fx = X[fc], fy = Y[fr];

  /** Coordenada en pantalla (dentro del lienzo) de una columna o fila, contando el desplazamiento. */
  const sx = useCallback((c: number) => hw + X[c] - (c >= fc ? scroll.x : 0), [hw, X, fc, scroll.x]);
  const sy = useCallback((r: number) => hh + Y[r] - (r >= fr ? scroll.y : 0), [hh, Y, fr, scroll.y]);

  const hit = useCallback((px: number, py: number): { r: number; c: number; head?: "col" | "row" | "corner" } => {
    const lx = px - hw, ly = py - hh;
    const c = lx < 0 ? -1 : lx < fx ? find(X, lx) : find(X, lx + scroll.x);
    const r = ly < 0 ? -1 : ly < fy ? find(Y, ly) : find(Y, ly + scroll.y);
    if (lx < 0 && ly < 0) return { r: 0, c: 0, head: "corner" };
    if (ly < 0) return { r: 0, c: Math.max(0, c), head: "col" };
    if (lx < 0) return { r: Math.max(0, r), c: 0, head: "row" };
    return { r, c };
  }, [hw, hh, fx, fy, X, Y, scroll]);

  useImperativeHandle(ref, () => ({
    focus: () => { const el = sink.current; if (!el) return; el.focus({ preventScroll: true }); el.value = SINK; el.select(); },
    scrollTo: (r, c) => {
      const el = scroller.current;
      if (!el) return;
      const viewW = size.w - hw - fx, viewH = size.h - hh - fy;
      let x = el.scrollLeft, y = el.scrollTop;
      if (c >= fc) { const l = X[c] - fx, rgt = X[c + 1] - fx; if (l < x) x = l; else if (rgt > x + viewW) x = rgt - viewW; }
      if (r >= fr) { const t = Y[r] - fy, b = Y[r + 1] - fy; if (t < y) y = t; else if (b > y + viewH) y = b - viewH; }
      el.scrollLeft = x; el.scrollTop = y;
    },
  }), [size, hw, hh, fx, fy, fc, fr, X, Y]);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const onScroll = () => {
    const el = scroller.current!;
    setScroll({ x: el.scrollLeft, y: el.scrollTop });
    // Se añaden filas y columnas al acercarse al final, como en Excel
    if (el.scrollTop + el.clientHeight > el.scrollHeight - 200) setExtra((e) => ({ ...e, r: e.r + 100 }));
    if (el.scrollLeft + el.clientWidth > el.scrollWidth - 200) setExtra((e) => ({ ...e, c: e.c + 10 }));
  };

  const editing = p.edit !== null;
  const refs = useMemo(() => (p.edit && p.edit.startsWith("=") ? formulaRefs(p.edit) : []), [p.edit]);

  /** Botón del filtro en la cabecera de la columna c (x, y, ancho, alto en el lienzo). */
  const filterBtn = (c: number, r: number) => { const s2 = 16 * z, h = Y[r + 1] - Y[r]; return [sx(c + 1) - s2 - 3 * z, sy(r) + (h - s2) / 2, s2, s2] as const; };
  /** Botón de la lista desplegable de la celda activa. */
  const listBtn = () => {
    const [r, c] = p.sel.anchor;
    const m = p.merges.at.get(key(r, c));
    const c1 = m ? m.c1 : c, r1 = m ? m.r1 : r;
    const s2 = 16 * z, h = sy(r1 + 1) - sy(r);
    return [sx(c1 + 1) - s2 - 3 * z, sy(r) + (h - s2) / 2, s2, s2] as const;
  };
  const inBox = (px: number, py: number, b: readonly [number, number, number, number]) => px >= b[0] - 2 && px <= b[0] + b[2] + 2 && py >= b[1] - 2 && py <= b[1] + b[3] + 2;

  /* ───────────── Dibujo ───────────── */
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const W = size.w, H = size.h;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    cv.style.width = `${W}px`; cv.style.height = `${H}px`;
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const C = p.dark
      ? { paper: "#1E1F1C", line: "#34352F", head: "#262723", headText: "#A9AAA0", text: "#E8E6DE", headSel: "#3A4530", headSelText: tones.light, frozen: "#55564E" }
      : { paper: "#FFFFFF", line: "#E6E3DA", head: "#F6F3EC", headText: "#77756C", text: "#1E1E1C", headSel: tones.sel, headSelText: tones.dark, frozen: "#BDB9AE" };
    ctx.fillStyle = C.paper;
    ctx.fillRect(0, 0, W, H);
    const sel = expandToMerges(selRect(p.sel), M.list);

    const visible = (a: Float64Array, from: number, to: number, start: number, end: number) => {
      const i0 = Math.max(start, find(a, from));
      let i1 = i0;
      while (i1 < end && a[i1] < to) i1++;
      return [i0, Math.min(end, i1)] as const;
    };

    /** Dibuja una región de celdas (r0..r1, c0..c1) recortada a un rectángulo de pantalla. */
    const region = (rr: readonly [number, number], cc: readonly [number, number], clip: [number, number, number, number]) => {
      ctx.save();
      ctx.beginPath(); ctx.rect(...clip); ctx.clip();
      const [r0, r1] = rr, [c0, c1] = cc;
      // fondos
      for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
        const k = key(r, c);
        if (M.at.has(k) || M.covered.has(k)) continue;
        const bg = p.cond.get(k)?.bg ?? p.sheet.cells[k]?.st?.bg;
        if (bg) { ctx.fillStyle = bg; ctx.fillRect(sx(c), sy(r), X[c + 1] - X[c], Y[r + 1] - Y[r]); }
      }
      // cuadrícula
      if (p.grid) {
        ctx.strokeStyle = C.line; ctx.lineWidth = 1;
        ctx.beginPath();
        for (let c = c0; c <= c1; c++) { const x = Math.round(sx(c)) + 0.5; ctx.moveTo(x, clip[1]); ctx.lineTo(x, clip[1] + clip[3]); }
        for (let r = r0; r <= r1; r++) { const y = Math.round(sy(r)) + 0.5; ctx.moveTo(clip[0], y); ctx.lineTo(clip[0] + clip[2], y); }
        ctx.stroke();
      }
      // celdas combinadas: tapan la cuadrícula interior
      for (const m of M.list) {
        if (m.r1 < r0 || m.r0 >= r1 || m.c1 < c0 || m.c0 >= c1) continue;
        const k = key(m.r0, m.c0);
        const x = sx(m.c0), y = sy(m.r0), w = sx(m.c1 + 1) - x, h = sy(m.r1 + 1) - y;
        ctx.fillStyle = p.cond.get(k)?.bg ?? p.sheet.cells[k]?.st?.bg ?? C.paper;
        ctx.fillRect(x + 1, y + 1, w - 1, h - 1);
      }
      // barras de datos
      for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
        const bar = p.cond.get(key(r, c))?.bar;
        if (!bar || p.hidden.has(r)) continue;
        const x = sx(c) + 2 * z, w = X[c + 1] - X[c] - 4 * z, y = sy(r) + 3 * z, h = Y[r + 1] - Y[r] - 6 * z;
        const a = x + w * Math.min(bar.zero, bar.frac), len = w * Math.abs(bar.frac - bar.zero);
        const g = ctx.createLinearGradient(a, 0, a + Math.max(len, 1), 0);
        g.addColorStop(bar.frac >= bar.zero ? 0 : 1, `${bar.color}${p.dark ? "80" : "59"}`);
        g.addColorStop(bar.frac >= bar.zero ? 1 : 0, `${bar.color}${p.dark ? "30" : "1A"}`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.roundRect(a, y, Math.max(len, 1), h, Math.min(3 * z, h / 2)); ctx.fill();
      }
      // bordes
      const line = (spec: BorderLine, x0: number, y0: number, x1: number, y1: number) => {
        const [kind, color] = spec.split(" ");
        ctx.strokeStyle = color ?? C.text;
        const w = kind === "thick" ? 3 : kind === "medium" ? 2 : 1;
        ctx.lineWidth = w;
        ctx.setLineDash(kind === "dashed" ? [4 * z, 2 * z] : kind === "dotted" ? [1, 2 * z] : []);
        const vert = x0 === x1, off = w % 2 ? 0.5 : 0;
        const draw = (d: number) => { ctx.beginPath(); if (vert) { ctx.moveTo(Math.round(x0 + d) + off, y0); ctx.lineTo(Math.round(x1 + d) + off, y1); } else { ctx.moveTo(x0, Math.round(y0 + d) + off); ctx.lineTo(x1, Math.round(y1 + d) + off); } ctx.stroke(); };
        if (kind === "double") { draw(-1.5); draw(1.5); } else draw(0);
        ctx.setLineDash([]);
      };
      for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
        const k = key(r, c);
        if (M.covered.has(k)) continue;
        const bd = borders(p.sheet.cells[k]?.st);
        if (!bd) continue;
        const mg = M.at.get(k);
        const x = sx(c), y = sy(r), x2 = mg ? sx(mg.c1 + 1) : sx(c + 1), y2 = mg ? sy(mg.r1 + 1) : sy(r + 1);
        if (y2 - y <= 0 || x2 - x <= 0) continue;
        if (bd.t) line(bd.t, x, y, x2, y);
        if (bd.b) line(bd.b, x, y2 - 1, x2, y2 - 1);
        if (bd.l) line(bd.l, x, y, x, y2);
        if (bd.r) line(bd.r, x2 - 1, y, x2 - 1, y2);
      }
      // textos (los textos alineados a la izquierda se desbordan sobre celdas vacías)
      ctx.textBaseline = "middle";
      for (let r = r0; r < r1; r++) {
        const y0 = sy(r), hRow = Y[r + 1] - Y[r];
        if (hRow <= 0) continue;
        for (let c = c0; c < c1; c++) {
          const k = key(r, c);
          if (M.covered.has(k)) continue;
          const cell = p.sheet.cells[k];
          if (p.invalid.has(k)) { const x = sx(c), t = 6 * z; ctx.fillStyle = "#D2403A"; ctx.beginPath(); ctx.moveTo(x + 1, y0 + 1); ctx.lineTo(x + 1 + t, y0 + 1); ctx.lineTo(x + 1, y0 + 1 + t); ctx.fill(); }
          if (!cell) continue;
          const mg = M.at.get(k);
          const h = mg ? sy(mg.r1 + 1) - y0 : hRow;
          if (cell.n) { const xr = mg ? sx(mg.c1 + 1) : sx(c + 1), t = 6 * z; ctx.fillStyle = "#D07A1F"; ctx.beginPath(); ctx.moveTo(xr - 1, y0 + 1); ctx.lineTo(xr - 1 - t, y0 + 1); ctx.lineTo(xr - 1, y0 + 1 + t); ctx.fill(); }
          if (!cell.v) continue;
          if (editing && p.sel.anchor[0] === r && p.sel.anchor[1] === c) continue;
          const v = p.calc.value(p.si, r, c);
          const st = cell.st;
          const txt = display(v, st);
          if (!txt) continue;
          const isNum = typeof v === "number";
          const align = st?.align ?? (isNum ? "right" : v instanceof FErr || typeof v === "boolean" ? "center" : "left");
          const cf = p.cond.get(k);
          ctx.font = cellFont(st, z, cf?.b);
          const fpx = (st?.fs ?? 10) * 1.3 * z;
          ctx.fillStyle = v instanceof FErr ? "#C6413A" : cf?.color ?? displayColor(v, st) ?? st?.color ?? C.text;
          const x0 = sx(c), w = mg ? sx(mg.c1 + 1) - x0 : X[c + 1] - X[c], pad = 5 * z;
          let right = x0 + w;
          if (align === "left" && !isNum && !st?.wrap && !mg) {
            let cc2 = c + 1;
            while (cc2 < cols && !p.sheet.cells[key(r, cc2)]?.v && !M.at.has(key(r, cc2)) && !M.covered.has(key(r, cc2)) && ctx.measureText(txt).width > right - x0 - pad * 2) { right = sx(cc2 + 1); cc2++; if (cc2 - c > 20) break; }
          }
          ctx.save();
          ctx.beginPath(); ctx.rect(x0, y0, right - x0, h); ctx.clip();
          if (st?.wrap) {
            const words = txt.split(/(\s+)/);
            const lines: string[] = [];
            let line = "";
            for (const wd of words) { if (ctx.measureText(line + wd).width > w - pad * 2 && line.trim()) { lines.push(line); line = wd.trimStart(); } else line += wd; }
            lines.push(line);
            const lh = fpx * 1.3;
            const total = lines.length * lh;
            const top = st?.va === "bottom" ? y0 + h - pad - total : st?.va === "middle" ? y0 + (h - total) / 2 : y0 + pad;
            lines.forEach((ln, i) => { const tx = align === "right" ? x0 + w - pad : align === "center" ? x0 + w / 2 : x0 + pad; ctx.textAlign = align; ctx.fillText(ln, tx, top + lh / 2 + i * lh); });
          } else {
            ctx.textAlign = align;
            let shown = txt;
            if (isNum && ctx.measureText(txt).width > w - pad) shown = "#".repeat(Math.max(1, Math.floor((w - pad) / ctx.measureText("#").width)));
            const tx = align === "right" ? x0 + w - pad : align === "center" ? x0 + w / 2 : x0 + pad;
            const ty = st?.va === "top" ? y0 + pad * 0.6 + fpx / 2 : st?.va === "bottom" ? y0 + h - pad * 0.6 - fpx / 2 : y0 + h / 2 + 0.5;
            ctx.fillText(shown, tx, ty);
            if (st?.u || st?.s) {
              const tw = ctx.measureText(shown).width;
              const lx = align === "right" ? tx - tw : align === "center" ? tx - tw / 2 : tx;
              ctx.fillRect(lx, st.u ? ty + fpx * 0.55 : ty, tw, Math.max(1, z));
            }
          }
          ctx.restore();
        }
      }
      ctx.restore();
    };

    const bodyX = hw + fx, bodyY = hh + fy;
    const vc = visible(X, scroll.x + fx, scroll.x + fx + W, fc, cols);
    const vr = visible(Y, scroll.y + fy, scroll.y + fy + H, fr, rows);
    region(vr, vc, [bodyX, bodyY, W - bodyX, H - bodyY]);
    if (fr) region([0, fr], vc, [bodyX, hh, W - bodyX, fy]);
    if (fc) region(vr, [0, fc], [hw, bodyY, fx, H - bodyY]);
    if (fr && fc) region([0, fr], [0, fc], [hw, hh, fx, fy]);

    /** Rectángulo en pantalla de un rango (recortado a la zona visible correspondiente). */
    const rectOf = (q: Rect) => {
      const x0 = sx(q.c0), x1 = sx(q.c1 + 1), y0 = sy(q.r0), y1 = sy(q.r1 + 1);
      return [x0, y0, x1 - x0, y1 - y0] as const;
    };
    const overlay = (f: () => void) => {
      ctx.save();
      ctx.beginPath(); ctx.rect(hw, hh, W - hw, H - hh); ctx.clip();
      f();
      ctx.restore();
    };

    // referencias de la fórmula en edición
    overlay(() => {
      refs.forEach((rf, i) => {
        if (rf.sheet && rf.sheet.toLowerCase() !== p.sheet.name.toLowerCase()) return;
        const [x, y, w, h] = rectOf(rf);
        const col = REF_COLORS[i % REF_COLORS.length];
        ctx.fillStyle = `${col}1A`; ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.setLineDash([]); ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
      });
    });

    // selección de otras personas
    overlay(() => {
      ctx.font = `600 ${10.5 * z}px Inter, system-ui, sans-serif`;
      ctx.textBaseline = "middle"; ctx.textAlign = "left";
      for (const o of p.others ?? []) {
        if (o.sheet !== p.si) continue;
        const [x, y, w, h] = rectOf(expandToMerges(o.sel, M.list));
        ctx.strokeStyle = o.color; ctx.lineWidth = 2; ctx.setLineDash([]);
        ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
        const tw = ctx.measureText(o.name).width + 10 * z, th = 15 * z;
        ctx.fillStyle = o.color;
        ctx.beginPath(); ctx.roundRect(x, Math.max(hh, y - th), tw, th, [3 * z, 3 * z, 3 * z, 0]); ctx.fill();
        ctx.fillStyle = "#FFFFFF"; ctx.fillText(o.name, x + 5 * z, Math.max(hh, y - th) + th / 2 + 0.5);
      }
    });

    // selección
    overlay(() => {
      const [x, y, w, h] = rectOf(sel);
      const multi = sel.r0 !== sel.r1 || sel.c0 !== sel.c1;
      if (multi) {
        ctx.fillStyle = p.dark ? "rgba(169,189,132,0.16)" : "rgba(110,138,82,0.12)";
        ctx.fillRect(x, y, w, h);
        const [ax, ay, aw, ah] = rectOf(M.at.get(key(p.sel.anchor[0], p.sel.anchor[1])) ?? { r0: p.sel.anchor[0], c0: p.sel.anchor[1], r1: p.sel.anchor[0], c1: p.sel.anchor[1] });
        ctx.strokeStyle = tones.main; ctx.lineWidth = 1; ctx.strokeRect(ax + 0.5, ay + 0.5, aw - 1, ah - 1);
      }
      ctx.strokeStyle = tones.main; ctx.lineWidth = 2; ctx.setLineDash([]);
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      if (!editing) { ctx.fillStyle = tones.main; ctx.fillRect(x + w - 4, y + h - 4, 7, 7); ctx.strokeStyle = C.paper; ctx.lineWidth = 1; ctx.strokeRect(x + w - 4.5, y + h - 4.5, 8, 8); }
      if (fillDst) { const [a, b, c, d] = rectOf(fillDst); ctx.strokeStyle = tones.dark; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5; ctx.strokeRect(a + 1, b + 1, c - 2, d - 2); ctx.setLineDash([]); }
      if (p.marquee) { const [a, b, c, d] = rectOf(p.marquee); ctx.strokeStyle = tones.dark; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5; ctx.strokeRect(a + 1, b + 1, c - 2, d - 2); ctx.setLineDash([]); }
    });

    // botones del filtro y de la lista desplegable
    overlay(() => {
      const btn = (x: number, y: number, on: boolean, kind: "filter" | "list") => {
        const s2 = 16 * z;
        ctx.fillStyle = on ? tones.main : p.dark ? "#33342F" : "#FFFFFF";
        ctx.strokeStyle = on ? tones.main : p.dark ? "#55564E" : "#CFCBC0";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, s2, s2, 3 * z); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = on ? "#FFFFFF" : C.headText; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 1.4 * z;
        const cx = x + s2 / 2 + 0.5, cy = y + s2 / 2 + 0.5;
        if (kind === "filter" && on) { ctx.beginPath(); ctx.moveTo(cx - 4.5 * z, cy - 3.5 * z); ctx.lineTo(cx + 4.5 * z, cy - 3.5 * z); ctx.lineTo(cx + 1 * z, cy + 0.5 * z); ctx.lineTo(cx + 1 * z, cy + 4 * z); ctx.lineTo(cx - 1 * z, cy + 3 * z); ctx.lineTo(cx - 1 * z, cy + 0.5 * z); ctx.closePath(); ctx.fill(); }
        else { ctx.beginPath(); ctx.moveTo(cx - 3.5 * z, cy - 1.5 * z); ctx.lineTo(cx, cy + 2 * z); ctx.lineTo(cx + 3.5 * z, cy - 1.5 * z); ctx.stroke(); }
      };
      const f = p.filterHead;
      if (f && !p.hidden.has(f.r)) for (let c = f.c0; c <= f.c1; c++) { const [x, y, w, h] = filterBtn(c, f.r); if (x + w > hw && y + h > hh) btn(x, y, f.active.has(c), "filter"); }
      if (p.listAt && !editing) { const [x, y] = listBtn(); btn(x, y, false, "list"); }
    });

    // cabeceras
    ctx.font = `500 ${11.5 * z}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = C.head; ctx.fillRect(0, 0, W, hh); ctx.fillRect(0, 0, hw, H);
    const heads = (axis: "c" | "r", ranges: (readonly [number, number])[]) => {
      for (const [i0, i1] of ranges) for (let i = i0; i < i1; i++) {
        const on = axis === "c" ? i >= sel.c0 && i <= sel.c1 : i >= sel.r0 && i <= sel.r1;
        const a = axis === "c" ? sx(i) : sy(i), len = axis === "c" ? X[i + 1] - X[i] : Y[i + 1] - Y[i];
        if (axis === "c" && (a + len < hw || (i >= fc && a < hw + fx) || len <= 0)) continue;
        if (axis === "r" && (a + len < hh || (i >= fr && a < hh + fy) || len <= 0)) continue;
        if (on) { ctx.fillStyle = C.headSel; if (axis === "c") ctx.fillRect(a, 0, len, hh); else ctx.fillRect(0, a, hw, len); }
        ctx.fillStyle = on ? C.headSelText : C.headText;
        if (axis === "c") ctx.fillText(colName(i), a + len / 2, hh / 2 + 0.5); else ctx.fillText(String(i + 1), hw / 2, a + len / 2 + 0.5);
        ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath();
        if (axis === "c") { ctx.moveTo(Math.round(a + len) + 0.5, 0); ctx.lineTo(Math.round(a + len) + 0.5, hh); } else { ctx.moveTo(0, Math.round(a + len) + 0.5); ctx.lineTo(hw, Math.round(a + len) + 0.5); }
        ctx.stroke();
      }
    };
    heads("c", fc ? [[0, fc], vc] : [vc]);
    heads("r", fr ? [[0, fr], vr] : [vr]);
    // marcas de filas y columnas ocultas
    ctx.fillStyle = tones.main;
    for (const c of p.hiddenC) { const x = sx(c); if (x >= hw && x < W && (c === 0 || !p.hiddenC.has(c - 1))) ctx.fillRect(Math.max(x, hw + 1.5) - 1.5, 3, 3, hh - 6); }
    for (const r of p.hidden) { if (p.sheet.hideR?.includes(r) && (r === 0 || !p.hidden.has(r - 1))) { const y = sy(r); if (y >= hh && y < H) ctx.fillRect(3, Math.max(y, hh + 1.5) - 1.5, hw - 6, 3); } }
    ctx.fillStyle = C.head; ctx.fillRect(0, 0, hw, hh);
    ctx.strokeStyle = C.line; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, hh - 0.5); ctx.lineTo(W, hh - 0.5); ctx.moveTo(hw - 0.5, 0); ctx.lineTo(hw - 0.5, H); ctx.stroke();
    // triángulo de la esquina (seleccionar todo)
    ctx.fillStyle = C.headText; ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.moveTo(hw - 4, hh - 4); ctx.lineTo(hw - 4, hh - 13 * z); ctx.lineTo(hw - 13 * z, hh - 4); ctx.fill(); ctx.globalAlpha = 1;
    // líneas de inmovilizado
    ctx.strokeStyle = C.frozen; ctx.lineWidth = 2;
    if (fr) { ctx.beginPath(); ctx.moveTo(0, hh + fy); ctx.lineTo(W, hh + fy); ctx.stroke(); }
    if (fc) { ctx.beginPath(); ctx.moveTo(hw + fx, 0); ctx.lineTo(hw + fx, H); ctx.stroke(); }
  }, [p.sheet, p.calc, p.si, p.sel, p.grid, p.dark, p.marquee, size, scroll, X, Y, z, hw, hh, fx, fy, fr, fc, rows, cols, sx, sy, editing, refs, fillDst, M, p.cond, p.hidden, p.invalid, p.filterHead, p.listAt, p.hiddenC, p.others]);

  /* ───────────── Ratón y tacto ───────────── */

  const local = (e: { clientX: number; clientY: number }) => { const r = wrap.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const nearBorder = (px: number, py: number) => {
    if (py < hh && px > hw) { for (let c = 0; c < cols; c++) { const x = sx(c + 1); if (Math.abs(px - x) <= 4 * Math.max(1, z) && x > hw) return { axis: "c" as const, i: c }; if (x > px + 10) break; } }
    if (px < hw && py > hh) { for (let r = 0; r < rows; r++) { const y = sy(r + 1); if (Math.abs(py - y) <= 3 * Math.max(1, z) && y > hh) return { axis: "r" as const, i: r }; if (y > py + 10) break; } }
    return null;
  };
  const onFillHandle = (px: number, py: number) => {
    const s = selRect(p.sel);
    return Math.abs(px - sx(s.c1 + 1)) <= 6 && Math.abs(py - sy(s.r1 + 1)) <= 6;
  };
  /** Al escribir una fórmula, ¿se puede insertar una referencia con un clic? */
  const pickingRefs = () => {
    if (p.edit === null || !p.edit.startsWith("=")) return false;
    const el = editor.current ?? (document.activeElement as HTMLInputElement | null);
    const pos = el && "selectionStart" in el && el.selectionStart !== null ? el.selectionStart : p.edit.length;
    const before = p.edit.slice(0, pos).trimEnd();
    return /[=(,;+\-*/^&<>:]$/.test(before) || /(\$?[A-Za-z]{1,3}\$?\d+)(:\$?[A-Za-z]{1,3}\$?\d+)?$/.test(before) && drag.current?.kind === "ref";
  };

  const lastTap = useRef<{ t: number; r: number; c: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    const [px, py] = local(e);
    // Doble toque en una tableta: editar desde la barra de fórmulas (así se abre el teclado)
    if (e.pointerType !== "mouse") {
      const h0 = hit(px, py);
      const now = performance.now();
      const prev = lastTap.current;
      lastTap.current = { t: now, r: h0.r, c: h0.c };
      if (!h0.head && prev && now - prev.t < 350 && prev.r === h0.r && prev.c === h0.c && !editing) {
        lastTap.current = null;
        p.onEditStart(null, "edit");
        document.querySelector<HTMLTextAreaElement>(".cj-fx-input")?.focus();
        return;
      }
    }
    if (p.filterHead && py > hh && px > hw) {
      const f = p.filterHead;
      for (let c = f.c0; c <= f.c1; c++) if (inBox(px, py, filterBtn(c, f.r))) { e.preventDefault(); const rr = wrap.current!.getBoundingClientRect(); const bx = filterBtn(c, f.r); p.onFilterClick(c, rr.left + bx[0], rr.top + bx[1] + bx[3] + 4); return; }
    }
    if (p.listAt && !editing && inBox(px, py, listBtn())) { e.preventDefault(); const rr = wrap.current!.getBoundingClientRect(); const bx = listBtn(); p.onListClick(rr.left + bx[0] + bx[2], rr.top + bx[1] + bx[3] + 4); return; }
    const b = nearBorder(px, py);
    if (b) {
      drag.current = { kind: b.axis === "c" ? "col" : "row", start: b.axis === "c" ? px : py, orig: b.axis === "c" ? colW(p.sheet, b.i) : rowH(p.sheet, b.i), idx: b.i };
      (e.target as Element).setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    const h = hit(px, py);
    if (h.r < 0 || h.c < 0) return;
    if (pickingRefs() && !h.head) {
      e.preventDefault();
      drag.current = { kind: "ref", start: 0, orig: 0, idx: 0, refStart: [h.r, h.c] };
      p.onRefPick(addr(h.r, h.c), false);
      (e.target as Element).setPointerCapture(e.pointerId);
      return;
    }
    if (editing) p.onEditEnd(true);
    if (!h.head && onFillHandle(px, py)) {
      drag.current = { kind: "fill", start: 0, orig: 0, idx: 0, rect: selRect(p.sel) };
      (e.target as Element).setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    const last = [rows - 1, cols - 1] as [number, number];
    if (h.head === "corner") p.onSel({ anchor: [0, 0], focus: last });
    else if (h.head === "col") p.onSel(e.shiftKey ? { anchor: [0, p.sel.anchor[1]], focus: [last[0], h.c] } : { anchor: [0, h.c], focus: [last[0], h.c] });
    else if (h.head === "row") p.onSel(e.shiftKey ? { anchor: [p.sel.anchor[0], 0], focus: [h.r, last[1]] } : { anchor: [h.r, 0], focus: [h.r, last[1]] });
    else p.onSel(e.shiftKey ? { anchor: p.sel.anchor, focus: [h.r, h.c] } : { anchor: [h.r, h.c], focus: [h.r, h.c] });
    drag.current = { kind: "sel", start: 0, orig: 0, idx: h.head === "col" ? 1 : h.head === "row" ? 2 : 0 };
    (e.target as Element).setPointerCapture(e.pointerId);
    if (e.pointerType === "mouse") e.preventDefault();
    sink.current?.focus({ preventScroll: true });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const [px, py] = local(e);
    const d = drag.current;
    const el = scroller.current!;
    if (!d) {
      const b = nearBorder(px, py);
      el.style.cursor = b ? (b.axis === "c" ? "col-resize" : "row-resize") : onFillHandle(px, py) && !editing ? "crosshair" : "cell";
      if (e.pointerType === "mouse") {
        const h = hit(px, py);
        const cov = !h.head && h.r >= 0 && h.c >= 0 ? p.merges.covered.get(key(h.r, h.c)) : undefined;
        const at = cov ? { r: cov.r0, c: cov.c0 } : { r: h.r, c: h.c };
        const has = !h.head && h.r >= 0 && h.c >= 0 && !!p.sheet.cells[key(at.r, at.c)]?.n;
        if (has ? tip?.r !== at.r || tip?.c !== at.c : tip) setTip(has ? at : null);
      }
      return;
    }
    if (d.kind === "col") { p.onColWidth(d.idx, Math.max(24, Math.round(d.orig + (px - d.start) / z))); return; }
    if (d.kind === "row") { p.onRowHeight(d.idx, Math.max(16, Math.round(d.orig + (py - d.start) / z))); return; }
    const h = hit(Math.max(hw + 1, px), Math.max(hh + 1, py));
    const r = Math.max(0, h.r), c = Math.max(0, h.c);
    // desplazamiento automático al arrastrar fuera
    if (px > size.w - 20) el.scrollLeft += 20; else if (px < hw + 10 && el.scrollLeft > 0) el.scrollLeft -= 20;
    if (py > size.h - 20) el.scrollTop += 20; else if (py < hh + 10 && el.scrollTop > 0) el.scrollTop -= 20;
    if (d.kind === "ref" && d.refStart) {
      const q = norm(d.refStart, [r, c]);
      p.onRefPick(q.r0 === q.r1 && q.c0 === q.c1 ? addr(q.r0, q.c0) : `${addr(q.r0, q.c0)}:${addr(q.r1, q.c1)}`, true);
      return;
    }
    if (d.kind === "fill" && d.rect) {
      const s = d.rect;
      const down = Math.abs(r - (r > s.r1 ? s.r1 : s.r0)) >= Math.abs(c - (c > s.c1 ? s.c1 : s.c0));
      const dst = down ? { ...s, r0: Math.min(s.r0, r), r1: Math.max(s.r1, r) } : { ...s, c0: Math.min(s.c0, c), c1: Math.max(s.c1, c) };
      d.dst = dst;
      setFillDst(dst.r0 === s.r0 && dst.r1 === s.r1 && dst.c0 === s.c0 && dst.c1 === s.c1 ? null : dst);
      return;
    }
    if (d.kind === "sel") {
      if (d.idx === 1) p.onSel({ anchor: [0, p.sel.anchor[1]], focus: [rows - 1, c] });
      else if (d.idx === 2) p.onSel({ anchor: [p.sel.anchor[0], 0], focus: [r, cols - 1] });
      else if (r !== p.sel.focus[0] || c !== p.sel.focus[1]) p.onSel({ anchor: p.sel.anchor, focus: [r, c] });
    }
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === "fill" && d.rect && d.dst) { p.onFill(d.rect, d.dst); setFillDst(null); }
    if (d?.kind === "ref") editor.current?.focus();
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const [px, py] = local(e);
    const b = nearBorder(px, py);
    if (b) { if (b.axis === "c") autofit(b.i); else p.onRowHeight(b.i, null); return; }
    const h = hit(px, py);
    if (h.head || h.r < 0) return;
    p.onEditStart(null, "edit");
  };

  /** Ajusta el ancho de una columna a su contenido. */
  const autofit = (c: number) => {
    const ctx = canvas.current!.getContext("2d")!;
    let w = 40;
    for (const [k, cell] of Object.entries(p.sheet.cells)) {
      const [, cc] = k.split(",").map(Number);
      if (cc !== c || !cell.v) continue;
      const r = Number(k.split(",")[0]);
      ctx.font = cellFont(cell.st, 1);
      w = Math.max(w, ctx.measureText(display(p.calc.value(p.si, r, c), cell.st)).width + 14);
    }
    p.onColWidth(c, Math.min(600, Math.ceil(w)));
  };

  /* ───────────── Teclado ───────────── */

  const SINK = "​";
  useEffect(() => { const el = sink.current; if (el && !editing && document.activeElement === el) { el.value = SINK; el.select(); } });

  useEffect(() => {
    const el = sink.current;
    if (!el) return;
    const copy = (e: ClipboardEvent) => p.onCopy(e, false);
    const cut = (e: ClipboardEvent) => p.onCopy(e, true);
    const paste = (e: ClipboardEvent) => p.onPaste(e);
    el.addEventListener("copy", copy); el.addEventListener("cut", cut); el.addEventListener("paste", paste);
    return () => { el.removeEventListener("copy", copy); el.removeEventListener("cut", cut); el.removeEventListener("paste", paste); };
  }, [p]);

  const onSinkKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (p.onKey(e)) { e.preventDefault(); return; }
  };
  const onSinkInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
    const v = e.currentTarget.value.replace(SINK, "");
    if ((e.nativeEvent as InputEvent).isComposing) return;
    if (v) p.onEditStart(v, "enter");
    e.currentTarget.value = SINK;
  };

  const onEditorKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    if (e.key === "Enter" && e.altKey) { e.preventDefault(); const s = el.selectionStart; p.onEditChange(el.value.slice(0, s) + "\n" + el.value.slice(el.selectionEnd)); requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = s + 1; }); return; }
    if (e.key === "Enter") { e.preventDefault(); p.onEditEnd(true, [e.shiftKey ? -1 : 1, 0]); return; }
    if (e.key === "Tab") { e.preventDefault(); p.onEditEnd(true, [0, e.shiftKey ? -1 : 1]); return; }
    if (e.key === "Escape") { e.preventDefault(); p.onEditEnd(false); return; }
    if (p.editMode === "enter" && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) && !pickingRefs()) {
      e.preventDefault();
      p.onEditEnd(true, e.key === "ArrowUp" ? [-1, 0] : e.key === "ArrowDown" ? [1, 0] : e.key === "ArrowLeft" ? [0, -1] : [0, 1]);
      return;
    }
    if (e.key === "F4") { e.preventDefault(); cycleAbs(el); }
  };

  /** F4: alterna $A$1 → A$1 → $A1 → A1 en la referencia bajo el cursor. */
  const cycleAbs = (el: HTMLTextAreaElement) => {
    const v = el.value, pos = el.selectionStart;
    const re = /\$?[A-Za-z]{1,3}\$?\d+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(v))) {
      if (pos < m.index || pos > m.index + m[0].length) continue;
      const [, cd, col, rd, row] = /^(\$?)([A-Za-z]+)(\$?)(\d+)$/.exec(m[0])!;
      const next = !cd && !rd ? `$${col}$${row}` : cd && rd ? `${col}$${row}` : !cd && rd ? `$${col}${row}` : `${col}${row}`;
      const out = v.slice(0, m.index) + next + v.slice(m.index + m[0].length);
      p.onEditChange(out);
      const end = m.index + next.length;
      requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = end; });
      return;
    }
  };

  // Al empezar a editar, el foco pasa al editor con el cursor al final
  useEffect(() => {
    if (editing && editor.current && document.activeElement !== editor.current && !(document.activeElement as HTMLElement | null)?.closest?.(".cj-fx")) {
      const el = editor.current;
      el.focus({ preventScroll: true });
      el.selectionStart = el.selectionEnd = el.value.length;
    }
    if (!editing && document.activeElement === editor.current) sink.current?.focus({ preventScroll: true });
  }, [editing]);

  // Posición del editor y de la textarea de teclado (en la celda activa)
  const [ar, ac] = p.sel.anchor;
  const ex = sx(ac), ey = sy(ar);
  const emg = p.merges.at.get(key(ar, ac));
  const ew = emg ? X[emg.c1 + 1] - X[ac] : X[ac + 1] - X[ac], eh = emg ? Y[emg.r1 + 1] - Y[ar] : Y[ar + 1] - Y[ar];
  const cellSt = p.sheet.cells[key(ar, ac)]?.st;
  const edLines = (p.edit ?? "").split("\n");
  const edW = useMemo(() => {
    const ctx = measure.getContext("2d");
    if (!ctx) return 0;
    ctx.font = cellFont(cellSt, z);
    return Math.max(...edLines.map((l) => ctx.measureText(l).width)) + 18 * z;
  }, [edLines, cellSt, z]);

  return (
    <div ref={wrap} className="cj-grid" onContextMenu={(e) => { e.preventDefault(); const [px, py] = local(e); const h = hit(px, py); const s = selRect(p.sel); if (!h.head && (h.r < s.r0 || h.r > s.r1 || h.c < s.c0 || h.c > s.c1)) p.onSel({ anchor: [h.r, h.c], focus: [h.r, h.c] }); p.onContext(e.clientX, e.clientY); }}>
      <canvas ref={canvas} className="cj-canvas" aria-hidden />
      <div
        ref={scroller}
        className="cj-scroller"
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setTip(null)}
        onDoubleClick={onDoubleClick}
        role="grid"
        aria-label={`Hoja ${p.sheet.name}`}
        aria-rowcount={rows}
        aria-colcount={cols}
      >
        <div style={{ width: hw + X[cols], height: hh + Y[rows] }} />
      </div>
      {tip && !editing && p.sheet.cells[key(tip.r, tip.c)]?.n && (() => {
        const m = p.merges.at.get(key(tip.r, tip.c));
        const x = sx((m ? m.c1 : tip.c) + 1), y = sy(tip.r);
        return <div className="cj-note-tip" role="tooltip" style={{ left: Math.min(x + 6, size.w - 230), top: Math.max(hh, y) }}>{p.sheet.cells[key(tip.r, tip.c)]!.n}</div>;
      })()}
      {p.overlay && <div className="cj-overlay" style={{ left: hw, top: hh }}>{p.overlay(scroll, z)}</div>}
      <textarea
        ref={sink}
        className="cj-sink"
        inputMode="none"
        aria-label={`Celda ${addr(ar, ac)}`}
        style={{ left: Math.max(hw, Math.min(size.w - 2, ex)), top: Math.max(hh, Math.min(size.h - 2, ey)) }}
        onKeyDown={onSinkKey}
        onInput={onSinkInput}
        onCompositionEnd={(e) => { const v = e.currentTarget.value.replace(SINK, ""); if (v) p.onEditStart(v, "enter"); e.currentTarget.value = SINK; }}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
      />
      {editing && (
        <textarea
          ref={editor}
          className="cj-editor"
          value={p.edit ?? ""}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          aria-label={`Editar ${addr(ar, ac)}`}
          onChange={(e) => p.onEditChange(e.target.value)}
          onKeyDown={onEditorKey}
          style={{
            left: ex, top: ey, minWidth: ew + 1, minHeight: eh + 1,
            width: Math.min(Math.max(ew + 1, edW), size.w - ex - 4), height: Math.max(eh + 1, edLines.length * 17 * z + 8),
            fontSize: (cellSt?.fs ?? 10) * 1.3 * z,
            fontFamily: cellSt?.ff === "serif" ? "Georgia, serif" : cellSt?.ff === "mono" ? "ui-monospace, Menlo, monospace" : undefined,
            fontWeight: cellSt?.b ? 600 : 400,
            fontStyle: cellSt?.i ? "italic" : undefined,
            textAlign: (p.edit ?? "").startsWith("=") ? "left" : cellSt?.align,
            background: cellSt?.bg,
            color: cellSt?.color,
          }}
        />
      )}
    </div>
  );
});
