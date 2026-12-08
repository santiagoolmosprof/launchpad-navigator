import { PAGE_LINES, paginateDocument, sceneNumberMap } from "./paginate";
import { blankDocument } from "./store";
import type { BlockType, ScreenplayDocument, ScriptBlock } from "./types";
import { downloadText, uid } from "./utils";

const slug = (t: string) => (t || "guion").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const UPPER = new Set<BlockType>(["sceneHeading", "character", "transition", "shot"]);

/**
 * PDF del guion con la misma paginación que el editor: Letter, Courier 12 pt, 55 líneas por
 * página, números de página, de escena, (MORE)/(CONT'D) y asteriscos de revisión.
 */
export async function exportScreenplayPDF(doc: ScreenplayDocument, { changedOnly = false, titlePage = true } = {}) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "letter" });
  const IN = 72;
  const LINE = 12;
  const pages = paginateDocument(doc);
  const scenes = sceneNumberMap(doc);
  const byId = new Map(doc.blocks.map((b) => [b.id, b]));
  const changed = new Set(doc.blocks.filter((b) => b.changed).map((b) => b.id));
  let first = true;
  const newPage = () => { if (!first) pdf.addPage(); first = false; pdf.setFont("courier", "normal"); pdf.setFontSize(12); pdf.setTextColor(0); };

  if (titlePage && !changedOnly && doc.title.trim()) {
    newPage();
    pdf.setFont("courier", "bold");
    pdf.text(doc.title.toUpperCase(), 4.25 * IN, 3.6 * IN, { align: "center" });
    pdf.setFont("courier", "normal");
    if (doc.author.trim()) { pdf.text("Escrito por", 4.25 * IN, 4.1 * IN, { align: "center" }); pdf.text(doc.author, 4.25 * IN, 4.4 * IN, { align: "center" }); }
    const rev = doc.revisions.find((r) => r.id === doc.activeRevisionId);
    pdf.setFontSize(10);
    pdf.text(`${rev ? `Revisión ${rev.name} · ` : ""}${new Date().toLocaleDateString("es-ES")}`, 1.5 * IN, 10 * IN);
  }

  pages.forEach((page, pi) => {
    if (changedOnly && !page.changed) return;
    newPage();
    if (pi > 0 || changedOnly) pdf.text(`${page.label}.`, 7.5 * IN, 0.5 * IN + 9, { align: "right" });
    page.lines.slice(0, PAGE_LINES + 1).forEach((l, i) => {
      if (!l.text) return;
      const y = 1 * IN + i * LINE + 9;
      const b = byId.get(l.blockId);
      const text = UPPER.has(l.type) ? l.text.toUpperCase() : l.text;
      pdf.setFont("courier", l.type === "sceneHeading" ? "bold" : l.type === "lyrics" || l.type === "sound" || l.type === "music" ? "italic" : "normal");
      if (l.type === "transition") pdf.text(text, 7.5 * IN, y, { align: "right" });
      else if (l.type === "centered") pdf.text(text, 4.5 * IN, y, { align: "center" });
      else {
        const x = l.type === "character" ? 3.7 : l.type === "parenthetical" ? 3.1 : l.type === "dialogue" ? 2.5 : 1.5;
        pdf.text(text, x * IN, y);
      }
      pdf.setFont("courier", "normal");
      if (l.type === "sceneHeading" && l.first) {
        const n = scenes.get(l.blockId);
        if (n) { pdf.text(n, 1.4 * IN - pdf.getTextWidth(n) - 6, y); pdf.text(n, 7.6 * IN, y); }
      }
      if (b && changed.has(b.id) && l.first) pdf.text("*", 7.95 * IN, y);
    });
  });
  if (first) newPage();
  pdf.save(`${slug(doc.title)}${changedOnly ? "-paginas-cambiadas" : ""}.pdf`);
}

/* ---------- Fountain ---------- */

