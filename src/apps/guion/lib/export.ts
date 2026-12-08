import type { Scene, ScreenplayDocument } from "./types";
import { blocksToText, deriveScenes, documentCharacters, formatEighths } from "./utils";

export function reportRows(doc: ScreenplayDocument, kind: "scenes" | "characters" | "locations") {
  const scenes = deriveScenes(doc);
  if (kind === "scenes") {
    return {
      headers: ["Escena", "Página", "Duración", "INT/EXT", "DÍA/NOCHE", "Localización", "Personajes"],
      rows: scenes.map((scene) => [scene.number, scene.pageLabel, formatEighths(scene.eighths), scene.intExt, scene.dayNight, scene.location, scene.characters.join(", ")]),
    };
  }
  if (kind === "characters") {
    return {
      headers: ["Personaje", "Escenas", "Intervenciones", "Palabras"],
      rows: documentCharacters(doc).map((character) => [character.name, character.scenes.map((scene) => scene.number).join(", "), character.interventions, character.words]),
    };
  }
  const locations = new Map<string, Scene[]>();
  scenes.forEach((scene) => locations.set(scene.location, [...(locations.get(scene.location) || []), scene]));
  return {
    headers: ["Localización", "Escenas", "INT/EXT", "Páginas", "Horario"],
    rows: Array.from(locations.entries()).map(([name, items]) => [name, items.map((scene) => scene.number).join(", "), Array.from(new Set(items.map((scene) => scene.intExt))).join("/"), formatEighths(items.reduce((sum, scene) => sum + scene.eighths, 0)), Array.from(new Set(items.map((scene) => scene.dayNight))).join(", ")]),
  };
}

export function exportVersionText(blocks: ScreenplayDocument["blocks"]) {
  return blocksToText(blocks);
}
