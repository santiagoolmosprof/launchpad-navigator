import { tt } from "@/suite/i18n";
/**
 * Clara — modelo de una presentación.
 *
 * Las diapositivas miden 1920 × 1080 (16:9) en unidades de diseño salvo que la presentación tenga
 * otro tamaño (`Deck.size`); el lienzo las escala.
 * Los colores y las fuentes pueden ser fijos («#C27A6E», «Inter») o referencias al tema
 * («@a1», «@ink», «@head»…), así que cambiar de tema recolorea toda la presentación.
 */
export const SW = 1920;
export const SH = 1080;

export type ShapeKind = "rect" | "round" | "ellipse" | "triangle" | "quarter" | "half" | "diamond" | "arrow" | "star" | "pill";
export type AnimKind = "fade" | "rise" | "fly" | "zoom" | "wipe" | "pop" | "spin";
export type OutKind = "fade" | "sink" | "fly" | "shrink" | "wipe" | "spin";
export type EmphKind = "pulse" | "spin" | "grow" | "shake" | "flash" | "teeter";
export type TransKind = "none" | "fade" | "push" | "wipe" | "zoom" | "cover" | "morph";
export type Dir = "left" | "right" | "up" | "down";
/** Cuándo empieza un efecto: con un clic, a la vez que el anterior o al terminar el anterior. */
export type FxStart = "click" | "with" | "after";
/** Entrada animada de un elemento. */
export interface EnterFx { kind: AnimKind; order: number; dir?: Dir; start?: FxStart; dur?: number; delay?: number; byPara?: boolean }
/** Efecto adicional: salida, énfasis o trayectoria (desplazamiento en unidades de diseño). */
export interface Fx { id: string; cls: "out" | "emph" | "path"; kind: string; order: number; dir?: Dir; start?: FxStart; dur?: number; delay?: number; dx?: number; dy?: number }
/** Relleno degradado (sustituye al color de relleno cuando existe). */
export interface Grad { type: "linear" | "radial"; angle: number; from: string; to: string }
/** Borde de imágenes, textos y tablas. */
export interface Border { color: string; w: number; dash?: "solid" | "dash" | "dot"; radius?: number }
export type ChartKind = "bar" | "line" | "pie";

export interface TextStyle {
  font?: string;
  size?: number;
  color?: string;
  align?: "left" | "center" | "right";
  valign?: "top" | "middle" | "bottom";
  bold?: boolean;
  italic?: boolean;
  lineH?: number;
  spacing?: number;
  upper?: boolean;
}

interface Base {
  id: string;
  x: number; y: number; w: number; h: number;
  rot?: number;
  opacity?: number;
  locked?: boolean;
  /** Entrada animada durante la presentación (en orden de clic). */
  anim?: EnterFx;
  /** Salidas, énfasis y trayectorias. */
  fx?: Fx[];
  /** Nombre del elemento: Morph empareja por nombre entre diapositivas seguidas. */
  name?: string;
  /** Linaje para Morph: id del elemento del que es copia. */
  mk?: string;
  /** Marcador de posición: en el patrón, su tipo (title, subtitle, body, free); en la diapositiva, el marcador al que sigue. */
  ph?: string;
  /** El marcador se ha movido o retocado en la diapositiva: ya no sigue al patrón. */
  phLocal?: boolean;
  /** Texto alternativo (accesibilidad) para formas, gráficos y tablas; las imágenes usan `alt`. */
  desc?: string;
  /** Elemento decorativo: los lectores de pantalla lo omiten. */
  decorative?: boolean;
  /** Papel del elemento en el diseño (título, cuerpo…): lo usan los diseños y el esquema. */
  role?: "title" | "subtitle" | "body" | "deco" | "number";
  /** Elementos con el mismo grupo se seleccionan y mueven juntos. */
  group?: string;
  shadow?: boolean;
  /** Enlace del elemento al presentar: una URL o «#slide:<id>». */
  link?: string;
}

