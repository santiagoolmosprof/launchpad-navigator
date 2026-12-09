import type { BreakdownCategory, Scene, ScreenplayDocument, ShootingDay } from "./types";
import { deriveScenes, documentCharacters } from "./utils";

/*
 * Documentos de producción estándar a partir del guion y del plan de rodaje:
 * reparto numerado, hoja de desglose por escena, Day Out of Days (DOOD), tiras del
 * stripboard y hoja de citación. Todo son datos puros; los PDF están en production-pdf.ts.
 */

export type StripKind = "int-day" | "ext-day" | "int-night" | "ext-night";
/** Localización con su decorado: «FARO · CUARTO DE LAS MÁQUINAS». */
export const place = (s: Pick<Scene, "location" | "set">) => (s.set ? `${s.location} · ${s.set}` : s.location);
export const isNight = (dayNight: string) => /NOCHE|ANOCHECER|MADRUGADA|NIGHT|DUSK/i.test(dayNight);
/** Convención de colores de las tiras: blanco INT/DÍA, amarillo EXT/DÍA, azul INT/NOCHE, verde EXT/NOCHE. */
export function stripKind(s: Pick<Scene, "intExt" | "dayNight">): StripKind {
  const ext = s.intExt === "EXT";
  return isNight(s.dayNight) ? (ext ? "ext-night" : "int-night") : (ext ? "ext-day" : "int-day");
}
export const STRIP_COLORS: Record<StripKind, [number, number, number]> = {
  "int-day": [255, 255, 255],
  "ext-day": [255, 236, 140],
  "int-night": [160, 196, 240],
  "ext-night": [168, 216, 160],
};
export const STRIP_LABELS: Record<StripKind, string> = { "int-day": "INT · DÍA", "ext-day": "EXT · DÍA", "int-night": "INT · NOCHE", "ext-night": "EXT · NOCHE" };

export interface CastMember { id: number; name: string; actor: string; scenes: number }

/** Reparto numerado como en producción: 1 el personaje con más escenas, y así sucesivamente. */
export function castList(doc: ScreenplayDocument): CastMember[] {
  const firstSeen = new Map<string, number>();
  deriveScenes(doc).forEach((s, i) => s.characters.forEach((c) => { if (!firstSeen.has(c)) firstSeen.set(c, i); }));
  return documentCharacters(doc)
    .sort((a, b) => b.scenes.length - a.scenes.length || (firstSeen.get(a.name) ?? 0) - (firstSeen.get(b.name) ?? 0))
    .map((c, i) => ({ id: i + 1, name: c.name, actor: doc.characters[c.name]?.actor ?? "", scenes: c.scenes.length }));
}

/** Categorías de la hoja de desglose, en el orden habitual de la plantilla. */
export const SHEET_CATEGORIES: BreakdownCategory[] = ["Reparto", "Figuración", "Atrezo", "Vestuario", "Maquillaje y peluquería", "Vehículos", "Animales", "Efectos especiales", "VFX", "Sonido", "Música", "Localización", "Notas"];

export interface BreakdownSheet {
  scene: Scene;
  sheetNumber: number;
  cast: CastMember[];
  /** Elementos por categoría (el reparto incluye los personajes con diálogo y los marcados a mano). */
  items: Record<BreakdownCategory, string[]>;
  day: ShootingDay | null;
}

export function breakdownSheets(doc: ScreenplayDocument): BreakdownSheet[] {
  const cast = castList(doc);
  const byName = new Map(cast.map((c) => [c.name, c]));
  return deriveScenes(doc).map((scene, i) => {
    const ids = new Set(scene.blocks.map((b) => b.id));
    const items = Object.fromEntries(SHEET_CATEGORIES.map((c) => [c, [] as string[]])) as Record<BreakdownCategory, string[]>;
    for (const t of doc.breakdown) if (ids.has(t.blockId) && !items[t.category].some((x) => x.toLowerCase() === t.text.toLowerCase())) items[t.category].push(t.text);
    const sceneCast = scene.characters.map((n) => byName.get(n)).filter((c): c is CastMember => !!c);
    items.Reparto = [...sceneCast.map((c) => `${c.id}. ${c.name}`), ...items.Reparto.filter((t) => !sceneCast.some((c) => c.name.toLowerCase() === t.toLowerCase()))];
    return { scene, sheetNumber: i + 1, cast: sceneCast, items, day: doc.days.find((d) => d.sceneIds.includes(scene.id)) ?? null };
  });
}

