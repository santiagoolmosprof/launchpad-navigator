/**
 * Markdown y OpenDocument (.odt) para Folio. Todo lo que entra se sanea con el mismo filtro que el resto
 * de importaciones; lo que sale conserva títulos, estilos, listas, tablas, imágenes, notas al pie y saltos.
 */
import { marked } from "marked";
import type { FolioDocument } from "./documents";
import { MARGIN_PX, PAGE_DIMENSIONS_PX } from "./documents";
import { resolveStyle, STYLE_LIST, type StyleDef } from "./styles";
import { splitChrome } from "./pagination";

import { tt } from "@/suite/i18n";
const parseHtml = (html: string) => new DOMParser().parseFromString(html, "text/html").body;

/* ======================= Markdown ======================= */

const mdEscape = (t: string) => t.replace(/([\\`*_[\]<>|])/g, "\\$1");
/** Al principio de un párrafo, «1. », «- » o «# » se leerían como lista o título. */
const mdLead = (t: string) => t.replace(/^(\d+)\.(\s)/, "$1\\.$2").replace(/^([-+#])(\s)/, "\\$1$2");

function mdInline(node: Node, notes: string[]): string {
  if (node.nodeType === Node.TEXT_NODE) return mdEscape((node.textContent ?? "").replace(/\s+/g, " "));
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const inner = () => Array.from(el.childNodes).map((c) => mdInline(c, notes)).join("");
  const wrap = (m: string) => { const t = inner(); if (!t.trim()) return t; const lead = t.match(/^\s*/)![0]; const trail = t.match(/\s*$/)![0]; return `${lead}${m}${t.trim()}${m}${trail}`; };
  // Ecuación: el LaTeX tal cual entre dólares (lo entienden GitHub, Obsidian, Pandoc…).
  if (el.getAttribute("data-math") === "inline") return `$${el.getAttribute("data-latex") ?? el.textContent ?? ""}$`;
  switch (tag) {
    case "br": return "  \n";
    case "strong": case "b": return wrap("**");
    case "em": case "i": return wrap("*");
    case "s": case "del": case "strike": return wrap("~~");
    case "code": return `\`${el.textContent ?? ""}\``;
    case "a": return `[${inner()}](${(el.getAttribute("href") ?? "").replace(/\)/g, "%29")})`;
    case "img": return `![${el.getAttribute("alt") ?? ""}](${el.getAttribute("src") ?? ""})`;
    case "sup":
      if (el.hasAttribute("data-footnote")) { notes.push(el.getAttribute("data-footnote") ?? ""); return `[^${notes.length}]`; }
      return inner();
    default: return inner();
  }
}

function mdBlock(el: HTMLElement, notes: string[], indent = ""): string {
  const tag = el.tagName.toLowerCase();
  const text = () => Array.from(el.childNodes).map((c) => mdInline(c, notes)).join("").trim();
  if (el.hasAttribute("data-page-break")) return "<!-- salto de página -->";
  if (el.getAttribute("data-math") === "block") return `$$${el.getAttribute("data-latex") ?? el.textContent ?? ""}$$`;
  if (el.hasAttribute("data-toc")) return "[TOC]";
  if (/^h[1-3]$/.test(tag)) return `${"#".repeat(Number(tag[1]) + 1)} ${text()}`;
  if (tag === "p") {
    const st = el.getAttribute("data-style");
    if (st === "title") return `# ${text()}`;
    if (st === "subtitle") return `*${text()}*`;
    if (st === "code") return "```\n" + (el.textContent ?? "") + "\n```";
    return mdLead(text());
  }
  if (tag === "blockquote") return Array.from(el.children).map((c) => mdBlock(c as HTMLElement, notes)).join("\n\n").split("\n").map((l) => `> ${l}`.trimEnd()).join("\n");
  if (tag === "hr") return "---";
  if (tag === "ul" || tag === "ol") {
    return Array.from(el.children).filter((li) => li.tagName === "LI").map((li, i) => {
      const marker = tag === "ol" ? `${i + 1}. ` : "- ";
      const parts = Array.from(li.childNodes).map((c) => {
        if (c.nodeType === Node.ELEMENT_NODE && /^(UL|OL)$/.test((c as HTMLElement).tagName)) return "\n" + mdBlock(c as HTMLElement, notes, indent + "   ");
        if (c.nodeType === Node.ELEMENT_NODE && (c as HTMLElement).tagName === "P") return Array.from(c.childNodes).map((x) => mdInline(x, notes)).join("").trim();
        return mdInline(c, notes);
      });
      return `${indent}${marker}${parts.join(" ").replace(/ \n/g, "\n").trim()}`;
    }).join("\n");
  }
  if (tag === "table") {
    const rows = Array.from(el.querySelectorAll("tr")).map((tr) => Array.from(tr.querySelectorAll("th, td")).map((c) => Array.from(c.childNodes).map((x) => mdInline(x, notes)).join(" ").replace(/\n/g, " ").trim() || " "));
    if (!rows.length) return "";
    const cols = Math.max(...rows.map((r) => r.length));
    const line = (r: string[]) => `| ${Array.from({ length: cols }, (_, i) => r[i] ?? " ").join(" | ")} |`;
    return [line(rows[0]!), `|${" --- |".repeat(cols)}`, ...rows.slice(1).map(line)].join("\n");
  }
  if (tag === "img") return mdInline(el, notes);
  if (tag === "div") return Array.from(el.children).map((c) => mdBlock(c as HTMLElement, notes, indent)).filter(Boolean).join("\n\n");
  return text();
}

export function htmlToMarkdown(html: string, title?: string): string {
  const notes: string[] = [];
  const body = parseHtml(html);
  const blocks = Array.from(body.children).map((c) => mdBlock(c as HTMLElement, notes)).filter((b) => b.trim() !== "");
  const head = title && !body.querySelector("h1, p[data-style=title]") ? [`# ${title}`] : [];
  const foot = notes.map((n, i) => `[^${i + 1}]: ${n.replace(/\n/g, " ")}`);
  return [...head, ...blocks, ...(foot.length ? [foot.join("\n")] : [])].join("\n\n") + "\n";
}

/** Markdown → HTML de Folio. Las notas [^n] pasan a notas al pie y «<!-- salto de página -->» a salto. */
export function markdownToHtml(md: string): string {
  const defs = new Map<string, string>();
  const src = md.replace(/\r\n?/g, "\n").replace(/^\[\^([^\]]+)\]:\s*(.+)$/gm, (_, id: string, text: string) => { defs.set(id, text.trim()); return ""; });
  let html = marked.parse(src, { async: false, gfm: true, breaks: false }) as string;
  html = html.replace(/\[\^([^\]]+)\]/g, (m, id: string) => (defs.has(id) ? `<sup data-footnote="${escapeAttr(defs.get(id)!)}"></sup>` : m));
  html = html.replace(/<!--\s*(salto de página|pagebreak|page-break)\s*-->/gi, '<div data-page-break=""></div>');
  html = html.replace(/<p>\[TOC\]<\/p>/g, '<div data-toc=""></div>');
  // Títulos: el «#» de Markdown es el título del documento; ## → Título 1, etc.
  const body = parseHtml(html);
  body.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((h) => {
    const level = Number(h.tagName[1]);
    const next = level === 1 ? null : `h${Math.min(3, level - 1)}`;
    const el = body.ownerDocument.createElement(next ?? "p");
    if (!next) el.setAttribute("data-style", "title");
    el.innerHTML = h.innerHTML;
    h.replaceWith(el);
  });
  body.querySelectorAll("pre").forEach((pre) => {
    const p = body.ownerDocument.createElement("p");
    p.setAttribute("data-style", "code");
    p.innerHTML = (pre.textContent ?? "").replace(/\n$/, "").split("\n").map(escapeText).join("<br>");
    pre.replaceWith(p);
  });
  return body.innerHTML;
}

