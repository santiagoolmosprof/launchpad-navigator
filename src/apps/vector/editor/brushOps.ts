/* eslint-disable @typescript-eslint/no-explicit-any */
import { getDefaultPaper, paperToSubs } from "./paperOps";
import type { SubPath } from "./types";

/**
 * Pincel de grosor variable: convierte una pincelada (puntos con presión 0–1) en una forma
 * rellena cuyo ancho sigue la presión del lápiz y se afina al principio y al final.
 */
export type BrushPt = { x: number; y: number; p: number };

export async function brushOutline(raw: BrushPt[], size: number, taper: number, tol: number): Promise<SubPath[]> {
  const P: any = await getDefaultPaper();
  const pts = dedupe(raw, Math.max(size * 0.05, tol * 0.5));
  if (pts.length < 2) {
    const q = pts[0] ?? raw[0];
    const c = new P.Path.Circle({ center: new P.Point(q.x, q.y), radius: Math.max(0.25, (size / 2) * curve(q.p)), insert: false });
    return paperToSubs(c);
  }
  // Remuestreo uniforme y suavizado de la presión para evitar escalones.
  const sm = resample(pts, Math.max(size / 6, tol));
  const pr = smooth(sm.map((q) => q.p), 3);
  const len: number[] = [0];
  for (let i = 1; i < sm.length; i++) len.push(len[i - 1] + Math.hypot(sm[i].x - sm[i - 1].x, sm[i].y - sm[i - 1].y));
  const total = len[len.length - 1];
  const tl = Math.min(total / 2, size * 6) * taper;
  const r = sm.map((_, i) => {
    let k = 1;
    if (tl > 0) k = Math.min(ease(len[i] / tl), ease((total - len[i]) / tl));
    return Math.max(0.2, (size / 2) * curve(pr[i]) * (0.12 + 0.88 * k));
  });
  const left: [number, number][] = [], right: [number, number][] = [];
  for (let i = 0; i < sm.length; i++) {
    const a = sm[Math.max(0, i - 1)], b = sm[Math.min(sm.length - 1, i + 1)];
    let tx = b.x - a.x, ty = b.y - a.y;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    left.push([sm[i].x - ty * r[i], sm[i].y + tx * r[i]]);
    right.push([sm[i].x + ty * r[i], sm[i].y - tx * r[i]]);
  }
  const cap = (c: BrushPt, rad: number, from: [number, number], dir: 1 | -1) => {
    // Semicírculo de remate entre los dos lados.
    const a0 = Math.atan2(from[1] - c.y, from[0] - c.x);
    const out: [number, number][] = [];
    for (let k = 1; k < 8; k++) { const a = a0 + (dir * Math.PI * k) / 8; out.push([c.x + Math.cos(a) * rad, c.y + Math.sin(a) * rad]); }
    return out;
  };
  const n = sm.length - 1;
  const poly = [...left, ...cap(sm[n], r[n], left[n], -1), ...right.reverse(), ...cap(sm[0], r[0], right[right.length - 1], -1)];
  let path: any = new P.Path({ segments: poly.map(([x, y]) => new P.Point(x, y)), closed: true, insert: false });
  path.simplify(Math.max(tol * 0.6, 0.05));
  path = path.resolveCrossings();
  if (path.reorient) path = path.reorient(true, true);
  return paperToSubs(path);
}

/** Respuesta de la presión: suave al principio para que el trazo fino sea fácil de controlar. */
const curve = (p: number) => Math.max(0.08, Math.pow(Math.min(1, Math.max(0, p)), 0.75));
const ease = (t: number) => (t >= 1 ? 1 : t <= 0 ? 0 : Math.sin((t * Math.PI) / 2));

function dedupe(pts: BrushPt[], min: number) {
  const out: BrushPt[] = [];
  for (const q of pts) { const l = out[out.length - 1]; if (!l || Math.hypot(q.x - l.x, q.y - l.y) >= min) out.push(q); else l.p = Math.max(l.p, q.p); }
  return out;
}

function resample(pts: BrushPt[], step: number) {
  const out: BrushPt[] = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    let t = step - carry;
    while (t <= d) { const k = t / d; out.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, p: a.p + (b.p - a.p) * k }); t += step; }
    carry = d - (t - step);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - out[out.length - 1].x, last.y - out[out.length - 1].y) > step * 0.3) out.push(last);
  // Suavizado de posiciones (media móvil conservando los extremos).
  return out.map((q, i) => {
    if (i === 0 || i === out.length - 1) return q;
    const a = out[i - 1], b = out[i + 1];
    return { x: (a.x + 2 * q.x + b.x) / 4, y: (a.y + 2 * q.y + b.y) / 4, p: q.p };
  });
}

function smooth(v: number[], w: number) {
  return v.map((_, i) => { let s = 0, c = 0; for (let k = -w; k <= w; k++) { const j = i + k; if (j >= 0 && j < v.length) { s += v[j]; c++; } } return s / c; });
}
