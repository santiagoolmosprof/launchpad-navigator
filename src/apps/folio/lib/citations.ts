
import { tt } from "@/suite/i18n";/**
 * Citas y bibliografía. Cada documento guarda sus fuentes y un estilo (APA 7, Chicago autor-fecha,
 * MLA 9 o IEEE). Las citas del texto y la bibliografía se recalculan solas cuando cambian las fuentes,
 * el estilo o el orden de las citas (IEEE numera por orden de aparición).
 */

export type SourceType = "book" | "article" | "chapter" | "web" | "thesis" | "report";
export type CiteStyle = "apa" | "chicago" | "mla" | "ieee";

export interface Person { family: string; given: string }
export interface Source {
  id: string;
  type: SourceType;
  authors: Person[];
  editors?: Person[];
  title: string;
  /** Revista, libro (en un capítulo) o sitio web. */
  container?: string;
  publisher?: string;
  place?: string;
  year?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  edition?: string;
  url?: string;
  doi?: string;
  /** Fecha de consulta (web), AAAA-MM-DD. */
  accessed?: string;
}

/** Trozo de texto de una referencia (en cursiva o no). */
export interface Seg { t: string; i?: boolean }

export const STYLE_NAMES: Record<CiteStyle, string> = { apa: tt("APA 7.ª ed."), chicago: tt("Chicago (autor-fecha)"), mla: tt("MLA 9.ª ed."), ieee: tt("IEEE (numérico)") };
export const TYPE_NAMES: Record<SourceType, string> = { book: tt("Libro"), article: tt("Artículo de revista"), chapter: tt("Capítulo de libro"), web: tt("Página web"), thesis: tt("Tesis"), report: tt("Informe") };
export const BIB_TITLE: Record<CiteStyle, string> = { apa: "Referencias", chicago: "Bibliografía", mla: "Obras citadas", ieee: "Referencias" };

const initials = (given: string) => given.split(/[\s-]+/).filter(Boolean).map((g) => `${g[0]!.toUpperCase()}.`).join(" ");
const yearOf = (s: Source) => s.year?.trim() || "s. f.";
const end = (t: string) => (/[.?!]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);
const doiUrl = (s: Source) => (s.doi ? `https://doi.org/${s.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}` : s.url ?? "");
const ed = (s: Source) => (s.edition && s.edition !== "1" ? `${s.edition.replace(/\D+$/, "")}.ª ed.` : "");
const pp = (p?: string) => (p ? p.replace(/-+/g, "–") : "");