export type DoodCode = "SW" | "W" | "WF" | "SWF" | "H" | "";
export interface DoodRow { cast: CastMember; codes: DoodCode[]; work: number; hold: number; total: number; start: string; finish: string }

/**
 * Day Out of Days: para cada miembro del reparto y jornada, SW (empieza), W (trabaja),
 * WF (termina), SWF (empieza y termina el mismo día) o H (en espera entre jornadas de trabajo).
 */
export function dood(doc: ScreenplayDocument): { days: ShootingDay[]; rows: DoodRow[] } {
  const scenes = new Map(deriveScenes(doc).map((s) => [s.id, s]));
  const days = doc.days;
  const rows = castList(doc).map((cast) => {
    const works = days.map((d) => d.sceneIds.some((id) => scenes.get(id)?.characters.includes(cast.name)));
    const first = works.indexOf(true);
    const last = works.lastIndexOf(true);
    const codes: DoodCode[] = works.map((w, i) => {
      if (first < 0) return "";
      if (w) return first === last ? "SWF" : i === first ? "SW" : i === last ? "WF" : "W";
      return i > first && i < last ? "H" : "";
    });
    const work = works.filter(Boolean).length;
    const hold = codes.filter((c) => c === "H").length;
    return { cast, codes, work, hold, total: first < 0 ? 0 : last - first + 1, start: first < 0 ? "" : days[first]!.date, finish: last < 0 ? "" : days[last]!.date };
  }).filter((r) => r.work > 0);
  return { days, rows };
}

export interface CallSheet {
  day: ShootingDay;
  dayNumber: number;
  totalDays: number;
  scenes: Scene[];
  pages: number;
  cast: { member: CastMember; code: DoodCode; call: string; makeup: string; set: string; notes: string }[];
  /** Necesidades de la jornada por categoría (desglose de sus escenas). */
  needs: [BreakdownCategory, string[]][];
  next: { day: ShootingDay; scenes: Scene[] } | null;
}

export function callSheet(doc: ScreenplayDocument, dayId: string): CallSheet | null {
  const index = doc.days.findIndex((d) => d.id === dayId);
  if (index < 0) return null;
  const day = doc.days[index]!;
  const all = deriveScenes(doc);
  const pick = (d: ShootingDay) => d.sceneIds.map((id) => all.find((s) => s.id === id)).filter((s): s is Scene => !!s);
  const scenes = pick(day);
  const { rows } = dood(doc);
  const sheets = new Map(breakdownSheets(doc).map((b) => [b.scene.id, b]));
  const general = day.callTime || "";
  const cast = rows
    .filter((r) => r.codes[index] && r.codes[index] !== "H")
    .map((r) => {
      const c = day.calls?.[r.cast.name] ?? {};
      return { member: r.cast, code: r.codes[index]!, call: c.call || general, makeup: c.makeup ?? "", set: c.set ?? "", notes: c.notes ?? "" };
    });
  const needs = new Map<BreakdownCategory, string[]>();
  for (const s of scenes) {
    const sheet = sheets.get(s.id);
    if (!sheet) continue;
    for (const cat of SHEET_CATEGORIES) {
      if (cat === "Reparto") continue;
      for (const item of sheet.items[cat]) {
        const list = needs.get(cat) ?? [];
        if (!list.includes(item)) list.push(`${item}`);
        needs.set(cat, list);
      }
    }
  }
  const nextDay = doc.days[index + 1];
  return {
    day, dayNumber: index + 1, totalDays: doc.days.length, scenes,
    pages: scenes.reduce((n, s) => n + s.eighths, 0),
    cast, needs: [...needs.entries()],
    next: nextDay ? { day: nextDay, scenes: pick(nextDay) } : null,
  };
}