const escapeText = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (t: string) => escapeText(t).replace(/"/g, "&quot;");
const escapeXml = escapeAttr;

/* ======================= OpenDocument (.odt) ======================= */

const ODT_NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/"';

const ODT_STYLE_NAMES: Record<string, string> = { normal: "Standard", title: tt("Title"), subtitle: "Subtitle", h1: "Heading_20_1", h2: "Heading_20_2", h3: "Heading_20_3", quote: "Quotations", caption: "Caption", code: "Preformatted_20_Text" };
const ODT_DISPLAY: Record<string, string> = { Standard: "Standard", Title: "Title", Subtitle: "Subtitle", Heading_20_1: "Heading 1", Heading_20_2: "Heading 2", Heading_20_3: "Heading 3", Quotations: "Quotations", Caption: "Caption", Preformatted_20_Text: "Preformatted Text" };

const odtFont = (f: string) => f.split(",")[0]!.replace(/["']/g, "").trim() || "Liberation Sans";

function odtStyle(name: string, d: StyleDef, extra = "") {
  const al = d.align ? ` fo:text-align="${d.align === "left" ? "start" : d.align === "right" ? "end" : d.align}"` : "";
  return `<style:style style:name="${name}" style:display-name="${ODT_DISPLAY[name] ?? name}" style:family="paragraph"${name !== "Standard" ? ' style:parent-style-name="Standard"' : ""}${name.startsWith("Heading") ? ` style:default-outline-level="${name.slice(-1)}"` : ""}>`
    + `<style:paragraph-properties fo:margin-top="${d.before}pt" fo:margin-bottom="${d.after}pt"${al}${extra}/>`
    + `<style:text-properties style:font-name="${escapeXml(odtFont(d.font))}" fo:font-family="${escapeXml(odtFont(d.font))}" fo:font-size="${d.size}pt" fo:color="${d.color.slice(0, 7)}" fo:font-weight="${d.bold ? "bold" : "normal"}" fo:font-style="${d.italic ? "italic" : "normal"}"${d.upper ? ' fo:text-transform="uppercase"' : ""}/></style:style>`;
}

function odtFields(text: string, title: string) {
  const date = new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  return text.split(/(\{página\}|\{páginas\})/).filter(Boolean).map((p) => p === "{página}" ? '<text:page-number text:select-page="current"/>' : p === "{páginas}" ? "<text:page-count/>" : escapeXml(p.replace(/\{título\}/g, title).replace(/\{fecha\}/g, date))).join("");
}

export async function exportOdt(doc: FolioDocument): Promise<Blob> {
  const zip = await buildOdtZip(doc);
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.oasis.opendocument.text" });
}

/** El .odt en bytes (para pruebas y para otras apps). */
export async function exportOdtBytes(doc: FolioDocument): Promise<Uint8Array> {
  return (await buildOdtZip(doc)).generateAsync({ type: "uint8array" });
}

async function buildOdtZip(doc: FolioDocument) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  zip.file("mimetype", "application/vnd.oasis.opendocument.text", { compression: "STORE" });
  const body = parseHtml(doc.content);
  const auto = new Map<string, string>(); // propiedades → nombre de estilo automático
  const autoStyle = (family: "text" | "paragraph", props: string) => {
    const k = `${family}|${props}`;
    if (!auto.has(k)) auto.set(k, `${family === "text" ? "T" : "P"}${auto.size + 1}`);
    return auto.get(k)!;
  };
  const pictures: { path: string; data: Uint8Array; mime: string }[] = [];
  let noteN = 0;

  const inline = (node: Node, props: string[] = []): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = escapeXml(node.textContent ?? "").replace(/ {2,}/g, (m) => ` <text:s text:c="${m.length - 1}"/>`).replace(/\t/g, "<text:tab/>");
      return props.length ? `<text:span text:style-name="${autoStyle("text", props.join(" "))}">${t}</text:span>` : t;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const next = [...props];
    if (tag === "strong" || tag === "b") next.push('fo:font-weight="bold"');
    if (tag === "em" || tag === "i") next.push('fo:font-style="italic"');
    if (tag === "u") next.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
    if (tag === "s" || tag === "del" || tag === "strike") next.push('style:text-line-through-style="solid"');
    if (el.style.color && /^#|rgb/.test(el.style.color)) next.push(`fo:color="${cssHex(el.style.color)}"`);
    if (el.style.fontSize) next.push(`fo:font-size="${parseFloat(el.style.fontSize) * (el.style.fontSize.endsWith("px") ? 0.75 : 1)}pt"`);
    if (el.style.backgroundColor) next.push(`fo:background-color="${cssHex(el.style.backgroundColor)}"`);
    const kids = () => Array.from(el.childNodes).map((c) => inline(c, next)).join("");
    if (tag === "br") return "<text:line-break/>";
    if (tag === "a") return `<text:a xlink:type="simple" xlink:href="${escapeXml(el.getAttribute("href") ?? "")}">${kids()}</text:a>`;
    if (tag === "sup" && el.hasAttribute("data-footnote")) {
      noteN += 1;
      return `<text:note text:id="ftn${noteN}" text:note-class="footnote"><text:note-citation>${noteN}</text:note-citation><text:note-body><text:p text:style-name="Footnote">${escapeXml(el.getAttribute("data-footnote") ?? "")}</text:p></text:note-body></text:note>`;
    }
    if (tag === "img") return image(el);
    return kids();
  };
  const image = (el: HTMLElement) => {
    const m = /^data:(image\/(png|jpeg|gif|webp));base64,(.*)$/i.exec(el.getAttribute("src") ?? "");
    if (!m) return "";
    const bin = atob(m[3]!); const data = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
    const path = `Pictures/img${pictures.length + 1}.${m[2] === "jpeg" ? "jpg" : m[2]}`;
    pictures.push({ path, data, mime: m[1]! });
    const pw = Number(el.getAttribute("width")) || 600, ph = Number(el.getAttribute("height"));
    const w = Math.min(16, pw / 37.8);
    const h = ph ? (ph * w) / pw : w * 0.6;
    return `<draw:frame draw:name="Imagen${pictures.length}" text:anchor-type="as-char" svg:width="${w.toFixed(2)}cm" svg:height="${h.toFixed(2)}cm"><draw:image xlink:href="${path}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`;
  };
  const para = (el: HTMLElement, styleName: string) => {
    const props: string[] = [];
    if (el.style.textAlign) props.push(`fo:text-align="${el.style.textAlign === "left" ? "start" : el.style.textAlign === "right" ? "end" : el.style.textAlign}"`);
    if (el.style.marginLeft) props.push(`fo:margin-left="${parseFloat(el.style.marginLeft) * 0.75}pt"`);
    const name = props.length ? autoStyle("paragraph", `${styleName}|${props.join(" ")}`) : styleName;
    return `<text:p text:style-name="${name}">${Array.from(el.childNodes).map((c) => inline(c)).join("")}</text:p>`;
  };
  const block = (el: HTMLElement): string => {
    const tag = el.tagName.toLowerCase();
    // Salto: párrafo vacío diminuto que empieza página nueva.
    if (el.hasAttribute("data-page-break")) return '<text:p text:style-name="PageBreak"/>';
    if (el.hasAttribute("data-toc")) {
      const entries = Array.from(body.querySelectorAll("h1, h2, h3")).map((h) => `<text:p text:style-name="Contents_20_${h.tagName[1]}">${escapeXml(h.textContent ?? "")}</text:p>`).join("");
      return `<text:table-of-content text:name="Índice" text:protected="true"><text:table-of-content-source text:outline-level="3"><text:index-title-template>Índice</text:index-title-template></text:table-of-content-source><text:index-body><text:index-title text:name="Índice"><text:p text:style-name="Heading_20_2">Índice</text:p></text:index-title>${entries}</text:index-body></text:table-of-content>`;
    }
    if (/^h[1-3]$/.test(tag)) return `<text:h text:style-name="Heading_20_${tag[1]}" text:outline-level="${tag[1]}">${Array.from(el.childNodes).map((c) => inline(c)).join("")}</text:h>`;
    if (tag === "p") {
      const script = el.getAttribute("data-script");
      const st = ODT_STYLE_NAMES[el.getAttribute("data-style") ?? "normal"] ?? "Standard";
      return para(el, script ? "Script" : st);
    }
    if (tag === "blockquote") return Array.from(el.children).map((c) => (c.tagName === "P" ? para(c as HTMLElement, "Quotations") : block(c as HTMLElement))).join("");
    if (tag === "hr") return '<text:p text:style-name="HorizontalLine"/>';
    if (tag === "ul" || tag === "ol") {
      const items = Array.from(el.children).filter((li) => li.tagName === "LI").map((li) => {
        const parts = Array.from(li.childNodes).map((c) => {
          if (c.nodeType !== Node.ELEMENT_NODE) return (c.textContent ?? "").trim() ? `<text:p text:style-name="Standard">${inline(c)}</text:p>` : "";
          const e = c as HTMLElement;
          return e.tagName === "P" ? para(e, "List_20_Contents") : /^(UL|OL)$/.test(e.tagName) ? block(e) : `<text:p text:style-name="Standard">${inline(e)}</text:p>`;
        }).join("");
        return `<text:list-item>${parts || '<text:p text:style-name="Standard"/>'}</text:list-item>`;
      }).join("");
      return `<text:list text:style-name="${tag === "ol" ? "Numbering" : "Bullets"}">${items}</text:list>`;
    }
    if (tag === "table") {
      const rows = Array.from(el.querySelectorAll("tr"));
      const cols = Math.max(1, ...rows.map((r) => r.querySelectorAll("th, td").length));
      const cells = (r: Element) => Array.from(r.querySelectorAll("th, td")).map((c) => {
        const ps = Array.from(c.children).filter((x) => x.tagName === "P");
        const content = ps.length ? ps.map((p) => para(p as HTMLElement, c.tagName === "TH" ? "TableHeading" : "TableContents")).join("") : `<text:p text:style-name="${c.tagName === "TH" ? "TableHeading" : "TableContents"}">${inline(c)}</text:p>`;
        return `<table:table-cell table:style-name="Cell" office:value-type="string">${content}</table:table-cell>`;
      }).join("");
      return `<table:table table:name="Tabla${Math.random().toString(36).slice(2, 7)}" table:style-name="Table"><table:table-column table:number-columns-repeated="${cols}"/>${rows.map((r) => `<table:table-row>${cells(r)}</table:table-row>`).join("")}</table:table>`;
    }
    if (tag === "img") return `<text:p text:style-name="Standard">${image(el)}</text:p>`;
    if (tag === "div") return Array.from(el.children).map((c) => block(c as HTMLElement)).join("");
    return `<text:p text:style-name="Standard">${inline(el)}</text:p>`;
  };
  const text = Array.from(body.children).map((c) => block(c as HTMLElement)).join("");

  const autoXml = [...auto.entries()].map(([k, name]) => {
    const [family, rest] = k.split(/\|(.*)/s) as [string, string];
    if (family === "text") return `<style:style style:name="${name}" style:family="text"><style:text-properties ${rest}/></style:style>`;
    const [parent, props] = rest.split(/\|(.*)/s) as [string, string];
    return `<style:style style:name="${name}" style:family="paragraph" style:parent-style-name="${parent}"><style:paragraph-properties ${props}/></style:style>`;
  }).join("");

  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${ODT_NS} office:version="1.3"><office:automatic-styles>${autoXml}<style:style style:name="PageBreak" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:break-before="page" fo:margin-top="0pt" fo:margin-bottom="0pt"/><style:text-properties fo:font-size="1pt"/></style:style><style:style style:name="Table" style:family="table"><style:table-properties style:width="100%" table:align="margins"/></style:style><style:style style:name="Cell" style:family="table-cell"><style:table-cell-properties fo:padding="0.1cm" fo:border="0.5pt solid #cbd5e1"/></style:style></office:automatic-styles><office:body><office:text>${text}</office:text></office:body></office:document-content>`;

  const ps = doc.pageSettings;
  const dim = PAGE_DIMENSIONS_PX[ps.size];
  const [pw, ph] = ps.orientation === "landscape" ? [dim.height, dim.width] : [dim.width, dim.height];
  const cm = (px: number) => `${(px / 37.795).toFixed(2)}cm`;
  const margin = cm(MARGIN_PX[ps.margins].value);
  const chrome = (t?: string) => t?.trim() ? `<text:p text:style-name="HeaderFooter">${splitChrome(t).map((x) => odtFields(x, doc.title)).join("<text:tab/>")}</text:p>` : "";
  const named = STYLE_LIST.map((x) => odtStyle(ODT_STYLE_NAMES[x.id]!, resolveStyle(x.id, doc.styles), x.id === "quote" ? ' fo:margin-left="1cm"' : x.id === "code" ? ' fo:background-color="#f3f4f7" fo:padding="0.15cm"' : "")).join("");
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${ODT_NS} office:version="1.3"><office:styles>${named}`
    + `<style:style style:name="Script" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-top="0pt" fo:margin-bottom="0pt"/><style:text-properties style:font-name="Courier New" fo:font-family="'Courier New'" fo:font-size="12pt"/></style:style>`
    + `<style:style style:name="Footnote" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="9pt"/></style:style>`
    + `<style:style style:name="List_20_Contents" style:display-name="List Contents" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="2pt"/></style:style>`
    + `<style:style style:name="TableContents" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0pt" fo:margin-top="0pt"/></style:style>`
    + `<style:style style:name="TableHeading" style:family="paragraph" style:parent-style-name="TableContents"><style:text-properties fo:font-weight="bold"/></style:style>`
    + `<style:style style:name="HorizontalLine" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:border-bottom="0.5pt solid #cbd5e1" fo:padding="0cm" fo:margin-bottom="8pt"/></style:style>`
    + `<style:style style:name="HeaderFooter" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0pt"><style:tab-stops><style:tab-stop style:position="${cm((pw - 2 * MARGIN_PX[ps.margins].value) / 2)}" style:type="center"/><style:tab-stop style:position="${cm(pw - 2 * MARGIN_PX[ps.margins].value)}" style:type="right"/></style:tab-stops></style:paragraph-properties><style:text-properties fo:font-size="9pt" fo:color="#6b6b72"/></style:style>`
    + ["1", "2", "3"].map((l) => `<style:style style:name="Contents_20_${l}" style:display-name="Contents ${l}" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-left="${(Number(l) - 1) * 0.5}cm" fo:margin-bottom="2pt"/></style:style>`).join("")
    + `<text:list-style style:name="Bullets"><text:list-level-style-bullet text:level="1" text:bullet-char="•"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-0.5cm" fo:margin-left="1cm"/></style:list-level-properties></text:list-level-style-bullet><text:list-level-style-bullet text:level="2" text:bullet-char="◦"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-0.5cm" fo:margin-left="1.6cm"/></style:list-level-properties></text:list-level-style-bullet></text:list-style>`
    + `<text:list-style style:name="Numbering"><text:list-level-style-number text:level="1" style:num-suffix="." style:num-format="1"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-0.5cm" fo:margin-left="1cm"/></style:list-level-properties></text:list-level-style-number><text:list-level-style-number text:level="2" style:num-suffix="." style:num-format="a"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-0.5cm" fo:margin-left="1.6cm"/></style:list-level-properties></text:list-level-style-number></text:list-style>`
    + `</office:styles><office:automatic-styles><style:page-layout style:name="Page"><style:page-layout-properties fo:page-width="${cm(pw)}" fo:page-height="${cm(ph)}" style:print-orientation="${ps.orientation}" fo:margin-top="${ps.header?.trim() ? "1cm" : margin}" fo:margin-bottom="${ps.footer?.trim() ? "1cm" : margin}" fo:margin-left="${margin}" fo:margin-right="${margin}"/><style:header-style><style:header-footer-properties fo:min-height="0cm" fo:margin-bottom="0.6cm"/></style:header-style><style:footer-style><style:header-footer-properties fo:min-height="0cm" fo:margin-top="0.6cm"/></style:footer-style></style:page-layout></office:automatic-styles>`
    + `<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="Page">${ps.header?.trim() ? `<style:header>${chrome(ps.header)}</style:header>${ps.differentFirst ? "<style:header-first/>" : ""}` : ""}${ps.footer?.trim() ? `<style:footer>${chrome(ps.footer)}</style:footer>${ps.differentFirst ? "<style:footer-first/>" : ""}` : ""}</style:master-page></office:master-styles></office:document-styles>`;

  const meta = `<?xml version="1.0" encoding="UTF-8"?><office:document-meta ${ODT_NS} office:version="1.3"><office:meta><meta:generator>Atelier Folio</meta:generator><dc:title>${escapeXml(doc.title)}</dc:title></office:meta></office:document-meta>`;
  const manifest = `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>${pictures.map((p) => `<manifest:file-entry manifest:full-path="${p.path}" manifest:media-type="${p.mime}"/>`).join("")}</manifest:manifest>`;
  zip.file("content.xml", content);
  zip.file("styles.xml", styles);
  zip.file("meta.xml", meta);
  zip.file("META-INF/manifest.xml", manifest);
  for (const p of pictures) zip.file(p.path, p.data);
  return zip;
}

function cssHex(c: string) {
  const m = c.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (m) return `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("")}`;
  return /^#[0-9a-f]{3,8}$/i.test(c) ? c.slice(0, 7) : "#000000";
}

/** .odt → HTML de Folio (títulos, negrita/cursiva/subrayado, listas, tablas, imágenes, notas, saltos). */
export async function importOdt(data: ArrayBuffer | Uint8Array): Promise<{ title: string; html: string }> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(data);
  const contentXml = await zip.file("content.xml")?.async("string");
  if (!contentXml) throw new Error(tt("El archivo .odt está dañado (falta content.xml)."));
  const xml = new DOMParser().parseFromString(contentXml, "application/xml");
  if (xml.querySelector("parsererror")) throw new Error(tt("El archivo .odt está dañado."));
  const stylesXml = await zip.file("styles.xml")?.async("string");
  const NS_STYLE = "urn:oasis:names:tc:opendocument:xmlns:style:1.0";
  const NS_FO = "urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0";
  const NS_TEXT = "urn:oasis:names:tc:opendocument:xmlns:text:1.0";
  const NS_XLINK = "http://www.w3.org/1999/xlink";
  // Estilos (automáticos y con nombre): qué marcas aplica cada uno y de qué estilo hereda.
  const styleInfo = new Map<string, { parent?: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; breakBefore?: boolean; align?: string; listNumbered?: boolean }>();
  const readStyles = (doc: Document) => {
    for (const s of Array.from(doc.getElementsByTagNameNS(NS_STYLE, "style"))) {
      const tp = s.getElementsByTagNameNS(NS_STYLE, "text-properties")[0];
      const pp = s.getElementsByTagNameNS(NS_STYLE, "paragraph-properties")[0];
      styleInfo.set(s.getAttributeNS(NS_STYLE, "name") ?? "", {
        parent: s.getAttributeNS(NS_STYLE, "parent-style-name") ?? undefined,
        bold: tp?.getAttributeNS(NS_FO, "font-weight") === "bold" || undefined,
        italic: tp?.getAttributeNS(NS_FO, "font-style") === "italic" || undefined,
        underline: (tp?.getAttributeNS(NS_STYLE, "text-underline-style") ?? "none") !== "none" || undefined,
        strike: (tp?.getAttributeNS(NS_STYLE, "text-line-through-style") ?? "none") !== "none" || undefined,
        breakBefore: pp?.getAttributeNS(NS_FO, "break-before") === "page" || undefined,
        align: pp?.getAttributeNS(NS_FO, "text-align") ?? undefined,
      });
    }
    for (const l of Array.from(doc.getElementsByTagNameNS(NS_TEXT, "list-style"))) {
      const first = l.firstElementChild;
      styleInfo.set(`list:${l.getAttributeNS(NS_STYLE, "name")}`, { listNumbered: first?.localName === "list-level-style-number" });
    }
  };
  if (stylesXml) readStyles(new DOMParser().parseFromString(stylesXml, "application/xml"));
  readStyles(xml);
  const info = (name: string | null) => {
    const out: Record<string, unknown> = {};
    let n = name; let guard = 0;
    while (n && guard++ < 10) { const s = styleInfo.get(n); if (!s) break; for (const [k, v] of Object.entries(s)) if (v !== undefined && out[k] === undefined && k !== "parent") out[k] = v; n = s.parent ?? null; }
    return out as { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; breakBefore?: boolean; align?: string };
  };
  const namedStyle = (name: string | null): string | null => {
    let n = name; let guard = 0;
    while (n && guard++ < 10) {
      const k = n.replace(/_20_/g, " ").toLowerCase();
      if (k === "title") return "title";
      if (k === "subtitle") return "subtitle";
      if (k === "caption") return "caption";
      if (k === "preformatted text") return "code";
      if (k === "quotations") return "quote";
      n = styleInfo.get(n)?.parent ?? null;
    }
    return null;
  };
  const images = new Map<string, string>();
  for (const path of Object.keys(zip.files).filter((p) => /^Pictures\/.+\.(png|jpe?g|gif|webp)$/i.test(p))) {
    const ext = path.split(".").pop()!.toLowerCase();
    images.set(path, `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${await zip.file(path)!.async("base64")}`);
  }
  const inline = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return escapeText(n.textContent ?? "");
    if (n.nodeType !== Node.ELEMENT_NODE) return "";
    const el = n as Element;
    const kids = () => Array.from(el.childNodes).map(inline).join("");
    switch (el.localName) {
      case "s": return " ".repeat(Number(el.getAttributeNS(NS_TEXT, "c") ?? 1));
      case "tab": return "\t";
      case "line-break": return "<br>";
      case "a": return `<a href="${escapeAttr(el.getAttributeNS(NS_XLINK, "href") ?? "")}">${kids()}</a>`;
      case "note": {
        const body = el.getElementsByTagNameNS(NS_TEXT, "note-body")[0];
        return `<sup data-footnote="${escapeAttr((body?.textContent ?? "").trim())}"></sup>`;
      }
      case "frame": {
        const img = el.getElementsByTagNameNS("urn:oasis:names:tc:opendocument:xmlns:drawing:1.0", "image")[0];
        const src = images.get(img?.getAttributeNS(NS_XLINK, "href") ?? "");
        return src ? `<img src="${src}" alt="">` : "";
      }
      case "span": {
        const s = info(el.getAttributeNS(NS_TEXT, "style-name"));
        let h = kids();
        if (s.bold) h = `<strong>${h}</strong>`;
        if (s.italic) h = `<em>${h}</em>`;
        if (s.underline) h = `<u>${h}</u>`;
        if (s.strike) h = `<s>${h}</s>`;
        return h;
      }
      case "bookmark": case "bookmark-start": case "bookmark-end": case "soft-page-break": case "annotation": return "";
      default: return kids();
    }
  };
  const blocks = (parent: Element): string => Array.from(parent.children).map((el) => {
    const sname = el.getAttributeNS(NS_TEXT, "style-name");
    const s = info(sname);
    const brk = s.breakBefore ? '<div data-page-break=""></div>' : "";
    const align = s.align && s.align !== "start" && s.align !== "left" ? ` style="text-align: ${s.align === "end" ? "right" : s.align}"` : "";
    const wrapMarks = (h: string) => { let x = h; if (s.bold) x = `<strong>${x}</strong>`; if (s.italic) x = `<em>${x}</em>`; return x; };
    switch (el.localName) {
      case "h": {
        const level = Math.min(3, Math.max(1, Number(el.getAttributeNS(NS_TEXT, "outline-level") ?? 1)));
        return `${brk}<h${level}${align}>${Array.from(el.childNodes).map(inline).join("")}</h${level}>`;
      }
      case "p": {
        const named = namedStyle(sname);
        const content = Array.from(el.childNodes).map(inline).join("");
        if (brk && !content.trim()) return brk;
        if (named === "quote") return `${brk}<blockquote><p>${content}</p></blockquote>`;
        return `${brk}<p${named ? ` data-style="${named}"` : ""}${align}>${named ? content : wrapMarks(content)}</p>`;
      }
      case "list": {
        const numbered = styleInfo.get(`list:${sname}`)?.listNumbered;
        const tag = numbered ? "ol" : "ul";
        return `<${tag}>${Array.from(el.children).filter((li) => li.localName === "list-item").map((li) => `<li>${blocks(li)}</li>`).join("")}</${tag}>`;
      }
      case "table": {
        const rows = Array.from(el.getElementsByTagNameNS("urn:oasis:names:tc:opendocument:xmlns:table:1.0", "table-row"));
        return `<table><tbody>${rows.map((r) => `<tr>${Array.from(r.children).filter((c) => c.localName === "table-cell").map((c) => `<td>${blocks(c) || "<p></p>"}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
      }
      case "table-of-content": return '<div data-toc=""></div>';
      case "section": return blocks(el);
      default: return "";
    }
  }).join("");
  const office = xml.getElementsByTagNameNS("urn:oasis:names:tc:opendocument:xmlns:office:1.0", "text")[0];
  if (!office) throw new Error(tt("El archivo .odt no contiene texto."));
  const metaXml = await zip.file("meta.xml")?.async("string");
  const title = metaXml ? (new DOMParser().parseFromString(metaXml, "application/xml").getElementsByTagNameNS("http://purl.org/dc/elements/1.1/", "title")[0]?.textContent ?? "") : "";
  return { title, html: blocks(office) };
}
