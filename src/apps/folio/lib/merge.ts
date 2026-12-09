import { mergeAttributes, Node } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { tt } from "@/suite/i18n";
/**
 * Combinación de correspondencia: campos «Nombre» en el texto y una tabla de datos (CSV, Excel o
 * pegada). Con la vista previa activa, cada campo muestra el valor del registro en curso; al
 * combinar sale un documento (o un PDF) con una copia por registro.
 */
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mergeField: {
      insertMergeField: (name: string) => ReturnType;
    };
  }
}

export interface MergeData { name: string; fields: string[]; rows: Record<string, string>[] }
export const mergeKey = new PluginKey<{ row: Record<string, string> | null }>("folio-merge");
/** Meta con el registro que se previsualiza (o null para ver los nombres de los campos). */
export const MERGE_PREVIEW = "folio-merge-preview";

export const MergeField = Node.create({
  name: "mergeField",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({
    name: { default: "", parseHTML: (el: HTMLElement) => el.getAttribute("data-merge-field") ?? "", renderHTML: (a: Record<string, unknown>) => ({ "data-merge-field": a.name }) },
  }),
  parseHTML: () => [{ tag: "span[data-merge-field]", priority: 60 }],
  renderHTML: ({ node, HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes, { class: "folio-merge-field" }), `«${node.attrs.name}»`],
  renderText: ({ node }) => `«${node.attrs.name}»`,
  addCommands() {
    return { insertMergeField: (name) => ({ commands }) => commands.insertContent({ type: this.name, attrs: { name } }) };
  },
  addNodeView() {
    return ({ node: initial, decorations }) => {
      let node = initial;
      const dom = document.createElement("span");
      dom.className = "folio-merge-field";
      dom.contentEditable = "false";
      const paint = (decos: readonly Decoration[]) => {
        const value = (decos.find((d) => (d.spec as { merge?: boolean }).merge)?.spec as { value?: string } | undefined)?.value;
        dom.classList.toggle("is-preview", value !== undefined);
        dom.textContent = value !== undefined ? value || " " : `«${node.attrs.name}»`;
        dom.title = value !== undefined ? `Campo «${node.attrs.name}»` : tt("Campo de combinación");
      };
      paint(decorations as readonly Decoration[]);
      return {
        dom,
        update: (n: PMNode, decos: readonly Decoration[]) => { if (n.type !== node.type) return false; node = n; paint(decos); return true; },
        ignoreMutation: () => true,
      };
    };
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      key: mergeKey,
      state: {
        init: () => ({ row: null as Record<string, string> | null }),
        apply: (tr, v) => { const m = tr.getMeta(MERGE_PREVIEW); return m !== undefined ? { row: m as Record<string, string> | null } : v; },
      },
      props: {
        decorations(state) {
          const row = mergeKey.getState(state)?.row;
          if (!row) return null;
          const decos: Decoration[] = [];
          state.doc.descendants((n, pos) => {
            if (n.type.name === "mergeField") decos.push(Decoration.node(pos, pos + n.nodeSize, {}, { merge: true, value: row[n.attrs.name as string] ?? "" }));
          });
          return DecorationSet.create(state.doc, decos);
        },
      },
    })];
  },
});

/* ---------- Datos ---------- */

/** Lee un CSV (separado por comas, punto y coma o tabuladores; con comillas). */
export function parseCSV(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const first = src.split("\n", 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1]);
  const sep = counts[0]![1] > 1 ? counts[0]![0] : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** Convierte filas (la primera, cabeceras) en datos de combinación. */
export function tableToMerge(name: string, table: string[][]): MergeData {
  const [head = [], ...body] = table;
  const fields = head.map((h, i) => h.trim() || `Columna ${i + 1}`);
  // Nombres repetidos: se numeran.
  const seen = new Map<string, number>();
  const unique = fields.map((f) => { const n = (seen.get(f) ?? 0) + 1; seen.set(f, n); return n > 1 ? `${f} ${n}` : f; });
  return { name, fields: unique, rows: body.map((r) => Object.fromEntries(unique.map((f, i) => [f, (r[i] ?? "").trim()]))) };
}

const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

/** Lee la primera hoja de un Excel (.xlsx). */
export async function parseXLSX(data: ArrayBuffer): Promise<string[][]> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(data);
  const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
  const shared: string[] = [];
  const ss = zip.file("xl/sharedStrings.xml");
  if (ss) xml(await ss.async("string")).querySelectorAll("si").forEach((si) => shared.push(Array.from(si.getElementsByTagName("t")).map((t) => t.textContent ?? "").join("")));
  // La primera hoja según el libro (no siempre se llama sheet1).
  let sheetPath = "xl/worksheets/sheet1.xml";
  const wb = zip.file("xl/workbook.xml"), rels = zip.file("xl/_rels/workbook.xml.rels");
  if (wb && rels) {
    const rid = xml(await wb.async("string")).getElementsByTagName("sheet")[0]?.getAttribute("r:id");
    const target = Array.from(xml(await rels.async("string")).getElementsByTagName("Relationship")).find((r) => r.getAttribute("Id") === rid)?.getAttribute("Target");
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  }
  const sheet = zip.file(sheetPath);
  if (!sheet) throw new Error(tt("El libro no tiene hojas"));
  const out: string[][] = [];
  for (const r of Array.from(xml(await sheet.async("string")).getElementsByTagName("row"))) {
    const row: string[] = [];
    for (const c of Array.from(r.getElementsByTagName("c"))) {
      const i = colIndex(c.getAttribute("r") ?? "A");
      const t = c.getAttribute("t");
      const v = c.getElementsByTagName("v")[0]?.textContent ?? "";
      row[i] = t === "s" ? shared[Number(v)] ?? "" : t === "inlineStr" ? Array.from(c.getElementsByTagName("t")).map((x) => x.textContent ?? "").join("") : t === "b" ? (v === "1" ? "VERDADERO" : "FALSO") : v;
    }
    out.push(Array.from(row, (x) => x ?? ""));
  }
  return out.filter((r) => r.some((x) => x.trim()));
}

/* ---------- Combinar ---------- */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** El HTML del documento con los campos sustituidos por los valores de un registro. */
export function fillMergeFields(html: string, row: Record<string, string>): string {
  return html.replace(/<span\b[^>]*\bdata-merge-field="([^"]*)"[^>]*>[\s\S]*?<\/span>/g, (_m, name: string) => {
    const key = name.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    return esc(row[key] ?? "").replace(/\n/g, "<br>");
  });
}

/** Un solo documento con una copia por registro, separadas por saltos de página. */
export function mergeAll(html: string, rows: Record<string, string>[]): string {
  return rows.map((r) => fillMergeFields(html, r)).join('<div data-page-break="true"></div>');
}

/** Campos usados en el documento. */
export function usedFields(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/data-merge-field="([^"]*)"/g)) out.add(m[1]!);
  return [...out];
}