export function toFountain(doc: ScreenplayDocument) {
  const head = `Title: ${doc.title}\nCredit: Escrito por\nAuthor: ${doc.author}\nDraft date: ${new Date().toLocaleDateString("es-ES")}\n\n`;
  const out: string[] = [];
  doc.blocks.forEach((b, i) => {
    const prev = doc.blocks[i - 1];
    const tight = b.type === "dialogue" || b.type === "parenthetical";
    if (out.length && !tight) out.push("");
    const t = b.text;
    switch (b.type) {
      case "sceneHeading": out.push(/^(INT|EXT|EST|I\/E)[.\s]/i.test(t) ? t.toUpperCase() : `.${t.toUpperCase()}`); break;
      case "character": out.push(/[a-záéíóúñ]/.test(t) ? `@${t}` : t.toUpperCase()); break;
      case "transition": out.push(/ (A|TO):$/i.test(t) ? t.toUpperCase() : `> ${t.toUpperCase()}`); break;
      case "centered": out.push(`> ${t} <`); break;
      case "section": out.push(`# ${t}`); break;
      case "synopsis": out.push(`= ${t}`); break;
      case "note": out.push(`[[${t}]]`); break;
      case "pageBreak": out.push("==="); break;
      case "lyrics": out.push(t.split("\n").map((x) => `~${x}`).join("\n")); break;
      case "action": out.push(/^[A-ZÁÉÍÓÚÑ0-9 .,'()-]+$/.test(t) && t.trim() ? `!${t}` : t); break;
      default: out.push(t);
    }
    void prev;
  });
  return head + out.join("\n") + "\n";
}

export function exportFountain(doc: ScreenplayDocument) { downloadText(`${slug(doc.title)}.fountain`, toFountain(doc)); }

export function parseFountain(src: string): { title: string; author: string; blocks: ScriptBlock[] } {
  let text = src.replace(/\r\n?/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
  let title = "";
  let author = "";
  // Portada: pares «Clave: valor» al principio, hasta la primera línea en blanco.
  const tp = /^((?:[A-Za-z ]+:.*\n(?:[ \t]+.*\n)*)+)\n/.exec(text);
  if (tp && /^(title|credit|author|authors|source|draft date|contact|notes|copyright)\s*:/im.test(tp[1])) {
    title = /^title:\s*(.*)$/im.exec(tp[1])?.[1].trim() ?? "";
    author = /^authors?:\s*(.*)$/im.exec(tp[1])?.[1].trim() ?? "";
    text = text.slice(tp[0].length);
  }
  const lines = text.split("\n");
  const blocks: ScriptBlock[] = [];
  const push = (type: BlockType, t: string) => blocks.push({ id: uid("b"), type, text: t });
  let inDialogue = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    const prevBlank = i === 0 || !lines[i - 1].trim();
    const nextLine = lines[i + 1]?.trim() ?? "";
    if (!line) { inDialogue = false; continue; }
    if (inDialogue) {
      if (/^\(.*\)$/.test(line)) push("parenthetical", line);
      else { const last = blocks.at(-1); if (last?.type === "dialogue") last.text += `\n${line}`; else push("dialogue", line); }
      continue;
    }
    if (/^={3,}$/.test(line)) { push("pageBreak", ""); continue; }
    if (/^#+\s*/.test(line)) { push("section", line.replace(/^#+\s*/, "")); continue; }
    if (/^=\s*/.test(line) && !/^==/.test(line)) { push("synopsis", line.replace(/^=\s*/, "")); continue; }
    if (/^\[\[.*\]\]$/.test(line)) { push("note", line.slice(2, -2).trim()); continue; }
    if (/^~/.test(line)) { const last = blocks.at(-1); const t = line.slice(1).trim(); if (last?.type === "lyrics" && !prevBlank) last.text += `\n${t}`; else push("lyrics", t); continue; }
    if (/^>.*<$/.test(line)) { push("centered", line.slice(1, -1).trim()); continue; }
    if (/^>/.test(line)) { push("transition", line.slice(1).trim()); continue; }
    if (prevBlank && (/^\.[^.]/.test(line) || /^(INT|EXT|EST|INT\.?\/EXT|I\/E)[.\s]/i.test(line))) { push("sceneHeading", line.replace(/^\./, "").replace(/\s*#[^#]+#\s*$/, "").toUpperCase()); continue; }
    if (prevBlank && !nextLine && /^[A-ZÁÉÍÓÚÑ0-9 .'-]+ (A|TO):$/.test(line)) { push("transition", line); continue; }
    if (/^!/.test(line)) { push("action", line.slice(1)); continue; }
    if (prevBlank && nextLine && (/^@/.test(line) || (/^[A-ZÁÉÍÓÚÑ0-9 .'-]+(\s*\(.*\))?\s*\^?$/.test(line) && /[A-ZÁÉÍÓÚÑ]/.test(line)))) {
      push("character", line.replace(/^@/, "").replace(/\s*\^$/, ""));
      inDialogue = true;
      continue;
    }
    const last = blocks.at(-1);
    if (last?.type === "action" && !prevBlank) last.text += `\n${raw.replace(/^\s+/, "")}`;
    else push("action", raw.replace(/^\s+/, ""));
  }
  return { title, author, blocks };
}

/* ---------- Final Draft (.fdx) ---------- */

const FDX_TYPES: [BlockType, string][] = [["sceneHeading", "Scene Heading"], ["action", "Action"], ["character", "Character"], ["parenthetical", "Parenthetical"], ["dialogue", "Dialogue"], ["transition", "Transition"], ["shot", "Shot"], ["centered", "General"], ["lyrics", "Lyrics"], ["section", "New Act"], ["note", "General"], ["sound", "Action"], ["music", "Action"], ["synopsis", "General"]];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function exportFDX(doc: ScreenplayDocument) {
  const map = new Map(FDX_TYPES);
  const paras = doc.blocks.filter((b) => b.type !== "pageBreak").map((b) => {
    const align = b.type === "centered" ? ' Alignment="Center"' : "";
    return `    <Paragraph Type="${map.get(b.type) ?? "Action"}"${align}>\n      <Text>${esc(b.text)}</Text>\n    </Paragraph>`;
  }).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<FinalDraft DocumentType="Script" Template="No" Version="5">\n  <Content>\n${paras}\n  </Content>\n  <TitlePage>\n    <Content>\n      <Paragraph Alignment="Center"><Text>${esc(doc.title)}</Text></Paragraph>\n      <Paragraph Alignment="Center"><Text>${esc(doc.author)}</Text></Paragraph>\n    </Content>\n  </TitlePage>\n</FinalDraft>\n`;
  downloadText(`${slug(doc.title)}.fdx`, xml, "application/xml;charset=utf-8");
}

export function parseFDX(xml: string): { title: string; author: string; blocks: ScriptBlock[] } {
  const dom = new DOMParser().parseFromString(xml, "application/xml");
  if (dom.querySelector("parsererror")) throw new Error("El archivo .fdx no es un XML válido.");
  const rev = new Map<string, BlockType>(FDX_TYPES.filter(([t]) => !["note", "sound", "music", "synopsis", "centered"].includes(t)).map(([t, f]) => [f, t]));
  rev.set("General", "action");
  const content = dom.querySelector("FinalDraft > Content");
  const blocks: ScriptBlock[] = Array.from(content?.querySelectorAll(":scope > Paragraph") ?? []).map((p) => {
    const text = Array.from(p.querySelectorAll("Text")).map((t) => t.textContent ?? "").join("");
    const type = rev.get(p.getAttribute("Type") ?? "") ?? (p.getAttribute("Alignment") === "Center" ? "centered" : "action");
    return { id: uid("b"), type, text };
  });
  const tp = Array.from(dom.querySelectorAll("TitlePage Paragraph")).map((p) => p.textContent?.trim() ?? "").filter(Boolean);
  return { title: tp[0] ?? "", author: tp[1] ?? "", blocks };
}

/** Abre un .fountain, .fdx o .txt como guion nuevo. */
export async function importScript(file: File): Promise<ScreenplayDocument> {
  const text = await file.text();
  const parsed = /\.fdx$/i.test(file.name) ? parseFDX(text) : parseFountain(text);
  if (!parsed.blocks.length) throw new Error("No se ha encontrado texto de guion en el archivo.");
  const base = blankDocument(parsed.title || file.name.replace(/\.[^.]+$/, ""));
  return { ...base, author: parsed.author, blocks: parsed.blocks, revisions: [{ ...base.revisions[0], baseline: structuredClone(parsed.blocks) }] };
}
