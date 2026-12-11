/** Composiciones en reposo de los banners de Lope, Pardo y Gaudí (mismo patrón, tonos propios). */
export type Box = [number, number, number, number];
export type Shape = { t: "R"; c: Box; p: string } | { t: "C"; c: Box; s: [number, number, number]; p: string };
export type Layout = Record<string, Shape>;
export const R = (k: string, x: number, y: number, w: number, h: number, p: string): [string, Shape] => [k, { t: "R", c: [x, y, w, h], p }];
export const C = (k: string, cx: number, cy: number, r: number, p: string, c: Box): [string, Shape] => [k, { t: "C", c, s: [cx, cy, r], p }];
export const L = (...a: [string, Shape][]): Layout => Object.fromEntries(a);

/** Mosaico central de 2 × 2 módulos (igual en las tres apps, cambian los tonos). */
const mosaic = (bg: string, p1: string, p2: string, p3: string, p4: string) => [
  R("mBg", 4, 0, 2, 2, bg), C("c1", 5, 0, 1, p1, [4, 0, 1, 1]), C("c2", 5, 0, 1, p2, [5, 0, 1, 1]),
  C("c3", 5, 2, 1, p3, [4, 1, 1, 1]), C("c4", 6, 1, 1, p4, [5, 1, 1, 1]),
] as [string, Shape][];
// El mosaico se estrecha a la columna derecha (5–6) o a la izquierda (4–5)
const mosaicRight = (bg: string, p1: string, p2: string, p3: string, p4: string) => [
  R("mBg", 5, 0, 1, 2, bg), C("c1", 5, 0, 0, p1, [4, 0, 1, 1]), C("c2", 5, 0, 1, p2, [5, 0, 1, 1]),
  C("c3", 5, 2, 0, p3, [4, 1, 1, 1]), C("c4", 6, 1, 1, p4, [5, 1, 1, 1]),
] as [string, Shape][];
const mosaicLeft = (bg: string, p1: string, p2: string, p3: string, p4: string) => [
  R("mBg", 4, 0, 1, 2, bg), C("c1", 5, 0, 1, p1, [4, 0, 1, 1]), C("c2", 5, 0, 0, p2, [5, 0, 1, 1]),
  C("c3", 5, 2, 1, p3, [4, 1, 1, 1]), C("c4", 6, 1, 0, p4, [5, 1, 1, 1]),
] as [string, Shape][];

/**
 * Patrón común a las tres apps, para que se sientan de la misma familia:
 * 1) el segundo bloque se ensancha y el mosaico se estrecha;
 * 2) el primer bloque se vuelve un disco y el último crece hacia la izquierda;
 * 3) el primer bloque se estrecha y el segundo crece hacia la izquierda;
 * 4) vuelta a la composición original.
 */