export interface TextEl extends Base { kind: "text"; html: string; style: TextStyle; fill?: string; pad?: number; grad?: Grad; border?: Border; prompt?: string }
/** Punto de una forma libre en fracciones del cuadro (0–1). */
export type FreePt = { x: number; y: number };
export interface ShapeEl extends Base {
  kind: "shape"; shape: ShapeKind; fill: string; stroke?: string; strokeW?: number; flip?: 0 | 1 | 2 | 3; html?: string; style?: TextStyle;
  grad?: Grad; dash?: "solid" | "dash" | "dot";
  /** Forma libre: puntos, si se cierra y si se suaviza en curvas. */
  pts?: FreePt[]; closed?: boolean; smooth?: boolean;
  /** Icono: nodos SVG (viewBox 24) con el trazo en el color de relleno. */
  icon?: string;
}
/** Recorte de imagen: fracción que se quita de cada lado (0–0,9). */
export type Crop = { l: number; t: number; r: number; b: number };
export interface ImageEl extends Base { kind: "image"; src: string; fit?: "cover" | "contain"; radius?: number; alt?: string; crop?: Crop; gray?: boolean; bright?: number; contrast?: number; border?: Border }
export interface LineEl extends Base { kind: "line"; stroke: string; strokeW: number; flip?: boolean; arrow?: boolean; dash?: boolean }
export type TableStyle = "lines" | "banded" | "grid" | "minimal" | "accent";
/** Celda combinada: la celda (r, c) ocupa `rs` filas y `cs` columnas. */
export type Merge = { r: number; c: number; rs: number; cs: number };
export interface TableEl extends Base { kind: "table"; rows: string[][]; header?: boolean; accent?: string; size?: number; tstyle?: TableStyle; firstCol?: boolean; merges?: Merge[]; border?: Border }
/** Vídeo o audio. `src` es un data URL o una dirección web; `poster`, el fotograma que se ve en reposo. */
export interface MediaEl extends Base { kind: "media"; media: "video" | "audio"; src: string; mime?: string; poster?: string; name?: string; autoplay?: boolean; loop?: boolean; muted?: boolean }
/** Origen vivo de un gráfico: un gráfico de un libro de Cajal. */
export interface ChartSource { doc: string; sheet: number; chart: string; title?: string; updatedAt?: string; pinned?: boolean }
export interface ChartEl extends Base { kind: "chart"; chart: ChartKind; labels: string[]; series: { name: string; values: number[] }[]; title?: string; legend?: boolean; source?: ChartSource }
/** Incrustación viva de Gaudí (mesa de trabajo) o Lope (guion o escena): se guarda una instantánea. */
export interface EmbedEl extends Base { kind: "embed"; app: "vector" | "guion"; doc: string; part: string; title: string; html: string; updatedAt?: string; pinned?: boolean }

export type El = TextEl | ShapeEl | ImageEl | LineEl | TableEl | ChartEl | MediaEl | EmbedEl;
export type ElKind = El["kind"];

export interface Slide {
  id: string;
  layout: LayoutId;
  bg?: string;
  els: El[];
  notes: string;
  trans?: { kind: TransKind; dur?: number };
  hidden?: boolean;
  /** Avance automático en segundos al presentar. */
  auto?: number;
  /** No mostrar los elementos del patrón en esta diapositiva. */
  noMaster?: boolean;
  /** Patrón que usa la diapositiva (id de `Deck.masters`); sin él, el principal. */
  master?: string;
  /** Narración grabada (data URL de audio) que suena al presentar y en el vídeo. */
  narration?: { src: string; mime?: string; dur: number };
  /** Orden de lectura para lectores de pantalla (ids); sin él, el orden de las capas. */
  readOrder?: string[];
}

