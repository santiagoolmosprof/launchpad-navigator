import { useEffect, useId, useMemo, useRef } from "react";
import { PALETTES, mix } from "./palette";
import { paint } from "./Pattern";

/**
 * Banners de la portada en reposo: de vez en cuando los bloques cambian de tamaño y de
 * distribución (el rojo se expande y el verde se estrecha, el rosa crece a costa del morado…)
 * y al final vuelven a la composición original. En la composición original se ve igual que
 * `BauhausArt` con `HOME_BANNER`.
 */

type Box = [number, number, number, number];
type Shape = { t: "R"; c: Box; p: string } | { t: "C"; c: Box; s: [number, number, number]; p: string };
type Layout = Record<string, Shape>;

const R = (k: string, x: number, y: number, w: number, h: number, p: string): [string, Shape] => [k, { t: "R", c: [x, y, w, h], p }];
const C = (k: string, cx: number, cy: number, r: number, p: string, c: Box): [string, Shape] => [k, { t: "C", c, s: [cx, cy, r], p }];
const L = (...a: [string, Shape][]): Layout => Object.fromEntries(a);

const A = L(
  R("bBg", 0, 0, 2, 2, "folio:l"), C("bQ", 2, 2, 2, "folio:m", [0, 0, 2, 2]), C("bIn", 2, 2, 1, "c", [1, 1, 1, 1]),
  R("rBg", 2, 0, 1, 2, "c"), C("rA", 2, 0, 1, "guion:m", [2, 0, 1, 1]), C("rB", 3, 1, 1, "guion:d", [2, 1, 1, 1]),
  R("gBg", 3, 0, 2, 2, "hojas:m"), C("gCr", 4, 0, 1, "c", [3, 0, 1, 1]), C("gTe", 4, 1, 1, "mesa:m", [3, 1, 1, 1]),
  C("gDk", 5, 0, 1, "hojas:d", [4, 0, 1, 1]), C("gLt", 5, 2, 1, "hojas:l", [4, 1, 1, 1]),
  R("pBg", 5, 0, 1, 2, "diapositivas:m"), C("pLt", 5, 1, 1, "diapositivas:l", [5, 0, 1, 1]), C("pCr", 5, 1, 1, "c", [5, 1, 1, 1]),
  R("uBg", 6, 0, 2, 2, "foto:l"), C("uQ", 8, 2, 2, "foto:m", [6, 0, 2, 2]), C("uD", 7, 2, 1, "foto:d", [6, 1, 2, 1]),
);
const over = (...a: [string, Shape][]): Layout => ({ ...A, ...L(...a) });
const GRID_LAYOUTS: Layout[] = [
  // El rojo se expande; el verde se estrecha a un módulo y cambia de dibujo
  over(
    R("rBg", 2, 0, 2, 2, "c"), C("rA", 2, 0, 2, "guion:m", [2, 0, 2, 2]), C("rB", 4, 2, 1, "guion:d", [3, 1, 1, 1]),
    R("gBg", 4, 0, 1, 2, "hojas:m"), C("gCr", 4, 0, 0, "c", [3, 0, 1, 1]), C("gTe", 4, 1, 0, "mesa:m", [3, 1, 1, 1]),
    C("gDk", 4, 1, 1, "hojas:d", [4, 0, 1, 1]), C("gLt", 4.5, 2, 0.5, "hojas:l", [4, 1, 1, 1]),
  ),
  // El rosa crece a costa del morado, el azul se convierte en un disco y el verde vuelve con otro dibujo
  over(
    C("bQ", 1, 1, 1, "folio:m", [0, 0, 2, 2]), C("bIn", 1, 1, 0.42, "c", [0, 0, 2, 2]),
    C("gCr", 3, 1, 1, "c", [3, 0, 1, 1]), C("gTe", 4, 2, 1, "mesa:m", [3, 1, 1, 1]), C("gDk", 4, 1, 1, "hojas:d", [4, 0, 1, 1]), C("gLt", 5, 1, 1, "hojas:l", [4, 1, 1, 1]),
    R("pBg", 5, 0, 2, 2, "diapositivas:m"), C("pLt", 5, 2, 2, "diapositivas:l", [5, 0, 2, 2]), C("pCr", 7, 0, 1, "c", [6, 0, 1, 1]),
    R("uBg", 7, 0, 1, 2, "foto:l"), C("uQ", 8, 2, 1, "foto:m", [7, 1, 1, 1]), C("uD", 8, 0, 1, "foto:d", [7, 0, 1, 1]),
  ),
  // El rojo crece hacia la izquierda y el azul se estrecha
  over(
    R("bBg", 0, 0, 1, 2, "folio:l"), C("bQ", 1, 1, 1, "folio:m", [0, 0, 1, 2]), C("bIn", 1, 1, 0.5, "c", [0, 0, 1, 2]),
    R("rBg", 1, 0, 2, 2, "c"), C("rA", 1, 0, 2, "guion:m", [1, 0, 2, 2]), C("rB", 3, 2, 1, "guion:d", [2, 1, 1, 1]),
  ),
  A,
];

