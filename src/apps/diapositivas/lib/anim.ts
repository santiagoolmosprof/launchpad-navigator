/**
 * Clara — línea de tiempo de las animaciones de una diapositiva.
 *
 * Los efectos (entradas, salidas, énfasis y trayectorias) forman una secuencia ordenada por `order`.
 * Cada efecto empieza con un clic, a la vez que el anterior o al terminar el anterior; las entradas
 * «viñeta a viñeta» añaden un clic por párrafo. El resultado son pasos numerados (1 = primer clic;
 * 0 = lo que se reproduce solo al aparecer la diapositiva).
 */
import type { Dir, El, Fx, FxStart, Slide } from "./model";

export type FxClass = "in" | "out" | "emph" | "path";
export interface Entry {
  el: string;
  cls: FxClass;
  kind: string;
  step: number;
  /** Inicio dentro del paso (ms). */
  at: number;
  dur: number;
  dir?: Dir;
  dx?: number;
  dy?: number;
  /** Párrafo que entra (viñeta a viñeta). */
  para?: number;
  /** Origen: id del efecto (o «in» para la entrada). */
  fx: string;
}

export const DEFAULT_DUR: Record<FxClass, number> = { in: 0.6, out: 0.5, emph: 0.8, path: 1 };

/** Párrafos de un texto (los elementos <li>, o los <p> si no hay listas). */
export function paraCount(html: string | undefined): number {
  if (!html) return 0;
  const li = (html.match(/<li[\s>]/gi) ?? []).length;
  if (li) return li + (html.replace(/<ul[\s\S]*?<\/ul>|<ol[\s\S]*?<\/ol>/gi, "").match(/<p[\s>]/gi) ?? []).length;
  return (html.match(/<(p|h[1-6]|div)[\s>]/gi) ?? []).length || 1;
}

type Item = { el: El; cls: FxClass; kind: string; order: number; start: FxStart; dur: number; delay: number; dir?: Dir; dx?: number; dy?: number; byPara?: boolean; fx: string };

/** Efectos de una diapositiva en el orden de la secuencia. */
export function sequence(s: Pick<Slide, "els">): Item[] {
  const out: Item[] = [];
  for (const el of s.els) {
    if (el.anim) out.push({ el, cls: "in", kind: el.anim.kind, order: el.anim.order, start: el.anim.start ?? "click", dur: el.anim.dur ?? DEFAULT_DUR.in, delay: el.anim.delay ?? 0, dir: el.anim.dir, byPara: el.anim.byPara && el.kind === "text", fx: "in" });
    for (const f of el.fx ?? []) out.push({ el, cls: f.cls, kind: f.kind, order: f.order, start: f.start ?? "click", dur: f.dur ?? DEFAULT_DUR[f.cls], delay: f.delay ?? 0, dir: f.dir, dx: f.dx, dy: f.dy, fx: f.id });
  }
  return out.sort((a, b) => a.order - b.order);
}

/** Línea de tiempo calculada. */
export function timeline(s: Pick<Slide, "els">): { entries: Entry[]; steps: number } {
  const entries: Entry[] = [];
  let step = 0, prevStart = 0, prevEnd = 0;
  for (const it of sequence(s)) {
    const dur = Math.max(50, it.dur * 1000), delay = Math.max(0, it.delay * 1000);
    let at: number;
    if (it.start === "click") { step++; at = delay; }
    else if (it.start === "with") at = prevStart + delay;
    else at = prevEnd + delay;
    const base = { el: it.el.id, cls: it.cls, kind: it.kind, dur, dir: it.dir, dx: it.dx, dy: it.dy, fx: it.fx };
    if (it.cls === "in" && it.byPara && it.el.kind === "text") {
      const n = paraCount(it.el.html);
      entries.push({ ...base, step, at, para: 0 });
      for (let p = 1; p < n; p++) { step++; entries.push({ ...base, step, at: 0, para: p }); }
      prevStart = 0; prevEnd = dur;
      continue;
    }
    entries.push({ ...base, step, at });
    prevStart = at; prevEnd = at + dur;
  }
  return { entries, steps: step };
}

/** Pasos de animación de una diapositiva (0 = sin clics). */
export const stepsOf = (s: Pick<Slide, "els">) => timeline(s).steps;

/** Estado de un elemento en un paso: visible, desplazamiento acumulado y efectos que se reproducen ahora. */
export function stateAt(entries: Entry[], elId: string, step: number) {
  const mine = entries.filter((e) => e.el === elId);
  const enter = mine.filter((e) => e.cls === "in" && e.para === undefined)[0];
  const paras = mine.filter((e) => e.cls === "in" && e.para !== undefined);
  const exit = mine.filter((e) => e.cls === "out");
  let hidden = false;
  if (enter && enter.step > step) hidden = true;
  if (paras.length && paras[0].step > step) hidden = true;
  if (exit.some((e) => e.step < step)) hidden = true;
  let dx = 0, dy = 0;
  for (const p of mine) if (p.cls === "path" && p.step < step) { dx += p.dx ?? 0; dy += p.dy ?? 0; }
  const now = mine.filter((e) => e.step === step);
  const hiddenParas = new Set(paras.filter((p) => p.step > step).map((p) => p.para!));
  return { hidden, dx, dy, now, hiddenParas, hasParas: paras.length > 0 };
}

