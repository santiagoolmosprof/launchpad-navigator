import type {
  BreakdownCategory,
  Scene,
  ScreenplayDocument,
  ScriptBlock,
} from "./types";
import { layoutOf, lineBlockIds, paginateBlocks, paginateDocument, sceneNumberMap, wrapBlock, type Layout } from './paginate';

export const CARD_COLORS: Record<string, string> = {
  ochre: "#d5a54a",
  sage: "#7f9f89",
  slate: "#7d94a8",
  clay: "#c77c65",
  lilac: "#a091ad",
};

export const REVISION_ROUNDS = [
  { name: "Blanca", color: "#e8e6df" },
  { name: "Azul", color: "#87a9cf" },
  { name: "Rosa", color: "#e6a6b8" },
  { name: "Amarilla", color: "#e8ce67" },
  { name: "Verde", color: "#8db78f" },
  { name: "Dorada", color: "#caa45a" },
  { name: "Salmón", color: "#dc9a83" },
  { name: "Cereza", color: "#b95f67" },
];

export const BREAKDOWN_COLORS: Record<BreakdownCategory, string> = {
  Reparto: "#e9c46a",
  Figuración: "#d9b8d9",
  Atrezo: "#c6a97c",
  Vestuario: "#a8c8a0",
  "Maquillaje y peluquería": "#e5a7a7",
  Vehículos: "#a9bad0",
  Animales: "#c4b58b",
  "Efectos especiales": "#e1a074",
  VFX: "#9ac6c7",
  Sonido: "#b4a5d4",
  Música: "#cf9fc0",
  Localización: "#92b5a0",
  Notas: "#c5c5c5",
};