/** Zona de «gremio.»: el disco naranja y los cuartos de la derecha cambian de sitio y de tamaño. */
const BA = L(
  R("bg", 0, 0, 5.4, 2, "vector:d"), C("disc", 2.12, 0, 2.1, "#C46F45", [0, 0, 5.4, 2]),
  C("lq", 5.4, 2, 2, "vector:l", [0, 0, 5.4, 2]), C("cq", 5.4, 2, 1, "c", [0, 0, 5.4, 2]),
);
const BRAND_LAYOUTS: Layout[] = [
  { ...BA, ...L(C("disc", 1.5, 2, 2.2, "#C46F45", [0, 0, 5.4, 2]), C("lq", 5.4, 0, 1.7, "vector:l", [0, 0, 5.4, 2]), C("cq", 5.4, 0, 0.85, "c", [0, 0, 5.4, 2])) },
  { ...BA, ...L(C("disc", 0, 0, 2.6, "#C46F45", [0, 0, 5.4, 2]), C("lq", 4.4, 2, 1, "vector:l", [0, 0, 5.4, 2]), C("cq", 4.4, 2, 0.5, "c", [0, 0, 5.4, 2])) },
  { ...BA, ...L(C("disc", 2.9, 2, 1.9, "#C46F45", [0, 0, 5.4, 2]), C("lq", 5.4, 0, 2, "vector:l", [0, 0, 5.4, 2]), C("cq", 5.4, 2, 0.9, "c", [0, 0, 5.4, 2])) },
  BA,
];

const FIRST = 4000;   // tras la entrada
const EVERY = 7000;   // entre cambios
const DUR = 1500;

/** cubic-bezier(.7,0,.2,1): arranque suave y llegada muy amortiguada. */
function ease(x: number) {
  const f = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (f(m, 0.7, 0.2) < x) lo = m; else hi = m; }
  return f((lo + hi) / 2, 0, 1);
}
const lerp = <T extends number[]>(a: T, b: T, t: number) => a.map((v, i) => v + (b[i] - v) * t) as T;
const area = (a: Box, b: Box) =>
  Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
const rel = (v: Shape & { t: "C" }) => [(v.s[0] - v.c[0]) / v.c[2], (v.s[1] - v.c[1]) / v.c[3]];

/** Estado de una figura a `ms` del comienzo de un cambio entre dos composiciones. */
function between(a: Shape, b: Shape, ms: number): Shape {
  if (a.t === "C" && b.t === "C") {
    // Si cambia de casilla o de anclaje, se encoge en su sitio y vuelve a crecer en el nuevo
    const ra = rel(a), rb = rel(b);
    const swap = ra.some((q, i) => Math.abs(q - rb[i]) > 0.01) || area(a.c, b.c) < 0.5 * Math.min(a.c[2] * a.c[3], b.c[2] * b.c[3]);
    if (swap) {
      const u = Math.max(0, Math.min(1, (ms - Math.min(a.s[0], b.s[0]) * 45) / DUR));
      return u < 0.42 ? { ...a, s: [a.s[0], a.s[1], a.s[2] * (1 - ease(u / 0.42))] } : { ...b, s: [b.s[0], b.s[1], b.s[2] * ease((u - 0.42) / 0.58)] };
    }
    const e = ease(Math.max(0, Math.min(1, ms / DUR)));
    return { t: "C", c: lerp(a.c, b.c, e), s: lerp(a.s, b.s, e), p: mix(a.p, b.p, e) };
  }
  const e = ease(Math.max(0, Math.min(1, ms / DUR)));
  return { t: "R", c: lerp(a.c, b.c, e), p: mix(a.p, b.p, e) };
}

/** Banner de la derecha (retícula de 8 × 2 módulos). */
export function LiveBanner({ className }: { className?: string }) {
  return <LiveArt start={A} steps={GRID_LAYOUTS} w={8} h={2} align="left" className={className} />;
}

