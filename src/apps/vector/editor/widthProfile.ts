import type { PathNode, SubPath } from "./types";

import { tt } from "@/suite/i18n";
/**
 * Perfil de anchura (herramienta Anchura): el grosor del trazo varía a lo largo del trazado.
 * Cada punto da un multiplicador `w` del grosor en la posición `t` (0–1 de la longitud de cada subtrazado).
 * El trazo se dibuja como una forma rellena calculada aquí, sin librerías, para poder hacerlo en cada render.
 */
export type WidthPt = { t: number; w: number };
export type Sample = { x: number; y: number; nx: number; ny: number; t: number; sub: number };

const cubic = (a: number, b: number, c: number, d: number, u: number) => {
  const v = 1 - u;
  return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
};

/** Puntos del trazado cada ~`step` unidades, con su normal y su posición relativa `t`. */
export function sampleSubs(subs: SubPath[], step = 2): Sample[][] {
  return subs.map((s, si) => {
    const n = s.pts.length;
    const raw: { x: number; y: number }[] = [];
    if (n === 0) return [];
    raw.push({ x: s.pts[0].x, y: s.pts[0].y });
    const segs = s.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = s.pts[i], b = s.pts[(i + 1) % n];
      const c1x = a.x + a.hox, c1y = a.y + a.hoy, c2x = b.x + b.hix, c2y = b.y + b.hiy;
      const est = Math.hypot(c1x - a.x, c1y - a.y) + Math.hypot(c2x - c1x, c2y - c1y) + Math.hypot(b.x - c2x, b.y - c2y);
      const k = Math.max(1, Math.min(400, Math.ceil(est / step)));
      for (let j = 1; j <= k; j++) {
        const u = j / k;
        raw.push({ x: cubic(a.x, c1x, c2x, b.x, u), y: cubic(a.y, c1y, c2y, b.y, u) });
      }
    }
    const len = [0];
    for (let i = 1; i < raw.length; i++) len.push(len[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
    const total = len[len.length - 1] || 1;
    return raw.map((p, i) => {
      const prev = raw[i > 0 ? i - 1 : s.closed ? raw.length - 2 : 0] ?? p;
      const next = raw[i < raw.length - 1 ? i + 1 : s.closed ? 1 : raw.length - 1] ?? p;
      let tx = next.x - prev.x, ty = next.y - prev.y;
      const l = Math.hypot(tx, ty) || 1;
      tx /= l; ty /= l;
      return { x: p.x, y: p.y, nx: -ty, ny: tx, t: len[i] / total, sub: si };
    });
  });
}

/** Multiplicador de grosor en `t`, con transición suave entre puntos. */
export function widthAt(ws: WidthPt[], t: number) {
  if (!ws.length) return 1;
  if (t <= ws[0].t) return ws[0].w;
  for (let i = 1; i < ws.length; i++) {
    if (t <= ws[i].t) {
      const a = ws[i - 1], b = ws[i];
      const u = (t - a.t) / (b.t - a.t || 1);
      const e = u * u * (3 - 2 * u);
      return a.w + (b.w - a.w) * e;
    }
  }
  return ws[ws.length - 1].w;
}

/** Contorno relleno del trazo con perfil de anchura (en coordenadas locales). */
export function profileOutline(n: PathNode): SubPath[] {
  const ws = [...(n.widths ?? [])].sort((a, b) => a.t - b.t);
  const half = n.style.strokeWidth / 2;
  const out: SubPath[] = [];
  const pt = (x: number, y: number) => ({ x, y, hix: 0, hiy: 0, hox: 0, hoy: 0 });
  sampleSubs(n.subs, Math.max(0.5, Math.min(4, half / 2))).forEach((sm, si) => {
    if (sm.length < 2) return;
    const r = sm.map((s) => Math.max(0, half * widthAt(ws, s.t)));
    const left = sm.map((s, i) => pt(s.x + s.nx * r[i], s.y + s.ny * r[i]));
    const right = sm.map((s, i) => pt(s.x - s.nx * r[i], s.y - s.ny * r[i]));
    if (n.subs[si].closed) {
      // Anillo: exterior y el interior en sentido contrario.
      out.push({ closed: true, pts: left }, { closed: true, pts: right.reverse() });
      return;
    }
    // Remate redondo: media vuelta desde un lado del trazo al otro, por delante del extremo.
    const capPts = (c: Sample, rad: number, fromLeft: boolean) => {
      if (n.style.cap !== "round" || rad <= 0) return [];
      const a0 = Math.atan2(c.ny, c.nx) + (fromLeft ? 0 : Math.PI);
      const res = [];
      for (let k = 1; k < 8; k++) {
        const a = a0 - (Math.PI * k) / 8;
        res.push(pt(c.x + Math.cos(a) * rad, c.y + Math.sin(a) * rad));
      }
      return res;
    };
    const last = sm.length - 1;
    out.push({
      closed: true,
      pts: [...left, ...capPts(sm[last], r[last], true), ...right.reverse(), ...capPts(sm[0], r[0], false)],
    });
  });
  return out;
}

export const PROFILES: { id: string; label: string; ws: WidthPt[] | null }[] = [
  { id: "uniform", label: tt("Uniforme"), ws: null },
  { id: "both", label: tt("Afilado en los extremos"), ws: [{ t: 0, w: 0 }, { t: 0.5, w: 1 }, { t: 1, w: 0 }] },
  { id: "end", label: tt("Afilado al final"), ws: [{ t: 0, w: 1 }, { t: 1, w: 0 }] },
  { id: "start", label: tt("Afilado al inicio"), ws: [{ t: 0, w: 0 }, { t: 1, w: 1 }] },
  { id: "leaf", label: tt("Hoja"), ws: [{ t: 0, w: 0.1 }, { t: 0.35, w: 1.6 }, { t: 1, w: 0.1 }] },
  { id: "wave", label: tt("Ondulado"), ws: [{ t: 0, w: 0.4 }, { t: 0.25, w: 1.5 }, { t: 0.5, w: 0.4 }, { t: 0.75, w: 1.5 }, { t: 1, w: 0.4 }] },
];