/** Sección de la lista de diapositivas: empieza en `start` y llega hasta la siguiente. */
export interface Section { id: string; name: string; start: string; collapsed?: boolean }
/** Comentario de una diapositiva (y, si se quiere, de un elemento). */
export interface SlideComment { id: string; slide: string; el?: string; author: string; date: string; text: string; done?: boolean; replies?: { id: string; author: string; date: string; text: string }[] }
/** Versión guardada de la presentación. */
export interface DeckVersion { id: string; name: string; date: string; auto?: boolean; data: string }

/** Patrón de diapositivas: elementos y fondo que aparecen detrás de todas las diapositivas. */
export interface Master { els: El[]; bg?: string }
/** Patrón adicional con nombre (para portadas, secciones, cierres…). */
export interface NamedMaster extends Master { id: string; name: string }
export const MAIN_MASTER = "main";

/** Fuente propia incrustada en la presentación. */
export interface DeckFont {
  name: string; src: string; weight?: number; style?: "normal" | "italic";
  /** Grosor máximo de una fuente variable (de `weight` a `weightMax`). */
  weightMax?: number;
  /** Caracteres que cubre el archivo (los juegos de Google Fonts van por separado). */
  range?: string;
}

export type SizeId = "16:9" | "4:3" | "16:10" | "a4" | "1:1" | "4:5" | "9:16" | "custom";
export const SIZES: { id: SizeId; name: string; w: number; h: number }[] = [
  { id: "16:9", name: tt("Panorámica 16:9"), w: 1920, h: 1080 },
  { id: "16:10", name: tt("Panorámica 16:10"), w: 1728, h: 1080 },
  { id: "4:3", name: tt("Estándar 4:3"), w: 1440, h: 1080 },
  { id: "a4", name: tt("A4 horizontal"), w: 1527, h: 1080 },
  { id: "1:1", name: tt("Cuadrada 1:1"), w: 1080, h: 1080 },
  { id: "4:5", name: tt("Vertical 4:5"), w: 1080, h: 1350 },
  { id: "9:16", name: tt("Vertical 9:16"), w: 1080, h: 1920 },
];
/** Unidades de diseño por pulgada: 1920 unidades = 13,333 pulgadas, como PowerPoint. */
export const UNITS_PER_IN = 144;
/** Límites de un tamaño propio: de 1 a 56 pulgadas por lado, los mismos que PowerPoint. */
export const MIN_SIDE = 144, MAX_SIDE = 8064;
export const clampSide = (n: number) => Math.round(Math.min(MAX_SIDE, Math.max(MIN_SIDE, n || 0)));
/** Medidas, patrón y fuentes con las que se dibuja una diapositiva. */
export interface Frame { w: number; h: number; master?: Master; masters?: NamedMaster[] }
export const DEFAULT_FRAME: Frame = { w: SW, h: SH };
type Sized = { size?: SizeId; dims?: { w: number; h: number } };
/** Medidas de diseño de un tamaño (el propio sale de `dims`). */
export function sizeDims(d: Sized | null | undefined): { w: number; h: number } {
  if (d?.size === "custom" && d.dims) return { w: clampSide(d.dims.w), h: clampSide(d.dims.h) };
  const z = SIZES.find((x) => x.id === d?.size) ?? SIZES[0];
  return { w: z.w, h: z.h };
}
export function frameOf(d: (Sized & { master?: Master; masters?: NamedMaster[] }) | null | undefined): Frame {
  const { w, h } = sizeDims(d);
  return { w, h, ...(d?.master && (d.master.els.length || d.master.bg) ? { master: d.master } : {}), ...(d?.masters?.length ? { masters: d.masters } : {}) };
}
/** Patrón que corresponde a una diapositiva. */
export const masterOf = (s: Slide, f: Frame): Master | undefined => (s.noMaster ? undefined : (s.master && f.masters?.find((m) => m.id === s.master)) || f.master);
/** Elementos del patrón que van detrás de una diapositiva. */
export const underOf = (s: Slide, f: Frame): El[] => (masterOf(s, f)?.els ?? []).filter((e) => !e.ph);

