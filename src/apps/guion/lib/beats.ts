import type { Beat, Plotline, Scene, ScriptBlock } from "./types";
import { uid } from "./utils";

/** Plantillas del beat board: estructuras clásicas repartidas por el lienzo. */
export const BEAT_TEMPLATES: { id: string; name: string; beats: [title: string, text: string, part: number][] }[] = [
  {
    id: "three-acts", name: "Tres actos", beats: [
      ["Planteamiento", "El mundo y el protagonista antes del cambio.", 0],
      ["Detonante", "Algo rompe el equilibrio.", 0],
      ["Primer punto de giro", "El protagonista se compromete con su objetivo.", 0],
      ["Complicaciones", "Obstáculos crecientes.", 1],
      ["Punto medio", "Victoria o derrota falsa; cambia el sentido de la búsqueda.", 1],
      ["Segundo punto de giro", "Todo parece perdido.", 2],
      ["Clímax", "El enfrentamiento decisivo.", 3],
      ["Desenlace", "El nuevo equilibrio.", 3],
    ],
  },
  {
    id: "fifteen", name: "Hoja de 15 beats", beats: [
      ["Imagen inicial", "", 0], ["Tema enunciado", "", 0], ["Presentación", "", 0], ["Catalizador", "", 0], ["Debate", "", 0],
      ["Paso al segundo acto", "", 1], ["Trama B", "", 1], ["Diversión y juegos", "", 1], ["Punto medio", "", 1],
      ["Los malos se acercan", "", 2], ["Todo está perdido", "", 2], ["Noche oscura del alma", "", 2],
      ["Paso al tercer acto", "", 3], ["Final", "", 3], ["Imagen final", "", 3],
    ],
  },
  {
    id: "hero", name: "Viaje del héroe", beats: [
      ["Mundo ordinario", "", 0], ["Llamada a la aventura", "", 0], ["Rechazo de la llamada", "", 0], ["Encuentro con el mentor", "", 0],
      ["Cruce del umbral", "", 1], ["Pruebas, aliados y enemigos", "", 1], ["Acercamiento a la caverna", "", 1],
      ["La odisea", "", 2], ["La recompensa", "", 2],
      ["El camino de regreso", "", 3], ["Resurrección", "", 3], ["Regreso con el elixir", "", 3],
    ],
  },
];

/** Partes del lienzo (guías de fondo). */
export const BEAT_PARTS = ["Acto I", "Acto II · primera mitad", "Acto II · segunda mitad", "Acto III"];
export const PART_W = 520;
export const BEAT_W = 200;
const COLORS = ["ochre", "sage", "sage", "clay"];

/** Coloca las tarjetas de una plantilla debajo de las que ya hay, en la columna de su parte. */
export function templateBeats(templateId: string, existing: Beat[]): Beat[] {
  const t = BEAT_TEMPLATES.find((x) => x.id === templateId);
  if (!t) return [];
  const top = existing.length ? Math.max(...existing.map((b) => b.y)) + 170 : 60;
  const row = [0, 0, 0, 0];
  return t.beats.map(([title, text, part]) => {
    const i = row[part]++;
    return { id: uid("beat"), title, text, color: COLORS[part], x: part * PART_W + 24 + (i % 2) * (BEAT_W + 24), y: top + Math.floor(i / 2) * 150 };
  });
}

/** Parte del lienzo en que cae una tarjeta. */
export const partOf = (b: Pick<Beat, "x">) => Math.max(0, Math.min(BEAT_PARTS.length - 1, Math.floor((b.x + BEAT_W / 2) / PART_W)));

/** Escena nueva a partir de una tarjeta, al final del guion (o del acto que le toca). */
export function beatToScene(beat: Beat, acts: string[]): ScriptBlock[] {
  const act = acts[Math.min(acts.length - 1, Math.max(0, partOf(beat) === 0 ? 0 : partOf(beat) === 3 ? 2 : 1))] ?? "ACTO I";
  return [
    { id: uid("scene"), type: "sceneHeading", text: "INT. NUEVA LOCALIZACIÓN - DÍA", act, synopsis: [beat.title, beat.text].filter(Boolean).join(". "), color: beat.color },
    { id: uid("b"), type: "action", text: "" },
  ];
}

/* ---------- Línea de tiempo ---------- */

export const PLOT_COLORS = ["#4f7cac", "#c0563f", "#5f9e6e", "#b2873a", "#8a6bb0", "#3f9aa0"];
export function newPlotline(existing: Plotline[]): Plotline {
  const letter = String.fromCharCode(65 + existing.length % 26);
  return { id: uid("plot"), name: `Trama ${letter}`, color: PLOT_COLORS[existing.length % PLOT_COLORS.length]! };
}

/** Columnas de la línea de tiempo: ancho proporcional a la duración (octavos), con un mínimo. */
export function timelineColumns(scenes: Pick<Scene, "id" | "eighths">[], perEighth: number, min = 26) {
  let x = 0;
  return scenes.map((s) => {
    const w = Math.max(min, Math.max(1, s.eighths) * perEighth);
    const col = { id: s.id, x, w };
    x += w;
    return col;
  });
}

/** Activa o quita una trama en una escena. */
export function toggleThread(threads: string[] | undefined, id: string): string[] {
  const t = threads ?? [];
  return t.includes(id) ? t.filter((x) => x !== id) : [...t, id];
}
