import type { SheetData } from "@/suite/sheets";
import { reportRows } from "./export";
import { breakdownSheets, dood, place, SHEET_CATEGORIES, STRIP_LABELS, stripKind } from "./production-docs";
import type { ScreenplayDocument } from "./types";
import { deriveScenes, formatEighths } from "./utils";

/** Fecha corta dd/mm para cabeceras. */
export const shortDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit" });
};

/** Tabla del DOOD: una fila por intérprete y una columna por jornada. */
export function doodTable(doc: ScreenplayDocument) {
  const { days, rows } = dood(doc);
  const headers = ["Nº", "Personaje", "Intérprete", ...days.map((d, i) => `J${i + 1} ${shortDate(d.date)}`), "Trab.", "Espera", "Total", "Inicio", "Fin"];
  const body = rows.map((r) => [String(r.cast.id), r.cast.name, r.cast.actor, ...r.codes, String(r.work), String(r.hold), String(r.total), shortDate(r.start), shortDate(r.finish)]);
  return { headers, rows: body, days };
}

export function doodSheet(doc: ScreenplayDocument): SheetData {
  const { headers, rows } = doodTable(doc);
  return { name: "DOOD", headers, rows: rows.map((r) => r.map((c, i) => (i === 0 || (i >= r.length - 5 && i < r.length - 2) ? Number(c) : c))) };
}

/** Desglose: una fila por escena con una columna por categoría. */
export function breakdownSheet(doc: ScreenplayDocument): SheetData {
  return {
    name: "Desglose",
    headers: ["Hoja", "Escena", "INT/EXT", "DÍA/NOCHE", "Decorado", "Páginas", "Jornada", ...SHEET_CATEGORIES],
    rows: breakdownSheets(doc).map((s) => [s.sheetNumber, s.scene.number, s.scene.intExt, s.scene.dayNight, place(s.scene), formatEighths(s.scene.eighths), s.day?.name ?? "", ...SHEET_CATEGORIES.map((c) => s.items[c].join(", "))]),
  };
}

/** Plan de rodaje: una fila por escena programada, en orden de jornada. */
export function scheduleSheet(doc: ScreenplayDocument): SheetData {
  const scenes = new Map(deriveScenes(doc).map((s) => [s.id, s]));
  const rows: SheetData["rows"] = [];
  doc.days.forEach((d, i) => d.sceneIds.forEach((id) => {
    const s = scenes.get(id);
    if (s) rows.push([i + 1, d.date, d.callTime, s.number, STRIP_LABELS[stripKind(s)], place(s), formatEighths(s.eighths), s.characters.join(", ")]);
  }));
  return { name: "Plan de rodaje", headers: ["Jornada", "Fecha", "Citación", "Escena", "Tipo", "Localización", "Páginas", "Personajes"], rows };
}

/** Libro completo de producción: una hoja por informe. */
export function allReports(doc: ScreenplayDocument): SheetData[] {
  const named = (kind: "scenes" | "characters" | "locations", name: string): SheetData => ({ name, ...reportRows(doc, kind) });
  return [named("scenes", "Escenas"), named("characters", "Personajes"), named("locations", "Localizaciones"), breakdownSheet(doc), scheduleSheet(doc), doodSheet(doc)];
}