/** Tipos de marcador de posición de un patrón. */
export const PH_KINDS = ["title", "subtitle", "body", "free"] as const;
const PH_ROLE: Record<string, TextEl["role"]> = { title: "title", subtitle: "subtitle", body: "body" };

/**
 * Lleva a las diapositivas la posición y el estilo de los marcadores de su patrón. Un marcador
 * de una diapositiva sigue al del patrón salvo que se haya movido a mano (`phLocal`).
 */
export function syncPlaceholders<D extends Deck>(d: D): D {
  const f = frameOf(d);
  let changed = false;
  const slides = d.slides.map((s) => {
    const m = masterOf(s, f);
    const phs = (m?.els ?? []).filter((e) => e.ph);
    if (!phs.length || !s.els.some((e) => e.ph)) return s;
    let touched = false;
    const els = s.els.map((e) => {
      if (!e.ph || e.phLocal) return e;
      const src = phs.find((p) => p.ph === e.ph);
      if (!src) return e;
      const geo = { x: src.x, y: src.y, w: src.w, h: src.h, rot: src.rot };
      const style = src.kind === "text" && e.kind === "text" ? { style: { ...src.style }, fill: src.fill, grad: src.grad, border: src.border, pad: src.pad } : {};
      const next = { ...e, ...geo, ...style } as El;
      if (JSON.stringify(next) !== JSON.stringify(e)) { touched = true; return next; }
      return e;
    });
    if (!touched) return s;
    changed = true;
    return { ...s, els };
  });
  return changed ? { ...d, slides } : d;
}

/** Diapositiva nueva con los marcadores de un patrón, vacíos y con su indicación. */
export function slideFromMaster(masterId: string, m: Master): Slide {
  const els = m.els.filter((e) => e.ph).map((e): El => {
    if (e.kind === "text") return { ...e, id: elId(), html: /<(ul|ol)/.test(e.html) ? "<ul><li></li></ul>" : "<p></p>", prompt: plain(e.html) || undefined, role: PH_ROLE[e.ph!] ?? e.role, mk: undefined, phLocal: undefined };
    return { ...e, id: elId(), mk: undefined, phLocal: undefined };
  });
  return { id: slideId(), layout: "blank", els, notes: "", master: masterId === MAIN_MASTER ? undefined : masterId };
}
/** Fondo de una diapositiva teniendo en cuenta el patrón. */
export const bgOf = (s: Slide, f: Frame): string => s.bg ?? masterOf(s, f)?.bg ?? "@bg";
/** Lee un patrón por id («main» es el principal). */
export function getMaster(d: Pick<Deck, "master" | "masters">, id: string): Master {
  return id === MAIN_MASTER ? d.master ?? { els: [] } : d.masters?.find((m) => m.id === id) ?? { els: [] };
}
/** Cambia un patrón por id. */
export function putMaster<D extends Pick<Deck, "master" | "masters">>(d: D, id: string, m: Master): D {
  if (id === MAIN_MASTER) return { ...d, master: m };
  return { ...d, masters: (d.masters ?? []).map((x) => (x.id === id ? { ...x, els: m.els, bg: m.bg } : x)) };
}

/**
 * Lleva elementos de un tamaño de diapositiva a otro. Las posiciones se estiran con la diapositiva;
 * las formas redondas y los textos conservan sus proporciones (se escalan con el lado menor).
 */