export const APP_LAYOUTS: Record<"guion" | "folio" | "vector" | "hojas" | "diapositivas" | "foto", Layout[]> = (() => {
  // Lope
  const gA = L(
    R("aBg", 0, 0, 2, 2, "d"), C("aQ", 2, 2, 2, "md", [0, 0, 2, 2]), C("aq", 2, 2, 0, "m", [0, 0, 2, 2]),
    R("bBg", 2, 0, 2, 2, "l"), C("bQ", 2, 0, 2, "m", [2, 0, 2, 2]), C("bq", 2, 0, 0, "d", [2, 0, 2, 2]),
    C("half", 4, 2, 1, "d", [3, 1, 2, 1]),
    ...mosaic("d", "l", "md", "m", "l"),
    R("dBg", 6, 0, 2, 2, "md"), C("dQ", 8, 2, 2, "m", [6, 0, 2, 2]), C("dq", 7, 2, 1, "d", [6, 1, 2, 1]),
  );
  const g1 = { ...gA, ...L(
    R("bBg", 2, 0, 3, 2, "l"), C("bQ", 2, 0, 2.6, "m", [2, 0, 3, 2]), C("bq", 2, 0, 1.2, "d", [2, 0, 3, 2]),
    C("half", 4, 2, 0, "d", [3, 1, 2, 1]), ...mosaicRight("d", "l", "md", "m", "l"),
  ) };
  const g2 = { ...gA, ...L(
    C("aQ", 1, 1, 1, "md", [0, 0, 2, 2]), C("aq", 1, 1, 0.42, "l", [0, 0, 2, 2]),
    ...mosaicLeft("d", "l", "md", "m", "l"),
    R("dBg", 5, 0, 3, 2, "md"), C("dQ", 8, 2, 2.6, "m", [5, 0, 3, 2]), C("dq", 8, 2, 1.3, "d", [5, 0, 3, 2]),
  ) };
  const g3 = { ...gA, ...L(
    R("aBg", 0, 0, 1, 2, "d"), C("aQ", 1, 1, 1, "md", [0, 0, 1, 2]), C("aq", 1, 1, 0.5, "l", [0, 0, 1, 2]),
    R("bBg", 1, 0, 3, 2, "l"), C("bQ", 1, 0, 2.6, "m", [1, 0, 3, 2]), C("bq", 1, 0, 1.2, "d", [1, 0, 3, 2]),
  ) };
  // Pardo
  const fA = L(
    R("aBg", 0, 0, 2, 2, "l"), C("aQ", 2, 0, 2, "d", [0, 0, 2, 2]), C("aq", 2, 0, 1, "md", [0, 0, 2, 2]),
    R("bBg", 2, 0, 2, 2, "md"), C("bQ", 4, 2, 2, "l", [2, 0, 2, 2]), C("bq", 4, 2, 1, "m", [2, 0, 2, 2]),
    ...mosaic("d", "l", "md", "m", "l"),
    R("dBg", 6, 0, 2, 2, "l"), C("dQ", 6, 0, 2, "m", [6, 0, 2, 2]), C("dq", 8, 0, 1, "d", [6, 0, 2, 2]),
  );
  const f1 = { ...fA, ...L(
    R("bBg", 2, 0, 3, 2, "md"), C("bQ", 5, 2, 2.6, "l", [2, 0, 3, 2]), C("bq", 5, 2, 1.3, "m", [2, 0, 3, 2]),
    ...mosaicRight("d", "l", "md", "m", "l"),
  ) };
  const f2 = { ...fA, ...L(
    C("aQ", 1, 1, 1, "d", [0, 0, 2, 2]), C("aq", 1, 1, 0.42, "md", [0, 0, 2, 2]),
    ...mosaicLeft("d", "l", "md", "m", "l"),
    R("dBg", 5, 0, 3, 2, "l"), C("dQ", 5, 0, 2.6, "m", [5, 0, 3, 2]), C("dq", 8, 0, 1.2, "d", [5, 0, 3, 2]),
  ) };
  const f3 = { ...fA, ...L(
    R("aBg", 0, 0, 1, 2, "l"), C("aQ", 1, 1, 1, "d", [0, 0, 1, 2]), C("aq", 1, 1, 0.5, "md", [0, 0, 1, 2]),
    R("bBg", 1, 0, 3, 2, "md"), C("bQ", 4, 2, 2.6, "l", [1, 0, 3, 2]), C("bq", 4, 2, 1.3, "m", [1, 0, 3, 2]),
  ) };
  // Gaudí
  const vA = L(
    R("aBg", 0, 0, 2, 2, "d"), C("aQ", 2, 2, 2, "l", [0, 0, 2, 2]), C("aq", 2, 2, 1, "m", [0, 0, 2, 2]),
    R("bBg", 2, 0, 2, 2, "l"), C("bQ", 2, 0, 2, "m", [2, 0, 2, 2]), C("bq", 2, 0, 1, "d", [2, 0, 2, 2]),
    ...mosaic("md", "d", "l", "l", "m"),
    R("dBg", 6, 0, 2, 2, "d"), C("dQ", 8, 2, 2, "md", [6, 0, 2, 2]), C("dq", 8, 2, 1, "l", [6, 0, 2, 2]),
  );
  const v1 = { ...vA, ...L(
    R("bBg", 2, 0, 3, 2, "l"), C("bQ", 2, 0, 2.6, "m", [2, 0, 3, 2]), C("bq", 2, 0, 1.3, "d", [2, 0, 3, 2]),
    ...mosaicRight("md", "d", "l", "l", "m"),
  ) };
  const v2 = { ...vA, ...L(
    C("aQ", 1, 1, 1, "l", [0, 0, 2, 2]), C("aq", 1, 1, 0.42, "m", [0, 0, 2, 2]),
    ...mosaicLeft("md", "d", "l", "l", "m"),
    R("dBg", 5, 0, 3, 2, "d"), C("dQ", 8, 2, 2.6, "md", [5, 0, 3, 2]), C("dq", 8, 2, 1.3, "l", [5, 0, 3, 2]),
  ) };
  const v3 = { ...vA, ...L(
    R("aBg", 0, 0, 1, 2, "d"), C("aQ", 1, 1, 1, "l", [0, 0, 1, 2]), C("aq", 1, 1, 0.5, "m", [0, 0, 1, 2]),
    R("bBg", 1, 0, 3, 2, "l"), C("bQ", 1, 0, 2.6, "m", [1, 0, 3, 2]), C("bq", 1, 0, 1.3, "d", [1, 0, 3, 2]),
  ) };
  // Cajal
  const hA = L(
    R("aBg", 0, 0, 2, 2, "md"), C("aQ", 0, 0, 2, "d", [0, 0, 2, 2]), C("aq", 0, 0, 1, "l", [0, 0, 2, 2]),
    R("bBg", 2, 0, 2, 2, "l"), C("bQ", 4, 2, 2, "m", [2, 0, 2, 2]), C("bq", 4, 2, 1, "d", [2, 0, 2, 2]),
    ...mosaic("m", "d", "l", "l", "d"),
    R("dBg", 6, 0, 2, 2, "d"), C("dQ", 6, 2, 2, "md", [6, 0, 2, 2]), C("dq", 6, 2, 1, "l", [6, 0, 2, 2]),
  );
  const h1 = { ...hA, ...L(
    R("bBg", 2, 0, 3, 2, "l"), C("bQ", 5, 2, 2.6, "m", [2, 0, 3, 2]), C("bq", 5, 2, 1.3, "d", [2, 0, 3, 2]),
    ...mosaicRight("m", "d", "l", "l", "d"),
  ) };
  const h2 = { ...hA, ...L(
    C("aQ", 1, 1, 1, "d", [0, 0, 2, 2]), C("aq", 1, 1, 0.42, "l", [0, 0, 2, 2]),
    ...mosaicLeft("m", "d", "l", "l", "d"),
    R("dBg", 5, 0, 3, 2, "d"), C("dQ", 5, 2, 2.6, "md", [5, 0, 3, 2]), C("dq", 5, 2, 1.3, "l", [5, 0, 3, 2]),
  ) };
  const h3 = { ...hA, ...L(
    R("aBg", 0, 0, 1, 2, "md"), C("aQ", 1, 1, 1, "d", [0, 0, 1, 2]), C("aq", 1, 1, 0.5, "l", [0, 0, 1, 2]),
    R("bBg", 1, 0, 3, 2, "l"), C("bQ", 4, 2, 2.6, "m", [1, 0, 3, 2]), C("bq", 4, 2, 1.3, "d", [1, 0, 3, 2]),
  ) };
  // Clara
  const pA = L(
    R("aBg", 0, 0, 2, 2, "l"), C("aQ", 2, 0, 2, "d", [0, 0, 2, 2]), C("aq", 2, 0, 1, "m", [0, 0, 2, 2]),
    R("bBg", 2, 0, 2, 2, "d"), C("bQ", 2, 2, 2, "md", [2, 0, 2, 2]), C("bq", 2, 2, 1, "l", [2, 0, 2, 2]),
    ...mosaic("md", "d", "l", "l", "d"),
    R("dBg", 6, 0, 2, 2, "m"), C("dQ", 8, 0, 2, "l", [6, 0, 2, 2]), C("dq", 8, 0, 1, "d", [6, 0, 2, 2]),
  );
  const p1 = { ...pA, ...L(
    R("bBg", 2, 0, 3, 2, "d"), C("bQ", 2, 2, 2.6, "md", [2, 0, 3, 2]), C("bq", 2, 2, 1.3, "l", [2, 0, 3, 2]),
    ...mosaicRight("md", "d", "l", "l", "d"),
  ) };
  const p2 = { ...pA, ...L(
    C("aQ", 1, 1, 1, "d", [0, 0, 2, 2]), C("aq", 1, 1, 0.42, "m", [0, 0, 2, 2]),
    ...mosaicLeft("md", "d", "l", "l", "d"),
    R("dBg", 5, 0, 3, 2, "m"), C("dQ", 8, 0, 2.6, "l", [5, 0, 3, 2]), C("dq", 8, 0, 1.3, "d", [5, 0, 3, 2]),
  ) };
  const p3 = { ...pA, ...L(
    R("aBg", 0, 0, 1, 2, "l"), C("aQ", 1, 1, 1, "d", [0, 0, 1, 2]), C("aq", 1, 1, 0.5, "m", [0, 0, 1, 2]),
    R("bBg", 1, 0, 3, 2, "d"), C("bQ", 1, 2, 2.6, "md", [1, 0, 3, 2]), C("bq", 1, 2, 1.3, "l", [1, 0, 3, 2]),
  ) };
  // Goya
  const uA = L(
    R("aBg", 0, 0, 2, 2, "md"), C("aQ", 0, 2, 2, "d", [0, 0, 2, 2]), C("aq", 0, 2, 1, "l", [0, 0, 2, 2]),
    R("bBg", 2, 0, 2, 2, "l"), C("bQ", 4, 0, 2, "m", [2, 0, 2, 2]), C("bq", 4, 0, 1, "d", [2, 0, 2, 2]),
    ...mosaic("d", "l", "md", "m", "l"),
    R("dBg", 6, 0, 2, 2, "m"), C("dQ", 6, 2, 2, "l", [6, 0, 2, 2]), C("dq", 6, 2, 1, "d", [6, 0, 2, 2]),
  );
  const u1 = { ...uA, ...L(
    R("bBg", 2, 0, 3, 2, "l"), C("bQ", 5, 0, 2.6, "m", [2, 0, 3, 2]), C("bq", 5, 0, 1.3, "d", [2, 0, 3, 2]),
    ...mosaicRight("d", "l", "md", "m", "l"),
  ) };
  const u2 = { ...uA, ...L(
    C("aQ", 1, 1, 1, "d", [0, 0, 2, 2]), C("aq", 1, 1, 0.42, "l", [0, 0, 2, 2]),
    ...mosaicLeft("d", "l", "md", "m", "l"),
    R("dBg", 5, 0, 3, 2, "m"), C("dQ", 5, 2, 2.6, "l", [5, 0, 3, 2]), C("dq", 5, 2, 1.3, "d", [5, 0, 3, 2]),
  ) };
  const u3 = { ...uA, ...L(
    R("aBg", 0, 0, 1, 2, "md"), C("aQ", 1, 1, 1, "d", [0, 0, 1, 2]), C("aq", 1, 1, 0.5, "l", [0, 0, 1, 2]),
    R("bBg", 1, 0, 3, 2, "l"), C("bQ", 4, 0, 2.6, "m", [1, 0, 3, 2]), C("bq", 4, 0, 1.3, "d", [1, 0, 3, 2]),
  ) };
  return { foto: [uA, u1, u2, u3, uA], guion: [gA, g1, g2, g3, gA], folio: [fA, f1, f2, f3, fA], vector: [vA, v1, v2, v3, vA], hojas: [hA, h1, h2, h3, hA], diapositivas: [pA, p1, p2, p3, pA] };
})();
