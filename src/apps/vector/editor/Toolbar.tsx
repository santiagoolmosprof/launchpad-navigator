import {
  ArrowLeftRight, Brush, Circle, Hand, Hexagon, Minus, MousePointer2, MousePointerClick, PenTool, Pencil, Pipette,
  RectangleHorizontal, Square, Star, Type, ZoomIn, Blend, Frame, RotateCcw, Image as ImageIcon, Eraser, Scissors, Slice, SquaresUnite, Spline,
} from "lucide-react";
import { defaultFillStroke, setPaint, swapFillStroke, styledSelection } from "./actions";
import { find } from "./ops";
import { showCombo, useKeyMap } from "./keys";
import { useEd } from "./store";
import type { Paint, Tool } from "./types";
import { isStyled } from "./types";

import { tt } from "@/suite/i18n";
export const TOOLS: { t: Tool; label: string; key: string; Icon: typeof Square }[] = [
  { t: "select", label: tt("Selección"), key: "V", Icon: MousePointer2 },
  { t: "direct", label: tt("Selección directa"), key: "A", Icon: MousePointerClick },
  { t: "pen", label: tt("Pluma"), key: "P", Icon: PenTool },
  { t: "pencil", label: tt("Lápiz"), key: "N", Icon: Pencil },
  { t: "brush", label: tt("Pincel"), key: "B", Icon: Brush },
  { t: "text", label: tt("Texto"), key: "T", Icon: Type },
  { t: "rect", label: tt("Rectángulo"), key: "M", Icon: Square },
  { t: "rrect", label: tt("Rectángulo redondeado"), key: "Shift+M", Icon: RectangleHorizontal },
  { t: "ellipse", label: tt("Elipse"), key: "L", Icon: Circle },
  { t: "line", label: tt("Segmento de línea"), key: "\\", Icon: Minus },
  { t: "polygon", label: tt("Polígono"), key: "Shift+L", Icon: Hexagon },
  { t: "star", label: tt("Estrella"), key: "Shift+S", Icon: Star },
  { t: "shapebuilder", label: tt("Constructor de formas"), key: "Shift+B", Icon: SquaresUnite },
  { t: "width", label: tt("Anchura de trazo"), key: "Shift+W", Icon: Spline },
  { t: "eraser", label: tt("Borrador"), key: "Shift+E", Icon: Eraser },
  { t: "scissors", label: tt("Tijeras"), key: "C", Icon: Scissors },
  { t: "knife", label: tt("Cuchillo"), key: "Shift+C", Icon: Slice },
  { t: "eyedropper", label: tt("Cuentagotas"), key: "I", Icon: Pipette },
  { t: "gradient", label: tt("Degradado"), key: "G", Icon: Blend },
  { t: "artboard", label: tt("Mesa de trabajo"), key: "Shift+O", Icon: Frame },
  { t: "hand", label: tt("Mano"), key: "H / Espacio", Icon: Hand },
  { t: "zoom", label: tt("Zoom (Alt: alejar)"), key: "Z", Icon: ZoomIn },
];

export function paintCss(p: Paint) {
  if (p.type === "none") return "transparent";
  if (p.type === "solid") return p.color;
  if (p.type === "pattern") return `repeating-linear-gradient(45deg,${p.color} 0 3px,${p.bg ?? "transparent"} 3px 6px)`;
  if (p.type === "free") return `linear-gradient(135deg,${p.points.map((q) => q.color).join(",")})`;
  const st = p.stops.map((s) => `${s.color} ${s.offset * 100}%`).join(",");
  return p.type === "linear" ? `linear-gradient(90deg,${st})` : p.type === "conic" ? `conic-gradient(from ${p.angle + 90}deg,${st})` : `radial-gradient(${st})`;
}

export function useActiveStyle() {
  const doc = useEd((s) => s.doc);
  const sel = useEd((s) => s.selection);
  const def = useEd((s) => s.defaultStyle);
  void sel;
  const ids = styledSelection();
  const first = ids.length ? find(doc, ids[0])?.node : null;
  return first && isStyled(first) ? first.style : def;
}

export function FillStrokeWidget() {
  const st = useActiveStyle();
  const focus = useEd((s) => s.fillFocus);
  const set = useEd((s) => s.set);
  const sw = (which: "fill" | "stroke") => {
    const p = st[which];
    return (
      <button
        className={`vs-fs vs-fs-${which} ${focus === which ? "is-focus" : ""}`}
        title={tt("{0} (X alterna)", which === "fill" ? tt("Relleno") : tt("Trazo"))}
        aria-label={which === "fill" ? tt("Relleno activo") : tt("Trazo activo")}
        onClick={() => set({ fillFocus: which })}
        style={{ ["--fs-color" as string]: paintCss(p) }}
      >
        {p.type === "none" && <span className="vs-none-slash" />}
      </button>
    );
  };
  return (
    <div className="vs-fs-wrap">
      <div className="relative h-11 w-11">
        {focus === "fill" ? <>{sw("stroke")}{sw("fill")}</> : <>{sw("fill")}{sw("stroke")}</>}
      </div>
      <div className="mt-1 flex gap-0.5">
        <button className="vs-mini" title={tt("Intercambiar relleno y trazo (Shift+X)")} aria-label={tt("Intercambiar relleno y trazo")} onClick={swapFillStroke}><ArrowLeftRight size={10} /></button>
        <button className="vs-mini" title={tt("Relleno y trazo por defecto (D)")} aria-label={tt("Por defecto")} onClick={defaultFillStroke}><RotateCcw size={10} /></button>
        <button className="vs-mini" title={tt("Ninguno (/)")} aria-label={tt("Ninguno")} onClick={() => setPaint(focus, { type: "none" })}><span className="vs-none-mini" /></button>
      </div>
    </div>
  );
}

export function Toolbar({ onPlaceImage }: { onPlaceImage: () => void }) {
  const tool = useEd((s) => s.tool);
  const setTool = useEd((s) => s.setTool);
  const km = useKeyMap();
  return (
    <nav className="vs-toolbar" aria-label={tt("Herramientas")}>
      {TOOLS.map(({ t, label, key, Icon }) => (
        <button key={t} className={`vs-tool ${tool === t ? "is-active" : ""}`} title={`${label} (${km[`tool:${t}`] ? showCombo(km[`tool:${t}`]) : key})`} aria-label={label} aria-pressed={tool === t} onClick={() => setTool(t)}>
          <Icon size={16} strokeWidth={1.6} />
        </button>
      ))}
      <button className="vs-tool" title={tt("Colocar imagen PNG/JPEG (Shift+Ctrl+P)")} aria-label={tt("Colocar imagen")} onClick={onPlaceImage}>
        <ImageIcon size={16} strokeWidth={1.6} />
      </button>
      <div className="vs-toolbar-sep" />
      <FillStrokeWidget />
    </nav>
  );
}
