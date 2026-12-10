/** Menú de bordes: posiciones, tipo de línea y color, como en Excel. */
import { useEffect, useRef, useState } from "react";
import { ToolButton } from "@/suite/shell/AppShell";
import { tt } from "@/suite/i18n";
import { BORDER_KINDS, key, type BorderLine, type CellStyle, type Rect, type Sheet } from "../lib/model";

export type BorderPreset = "all" | "outer" | "inner" | "top" | "bottom" | "left" | "right" | "none" | "thickOuter" | "bottomDouble" | "topBottom";

const PRESETS: { id: BorderPreset; label: string }[] = [
  { id: "all", label: "Todos los bordes" }, { id: "outer", label: "Borde exterior" }, { id: "inner", label: "Bordes interiores" },
  { id: "none", label: "Sin bordes" }, { id: "top", label: "Borde superior" }, { id: "bottom", label: "Borde inferior" },
  { id: "left", label: "Borde izquierdo" }, { id: "right", label: "Borde derecho" }, { id: "thickOuter", label: "Borde exterior grueso" },
  { id: "bottomDouble", label: "Doble borde inferior" }, { id: "topBottom", label: "Bordes superior e inferior" },
];
const KIND_LABEL: Record<string, string> = { thin: "Fina", medium: "Media", thick: "Gruesa", dashed: "Discontinua", dotted: "Punteada", double: "Doble" };
const COLORS = ["#1E1E1C", "#77756C", "#C6413A", "#2F6BC4", "#2E8A2A", "#D07A1F", "#6A52C9", "#FFFFFF"];

/** Icono de cada posición: un cuadrado de 2×2 con los lados marcados. */
function PresetIcon({ id }: { id: BorderPreset }) {
  const on = "currentColor", off = "color-mix(in oklch, currentColor 28%, transparent)";
  const s = (sides: string) => (side: string) => (sides.includes(side) ? on : off);
  const m = {
    all: "TBLRHV", outer: "TBLR", inner: "HV", none: "", top: "T", bottom: "B", left: "L", right: "R", thickOuter: "TBLR", bottomDouble: "B", topBottom: "TB",
  }[id];
  const c = s(m);
  const w = id === "thickOuter" ? 2.6 : 1.4;
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden fill="none" strokeLinecap="square">
      <path d="M2 2H16" stroke={c("T")} strokeWidth={m.includes("T") ? w : 1} strokeDasharray={m.includes("T") ? undefined : "1 2"} />
      <path d="M2 16H16" stroke={c("B")} strokeWidth={m.includes("B") ? w : 1} strokeDasharray={m.includes("B") ? undefined : "1 2"} />
      {id === "bottomDouble" && <path d="M2 13.5H16" stroke={on} strokeWidth="1.2" />}
      <path d="M2 2V16" stroke={c("L")} strokeWidth={m.includes("L") ? w : 1} strokeDasharray={m.includes("L") ? undefined : "1 2"} />
      <path d="M16 2V16" stroke={c("R")} strokeWidth={m.includes("R") ? w : 1} strokeDasharray={m.includes("R") ? undefined : "1 2"} />
      <path d="M2 9H16" stroke={c("H")} strokeWidth={m.includes("H") ? 1.4 : 1} strokeDasharray={m.includes("H") ? undefined : "1 2"} />
      <path d="M9 2V16" stroke={c("V")} strokeWidth={m.includes("V") ? 1.4 : 1} strokeDasharray={m.includes("V") ? undefined : "1 2"} />
    </svg>
  );
}