export type FitMode = "fit" | "max";
export function resizeEls(els: El[], from: [number, number], to: [number, number], mode: FitMode = "fit"): El[] {
  const sx = to[0] / from[0], sy = to[1] / from[1];
  if (sx === 1 && sy === 1) return els;
  // «Ajustar»: todo cabe (lado menor). «Maximizar»: llena la diapositiva (lado mayor) y puede salirse.
  const k = mode === "max" ? Math.max(sx, sy) : Math.min(sx, sy);
  // El texto se recoloca en líneas: su tamaño sigue a la superficie, no solo al lado menor,
  // para que no quede diminuto al pasar de horizontal a vertical.
  const kt = mode === "max" ? k : Math.min(Math.max(Math.sqrt(sx * sy), k), k * 1.6, Math.max(sx, sy));
  const keep = (e: El) => e.kind === "image" || e.kind === "media" || e.kind === "chart" || (e.kind === "shape" && e.shape !== "rect" && e.shape !== "round" && e.shape !== "pill");
  return els.map((e) => {
    const cx = (e.x + e.w / 2) * sx, cy = (e.y + e.h / 2) * sy;
    const w = keep(e) ? e.w * k : e.w * sx, h = keep(e) ? e.h * k : e.h * sy;
    const out = { ...e, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h) } as El;
    if (out.kind === "text") out.style = { ...out.style, size: Math.round((out.style.size ?? 40) * kt) };
    if (out.kind === "shape" && out.style?.size) out.style = { ...out.style, size: Math.round(out.style.size * k) };
    if (out.kind === "table") out.size = Math.round((out.size ?? 28) * k);
    if (out.kind === "line") out.strokeW = Math.max(1, Math.round(out.strokeW * k));
    return out;
  });
}

export interface Footer { number?: boolean; date?: boolean; text?: string; skipTitle?: boolean }

export interface Deck {
  id: string;
  title: string;
  theme: ThemeId | "custom";
  /** Tema propio (el de un PowerPoint importado) cuando `theme` es «custom». */
  custom?: Theme;
  footer?: Footer;
  /** Repetir la presentación al terminar (útil con avance automático). */
  loop?: boolean;
  slides: Slide[];
  size?: SizeId;
  /** Medidas de diseño cuando `size` es «custom» (144 unidades por pulgada). */
  dims?: { w: number; h: number };
  master?: Master;
  /** Patrones adicionales; cada diapositiva elige el suyo. */
  masters?: NamedMaster[];
  fonts?: DeckFont[];
  sections?: Section[];
  comments?: SlideComment[];
  versions?: DeckVersion[];
  createdAt: string;
  updatedAt: string;
  collab?: { room: string; server?: string; host: boolean };
}

/* ───────────── Temas ───────────── */

export type ThemeId = "gremio" | "clara" | "bauhaus" | "noche" | "papel" | "minimo";
export interface Theme {
  id: string;
  name: string;
  bg: string;
  /** Fondo alternativo (portadas, secciones). */
  alt: string;
  ink: string;
  muted: string;
  /** Texto sobre el fondo alternativo. */
  altInk: string;
  a: [string, string, string, string];
  head: string;
  body: string;
  headWeight: number;
}

export const FONTS: { id: string; label: string; css: string }[] = [
  { id: "Jost", label: "Jost", css: "'Jost', 'Futura', system-ui, sans-serif" },
  { id: "Inter", label: "Inter", css: "'Inter', system-ui, sans-serif" },
  { id: "Fraunces", label: "Fraunces", css: "'Fraunces', 'Georgia', serif" },
  { id: "Source Serif 4", label: "Source Serif", css: "'Source Serif 4', Georgia, serif" },
  { id: "Inter Tight", label: "Inter Tight", css: "'Inter Tight', 'Inter', system-ui, sans-serif" },
  { id: "IBM Plex Mono", label: "Plex Mono", css: "'IBM Plex Mono', monospace" },
  { id: "Courier Prime", label: "Courier", css: "'Courier Prime', 'Courier New', monospace" },
];

