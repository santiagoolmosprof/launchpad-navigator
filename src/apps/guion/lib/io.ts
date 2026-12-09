import { DUAL_INDENT, layoutOf, paginateDocument, revisionChangedIds, sceneNumberMap, type PageLine } from "./paginate";
import { blankDocument } from "./store";
import { comicNumbering, elementBox } from "./formats";
import type { BlockType, ScreenplayDocument, ScriptBlock } from "./types";
import { downloadText, uid } from "./utils";

import { tt } from "@/suite/i18n";
const slug = (t: string) => (t || "guion").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const UPPER = new Set<BlockType>(["sceneHeading", "character", "transition", "shot"]);

/**
 * PDF del guion con la misma paginación que el editor: Letter o A4, Courier 12 pt, números de
 * página y de escena, (MORE)/(CONT'D), diálogo simultáneo en dos columnas y marcas de revisión.
 * Las páginas revisadas llevan en la cabecera el nombre y la fecha de la revisión y, si se pide,
 * se tiñen con su color (como el papel de color de las revisiones de rodaje).
 */
export async function exportScreenplayPDF(doc: ScreenplayDocument, { changedOnly = false, titlePage = true, tint = false } = {}) {
  const { jsPDF, GState } = await import("jspdf");
  const a4 = doc.paper === "a4";
  const pdf = new jsPDF({ unit: "pt", format: a4 ? "a4" : "letter" });
  const IN = 72;
  const LINE = 12;
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const RIGHT = 7.5 * IN;
  const layout = layoutOf(doc);
  const multicam = doc.format === "multicam";
  const pages = paginateDocument(doc);
  const scenes = sceneNumberMap(doc);
  const byId = new Map(doc.blocks.map((b) => [b.id, b]));
  const changed = revisionChangedIds(doc);
  const rev = doc.revisions.find((r) => r.id === doc.activeRevisionId);
  const isFirstRound = !rev || rev.id === doc.revisions[0]?.id;
  const revDate = rev ? new Date(rev.date).toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "";
  let first = true;
  const newPage = () => { if (!first) pdf.addPage(); first = false; pdf.setFont("courier", "normal"); pdf.setFontSize(12); pdf.setTextColor(0); };

  if (titlePage && !changedOnly && doc.title.trim()) {
    newPage();
    pdf.setFont("courier", "bold");
    pdf.text(doc.title.toUpperCase(), W / 2, 3.6 * IN, { align: "center" });
    pdf.setFont("courier", "normal");
    if (doc.author.trim()) { pdf.text("Escrito por", W / 2, 4.1 * IN, { align: "center" }); pdf.text(doc.author, W / 2, 4.4 * IN, { align: "center" }); }
    pdf.setFontSize(10);
    pdf.text(`${rev && !isFirstRound ? `Revisión ${rev.name} (${revDate}) · ` : ""}${new Date().toLocaleDateString("es-ES")}`, 1.5 * IN, H - 1 * IN);
  }

  const comic = doc.format === "comic" ? comicNumbering(doc.blocks) : null;
  const draw = (l: PageLine, y: number) => {
    if (!l.text) return;
    const b = byId.get(l.blockId);
    const box = l.col ? undefined : elementBox(doc.format, l.type);
    if (box) {
      // Teatro y cómic: medidas propias del formato.
      const text = box.upper ? l.text.toUpperCase() : l.text;
      pdf.setFont("courier", box.bold && box.italic ? "bolditalic" : box.bold ? "bold" : box.italic ? "italic" : "normal");
      const left = 1.5 * IN + box.indent * 7.2;
      const x = box.align === "center" ? left + (box.width * 7.2) / 2 : box.align === "right" ? left + box.width * 7.2 : left;
      pdf.text(text, x, y, box.align ? { align: box.align } : undefined);
      if (box.underline) { const w = pdf.getTextWidth(text); const x0 = box.align === "center" ? x - w / 2 : x; pdf.line(x0, y + 2, x0 + w, y + 2); }
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(7);
      if (comic && l.first) {
        const n = comic.balloons.get(l.blockId);
        const panels = comic.panels.get(l.blockId);
        const tag = n !== undefined ? (l.type === "caption" ? `${n} · CARTELA` : l.type === "sfx" ? `${n} · SFX` : String(n)) : panels !== undefined ? `${panels} ${panels === 1 ? "viñeta" : "viñetas"}` : "";
        if (tag) pdf.text(tag, left - 6, y - 1, { align: "right" });
      }
      pdf.setFont("courier", "normal"); pdf.setFontSize(12);
      if (b && !isFirstRound && changed.has(b.id) && l.first) pdf.text("*", RIGHT + 0.45 * IN, y);
      return;
    }
    const upper = UPPER.has(l.type) || (multicam && l.type === "action");
    const text = upper ? l.text.toUpperCase() : l.text;
    pdf.setFont("courier", l.type === "sceneHeading" ? "bold" : l.type === "lyrics" || l.type === "sound" || l.type === "music" ? "italic" : "normal");
    if (l.col) {
      const ind = DUAL_INDENT[l.col][l.type] ?? 0;
      pdf.text(text, 1.5 * IN + ind * 7.2, y);
    } else if (l.type === "transition") pdf.text(text, RIGHT, y, { align: "right" });
    else if (l.type === "centered") pdf.text(text, 4.5 * IN, y, { align: "center" });
    else {
      const x = l.type === "character" ? 3.7 : l.type === "parenthetical" ? 3.1 : l.type === "dialogue" ? 2.5 : 1.5;
      pdf.text(text, x * IN, y);
      if (multicam && l.type === "sceneHeading") pdf.line(x * IN, y + 2, x * IN + pdf.getTextWidth(text), y + 2);
    }
    pdf.setFont("courier", "normal");
    if (l.type === "sceneHeading" && l.first) {
      const n = scenes.get(l.blockId);
      if (n) { pdf.text(n, 1.4 * IN - pdf.getTextWidth(n) - 6, y); pdf.text(n, RIGHT + 0.1 * IN, y); }
    }
    if (b && !isFirstRound && changed.has(b.id) && l.first) pdf.text("*", RIGHT + 0.45 * IN, y);
  };

  pages.forEach((page, pi) => {
    if (changedOnly && !page.changed) return;
    newPage();
    const revised = page.changed && rev && !isFirstRound;
    if (revised && tint) {
      pdf.setFillColor(rev.color);
      pdf.setGState(new GState({ opacity: 0.35 }));
      pdf.rect(0, 0, W, H, "F");
      pdf.setGState(new GState({ opacity: 1 }));
    }
    if (revised) {
      pdf.setFontSize(10);
      pdf.text(`Rev. ${rev.name} (${revDate})`, RIGHT - 0.6 * IN, 0.5 * IN + 9, { align: "right" });
      pdf.setFontSize(12);
    }
    if (pi > 0 || changedOnly) pdf.text(`${page.label}.`, RIGHT, 0.5 * IN + 9, { align: "right" });
    page.lines.slice(0, layout.lines + 1).forEach((l, i) => {
      const y = 1 * IN + i * LINE + 9;
      draw(l, y);
      if (l.right) draw(l.right, y);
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
      case "character": out.push((/[a-záéíóúñ]/.test(t) ? `@${t}` : t.toUpperCase()) + (b.dual ? " ^" : "")); break;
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
      // «NOMBRE ^»: diálogo simultáneo con la intervención anterior.
      if (/\^$/.test(line) && blocks.slice(0, -1).some((b) => b.type === "character")) blocks[blocks.length - 1].dual = true;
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

const FDX_TYPES: [BlockType, string][] = [["sceneHeading", "Scene Heading"], ["action", "Action"], ["character", "Character"], ["parenthetical", "Parenthetical"], ["dialogue", "Dialogue"], ["transition", "Transition"], ["shot", "Shot"], ["centered", "General"], ["lyrics", "Lyrics"], ["section", "New Act"], ["note", "General"], ["sound", "Action"], ["music", "Action"], ["synopsis", "General"], ["panel", "Shot"], ["caption", "General"], ["sfx", "Action"]];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");


export function toFDX(doc: ScreenplayDocument) {
  const map = new Map(FDX_TYPES);
  const para = (b: ScriptBlock, pad = "    ") => {
    const align = b.type === "centered" ? ' Alignment="Center"' : "";
    return `${pad}<Paragraph Type="${map.get(b.type) ?? "Action"}"${align}>\n${pad}  <Text>${esc(b.text)}</Text>\n${pad}</Paragraph>`;
  };
  const blocks = doc.blocks.filter((b) => b.type !== "pageBreak");
  const out: string[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    // Diálogo simultáneo: las dos intervenciones van juntas dentro de <DualDialogue>.
    const end = (from: number) => { let k = from + 1; while (k < blocks.length && (blocks[k].type === "dialogue" || blocks[k].type === "parenthetical")) k++; return k; };
    if (b.type === "character") {
      const e1 = end(i);
      if (blocks[e1]?.type === "character" && blocks[e1].dual) {
        const e2 = end(e1);
        const inner = blocks.slice(i, e2).map((x) => para(x, "        ")).join("\n");
        out.push(`    <Paragraph>\n      <DualDialogue>\n${inner}\n      </DualDialogue>\n    </Paragraph>`);
        i = e2 - 1;
        continue;
      }
    }
    out.push(para(b));
  }
  const paras = out.join("\n");
  return `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<FinalDraft DocumentType="Script" Template="No" Version="5">\n  <Content>\n${paras}\n  </Content>\n  <TitlePage>\n    <Content>\n      <Paragraph Alignment="Center"><Text>${esc(doc.title)}</Text></Paragraph>\n      <Paragraph Alignment="Center"><Text>${esc(doc.author)}</Text></Paragraph>\n    </Content>\n  </TitlePage>\n</FinalDraft>\n`;
}

export function exportFDX(doc: ScreenplayDocument) {
  downloadText(`${slug(doc.title)}.fdx`, toFDX(doc), "application/xml;charset=utf-8");
}

export function parseFDX(xml: string): { title: string; author: string; blocks: ScriptBlock[] } {
  const dom = new DOMParser().parseFromString(xml, "application/xml");
  if (dom.querySelector("parsererror")) throw new Error(tt("El archivo .fdx no es un XML válido."));
  const rev = new Map<string, BlockType>(FDX_TYPES.filter(([t]) => !["note", "sound", "music", "synopsis", "centered", "panel", "caption", "sfx"].includes(t)).map(([t, f]) => [f, t]));
  rev.set("General", "action");
  const content = dom.querySelector("FinalDraft > Content");
  const read = (p: Element): ScriptBlock => {
    const text = Array.from(p.querySelectorAll(":scope > Text")).map((t) => t.textContent ?? "").join("");
    const type = rev.get(p.getAttribute("Type") ?? "") ?? (p.getAttribute("Alignment") === "Center" ? "centered" : "action");
    return { id: uid("b"), type, text };
  };
  const blocks: ScriptBlock[] = [];
  for (const p of Array.from(content?.querySelectorAll(":scope > Paragraph") ?? [])) {
    const dd = p.querySelector(":scope > DualDialogue");
    if (!dd) { blocks.push(read(p)); continue; }
    let chars = 0;
    for (const q of Array.from(dd.querySelectorAll(":scope > Paragraph"))) {
      const b = read(q);
      if (b.type === "character" && ++chars === 2) b.dual = true;
      blocks.push(b);
    }
  }
  const tp = Array.from(dom.querySelectorAll("TitlePage Paragraph")).map((p) => p.textContent?.trim() ?? "").filter(Boolean);
  return { title: tp[0] ?? "", author: tp[1] ?? "", blocks };
}

/** Abre un .fountain, .fdx o .txt como guion nuevo. */
export async function importScript(file: File): Promise<ScreenplayDocument> {
  const text = await file.text();
  const parsed = /\.fdx$/i.test(file.name) ? parseFDX(text) : parseFountain(text);
  if (!parsed.blocks.length) throw new Error(tt("No se ha encontrado texto de guion en el archivo."));
  const base = blankDocument(parsed.title || file.name.replace(/\.[^.]+$/, ""));
  return { ...base, author: parsed.author, blocks: parsed.blocks, revisions: [{ ...base.revisions[0], baseline: structuredClone(parsed.blocks) }] };
}