export function BorderMenu({ onApply }: { onApply: (preset: BorderPreset, line: BorderLine) => void }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<string>("thin");
  const [color, setColor] = useState<string>("#1E1E1C");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("pointerdown", close); window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", esc); };
  }, [open]);
  const line = `${kind}${color !== "#1E1E1C" ? ` ${color}` : ""}`;
  return (
    <div className="cj-color" ref={ref}>
      <ToolButton title={tt("Bordes")} aria-expanded={open} onClick={() => setOpen((o) => !o)}><PresetIcon id="all" /></ToolButton>
      {open && (
        <div className="cj-pop cj-borders" role="dialog" aria-label={tt("Bordes")}>
          <div className="cj-border-grid">
            {PRESETS.map((p) => <button key={p.id} type="button" title={tt(p.label)} aria-label={tt(p.label)} onClick={() => { onApply(p.id, p.id === "thickOuter" ? `thick${color !== "#1E1E1C" ? ` ${color}` : ""}` : p.id === "bottomDouble" ? `double${color !== "#1E1E1C" ? ` ${color}` : ""}` : line); setOpen(false); }}><PresetIcon id={p.id} /></button>)}
          </div>
          <div className="cj-pop-label">{tt("Línea")}</div>
          <div className="cj-border-kinds">
            {BORDER_KINDS.map((k) => (
              <button key={k} type="button" className={k === kind ? "is-on" : undefined} title={tt(KIND_LABEL[k])} aria-label={tt(KIND_LABEL[k])} aria-pressed={k === kind} onClick={() => setKind(k)}>
                <svg width="34" height="10" viewBox="0 0 34 10" aria-hidden>
                  {k === "double" ? <><path d="M2 3.5H32" stroke="currentColor" /><path d="M2 6.5H32" stroke="currentColor" /></> :
                    <path d="M2 5H32" stroke="currentColor" strokeWidth={k === "thick" ? 3 : k === "medium" ? 2 : 1} strokeDasharray={k === "dashed" ? "4 2" : k === "dotted" ? "1 2" : undefined} />}
                </svg>
              </button>
            ))}
          </div>
          <div className="cj-pop-label">{tt("Color")}</div>
          <div className="cj-swatches is-row">{COLORS.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={c === color} className={c === color ? "is-on" : undefined} style={{ background: c }} onClick={() => setColor(c)} />)}</div>
        </div>
      )}
    </div>
  );
}

/** Aplica una posición de borde a un rango (y limpia los lados vecinos al quitar bordes). */
export function applyBorders(s: Sheet, q: Rect, preset: BorderPreset, line: BorderLine): Sheet {
  const get = (r: number, c: number): CellStyle => ({ ...s.cells[key(r, c)]?.st });
  const put = (r: number, c: number, st: CellStyle) => {
    const k = key(r, c);
    const cell = s.cells[k];
    if (st.bd) { st.bd = Object.fromEntries(Object.entries(st.bd).filter(([, v]) => v)); if (!Object.keys(st.bd).length) delete st.bd; }
    const clean = Object.fromEntries(Object.entries(st).filter(([, v]) => v !== undefined && v !== false)) as CellStyle;
    if (Object.keys(clean).length) s.cells[k] = { ...cell, v: cell?.v ?? "", st: clean };
    else if (cell) { const { st: _st, ...rest } = cell; void _st; if (rest.v || rest.n) s.cells[k] = rest; else delete s.cells[k]; }
  };
  const side = (r: number, c: number, sd: "t" | "r" | "b" | "l", v: BorderLine | undefined) => {
    const st = get(r, c);
    // la «línea inferior» antigua pasa a ser un borde normal
    const bd = { ...(st.border ? { b: "thin" } : {}), ...st.bd };
    delete st.border;
    if (v) bd[sd] = v; else delete bd[sd];
    st.bd = bd;
    put(r, c, st);
  };
  const big = (q.r1 - q.r0 + 1) * (q.c1 - q.c0 + 1) > 20000;
  if (big) q = { ...q, r1: Math.min(q.r1, q.r0 + 2000), c1: Math.min(q.c1, q.c0 + 200) };
  for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) {
    const T = r === q.r0, B = r === q.r1, L = c === q.c0, R = c === q.c1;
    switch (preset) {
      case "all": side(r, c, "t", line); side(r, c, "b", line); side(r, c, "l", line); side(r, c, "r", line); break;
      case "outer": case "thickOuter": if (T) side(r, c, "t", line); if (B) side(r, c, "b", line); if (L) side(r, c, "l", line); if (R) side(r, c, "r", line); break;
      case "inner": if (!B) side(r, c, "b", line); if (!R) side(r, c, "r", line); if (!T) side(r, c, "t", undefined); if (!L) side(r, c, "l", undefined); break;
      case "top": if (T) side(r, c, "t", line); break;
      case "bottom": case "bottomDouble": if (B) side(r, c, "b", line); break;
      case "left": if (L) side(r, c, "l", line); break;
      case "right": if (R) side(r, c, "r", line); break;
      case "topBottom": if (T) side(r, c, "t", line); if (B) side(r, c, "b", line); break;
      case "none":
        for (const sd of ["t", "r", "b", "l"] as const) side(r, c, sd, undefined);
        if (T && r > 0) side(r - 1, c, "b", undefined);
        if (B) side(r + 1, c, "t", undefined);
        if (L && c > 0) side(r, c - 1, "r", undefined);
        if (R) side(r, c + 1, "l", undefined);
        break;
    }
  }
  return s;
}