export const THEMES: Record<ThemeId, Theme> = {
  gremio: { id: "gremio", name: "Gremio", bg: "#F5F2EB", alt: "#352F2B", ink: "#352F2B", muted: "#7A7168", altInk: "#F5F2EB", a: ["#C27A6E", "#456B9C", "#6E8A52", "#C96C3C"], head: "Jost", body: "Inter", headWeight: 600 },
  clara: { id: "clara", name: "Clara", bg: "#FBF6F3", alt: "#A05A50", ink: "#3D2C29", muted: "#8A6E68", altInk: "#FBF6F3", a: ["#C27A6E", "#A05A50", "#DFB1A7", "#D0968B"], head: "Jost", body: "Inter", headWeight: 600 },
  bauhaus: { id: "bauhaus", name: "Bauhaus", bg: "#F1EADB", alt: "#1E1E1C", ink: "#1E1E1C", muted: "#6B655B", altInk: "#F1EADB", a: ["#C6413A", "#2F5DA8", "#E2A300", "#1E1E1C"], head: "Jost", body: "Jost", headWeight: 700 },
  noche: { id: "noche", name: tt("Noche"), bg: "#1D1C1A", alt: "#2A2826", ink: "#F2EEE6", muted: "#A39D93", altInk: "#F2EEE6", a: ["#E0907F", "#7FA6D6", "#A7C27D", "#E6A15C"], head: "Jost", body: "Inter", headWeight: 600 },
  papel: { id: "papel", name: tt("Papel"), bg: "#FBF8F1", alt: "#EDE6D6", ink: "#2B2723", muted: "#80786C", altInk: "#2B2723", a: ["#9C4A3A", "#3E5C76", "#7C8B5A", "#B0873E"], head: "Fraunces", body: "Source Serif 4", headWeight: 500 },
  minimo: { id: "minimo", name: tt("Mínimo"), bg: "#FFFFFF", alt: "#111111", ink: "#111111", muted: "#6E6E6E", altInk: "#FFFFFF", a: ["#C27A6E", "#111111", "#9A9A9A", "#E8E4DE"], head: "Inter Tight", body: "Inter", headWeight: 700 },
};

/** Tema que usa una presentación. */
export const themeOf = (d: { theme: string; custom?: Theme }): Theme => (d.theme === "custom" && d.custom ? d.custom : THEMES[d.theme as ThemeId] ?? THEMES.gremio);

/** Resuelve un color del tema («@a1», «@ink», «@bg»…) o lo deja tal cual. */
export function color(c: string | undefined, t: Theme, fallback = t.ink): string {
  if (!c) return fallback;
  if (c[0] !== "@") return c;
  switch (c) {
    case "@bg": return t.bg;
    case "@alt": return t.alt;
    case "@ink": return t.ink;
    case "@muted": return t.muted;
    case "@altInk": return t.altInk;
    case "@a1": return t.a[0];
    case "@a2": return t.a[1];
    case "@a3": return t.a[2];
    case "@a4": return t.a[3];
    case "@none": return "transparent";
    default: return fallback;
  }
}
export const fontName = (f: string | undefined, t: Theme) => (f === "@head" || !f ? (f === "@head" ? t.head : t.body) : f === "@body" ? t.body : f);
/** Nombres de las fuentes propias registradas en el documento (las añade `registerFonts`). */
export const customFonts = new Set<string>();
export const fontCss = (f: string | undefined, t: Theme) => { const n = fontName(f, t); return FONTS.find((x) => x.id === n)?.css ?? `'${n}', system-ui, sans-serif`; };
export const THEME_COLORS = ["@ink", "@muted", "@bg", "@alt", "@a1", "@a2", "@a3", "@a4"] as const;

/* ───────────── Diseños ───────────── */

export type LayoutId = "title" | "content" | "section" | "two" | "image" | "quote" | "number" | "titleOnly" | "blank";
export const LAYOUTS: { id: LayoutId; name: string }[] = [
  { id: "title", name: tt("Portada") },
  { id: "content", name: tt("Título y contenido") },
  { id: "section", name: tt("Sección") },
  { id: "two", name: tt("Dos columnas") },
  { id: "image", name: tt("Imagen y texto") },
  { id: "quote", name: tt("Cita") },
  { id: "number", name: tt("Cifra destacada") },
  { id: "titleOnly", name: tt("Solo título") },
  { id: "blank", name: tt("En blanco") },
];