function joinNames(names: string[], conj = "y", serialComma = false) {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} ${conj} ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}${serialComma ? "," : ""} ${conj} ${names.at(-1)}`;
}

/* ---------- Citas en el texto ---------- */

function shortAuthors(s: Source, style: CiteStyle) {
  const a = s.authors.filter((x) => x.family || x.given);
  if (!a.length) return s.title.split(/\s+/).slice(0, 4).join(" ");
  const fam = a.map((x) => x.family || x.given);
  if (style === "mla") return a.length >= 3 ? `${fam[0]} et al.` : joinNames(fam);
  if (style === "chicago") return a.length >= 4 ? `${fam[0]} et al.` : joinNames(fam);
  return a.length >= 3 ? `${fam[0]} et al.` : joinNames(fam);
}

/**
 * Texto de una cita: «(Pérez y López, 2020, p. 23)», «(Pérez 2020, 23)», «(Pérez 23)» o «[3]».
 * `numbers` da el número de cada fuente en IEEE.
 */
export function citeLabel(style: CiteStyle, cited: Source[], locator = "", numbers?: Map<string, number>): string {
  if (!cited.length) return style === "ieee" ? "[?]" : "(fuente desconocida)";
  const loc = locator.trim();
  if (style === "ieee") {
    const ns = cited.map((s) => numbers?.get(s.id) ?? 0).sort((a, b) => a - b);
    return `[${ns.join(", ")}${loc ? `, ${/^\d/.test(loc) ? `p. ${loc}` : loc}` : ""}]`;
  }
  const parts = cited.map((s, i) => {
    const last = i === cited.length - 1;
    const where = last && loc ? loc : "";
    if (style === "apa") return `${shortAuthors(s, style)}, ${yearOf(s)}${where ? `, ${/^\d/.test(where) ? (/[-–]/.test(where) ? "pp. " : "p. ") : ""}${pp(where)}` : ""}`;
    if (style === "chicago") return `${shortAuthors(s, style)} ${yearOf(s)}${where ? `, ${pp(where)}` : ""}`;
    return `${shortAuthors(s, style)}${where ? ` ${pp(where)}` : ""}`;
  });
  return `(${parts.join("; ")})`;
}

/* ---------- Referencias ---------- */

function apaAuthors(list: Person[]) {
  const names = list.map((p) => (p.family ? `${p.family}${p.given ? `, ${initials(p.given)}` : ""}` : p.given));
  if (names.length > 20) return `${names.slice(0, 19).join(", ")}, … ${names.at(-1)}`;
  return joinNames(names, "y");
}
const givenFirst = (p: Person) => [p.given, p.family].filter(Boolean).join(" ");
const familyFirst = (p: Person) => (p.family ? `${p.family}${p.given ? `, ${p.given}` : ""}` : p.given);
function fullAuthors(list: Person[], max = 10) {
  if (!list.length) return "";
  if (list.length > max) return `${familyFirst(list[0]!)} et al.`;
  return joinNames([familyFirst(list[0]!), ...list.slice(1).map(givenFirst)], "y", list.length > 2);
}
const ieeeName = (p: Person) => [initials(p.given), p.family].filter(Boolean).join(" ");

/** Una referencia de la bibliografía, en trozos (para poner los títulos en cursiva). */
export function reference(style: CiteStyle, s: Source): Seg[] {
  const out: Seg[] = [];
  const add = (t: string, i = false) => { if (t) out.push(i ? { t, i } : { t }); };
  const link = doiUrl(s);
  const edS = ed(s);
  if (style === "apa") {
    const who = apaAuthors(s.authors);
    add(who ? `${end(who)} ` : "");
    add(`(${yearOf(s)}). `);
    if (s.type === "article") {
      add(`${end(s.title)} `);
      if (s.container) { add(s.container, true); if (s.volume) { add(", "); add(s.volume, true); } if (s.issue) add(`(${s.issue})`); if (s.pages) add(`, ${pp(s.pages)}`); add(". "); }
    } else if (s.type === "chapter") {
      add(`${end(s.title)} `);
      const eds = (s.editors ?? []).map((e) => [initials(e.given), e.family].filter(Boolean).join(" "));
      add(`En ${eds.length ? `${joinNames(eds)} (${eds.length > 1 ? "Eds." : "Ed."}), ` : ""}`);
      add(s.container ?? "", true);
      const extra = [edS, s.pages ? `pp. ${pp(s.pages)}` : ""].filter(Boolean).join(", ");
      add(`${extra ? ` (${extra})` : ""}. `);
      add(s.publisher ? `${end(s.publisher)} ` : "");
    } else if (s.type === "web") {
      add(s.title, true); add(". ");
      add(s.container ? `${end(s.container)} ` : "");
    } else {
      add(s.title, true);
      const extra = [edS, s.type === "thesis" ? "Tesis doctoral" : s.type === "report" ? "Informe" : ""].filter(Boolean).join(", ");
      add(`${extra ? ` (${extra})` : ""}. `);
      add(s.publisher ? `${end(s.publisher)} ` : "");
    }
    add(link);
  } else if (style === "chicago") {
    const who = fullAuthors(s.authors);
    add(who ? `${end(who)} ` : "");
    add(`${yearOf(s)}. `);
    if (s.type === "article") {
      add(`«${end(s.title).replace(/\.$/, "")}». `);
      if (s.container) { add(s.container, true); add(`${s.volume ? ` ${s.volume}` : ""}${s.issue ? ` (${s.issue})` : ""}${s.pages ? `: ${pp(s.pages)}` : ""}. `); }
    } else if (s.type === "chapter") {
      add(`«${end(s.title).replace(/\.$/, "")}». En `); add(s.container ?? "", true);
      const eds = (s.editors ?? []).map(givenFirst);
      add(`${eds.length ? `, editado por ${joinNames(eds)}` : ""}${s.pages ? `, ${pp(s.pages)}` : ""}. `);
      add([s.place, s.publisher].filter(Boolean).join(": ") ? `${[s.place, s.publisher].filter(Boolean).join(": ")}. ` : "");
    } else if (s.type === "web") {
      add(`«${end(s.title).replace(/\.$/, "")}». `); add(s.container ? `${end(s.container)} ` : "");
    } else {
      add(s.title, true); add(". ");
      add(edS ? `${edS} ` : "");
      add([s.place, s.publisher].filter(Boolean).join(": ") ? `${[s.place, s.publisher].filter(Boolean).join(": ")}. ` : "");
    }
    add(link ? `${link}.` : "");
  } else if (style === "mla") {
    const a = s.authors;
    const who = a.length >= 3 ? `${familyFirst(a[0]!)}, et al` : fullAuthors(a);
    add(who ? `${end(who)} ` : "");
    if (s.type === "article" || s.type === "chapter" || s.type === "web") {
      add(`«${end(s.title).replace(/\.$/, "")}». `);
      if (s.container) { add(s.container, true); add(", "); }
      const bits = [s.type === "article" && s.volume ? `vol. ${s.volume}` : "", s.type === "article" && s.issue ? `n.º ${s.issue}` : "", s.type !== "article" ? s.publisher ?? "" : "", s.year ?? "", s.pages ? `pp. ${pp(s.pages)}` : ""].filter(Boolean);
      add(`${bits.join(", ")}. `);
    } else {
      add(s.title, true); add(". ");
      const bits = [edS, s.publisher ?? "", s.year ?? ""].filter(Boolean);
      add(bits.length ? `${bits.join(", ")}. ` : "");
    }
    add(link ? `${link.replace(/^https?:\/\//, "")}.` : "");
    if (s.type === "web" && s.accessed) add(` Consultado el ${s.accessed}.`);
  } else {
    const names = s.authors.length > 6 ? `${ieeeName(s.authors[0]!)} et al.` : joinNames(s.authors.map(ieeeName));
    add(names ? `${names}, ` : "");
    if (s.type === "article") {
      add(`«${s.title.replace(/[.]$/, "")}», `); add(s.container ?? "", true);
      add(`${s.volume ? `, vol. ${s.volume}` : ""}${s.issue ? `, n.º ${s.issue}` : ""}${s.pages ? `, pp. ${pp(s.pages)}` : ""}${s.year ? `, ${s.year}` : ""}. `);
    } else if (s.type === "chapter") {
      add(`«${s.title.replace(/[.]$/, "")}», en `); add(s.container ?? "", true);
      add(`${s.place || s.publisher ? `. ${[s.place, s.publisher].filter(Boolean).join(": ")}` : ""}${s.year ? `, ${s.year}` : ""}${s.pages ? `, pp. ${pp(s.pages)}` : ""}. `);
    } else if (s.type === "web") {
      add(`«${s.title.replace(/[.]$/, "")}». `); add(s.container ? `${s.container}. ` : "");
      add(link ? `Disponible en: ${link}` : ""); add(s.accessed ? ` (consultado el ${s.accessed}).` : "");
      return out;
    } else {
      add(s.title, true); add(`${edS ? `, ${edS}` : ""}. `);
      add(`${[s.place, s.publisher].filter(Boolean).join(": ")}${s.year ? `, ${s.year}` : ""}. `);
    }
    add(link ? `doi o URL: ${link}` : "");
  }
  // Limpieza: dobles espacios y puntos.
  const segsOut = out.map((x) => ({ ...x, t: x.t.replace(/\s{2,}/g, " ").replace(/\.\.(?!\.)/g, ".") })).filter((x) => x.t);
  const last = segsOut.at(-1);
  if (last) last.t = last.t.trimEnd();
  return segsOut.filter((x) => x.t);
}