/** Fondo de la zona de marca, detrás de «gremio.». */
export function LiveBrand({ className }: { className?: string }) {
  return <LiveArt start={BA} steps={BRAND_LAYOUTS} w={5.4} h={2} align="right" className={className} />;
}

/** Medio píxel de solape entre bloques vecinos para que no asome una línea clara entre ellos. */
const SEAM = 0.004;
const grow = (v: Shape): Box => (v.t === "R" ? [v.c[0] - SEAM, v.c[1] - SEAM, v.c[2] + 2 * SEAM, v.c[3] + 2 * SEAM] : v.c);

type LiveProps = { start: Layout; steps: Layout[]; w: number; h: number; align: "left" | "right"; className?: string };

function LiveArt({ start, steps, w: vw, h: vh, align, className }: LiveProps) {
  const tones = PALETTES.vector;
  // Colores ya resueltos, para poder mezclarlos durante el cambio
  const layouts = useMemo(() => [start, ...steps].map((l) =>
    Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { ...v, p: paint(v.p, tones, tones.main) }])) as Layout), [tones]);
  const refs = useRef<Record<string, { clip: SVGRectElement | null; shape: SVGRectElement | SVGCircleElement | null }>>({});
  const id = `lb${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const draw = (l: Layout) => {
      for (const k in l) {
        const v = l[k], el = refs.current[k];
        if (!el?.clip || !el.shape) continue;
        const g = grow(v), [x, y, w, h] = [g[0], g[1], Math.max(0, g[2]), Math.max(0, g[3])];
        el.clip.setAttribute("x", `${x}`); el.clip.setAttribute("y", `${y}`);
        el.clip.setAttribute("width", `${w}`); el.clip.setAttribute("height", `${h}`);
        if (v.t === "R") { el.shape.setAttribute("x", `${x}`); el.shape.setAttribute("y", `${y}`); el.shape.setAttribute("width", `${w}`); el.shape.setAttribute("height", `${h}`); }
        else { el.shape.setAttribute("cx", `${v.s[0]}`); el.shape.setAttribute("cy", `${v.s[1]}`); el.shape.setAttribute("r", `${Math.max(0, v.s[2])}`); }
        el.shape.style.visibility = (v.t === "C" && v.s[2] < 0.01) || w < 0.001 || h < 0.001 ? "hidden" : "";
        el.shape.setAttribute("fill", v.p);
      }
    };
    let step = 0, raf = 0, timer = 0;
    const run = () => {
      const from = layouts[step % (layouts.length - 1)], to = layouts[(step % (layouts.length - 1)) + 1];
      step++;
      const t0 = performance.now(), total = DUR + 8 * 45;
      const tick = (now: number) => {
        const ms = now - t0;
        draw(Object.fromEntries(Object.keys(from).map((k) => [k, between(from[k], to[k], ms)])));
        if (ms < total) raf = requestAnimationFrame(tick);
        else { draw(to); timer = window.setTimeout(run, EVERY); }
      };
      raf = requestAnimationFrame(tick);
    };
    timer = window.setTimeout(run, FIRST);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(timer); draw(layouts[0]); };
  }, [layouts]);

  const base = layouts[0];
  return (
    <svg className={className} viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio={`${align === "left" ? "xMin" : "xMax"}YMid slice`} aria-hidden focusable="false">
      <defs>
        {Object.entries(base).map(([k, v]) => (
          <clipPath key={k} id={`${id}-${k}`}>
            <rect ref={(e) => { (refs.current[k] ??= { clip: null, shape: null }).clip = e; }} x={grow(v)[0]} y={grow(v)[1]} width={grow(v)[2]} height={grow(v)[3]} />
          </clipPath>
        ))}
      </defs>
      {Object.entries(base).map(([k, v]) => {
        const set = (e: SVGRectElement | SVGCircleElement | null) => { (refs.current[k] ??= { clip: null, shape: null }).shape = e; };
        return v.t === "R"
          ? <rect key={k} ref={set} x={grow(v)[0]} y={grow(v)[1]} width={grow(v)[2]} height={grow(v)[3]} fill={v.p} clipPath={`url(#${id}-${k})`} />
          : <circle key={k} ref={set} cx={v.s[0]} cy={v.s[1]} r={v.s[2]} fill={v.p} clipPath={`url(#${id}-${k})`} />;
      })}
    </svg>
  );
}
