import { htmlToScriptBlocks, scriptToFolioHtml, SCRIPT_TYPES } from "@/suite/bridges/script-html";
import { newId, wrapAtelier, type AtelierFile } from "@/suite/storage/atelier";
import { cleanComments } from "@/suite/review/comments";
import { blankDocument, guionEntry } from "./store";
import type { BlockType, ScreenplayDocument, ScriptBlock } from "./types";
import { uid } from "./utils";

import { tt } from "@/suite/i18n";
/** Guion completo en el formato común de la suite (sin pérdidas). */
export function guionToAtelier(doc: ScreenplayDocument): AtelierFile<ScreenplayDocument> {
  // La sala de colaboración es de este navegador: no viaja en el archivo.
  const { collab: _c, ...rest } = doc;
  void _c;
  return wrapAtelier("guion", { id: doc.id, title: doc.title, createdAt: doc.createdAt, updatedAt: doc.updatedAt, preview: guionEntry(doc).preview }, rest);
}

/** Solo se aceptan imágenes incrustadas: un archivo de fuera no debe hacer peticiones a la red. */
const safeImage = (v: unknown) => (typeof v === "string" && /^data:image\/(png|jpeg|gif|webp);base64,/i.test(v) ? v : undefined);
const str = (v: unknown, max = 100_000) => (typeof v === "string" ? v.slice(0, max) : "");
const arr = <T,>(v: unknown, ok: (x: unknown) => x is T): T[] => (Array.isArray(v) ? v.filter(ok) : []);
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

function cleanBlocks(v: unknown): ScriptBlock[] {
  return arr(v, isObj).map((b) => ({
    ...(b as Partial<ScriptBlock>),
    id: typeof b.id === "string" && b.id ? b.id.slice(0, 80) : uid("b"),
    type: (SCRIPT_TYPES.has(String(b.type)) ? b.type : "action") as BlockType,
    text: str(b.text),
    dual: b.dual === true && b.type === "character" ? true : undefined,
  }));
}

function cleanProfiles(v: unknown): ScreenplayDocument["characters"] {
  const out: ScreenplayDocument["characters"] = {};
  if (!isObj(v)) return out;
  for (const [k, p] of Object.entries(v)) {
    if (!isObj(p)) continue;
    out[k.slice(0, 200)] = { bio: str(p.bio), notes: str(p.notes), image: safeImage(p.image), ...(typeof p.voice === "string" ? { voice: p.voice } : {}) };
  }
  return out;
}

/** Abre un .atelier de guion, validando y saneando lo que trae. */
export function guionFromAtelier(f: AtelierFile): ScreenplayDocument {
  if (f.kind === "folio") return guionFromFolioHtml(f.title, str((f.payload as { content?: unknown }).content, 20_000_000));
  if (f.kind !== "guion") throw new Error(tt("Este archivo no es un guion: ábrelo en su app."));
  const p = f.payload as Record<string, unknown>;
  const blocks = cleanBlocks(p.blocks);
  if (!blocks.length) throw new Error(tt("El guion está vacío o dañado."));
  const base = blankDocument(f.title);
  const storyboards: ScreenplayDocument["storyboards"] = {};
  if (isObj(p.storyboards)) for (const [k, s] of Object.entries(p.storyboards)) if (isObj(s)) storyboards[k] = { shotId: str(s.shotId), caption: str(s.caption), image: safeImage(s.image) };
  const format = ["film", "theatre", "audio", "multicam", "comic"].includes(String(p.format)) ? (p.format as ScreenplayDocument["format"]) : "film";
  return {
    ...base,
    ...(p as Partial<ScreenplayDocument>),
    id: f.id, title: f.title || base.title, author: str(p.author, 300), format,
    paper: p.paper === "a4" ? "a4" : "letter",
    createdAt: f.createdAt, updatedAt: f.updatedAt, version: 1,
    blocks,
    characters: cleanProfiles(p.characters),
    locations: cleanProfiles(p.locations),
    storyboards,
    history: arr(p.history, isObj).map((h) => ({ id: str(h.id) || uid("version"), name: str(h.name, 300), date: str(h.date, 40), ...(h.auto === true ? { auto: true } : {}), blocks: cleanBlocks(h.blocks) })),
    comments: cleanComments(p.comments),
    revisions: Array.isArray(p.revisions) && p.revisions.length ? (p.revisions as ScreenplayDocument["revisions"]).map((r) => ({ ...r, baseline: cleanBlocks(r.baseline) })) : base.revisions,
  };
}

/** Documento de Folio con elementos de guion (o texto normal) → guion. */
export function guionFromFolioHtml(title: string, html: string): ScreenplayDocument {
  const doc = blankDocument(title || "Guion importado");
  let blocks = htmlToScriptBlocks(html);
  if (!blocks) {
    const body = new DOMParser().parseFromString(html, "text/html").body;
    blocks = Array.from(body.querySelectorAll("p, h1, h2, h3, li")).map((el) => ({ type: /^H/.test(el.tagName) ? "section" : "action", text: (el.textContent ?? "").trim() })).filter((b) => b.text);
  }
  // La portada que añade «Enviar a Folio» (título, autor y separador) no es parte del guion.
  const coverEnd = blocks.findIndex((b) => b.type === "pageBreak");
  if (blocks[0]?.type === "section" && coverEnd > 0 && coverEnd <= 4) blocks = blocks.slice(coverEnd + 1);
  return { ...doc, blocks: blocks.length ? blocks.map((b) => ({ id: uid("b"), type: b.type as BlockType, text: b.text })) : doc.blocks };
}

/** Guion → documento de Folio (en .atelier, listo para la bandeja de Folio). */
export function guionToFolioAtelier(doc: ScreenplayDocument): AtelierFile {
  const now = new Date().toISOString();
  return wrapAtelier("folio", { id: newId("folio"), title: doc.title, createdAt: now, updatedAt: now }, {
    content: scriptToFolioHtml(doc.title, doc.author, doc.blocks.filter((b) => !b.omitted)),
    pageSettings: { size: "letter", orientation: "portrait", margins: "normal" },
  });
}

/** Exporta el guion a Word con el mismo exportador de Folio (formato de guion estándar). */
export async function exportScriptDocx(doc: ScreenplayDocument) {
  const [{ exportDocumentToDocx }] = await Promise.all([import("@/apps/folio/lib/io")]);
  const f = guionToFolioAtelier(doc);
  const p = f.payload as { content: string; pageSettings: { size: "letter"; orientation: "portrait"; margins: "normal" } };
  await exportDocumentToDocx({ id: f.id, title: doc.title, content: p.content, pageSettings: p.pageSettings, createdAt: f.createdAt, updatedAt: f.updatedAt });
}