const sortKey = (s: Source) => `${(s.authors[0]?.family || s.authors[0]?.given || s.title).toLocaleLowerCase("es")} ${yearOf(s)} ${s.title.toLocaleLowerCase("es")}`;

/** Fuentes citadas en el orden de su primera cita. */
export function citedOrder(citations: string[][]): string[] {
  const seen: string[] = [];
  for (const ids of citations) for (const id of ids) if (!seen.includes(id)) seen.push(id);
  return seen;
}

/**
 * Bibliografía: solo las fuentes citadas (o todas si no hay citas aún), por orden alfabético o, en
 * IEEE, por orden de aparición y numeradas.
 */
export function bibliography(style: CiteStyle, sources: Source[], order: string[]): Seg[][] {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const used = order.length ? order.map((id) => byId.get(id)).filter((s): s is Source => !!s) : sources;
  if (style === "ieee") return used.map((s, i) => [{ t: `[${i + 1}] ` }, ...reference(style, s)]);
  return [...used].sort((a, b) => sortKey(a).localeCompare(sortKey(b), "es")).map((s) => reference(style, s));
}

/* ---------- Importar BibTeX y RIS ---------- */

const uid = () => `src-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function people(text: string, sep: RegExp): Person[] {
  return text.split(sep).map((n) => n.trim()).filter(Boolean).map((n) => {
    if (n.includes(",")) { const [family, ...rest] = n.split(","); return { family: family!.trim(), given: rest.join(",").trim() }; }
    const parts = n.split(/\s+/);
    return { family: parts.pop() ?? "", given: parts.join(" ") };
  });
}

const BIB_TYPES: Record<string, SourceType> = { book: "book", article: "article", incollection: "chapter", inbook: "chapter", inproceedings: "chapter", phdthesis: "thesis", mastersthesis: "thesis", techreport: "report", online: "web", misc: "web", electronic: "web" };
const LATEX_ACCENTS: Record<string, Record<string, string>> = { "'": { a: "á", e: "é", i: "í", o: "ó", u: "ú", A: "Á", E: "É", I: "Í", O: "Ó", U: "Ú" }, "~": { n: "ñ", N: "Ñ" }, '"': { u: "ü", U: "Ü" }, "`": { a: "à", e: "è" } };
const unlatex = (s: string) => s
  .replace(/\{\\(['~"`])\{?\\?([a-zA-Z])\}?\}/g, (_m, a: string, c: string) => LATEX_ACCENTS[a]?.[c] ?? c)
  .replace(/\\(['~"`])\{?\\?([a-zA-Z])\}?/g, (_m, a: string, c: string) => LATEX_ACCENTS[a]?.[c] ?? c)
  .replace(/\\&/g, "&").replace(/--/g, "–").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();

/** Lee entradas BibTeX (@book{…}, @article{…}…). */
export function parseBibTeX(text: string): Source[] {
  const out: Source[] = [];
  const re = /@(\w+)\s*\{\s*([^,]*),/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const kind = m[1]!.toLowerCase();
    if (kind === "comment" || kind === "string" || kind === "preamble") continue;
    // Cuerpo hasta la llave que cierra la entrada.
    let depth = 1, i = re.lastIndex;
    for (; i < text.length && depth > 0; i++) { if (text[i] === "{") depth++; else if (text[i] === "}") depth--; }
    const body = text.slice(re.lastIndex, i - 1);
    re.lastIndex = i;
    const fields: Record<string, string> = {};
    const fr = /(\w+)\s*=\s*/g;
    let f: RegExpExecArray | null;
    while ((f = fr.exec(body))) {
      let j = fr.lastIndex, value = "";
      if (body[j] === "{") { let d = 1; j++; const s = j; for (; j < body.length && d > 0; j++) { if (body[j] === "{") d++; else if (body[j] === "}") d--; } value = body.slice(s, j - 1); }
      else if (body[j] === '"') { const s = ++j; while (j < body.length && body[j] !== '"') j++; value = body.slice(s, j); j++; }
      else { const s = j; while (j < body.length && body[j] !== ",") j++; value = body.slice(s, j).trim(); }
      fields[f[1]!.toLowerCase()] = unlatex(value);
      fr.lastIndex = j;
    }
    out.push({
      id: uid(), type: BIB_TYPES[kind] ?? "book",
      authors: people(fields.author ?? "", /\s+and\s+/i), ...(fields.editor ? { editors: people(fields.editor, /\s+and\s+/i) } : {}),
      title: fields.title ?? "", container: fields.journal ?? fields.booktitle ?? fields.journaltitle ?? fields.howpublished,
      publisher: fields.publisher ?? fields.school ?? fields.institution, place: fields.address ?? fields.location,
      year: fields.year ?? fields.date?.slice(0, 4), volume: fields.volume, issue: fields.number ?? fields.issue, pages: fields.pages,
      edition: fields.edition, url: fields.url, doi: fields.doi, accessed: fields.urldate,
    });
  }
  return out.map(clean);
}

const RIS_TYPES: Record<string, SourceType> = { BOOK: "book", JOUR: "article", CHAP: "chapter", ELEC: "web", WEB: "web", THES: "thesis", RPRT: "report" };
/** Lee referencias RIS (las exportan Zotero, Mendeley, Google Académico…). */
export function parseRIS(text: string): Source[] {
  const out: Source[] = [];
  let cur: Record<string, string[]> | null = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9])\s{2}-\s?(.*)$/.exec(line);
    if (!m) continue;
    const [, tag, value] = m as unknown as [string, string, string];
    if (tag === "TY") { cur = { TY: [value.trim()] }; continue; }
    if (!cur) continue;
    if (tag === "ER") {
      const g = (k: string) => cur![k]?.[0]?.trim();
      const sp = g("SP"), ep = g("EP");
      out.push({
        id: uid(), type: RIS_TYPES[g("TY") ?? ""] ?? "book",
        authors: (cur.AU ?? cur.A1 ?? []).flatMap((a) => people(a, /;/)), ...(cur.ED || cur.A2 ? { editors: (cur.ED ?? cur.A2 ?? []).flatMap((a) => people(a, /;/)) } : {}),
        title: g("TI") ?? g("T1") ?? "", container: g("T2") ?? g("JO") ?? g("JF") ?? g("BT"), publisher: g("PB"), place: g("CY"),
        year: (g("PY") ?? g("Y1") ?? g("DA"))?.slice(0, 4), volume: g("VL"), issue: g("IS"), pages: sp ? (ep ? `${sp}-${ep}` : sp) : undefined,
        edition: g("ET"), url: g("UR"), doi: g("DO"),
      });
      cur = null;
      continue;
    }
    (cur[tag] ??= []).push(value);
  }
  return out.map(clean);
}

/** Quita los campos vacíos. */
function clean(s: Source): Source {
  return Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== "")) as unknown as Source;
}

export function emptySource(): Source {
  return { id: uid(), type: "book", authors: [{ family: "", given: "" }], title: "" };
}

/** Texto plano de una referencia (para buscar y para mostrar en listas). */
export const referenceText = (style: CiteStyle, s: Source) => reference(style, s).map((x) => x.t).join("");