const OFF = { left: [-2200, 0], right: [2200, 0], up: [0, 1300], down: [0, -1300] } as const;

/** Fotogramas clave (Web Animations) de un efecto. `base` es el desplazamiento previo por trayectorias. */
export function keyframes(e: Entry, base: [number, number] = [0, 0]): Keyframe[] {
  const t = (x: number, y: number) => `${base[0] + x}px ${base[1] + y}px`;
  const b = t(0, 0);
  const d = e.dir ?? "left";
  if (e.cls === "in") {
    switch (e.kind) {
      case "rise": return [{ opacity: 0, translate: t(0, 60) }, { opacity: 1, translate: b }];
      case "zoom": return [{ opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1 }];
      case "pop": return [{ opacity: 0, scale: 0.3 }, { opacity: 1, scale: 1.08, offset: 0.7 }, { opacity: 1, scale: 1 }];
      case "spin": return [{ opacity: 0, scale: 0.4, rotate: "-200deg" }, { opacity: 1, scale: 1, rotate: "0deg" }];
      case "fly": return [{ translate: t(OFF[d][0], OFF[d][1]) }, { translate: b }];
      case "wipe": return [{ clipPath: wipe(d) }, { clipPath: "inset(0 0 0 0)" }];
      default: return [{ opacity: 0 }, { opacity: 1 }];
    }
  }
  if (e.cls === "out") {
    switch (e.kind) {
      case "sink": return [{ opacity: 1, translate: b }, { opacity: 0, translate: t(0, 60) }];
      case "shrink": return [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.5 }];
      case "spin": return [{ opacity: 1, rotate: "0deg", scale: 1 }, { opacity: 0, rotate: "200deg", scale: 0.4 }];
      case "fly": return [{ translate: b }, { translate: t(OFF[d][0], OFF[d][1]) }];
      case "wipe": return [{ clipPath: "inset(0 0 0 0)" }, { clipPath: wipe(d) }];
      default: return [{ opacity: 1 }, { opacity: 0 }];
    }
  }
  if (e.cls === "emph") {
    switch (e.kind) {
      case "spin": return [{ rotate: "0deg" }, { rotate: "360deg" }];
      case "grow": return [{ scale: 1 }, { scale: 1.18, offset: 0.4 }, { scale: 1.18, offset: 0.7 }, { scale: 1 }];
      case "shake": return [0, -24, 22, -18, 14, -8, 0].map((x) => ({ translate: t(x, 0) }));
      case "flash": return [{ opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }];
      case "teeter": return [0, -6, 6, -5, 4, 0].map((r) => ({ rotate: `${r}deg` }));
      default: return [{ scale: 1 }, { scale: 1.08 }, { scale: 1 }];
    }
  }
  // Trayectoria: del desplazamiento previo al nuevo
  return [{ translate: b }, { translate: t(e.dx ?? 0, e.dy ?? 0) }];
}

function wipe(d: Dir) {
  return d === "right" ? "inset(0 0 0 100%)" : d === "up" ? "inset(100% 0 0 0)" : d === "down" ? "inset(0 0 100% 0)" : "inset(0 100% 0 0)";
}

export const EASE = "cubic-bezier(.2,.7,.2,1)";

/** Reproduce los efectos de un paso sobre un nodo. Devuelve las animaciones para poder cancelarlas. */
export function play(node: HTMLElement, now: Entry[], base: [number, number]): Animation[] {
  const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const out: Animation[] = [];
  for (const e of now) {
    if (e.para !== undefined) continue;
    const kf = keyframes(e, base);
    out.push(node.animate(kf, { duration: reduce ? 1 : e.dur, delay: reduce ? 0 : e.at, easing: e.cls === "emph" ? "ease-in-out" : EASE, fill: e.cls === "emph" ? "backwards" : "both" }));
  }
  return out;
}

/** Nuevo efecto al final de la secuencia. */
export function nextOrder(s: Pick<Slide, "els">): number {
  return Math.max(0, ...sequence(s).map((x) => x.order)) + 1;
}

/** Reasigna los órdenes según una lista de claves «elId:fx». */
export function reorder(s: Slide, keys: string[]): Slide {
  const pos = (id: string, fx: string) => { const i = keys.indexOf(`${id}:${fx}`); return i < 0 ? 999 : i + 1; };
  return {
    ...s,
    els: s.els.map((e) => ({
      ...e,
      ...(e.anim ? { anim: { ...e.anim, order: pos(e.id, "in") } } : {}),
      ...(e.fx ? { fx: e.fx.map((f): Fx => ({ ...f, order: pos(e.id, f.id) })) } : {}),
    })),
  };
}