export const uid = (prefix = "id") =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function cleanCharacterName(value: string) {
  return value
    .replace(/\s*\((?:V\.O\.|O\.S\.|CONT'D|EN CINTA)\)\s*/gi, "")
    .trim()
    .toUpperCase();
}

export function parseHeading(text: string) {
  const normalized = text.replace(/^OMITIDA\s*/i, "").trim().toUpperCase();
  const intExt = normalized.startsWith("INT./EXT.")
    ? "INT/EXT"
    : normalized.startsWith("INT.")
      ? "INT"
      : "EXT";
  const withoutPrefix = normalized.replace(/^(INT\.\/EXT\.|INT\.|EXT\.|I\/E)\s*/, "");
  const [locationPart, ...timeParts] = withoutPrefix.split(/\s+-\s+/);
  return {
    intExt: intExt as Scene["intExt"],
    location: (locationPart || "SIN LOCALIZACIÓN").trim(),
    dayNight: (timeParts.join(" - ") || "DÍA").trim(),
  };
}

export function blockLines(block: ScriptBlock) {
  if (['note', 'section', 'synopsis', 'pageBreak'].includes(block.type)) return 0;
  return wrapBlock(block).length;
}

export function blockPageMap(blocks: ScriptBlock[], layout?: Layout) {
  const pages = new Map<string, number>();
  paginateBlocks(blocks, layout).forEach((page, index) => page.lines.forEach(line => lineBlockIds(line).forEach(id => { if (!pages.has(id)) pages.set(id, index + 1); })));
  return pages;
}

export function lockedPageLabel(page: number, originalPageCount: number) {
  if (page <= originalPageCount) return String(page);
  const extra = page - originalPageCount - 1;
  const suffix = String.fromCharCode(65 + (extra % 26));
  return `${originalPageCount}${suffix}${extra >= 26 ? Math.floor(extra / 26) : ""}`;
}

export function lockedSceneNumber(index: number, originalCount: number) {
  if (index < originalCount) return String(index + 1);
  const extra = index - originalCount;
  return `${originalCount}${String.fromCharCode(65 + (extra % 26))}`;
}

export function deriveScenes(doc: ScreenplayDocument): Scene[] {
  const layout = layoutOf(doc);
  const pages = blockPageMap(doc.blocks, layout);
  const numbers = sceneNumberMap(doc);
  const labels = new Map<string, string>();
  paginateDocument(doc).forEach(page => page.lines.forEach(line => lineBlockIds(line).forEach(id => { if (!labels.has(id)) labels.set(id, page.label); })));
  const headings = doc.blocks.filter((b) => b.type === "sceneHeading");
  let currentAct = "ACTO I";

  return headings.map((heading, index) => {
    const start = doc.blocks.findIndex((b) => b.id === heading.id);
    const next = doc.blocks.findIndex((b, i) => i > start && b.type === "sceneHeading");
    const blocks = doc.blocks.slice(start, next === -1 ? undefined : next).filter(block => block.type !== 'section');
    if (heading.act) currentAct = heading.act;
    const page = pages.get(heading.id) ?? 1;
    const lines = blocks.reduce((sum, block) => sum + blockLines(block) + (['sceneHeading', 'action', 'character', 'transition'].includes(block.type) ? 1 : 0), 0);
    const eighths = Math.max(1, Math.ceil((lines / layout.lines) * 8));
    const characters = Array.from(
      new Set(
        blocks
          .filter((block) => block.type === "character")
          .map((block) => cleanCharacterName(block.text)),
      ),
    );
    return {
      id: heading.id,
      heading,
      blocks,
      index,
      number: numbers.get(heading.id) || String(index + 1),
      act: heading.act || currentAct,
      synopsis: heading.synopsis || "Sin sinopsis",
      color: heading.color || "slate",
      page,
      pageLabel: labels.get(heading.id) || String(page),
      duration: `${formatEighths(eighths)} pág.`,
      eighths,
      characters,
    ...parseHeading(heading.text),
    };
  });
}

export function reorderScenes(blocks: ScriptBlock[], orderedIds: string[], actByScene?: Record<string, string>) {
  const scenes = deriveSceneChunks(blocks);
  const preface = blocks.filter(
    (block) => !scenes.some((scene) => scene.some((item) => item.id === block.id)) && block.type !== "section",
  );
  const result: ScriptBlock[] = [...preface];
  let lastAct = "";
  orderedIds.forEach((id) => {
    const chunk = scenes.find((scene) => scene[0]?.id === id);
    if (!chunk?.[0]) return;
    const act = actByScene?.[id] || chunk[0].act || "ACTO I";
    if (act !== lastAct) {
      result.push({ id: `section-${act.toLowerCase().replace(/\s/g, "-")}`, type: "section", text: act });
      lastAct = act;
    }
    result.push({ ...chunk[0], act }, ...chunk.slice(1));
  });
  return result;
}

function deriveSceneChunks(blocks: ScriptBlock[]) {
  const chunks: ScriptBlock[][] = [];
  blocks.forEach((block) => {
    if (block.type === "sceneHeading") chunks.push([block]);
    else if (chunks.length && block.type !== "section") chunks.at(-1)?.push(block);
  });
  return chunks;
}

export function renameEverywhere(blocks: ScriptBlock[], oldName: string, newName: string) {
  const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const expression = new RegExp(`\\b${escaped}\\b`, "gi");
  return blocks.map((block) => ({ ...block, text: block.text.replace(expression, newName.toUpperCase()) }));
}

export function documentCharacters(doc: ScreenplayDocument) {
  const scenes = deriveScenes(doc);
  const names = new Set<string>();
  scenes.forEach((scene) => scene.characters.forEach((name) => names.add(name)));
  return Array.from(names).sort().map((name) => {
    const blocks = doc.blocks.filter(
      (block) => block.type === "character" && cleanCharacterName(block.text) === name,
    );
    const dialogueWords = blocks.reduce((total, characterBlock) => {
      const index = doc.blocks.findIndex((block) => block.id === characterBlock.id);
      let words = 0;
      for (let i = index + 1; i < doc.blocks.length; i += 1) {
        const block = doc.blocks[i];
        if (!block || !["dialogue", "parenthetical"].includes(block.type)) break;
        if (block.type === "dialogue") words += block.text.split(/\s+/).filter(Boolean).length;
      }
      return total + words;
    }, 0);
    return {
      name,
      scenes: scenes.filter((scene) => scene.characters.includes(name)),
      interventions: blocks.length,
      words: dialogueWords,
    };
  });
}

export function documentLocations(doc: ScreenplayDocument) {
  const scenes = deriveScenes(doc);
  const names = new Set(scenes.map((scene) => scene.location));
  return Array.from(names).sort().map((name) => ({
    name,
    scenes: scenes.filter((scene) => scene.location === name),
  }));
}

export function downloadText(filename: string, content: string, type = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function toCSV(headers: string[], rows: Array<Array<string | number>>) {
  const escape = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  return `\uFEFF${[headers, ...rows].map((row) => row.map(escape)).join("\r\n")}`;
}

export async function exportCSV(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  downloadText(filename, toCSV(headers, rows), "text/csv;charset=utf-8");
}

export async function exportPDF(
  filename: string,
  title: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  subtitle?: string,
) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: headers.length > 5 ? "landscape" : "portrait", unit: "mm", format: "a4" });
  const width = pdf.internal.pageSize.getWidth();
  const margin = 16;
  let y = 18;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text(title, margin, y);
  y += 7;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(100);
  pdf.text(subtitle || `Generado por Guion · ${new Date().toLocaleDateString("es-ES")}`, margin, y);
  y += 10;
  pdf.setTextColor(20);
  const colWidth = (width - margin * 2) / headers.length;
  pdf.setFont("helvetica", "bold");
  headers.forEach((header, i) => pdf.text(header, margin + i * colWidth, y));
  y += 3;
  pdf.setLineWidth(0.2);
  pdf.line(margin, y, width - margin, y);
  y += 6;
  pdf.setFont("helvetica", "normal");
  rows.forEach((row) => {
    const lines = row.map((cell, i) => pdf.splitTextToSize(String(cell), colWidth - 3) as string[]);
    const height = Math.max(...lines.map((line) => line.length)) * 4.5 + 3;
    if (y + height > 280) {
      pdf.addPage();
      y = 18;
    }
    lines.forEach((line, i) => pdf.text(line, margin + i * colWidth, y));
    y += height;
  });
  pdf.save(filename);
}

export interface DiffLine {
  type: "same" | "added" | "removed";
  text: string;
  lineA?: number;
  lineB?: number;
}

export function diffText(a: string, b: string): DiffLine[] {
  const left = a.split("\n");
  const right = b.split("\n");
  const matrix: number[][] = Array.from({ length: left.length + 1 }, () => Array<number>(right.length + 1).fill(0));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      const row = matrix[i];
      if (!row) continue;
      row[j] = left[i] === right[j] ? (matrix[i + 1]?.[j + 1] ?? 0) + 1 : Math.max(matrix[i + 1]?.[j] ?? 0, matrix[i]?.[j + 1] ?? 0);
    }
  }
  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      result.push({ type: "same", text: left[i] ?? "", lineA: i + 1, lineB: j + 1 });
      i += 1;
      j += 1;
    } else if ((matrix[i + 1]?.[j] ?? 0) >= (matrix[i]?.[j + 1] ?? 0)) {
      result.push({ type: "removed", text: left[i] ?? "", lineA: i + 1 });
      i += 1;
    } else {
      result.push({ type: "added", text: right[j] ?? "", lineB: j + 1 });
      j += 1;
    }
  }
  while (i < left.length) {
    result.push({ type: "removed", text: left[i] ?? "", lineA: i + 1 });
    i += 1;
  }
  while (j < right.length) {
    result.push({ type: "added", text: right[j] ?? "", lineB: j + 1 });
    j += 1;
  }
  return result;
}

export function blocksToText(blocks: ScriptBlock[]) {
  return blocks
    .filter((block) => !["section", "note", "pageBreak"].includes(block.type))
    .map((block) => block.text)
    .join("\n");
}

export function formatEighths(eighths: number) {
  const whole = Math.floor(eighths / 8);
  const rest = eighths % 8;
  return [whole ? String(whole) : "", rest ? `${rest}/8` : ""].filter(Boolean).join(" ") || "0";
}
