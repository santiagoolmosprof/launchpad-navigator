import { P } from "./geom";
import { uid } from "./ops";
import type { Doc, Node, Paint, Style } from "./types";

const solid = (color: string): Paint => ({ type: "solid", color });
const none: Paint = { type: "none" };
export const style = (fill: Paint, stroke: Paint = none, strokeWidth = 1, extra: Partial<Style> = {}): Style => ({
  fill,
  stroke,
  strokeWidth,
  cap: "butt",
  join: "miter",
  dash: [],
  ...extra,
});
const base = (name: string, x: number, y: number) => ({
  id: uid(),
  name,
  visible: true,
  locked: false,
  m: [1, 0, 0, 1, x, y] as [number, number, number, number, number, number],
  opacity: 1,
});

export const DEFAULT_SWATCHES = [
  "#1b1b1b",
  "#ffffff",
  "#f2ead8",
  "#e8572a",
  "#f4b63f",
  "#1f3b73",
  "#3e6fb0",
  "#8fb8a8",
  "#c94f6d",
  "#6b6b6b",
  "#d9d9d9",
  "#2e7d4f",
];

export function blankDoc(name = "Sin título", w = 595, h = 842): Doc {
  const layerId = uid("l");
  const abId = uid("ab");
  return {
    version: 1,
    name,
    artboards: [{ id: abId, name: "Mesa de trabajo 1", x: 0, y: 0, w, h }],
    activeArtboard: abId,
    layers: [{ id: layerId, name: "Capa 1", visible: true, locked: false, color: "#3e8bff", children: [] }],
    activeLayer: layerId,
    swatches: [...DEFAULT_SWATCHES],
    guides: [],
  };
}

export function sampleDoc(): Doc {
  const ink = "#1b1b1b";
  const cream = "#f2ead8";
  const stripes: Node[] = [380, 404, 426, 446, 464, 480, 494].map((y, i) => ({
    ...base(`Franja ${i + 1}`, 100, y),
    type: "rect",
    w: 400,
    h: 6 + i * 1.6,
    rx: 0,
    style: style(solid(cream)),
  }));
  const sun: Node = {
    ...base("Sol", 0, 0),
    type: "group",
    clip: true,
    children: [
      {
        ...base("Disco", 100, 120),
        type: "rect",
        w: 400,
        h: 400,
        rx: 0,
        style: style({
          type: "radial",
          cx: 0.5,
          cy: 0.32,
          r: 0.7,
          stops: [
            { offset: 0, color: "#f4b63f", opacity: 1 },
            { offset: 1, color: "#e8572a", opacity: 1 },
          ],
        }),
      },
      ...stripes,
      { ...base("Máscara", 100, 120), type: "ellipse", w: 400, h: 400, style: style(none) },
    ],
  };
  const wave: Node = {
    ...base("Ola", 0, 0),
    type: "path",
    fillRule: "nonzero",
    subs: [
      {
        closed: true,
        pts: [
          P(40, 738, 0, 0, 100, -56),
          P(320, 742, -96, 54, 100, -60, true),
          P(560, 728, -80, 46, 0, 0),
          P(560, 800),
          P(40, 800),
        ],
      },
    ],
    style: style(solid("#1f3b73")),
  };
  const wave2: Node = {
    ...base("Ola clara", 0, 0),
    type: "path",
    fillRule: "nonzero",
    opacity: 0.85,
    subs: [
      {
        closed: true,
        pts: [P(40, 770, 0, 0, 120, -40), P(380, 768, -110, 40, 90, -36, true), P(560, 760, -60, 26, 0, 0), P(560, 800), P(40, 800)],
      },
    ],
    style: style(solid("#3e6fb0")),
  };
  const curl: Node = {
    ...base("Trazo curvo", 0, 0),
    type: "path",
    fillRule: "nonzero",
    subs: [
      {
        closed: false,
        pts: [P(70, 112, 0, 0, 40, -40), P(170, 100, -30, 30, 30, -30, true), P(250, 96, -30, 30, 0, 0)],
      },
    ],
    style: style(none, solid(ink), 2, { cap: "round", join: "round" }),
  };
  return {
    version: 1,
    name: "Póster Vector Studio",
    artboards: [{ id: "ab_poster", name: "Póster", x: 0, y: 0, w: 600, h: 840 }],
    activeArtboard: "ab_poster",
    activeLayer: "l_formas",
    swatches: [...DEFAULT_SWATCHES],
    guides: [],
    layers: [
      {
        id: "l_fondo",
        name: "Fondo",
        visible: true,
        locked: false,
        color: "#8fb8a8",
        children: [
          { ...base("Papel", 0, 0), type: "rect", w: 600, h: 840, rx: 0, style: style(solid(cream)) },
          { ...base("Marco", 40, 40), type: "rect", w: 520, h: 760, rx: 0, style: style(none, solid(ink), 1.5) },
        ],
      },
      {
        id: "l_formas",
        name: "Formas",
        visible: true,
        locked: false,
        color: "#e8572a",
        children: [
          sun,
          wave,
          wave2,
          curl,
          {
            ...base("Estrella", 430, 104),
            type: "star",
            w: 84,
            h: 84,
            points: 8,
            inner: 0.42,
            style: style(solid("#f4b63f"), solid(ink), 1.5, { join: "round" }),
          },
          {
            ...base("Triángulo", 494, 60),
            type: "polygon",
            w: 44,
            h: 40,
            sides: 3,
            style: style(none, solid(ink), 1.5),
          },
          {
            ...base("Regla", 0, 0),
            type: "path",
            fillRule: "nonzero",
            subs: [{ closed: false, pts: [P(60, 706), P(540, 706)] }],
            style: style(none, solid(ink), 1, { dash: [4, 4] }),
          },
        ],
      },
      {
        id: "l_tipo",
        name: "Tipografía",
        visible: true,
        locked: false,
        color: "#3e8bff",
        children: [
          {
            ...base("Folio", 60, 62),
            type: "text",
            text: "Nº 01 — EDICIÓN OTOÑO 2026",
            font: "IBM Plex Mono",
            size: 11,
            weight: 500,
            italic: false,
            lineHeight: 1.3,
            tracking: 80,
            align: "left",
            style: style(solid(ink)),
          },
          {
            ...base("Título", 54, 528),
            type: "text",
            text: "Vector",
            font: "Fraunces",
            size: 132,
            weight: 600,
            italic: true,
            lineHeight: 1,
            tracking: -20,
            align: "left",
            style: style(solid(ink)),
          },
          {
            ...base("Subtítulo", 62, 670),
            type: "text",
            text: "STUDIO",
            font: "Space Grotesk",
            size: 24,
            weight: 600,
            italic: false,
            lineHeight: 1.2,
            tracking: 600,
            align: "left",
            style: style(solid("#e8572a")),
          },
          {
            ...base("Pie", 540, 666),
            type: "text",
            text: "Formas, curvas y texto\n100 % vectoriales y editables",
            font: "IBM Plex Mono",
            size: 10,
            weight: 400,
            italic: false,
            lineHeight: 1.5,
            tracking: 20,
            align: "right",
            style: style(solid(ink)),
          },
        ],
      },
    ],
  };
}
