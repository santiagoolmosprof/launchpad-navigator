import type { ConicPaint, FreePaint, Stop } from "./types";

/**
 * SVG no tiene degradados angulares ni libres: se pintan en un lienzo y se usan como imagen de
 * relleno (dentro de un <pattern>). Se guardan en caché por pintura y proporción.
 */
const cache = new Map<string, string>();
const MAX_CACHE = 200;

function remember(key: string, make: () => string) {
  const hit = cache.get(key);
  if (hit) return hit;
  const v = make();
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value!);
  cache.set(key, v);
  return v;
}

const size = (aspect: number, max: number) => {
  const a = Math.max(0.05, Math.min(20, aspect || 1));
  return a >= 1 ? [max, Math.max(2, Math.round(max / a))] : [Math.max(2, Math.round(max * a)), max];
};

const rgba = (hex: string, o = 1) => {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, Math.round(o * 255)] as const;
};

export function conicImage(p: ConicPaint, aspect: number): string {
  if (typeof document === "undefined") return "";
  return remember(JSON.stringify(["c", p.stops, p.cx, p.cy, p.angle, Math.round(aspect * 100)]), () => {
    const [w, h] = size(aspect, 512);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d")!;
    const stops: Stop[] = [...p.stops].sort((a, b) => a.offset - b.offset);
    if (typeof g.createConicGradient !== "function") {
      g.fillStyle = stops[0]?.color ?? "#000"; g.fillRect(0, 0, w, h);
      return c.toDataURL();
    }
    const grad = g.createConicGradient(((p.angle - 90) * Math.PI) / 180, p.cx * w, p.cy * h);
    for (const s of stops) { const [r, gg, b] = rgba(s.color); grad.addColorStop(Math.min(1, Math.max(0, s.offset)), `rgba(${r},${gg},${b},${s.opacity})`); }
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    return c.toDataURL();
  });
}

/** Mezcla por distancia inversa (como los degradados libres de las apps de diseño). */
export function freeImage(p: FreePaint, aspect: number): string {
  if (typeof document === "undefined") return "";
  return remember(JSON.stringify(["f", p.points, Math.round(aspect * 100)]), () => {
    const [w, h] = size(aspect, 96);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d")!;
    const img = g.createImageData(w, h);
    const pts = p.points.map((q) => ({ x: q.x * w, y: q.y * h, c: rgba(q.color) }));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0, gg = 0, b = 0, ws = 0;
        for (const q of pts) {
          const d2 = (x + 0.5 - q.x) ** 2 + (y + 0.5 - q.y) ** 2;
          const wt = 1 / Math.max(0.25, d2) ** 1.25;
          r += q.c[0] * wt; gg += q.c[1] * wt; b += q.c[2] * wt; ws += wt;
        }
        const i = (y * w + x) * 4;
        img.data[i] = r / ws; img.data[i + 1] = gg / ws; img.data[i + 2] = b / ws; img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    // Se amplía con suavizado para que no se vean píxeles.
    const [W, H] = size(aspect, 512);
    const big = document.createElement("canvas");
    big.width = W; big.height = H;
    const bg = big.getContext("2d")!;
    bg.imageSmoothingEnabled = true;
    bg.imageSmoothingQuality = "high";
    bg.drawImage(c, 0, 0, W, H);
    return big.toDataURL("image/jpeg", 0.92);
  });
}
