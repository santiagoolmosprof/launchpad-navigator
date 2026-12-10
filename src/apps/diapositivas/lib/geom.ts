/** Geometría de las formas de Clara (trazados SVG dentro de su caja w × h). */
import type { ShapeKind } from "./model";

export const SHAPES: { id: ShapeKind; label: string }[] = [
  { id: "rect", label: "Rectángulo" }, { id: "round", label: "Rectángulo redondeado" }, { id: "pill", label: "Píldora" },
  { id: "ellipse", label: "Elipse" }, { id: "quarter", label: "Cuarto de círculo" }, { id: "half", label: "Semicírculo" },
  { id: "triangle", label: "Triángulo" }, { id: "diamond", label: "Rombo" }, { id: "arrow", label: "Flecha" }, { id: "star", label: "Estrella" },
];

const f = (n: number) => Math.round(n * 100) / 100;

/**
 * Trazado de una forma. `flip` gira la orientación de las formas asimétricas en pasos de 90°:
 * cuarto de círculo 0 = esquina abajo a la izquierda, 1 = abajo a la derecha, 2 = arriba a la derecha, 3 = arriba a la izquierda;
 * semicírculo 0 = lado plano abajo, 1 = a la izquierda, 2 = arriba, 3 = a la derecha.
 */
export function shapePath(kind: ShapeKind, w: number, h: number, flip = 0): string {
  switch (kind) {
    case "rect": return `M0 0H${f(w)}V${f(h)}H0Z`;
    case "round": { const r = f(Math.min(w, h) * 0.14); return `M${r} 0H${f(w - r)}A${r} ${r} 0 0 1 ${f(w)} ${r}V${f(h - r)}A${r} ${r} 0 0 1 ${f(w - r)} ${f(h)}H${r}A${r} ${r} 0 0 1 0 ${f(h - r)}V${r}A${r} ${r} 0 0 1 ${r} 0Z`; }
    case "pill": { const r = f(Math.min(w, h) / 2); return `M${r} 0H${f(w - r)}A${r} ${r} 0 0 1 ${f(w - r)} ${f(h)}H${r}A${r} ${r} 0 0 1 ${r} 0Z`; }
    case "ellipse": return `M0 ${f(h / 2)}A${f(w / 2)} ${f(h / 2)} 0 1 1 ${f(w)} ${f(h / 2)}A${f(w / 2)} ${f(h / 2)} 0 1 1 0 ${f(h / 2)}Z`;
    case "triangle": return `M${f(w / 2)} 0L${f(w)} ${f(h)}H0Z`;
    case "diamond": return `M${f(w / 2)} 0L${f(w)} ${f(h / 2)}L${f(w / 2)} ${f(h)}L0 ${f(h / 2)}Z`;
    case "arrow": { const t = f(h * 0.3), hw = f(Math.min(w * 0.45, h * 0.9)); return `M0 ${t}H${f(w - hw)}V0L${f(w)} ${f(h / 2)}L${f(w - hw)} ${f(h)}V${f(h - t)}H0Z`; }
    case "star": {
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.4 : 1;
        pts.push(`${f(w / 2 + (Math.cos(a) * r * w) / 2)} ${f(h / 2 + (Math.sin(a) * r * h) / 2 + h * 0.04)}`);
      }
      return `M${pts.join("L")}Z`;
    }
    case "quarter": switch (flip % 4) {
      case 1: return `M${f(w)} ${f(h)}H0A${f(w)} ${f(h)} 0 0 1 ${f(w)} 0Z`;
      case 2: return `M${f(w)} 0V${f(h)}A${f(w)} ${f(h)} 0 0 1 0 0Z`;
      case 3: return `M0 0H${f(w)}A${f(w)} ${f(h)} 0 0 1 0 ${f(h)}Z`;
      default: return `M0 ${f(h)}V0A${f(w)} ${f(h)} 0 0 1 ${f(w)} ${f(h)}Z`;
    }
    case "half": switch (flip % 4) {
      case 1: return `M0 0A${f(w)} ${f(h / 2)} 0 0 1 0 ${f(h)}Z`;
      case 2: return `M0 0H${f(w)}A${f(w / 2)} ${f(h)} 0 0 1 0 0Z`;
      case 3: return `M${f(w)} 0V${f(h)}A${f(w)} ${f(h / 2)} 0 0 1 ${f(w)} 0Z`;
      default: return `M0 ${f(h)}A${f(w / 2)} ${f(h)} 0 0 1 ${f(w)} ${f(h)}Z`;
    }
  }
}

export type Box = { x: number; y: number; w: number; h: number };
export const union = (bs: Box[]): Box => {
  const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
  return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
};
export const hit = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