let seq = 0;
export const elId = () => `e${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const slideId = () => `s${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

const H = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
export const para = (...lines: string[]) => lines.map((l) => `<p>${H(l)}</p>`).join("");
export const bullets = (...lines: string[]) => `<ul>${lines.map((l) => `<li>${H(l)}</li>`).join("")}</ul>`;

export const text = (x: number, y: number, w: number, h: number, html: string, style: TextStyle, extra: Partial<TextEl> = {}): TextEl =>
  ({ id: elId(), kind: "text", x, y, w, h, html, style, ...extra });
export const shape = (shape: ShapeKind, x: number, y: number, w: number, h: number, fill: string, extra: Partial<ShapeEl> = {}): ShapeEl =>
  ({ id: elId(), kind: "shape", shape, x, y, w, h, fill, role: "deco", ...extra });

const titleSt = (size: number, extra: TextStyle = {}): TextStyle => ({ font: "@head", size, color: "@ink", bold: true, lineH: 1.05, ...extra });
const bodySt = (size = 40, extra: TextStyle = {}): TextStyle => ({ font: "@body", size, color: "@ink", lineH: 1.35, ...extra });

/** Elementos de un diseño nuevo (con textos de ejemplo vacíos para rellenar). */
export function layoutEls(id: LayoutId, txt: { title?: string; body?: string; sub?: string } = {}): El[] {
  const T = txt.title ?? "";
  switch (id) {
    case "title": return [
      shape("quarter", 1320, 480, 600, 600, "@a1", { flip: 1 }),
      shape("ellipse", 1500, 140, 240, 240, "@a2"),
      text(140, 330, 1160, 300, para(T), titleSt(120, { valign: "bottom" }), { role: "title" }),
      text(140, 660, 1000, 120, para(txt.sub ?? ""), bodySt(44, { color: "@muted" }), { role: "subtitle" }),
    ];
    case "content": return [
      shape("rect", 140, 120, 90, 14, "@a1"),
      text(140, 160, 1640, 170, para(T), titleSt(76), { role: "title" }),
      text(140, 370, 1640, 600, txt.body ?? bullets(""), bodySt(42), { role: "body" }),
    ];
    case "section": return [
      shape("half", 1420, 140, 500, 800, "@a1", { flip: 3 }),
      shape("ellipse", 1260, 800, 160, 160, "@a3"),
      text(140, 380, 1100, 260, para(T), titleSt(110, { color: "@altInk", valign: "middle" }), { role: "title" }),
      text(140, 660, 900, 100, para(txt.sub ?? ""), bodySt(40, { color: "@altInk" }), { role: "subtitle" }),
    ];
    case "two": return [
      shape("rect", 140, 120, 90, 14, "@a1"),
      text(140, 160, 1640, 170, para(T), titleSt(76), { role: "title" }),
      text(140, 380, 780, 580, txt.body ?? bullets(""), bodySt(38), { role: "body" }),
      text(1000, 380, 780, 580, bullets(""), bodySt(38), { role: "body" }),
    ];
    case "image": return [
      shape("rect", 0, 0, 900, 1080, "@a2"),
      shape("quarter", 450, 630, 450, 450, "@a1", { flip: 1 }),
      shape("ellipse", 200, 220, 300, 300, "@bg"),
      text(1020, 260, 760, 300, para(T), titleSt(76, { valign: "bottom" }), { role: "title" }),
      text(1020, 600, 760, 360, txt.body ?? para(""), bodySt(38), { role: "body" }),
    ];
    case "quote": return [
      text(140, 120, 300, 300, para("“"), { font: "@head", size: 400, color: "@a1", bold: true, lineH: 1 }, { role: "deco" }),
      text(240, 330, 1440, 380, para(T), { font: "@head", size: 72, color: "@ink", lineH: 1.2 }, { role: "title" }),
      text(240, 760, 1440, 80, para(txt.sub ?? ""), bodySt(36, { color: "@muted" }), { role: "subtitle" }),
    ];
    case "number": return [
      shape("ellipse", 1180, 190, 700, 700, "@a1"),
      shape("quarter", 1180, 540, 350, 350, "@a2", { flip: 3 }),
      text(140, 230, 1000, 400, para(T || "87 %"), { font: "@head", size: 300, color: "@ink", bold: true, lineH: 1, valign: "bottom" }, { role: "number" }),
      text(140, 680, 900, 200, para(txt.sub ?? ""), bodySt(44, { color: "@muted" }), { role: "subtitle" }),
    ];
    case "titleOnly": return [
      shape("rect", 140, 120, 90, 14, "@a1"),
      text(140, 160, 1640, 170, para(T), titleSt(76), { role: "title" }),
    ];
    default: return [];
  }
}

export const layoutBg = (id: LayoutId): string | undefined => (id === "section" ? "@alt" : undefined);

export function newSlide(layout: LayoutId = "content", txt?: { title?: string; body?: string; sub?: string }, frame: Frame = DEFAULT_FRAME): Slide {
  return { id: slideId(), layout, els: resizeEls(layoutEls(layout, txt), [SW, SH], [frame.w, frame.h]), notes: "", bg: layoutBg(layout) };
}

/** Cambia el tamaño de las diapositivas adaptando los elementos de todas ellas y del patrón. */
export function resizeDeck<D extends Pick<Deck, "slides" | "size" | "master" | "masters" | "dims">>(d: D, size: SizeId, dims?: { w: number; h: number }, mode: FitMode = "fit"): D {
  const from = sizeDims(d), z = sizeDims({ size, dims });
  const to: [number, number] = [z.w, z.h], f: [number, number] = [from.w, from.h];
  return {
    ...d, size: size === "16:9" ? undefined : size, dims: size === "custom" ? z : undefined,
    slides: d.slides.map((s) => ({ ...s, els: resizeEls(s.els, f, to, mode) })),
    ...(d.master ? { master: { ...d.master, els: resizeEls(d.master.els, f, to, mode) } } : {}),
    ...(d.masters ? { masters: d.masters.map((m) => ({ ...m, els: resizeEls(m.els, f, to, mode) })) } : {}),
  };
}

/** Texto plano de un fragmento HTML (para buscar, miniaturas y el esquema). */
export function plain(html: string | undefined): string {
  if (!html) return "";
  return html.replace(/<\/(p|li|div|h\d)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\n{2,}/g, "\n").trim();
}

/** Título de una diapositiva (su primer elemento con papel «título», o el primer texto). */
export function slideTitle(s: Slide): string {
  const el = s.els.find((e) => e.role === "title" && "html" in e && plain(e.html)) ?? s.els.find((e) => e.kind === "text" && plain(e.html) && e.role !== "deco");
  return el && "html" in el ? plain(el.html).split("\n")[0] : "";
}

/** Copia profunda con identificadores nuevos. */
export const cloneEl = <T extends El>(e: T): T => ({ ...structuredClone(e), id: elId(), mk: e.mk ?? e.id });
/** Amplía una selección con el resto de miembros de sus grupos. */
export function expandGroups(ids: string[], els: El[]): string[] {
  const groups = new Set(els.filter((e) => ids.includes(e.id) && e.group).map((e) => e.group));
  if (!groups.size) return ids;
  return [...new Set([...ids, ...els.filter((e) => e.group && groups.has(e.group)).map((e) => e.id)])];
}
export const GRID = 60;

/** Copia elementos dando grupos nuevos a las copias (no se unen al grupo del original). */
export function cloneEls<T extends El>(els: T[]): T[] {
  const map = new Map<string, string>();
  return els.map((e) => {
    const c = cloneEl(e);
    if (e.group) { if (!map.has(e.group)) map.set(e.group, `g${elId()}`); c.group = map.get(e.group); }
    return c;
  });
}
export const cloneSlide = (s: Slide): Slide => ({ ...structuredClone(s), id: slideId(), els: cloneEls(s.els) });
