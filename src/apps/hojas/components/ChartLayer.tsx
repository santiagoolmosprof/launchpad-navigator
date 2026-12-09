/** Gráficos flotantes sobre la hoja: seleccionar, mover y cambiar de tamaño. */
import { useRef, useState } from "react";
import { tt } from "@/suite/i18n";
import { chartData } from "../lib/chart";
import type { Calc } from "../lib/formula";
import type { Chart, Sheet } from "../lib/model";
import { ChartView } from "./ChartView";

type Props = {
  sheet: Sheet;
  si: number;
  calc: Calc;
  scroll: { x: number; y: number };
  z: number;
  dark: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (c: Chart) => void;
  onEdit: (id: string) => void;
  fmt: (v: number) => string;
};

type Drag = { id: string; mode: "move" | "size"; sx: number; sy: number; c: Chart; live: Chart };

export function ChartLayer({ sheet, si, calc, scroll, z, dark, selected, onSelect, onChange, onEdit, fmt }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);

  const start = (e: React.PointerEvent, c: Chart, mode: Drag["mode"]) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelect(c.id);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const d = { id: c.id, mode, sx: e.clientX, sy: e.clientY, c, live: c };
    dragRef.current = d; setDrag(d);
  };
  const moveTo = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.sx) / z, dy = (e.clientY - d.sy) / z;
    const live = d.mode === "move"
      ? { ...d.c, x: Math.max(0, Math.round(d.c.x + dx)), y: Math.max(0, Math.round(d.c.y + dy)) }
      : { ...d.c, w: Math.max(220, Math.round(d.c.w + dx)), h: Math.max(160, Math.round(d.c.h + dy)) };
    const nd = { ...d, live };
    dragRef.current = nd; setDrag(nd);
  };
  const end = () => {
    const d = dragRef.current;
    dragRef.current = null; setDrag(null);
    if (d && (d.live.x !== d.c.x || d.live.y !== d.c.y || d.live.w !== d.c.w || d.live.h !== d.c.h)) onChange(d.live);
  };

  return <>
    {(sheet.charts ?? []).map((c0) => {
      const c = drag?.id === c0.id ? drag.live : c0;
      const data = chartData(c, sheet, si, calc);
      const on = selected === c.id;
      const W = c.w * z, H = c.h * z;
      return (
        <div
          key={c.id}
          className={`cj-chart${on ? " is-on" : ""}${drag?.id === c.id ? " is-drag" : ""}`}
          style={{ left: c.x * z - scroll.x, top: c.y * z - scroll.y, width: W, height: H }}
          onPointerDown={(e) => start(e, c0, "move")}
          onPointerMove={moveTo}
          onPointerUp={end}
          onPointerCancel={end}
          onDoubleClick={(e) => { e.stopPropagation(); onEdit(c.id); }}
          onContextMenu={(e) => e.stopPropagation()}
          role="figure"
          aria-label={c.title || tt("Gráfico")}
          tabIndex={-1}
        >
          <div className="cj-chart-inner" style={{ transform: `scale(${z})`, width: c.w, height: c.h }}>
            <ChartView chart={c} data={data} w={c.w} h={c.h} dark={dark} fmt={fmt} />
          </div>
          {on && <span className="cj-chart-size" aria-label={tt("Cambiar tamaño")} onPointerDown={(e) => start(e, c0, "size")} />}
        </div>
      );
    })}
  </>;
}
