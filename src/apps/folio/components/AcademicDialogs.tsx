import { useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { ChevronLeft, ChevronRight, FileUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { emptySource, parseBibTeX, parseRIS, referenceText, STYLE_NAMES, TYPE_NAMES, type CiteStyle, type Person, type Source, type SourceType } from "../lib/citations";
import { loadMath, updateMathAt, type MathEdit } from "../lib/math";
import { parseCSV, parseXLSX, tableToMerge, usedFields, type MergeData } from "../lib/merge";
import type { DocumentTemplate } from "../lib/documents";

import { tt } from "@/suite/i18n";
/* ---------- Ecuaciones ---------- */

const SNIPPETS: [label: string, tex: string][] = [
  ["a/b", "\\frac{a}{b}"], ["√", "\\sqrt{x}"], ["xⁿ", "x^{n}"], ["xᵢ", "x_{i}"], ["Σ", "\\sum_{i=1}^{n}"], ["∫", "\\int_{a}^{b}"],
  ["lím", "\\lim_{x \\to \\infty}"], ["( )", "\\left( x \\right)"], ["matriz", "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}"],
  ["α", "\\alpha"], ["β", "\\beta"], ["π", "\\pi"], ["θ", "\\theta"], ["λ", "\\lambda"], ["Δ", "\\Delta"], ["∞", "\\infty"],
  ["≤", "\\le"], ["≥", "\\ge"], ["≠", "\\neq"], ["≈", "\\approx"], ["±", "\\pm"], ["·", "\\cdot"], ["→", "\\to"], ["∈", "\\in"],
];

/** Editor de ecuaciones: LaTeX con vista previa en directo y botones para lo más común. */
export function EquationDialog({ editor, edit, onClose }: { editor: Editor; edit: MathEdit; onClose: () => void }) {
  const [latex, setLatex] = useState(edit.latex);
  const [display, setDisplay] = useState(edit.display);
  const [numbered, setNumbered] = useState(edit.numbered);
  const [preview, setPreview] = useState<{ svg?: string; error?: string }>({});
  const area = useRef<HTMLTextAreaElement>(null);
  const isNew = edit.pos < 0;

  useEffect(() => {
    let alive = true;
    void loadMath().then((m) => {
      if (!alive) return;
      if (!latex.trim()) { setPreview({}); return; }
      try { setPreview({ svg: m.renderMath(latex, display).svg }); } catch (e) { setPreview({ error: e instanceof Error ? e.message : String(e) }); }
    });
    return () => { alive = false; };
  }, [latex, display]);

  const insertSnippet = (tex: string) => {
    const el = area.current;
    const s = el?.selectionStart ?? latex.length, e = el?.selectionEnd ?? latex.length;
    const next = latex.slice(0, s) + tex + latex.slice(e);
    setLatex(next);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(s + tex.length, s + tex.length); });
  };
  const save = () => {
    if (!latex.trim()) return;
    if (isNew) editor.chain().focus().insertMath(latex.trim(), display, numbered).run();
    else updateMathAt(editor, edit.pos, latex.trim(), numbered);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-xl">
        <DialogTitle>{isNew ? tt("Insertar ecuación") : tt("Editar ecuación")}</DialogTitle>
        <DialogDescription>{tt("Escribe en LaTeX. Doble clic en una ecuación del documento para volver a editarla.")}</DialogDescription>
        <div className="folio-eq-snippets" role="toolbar" aria-label={tt("Símbolos")}>
          {SNIPPETS.map(([l, t]) => <button key={l} type="button" title={t} onClick={() => insertSnippet(t)}>{l}</button>)}
        </div>
        <textarea ref={area} autoFocus className="st-input folio-eq-input" rows={3} aria-label={tt("Ecuación en LaTeX")} spellCheck={false} value={latex} placeholder="E = mc^2" onChange={(e) => setLatex(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save(); }} />
        <div className={`folio-eq-preview ${display ? "is-block" : ""}`} aria-live="polite">
          {preview.error ? <span className="folio-eq-error">{preview.error}</span> : preview.svg ? <span dangerouslySetInnerHTML={{ __html: preview.svg }} /> : <span className="st-muted">{tt("Vista previa")}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          {isNew && <label className="flex items-center gap-1"><input type="radio" checked={!display} onChange={() => setDisplay(false)} /> {tt("En la línea")}</label>}
          {isNew && <label className="flex items-center gap-1"><input type="radio" checked={display} onChange={() => setDisplay(true)} /> {tt("En bloque (centrada)")}</label>}
          {display && <label className="flex items-center gap-1"><input type="checkbox" checked={numbered} onChange={(e) => setNumbered(e.target.checked)} /> {tt("Numerada")}</label>}
        </div>
        <div className="st-dialog-actions">
          <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
          <button type="button" className="st-action is-primary" disabled={!latex.trim() || !!preview.error} onClick={save}>{isNew ? tt("Insertar") : tt("Guardar")}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Fuentes y citas ---------- */

const FIELDS: { key: keyof Source; label: string; types?: SourceType[] }[] = [
  { key: "container", label: tt("Revista"), types: ["article"] },
  { key: "container", label: tt("Libro"), types: ["chapter"] },
  { key: "container", label: tt("Sitio web"), types: ["web"] },
  { key: "publisher", label: tt("Editorial"), types: ["book", "chapter", "report"] },
  { key: "publisher", label: tt("Universidad"), types: ["thesis"] },
  { key: "place", label: tt("Lugar"), types: ["book", "chapter", "thesis", "report"] },
  { key: "year", label: tt("Año") },
  { key: "volume", label: tt("Volumen"), types: ["article"] },
  { key: "issue", label: tt("Número"), types: ["article"] },
  { key: "pages", label: tt("Páginas"), types: ["article", "chapter"] },
  { key: "edition", label: tt("Edición"), types: ["book", "chapter"] },
  { key: "doi", label: "DOI", types: ["article", "book", "chapter", "report"] },
  { key: "url", label: "URL" },
  { key: "accessed", label: tt("Consultado el"), types: ["web"] },
];

export type CiteRequest = { pos: number; ids: string[]; locator: string } | null;

/**
 * Fuentes del documento: añadir, editar, importar (BibTeX o RIS), elegir estilo y citar.
 * Con `cite` abierto desde una cita del texto, guarda los cambios en esa cita.
 */
export function SourcesDialog({ editor, sources, style, cite, onChange, onStyle, onClose }: {
  editor: Editor; sources: Source[]; style: CiteStyle; cite: CiteRequest;
  onChange: (s: Source[]) => void; onStyle: (s: CiteStyle) => void; onClose: () => void;
}) {
  const [sel, setSel] = useState<string | null>(cite?.ids[0] ?? sources[0]?.id ?? null);
  const [checked, setChecked] = useState<string[]>(cite?.ids ?? []);
  const [locator, setLocator] = useState(cite?.locator ?? "");
  const [q, setQ] = useState("");
  const [importing, setImporting] = useState(false);
  const [raw, setRaw] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const current = sources.find((s) => s.id === sel) ?? null;
  const list = useMemo(() => sources.filter((s) => !q.trim() || referenceText(style, s).toLocaleLowerCase("es").includes(q.toLocaleLowerCase("es"))), [sources, q, style]);

  const patch = (p: Partial<Source>) => current && onChange(sources.map((s) => (s.id === current.id ? { ...s, ...p } : s)));
  const setAuthor = (i: number, p: Partial<Person>) => current && patch({ authors: current.authors.map((a, k) => (k === i ? { ...a, ...p } : a)) });
  const add = () => { const s = emptySource(); onChange([...sources, s]); setSel(s.id); };
  const remove = (id: string) => { onChange(sources.filter((s) => s.id !== id)); setChecked((c) => c.filter((x) => x !== id)); if (sel === id) setSel(null); };
  const doImport = (text: string) => {
    const found = /@\w+\s*\{/.test(text) ? parseBibTeX(text) : parseRIS(text);
    if (!found.length) { toast.error(tt("No se reconoció ninguna referencia (BibTeX o RIS)")); return; }
    onChange([...sources, ...found]);
    setSel(found[0]!.id); setImporting(false); setRaw("");
    toast.success(found.length === 1 ? tt("Fuente importada") : tt("{0} fuentes importadas", found.length));
  };
  const citeNow = () => {
    const ids = checked.length ? checked : sel ? [sel] : [];
    if (!ids.length) return;
    if (cite) {
      const node = editor.state.doc.nodeAt(cite.pos);
      if (node?.type.name === "citation") editor.view.dispatch(editor.state.tr.setNodeMarkup(cite.pos, undefined, { ...node.attrs, ids: ids.join(","), locator }));
    } else editor.chain().focus().insertCitation(ids, locator).run();
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog folio-sources max-w-4xl">
        <DialogTitle>{cite ? tt("Editar cita") : tt("Fuentes y citas")}</DialogTitle>
        <DialogDescription>{tt("Las citas y la bibliografía del documento se actualizan solas al cambiar una fuente o el estilo.")}</DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs">{tt("Estilo")}
            <select className="st-select" value={style} onChange={(e) => onStyle(e.target.value as CiteStyle)}>
              {(Object.keys(STYLE_NAMES) as CiteStyle[]).map((k) => <option key={k} value={k}>{STYLE_NAMES[k]}</option>)}
            </select>
          </label>
          <span className="flex-1" />
          <button type="button" className="st-action" onClick={() => setImporting((v) => !v)}><FileUp size={14} /> {tt("Importar BibTeX o RIS")}</button>
          <button type="button" className="st-action" onClick={add}><Plus size={14} /> {tt("Nueva fuente")}</button>
        </div>
        {importing && (
          <div className="folio-src-import">
            <textarea className="st-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={tt("Pega aquí entradas BibTeX (@book{…}) o RIS (TY  - JOUR…), o elige un archivo .bib / .ris")} aria-label={tt("Referencias para importar")} />
            <div className="flex gap-2">
              <input ref={file} type="file" accept=".bib,.ris,.txt" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) doImport(await f.text()); e.target.value = ""; }} />
              <button type="button" className="st-action" onClick={() => file.current?.click()}>{tt("Elegir archivo…")}</button>
              <button type="button" className="st-action is-primary" disabled={!raw.trim()} onClick={() => doImport(raw)}>{tt("Importar")}</button>
            </div>
          </div>
        )}
        <div className="folio-src-body">
          <div className="folio-src-list">
            <input className="st-input" placeholder={tt("Buscar fuente")} aria-label={tt("Buscar fuente")} value={q} onChange={(e) => setQ(e.target.value)} />
            <ul aria-label={tt("Fuentes")}>
              {list.map((s) => (
                <li key={s.id} className={s.id === sel ? "is-on" : ""}>
                  <input type="checkbox" aria-label={tt("Incluir en la cita")} checked={checked.includes(s.id)} onChange={(e) => setChecked((c) => (e.target.checked ? [...c, s.id] : c.filter((x) => x !== s.id)))} />
                  <button type="button" onClick={() => setSel(s.id)}>{referenceText(style, s) || tt("Fuente sin datos")}</button>
                </li>
              ))}
              {!sources.length && <li className="st-muted text-xs">{tt("Aún no hay fuentes. Añade una o importa un archivo BibTeX o RIS.")}</li>}
            </ul>
          </div>
          <div className="folio-src-form">
            {!current ? <p className="st-muted text-xs">{tt("Elige una fuente para editarla.")}</p> : (
              <>
                <div className="folio-src-row">
                  <label>{tt("Tipo")}<select className="st-select" value={current.type} onChange={(e) => patch({ type: e.target.value as SourceType })}>{(Object.keys(TYPE_NAMES) as SourceType[]).map((k) => <option key={k} value={k}>{TYPE_NAMES[k]}</option>)}</select></label>
                  <button type="button" className="st-tool" title={tt("Eliminar la fuente")} onClick={() => remove(current.id)}><Trash2 /></button>
                </div>
                <div className="st-section-title">{tt("Autores")}</div>
                {current.authors.map((a, i) => (
                  <div key={i} className="folio-src-row">
                    <input className="st-input" placeholder={tt("Apellidos")} aria-label={tt("Apellidos")} value={a.family} onChange={(e) => setAuthor(i, { family: e.target.value })} />
                    <input className="st-input" placeholder={tt("Nombre")} aria-label={tt("Nombre")} value={a.given} onChange={(e) => setAuthor(i, { given: e.target.value })} />
                    <button type="button" className="st-tool" title={tt("Quitar")} onClick={() => patch({ authors: current.authors.filter((_, k) => k !== i) })}><Trash2 /></button>
                  </div>
                ))}
                <button type="button" className="st-action self-start" onClick={() => patch({ authors: [...current.authors, { family: "", given: "" }] })}><Plus size={14} /> {tt("Autor")}</button>
                <label className="folio-src-field">{tt("Título")}<input className="st-input" value={current.title} onChange={(e) => patch({ title: e.target.value })} /></label>
                <div className="folio-src-grid">
                  {FIELDS.filter((f) => !f.types || f.types.includes(current.type)).map((f) => (
                    <label key={`${f.key}-${f.label}`} className="folio-src-field">{f.label}<input className="st-input" type={f.key === "accessed" ? "date" : "text"} value={(current[f.key] as string | undefined) ?? ""} onChange={(e) => patch({ [f.key]: e.target.value || undefined })} /></label>
                  ))}
                </div>
                <p className="folio-src-ref">{referenceText(style, current)}</p>
              </>
            )}
          </div>
        </div>
        <div className="st-dialog-actions">
          <label className="mr-auto flex items-center gap-2 text-xs">{tt("Página o localizador")}<input className="st-input w-28" value={locator} placeholder={tt("p. ej. 23")} onChange={(e) => setLocator(e.target.value)} /></label>
          {!cite && <button type="button" className="st-action" onClick={() => { editor.chain().focus().insertBibliography().run(); onClose(); }}>{tt("Insertar bibliografía")}</button>}
          <button type="button" className="st-action is-primary" disabled={!checked.length && !sel} onClick={citeNow}>{cite ? tt("Guardar cita") : checked.length > 1 ? tt("Citar {0} fuentes", checked.length) : tt("Citar")}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Combinación de correspondencia ---------- */

export function MergeDialog({ editor, data, html, onData, onPreview, onFinish, onClose }: {
  editor: Editor; data: MergeData | undefined; html: string;
  onData: (d: MergeData | undefined) => void; onPreview: (index: number) => void;
  onFinish: (how: "doc" | "pdf") => void; onClose: () => void;
}) {
  const [paste, setPaste] = useState(false);
  const [raw, setRaw] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const used = usedFields(html);
  const missing = data ? used.filter((f) => !data.fields.includes(f)) : [];
  const load = async (f: File) => {
    try {
      const table = /\.xlsx$/i.test(f.name) ? await parseXLSX(await f.arrayBuffer()) : parseCSV(await f.text());
      if (table.length < 2) { toast.error(tt("El archivo necesita una fila de cabeceras y al menos un registro")); return; }
      onData(tableToMerge(f.name, table));
    } catch (e) { toast.error(e instanceof Error ? e.message : tt("No se pudo leer el archivo")); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-3xl">
        <DialogTitle>{tt("Combinar correspondencia")}</DialogTitle>
        <DialogDescription>{tt("1. Elige los datos (CSV, Excel o una tabla pegada). 2. Inserta los campos en el texto. 3. Revisa la vista previa y combina: una copia por registro.")}</DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={file} type="file" accept=".csv,.tsv,.txt,.xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ""; }} />
          <button type="button" className="st-action" onClick={() => file.current?.click()}><FileUp size={14} /> {tt("Abrir CSV o Excel…")}</button>
          <button type="button" className="st-action" onClick={() => setPaste((v) => !v)}>{tt("Pegar tabla")}</button>
          {data && <span className="st-muted text-xs">{data.name} · {data.rows.length} {tt("registros ·")} {data.fields.length} campos</span>}
          {data && <button type="button" className="st-tool" title={tt("Quitar los datos")} onClick={() => onData(undefined)}><Trash2 /></button>}
        </div>
        {paste && (
          <div className="folio-src-import">
            <textarea className="st-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={tt("Copia las celdas en Excel, Sheets o Calc (con la fila de cabeceras) y pégalas aquí")} aria-label={tt("Tabla pegada")} />
            <button type="button" className="st-action is-primary self-start" disabled={!raw.trim()} onClick={() => { const t = parseCSV(raw); if (t.length < 2) { toast.error(tt("Hace falta una fila de cabeceras y al menos un registro")); return; } onData(tableToMerge("Tabla pegada", t)); setPaste(false); setRaw(""); }}>{tt("Usar estos datos")}</button>
          </div>
        )}
        {data && (
          <>
            <div className="st-section-title">{tt("Insertar campo en el cursor")}</div>
            <div className="folio-merge-fields">
              {data.fields.map((f) => <button key={f} type="button" className={used.includes(f) ? "is-used" : ""} onClick={() => editor.chain().focus().insertMergeField(f).run()}>«{f}»</button>)}
            </div>
            {missing.length > 0 && <p className="folio-eq-error text-xs">{tt("Estos campos del texto no están en los datos y saldrán vacíos:")} {missing.map((m) => `«${m}»`).join(", ")}.</p>}
            <div className="folio-merge-table">
              <table className="folio-mini-table">
                <thead><tr><th>#</th>{data.fields.map((f) => <th key={f}>{f}</th>)}</tr></thead>
                <tbody>{data.rows.slice(0, 6).map((r, i) => <tr key={i} onClick={() => onPreview(i)} title={tt("Ver este registro")}><td>{i + 1}</td>{data.fields.map((f) => <td key={f}>{r[f]}</td>)}</tr>)}</tbody>
              </table>
              {data.rows.length > 6 && <p className="st-muted text-xs">{tt("… y")} {data.rows.length - 6} {tt("registros más.")}</p>}
            </div>
          </>
        )}
        <div className="st-dialog-actions">
          <button type="button" className="st-action mr-auto" disabled={!data?.rows.length || !used.length} onClick={() => { onPreview(0); onClose(); }}>{tt("Vista previa")}</button>
          <button type="button" className="st-action" disabled={!data?.rows.length || !used.length} onClick={() => onFinish("pdf")}>{tt("Combinar en PDF")}</button>
          <button type="button" className="st-action is-primary" disabled={!data?.rows.length || !used.length} onClick={() => onFinish("doc")}>{tt("Combinar en documento nuevo")}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Barra de la vista previa de la combinación: registro en curso y navegación. */
export function MergeBar({ index, total, onGo, onClose }: { index: number; total: number; onGo: (i: number) => void; onClose: () => void }) {
  return (
    <div className="folio-merge-bar" role="toolbar" aria-label={tt("Vista previa de la combinación")}>
      <span>{tt("Vista previa de la combinación")}</span>
      <button type="button" className="st-tool" title={tt("Registro anterior")} disabled={index <= 0} onClick={() => onGo(index - 1)}><ChevronLeft /></button>
      <span className="tabular-nums">{index + 1} de {total}</span>
      <button type="button" className="st-tool" title={tt("Registro siguiente")} disabled={index >= total - 1} onClick={() => onGo(index + 1)}><ChevronRight /></button>
      <button type="button" className="st-action" onClick={onClose}>{tt("Ver los campos")}</button>
    </div>
  );
}

/* ---------- Plantillas ---------- */

export function TemplatesDialog({ templates, docTitle, onSave, onDelete, onClose }: {
  templates: DocumentTemplate[]; docTitle: string | null;
  onSave: (name: string, description: string) => void; onDelete: (id: string) => void; onClose: () => void;
}) {
  const [name, setName] = useState(docTitle ?? "");
  const [desc, setDesc] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-lg">
        <DialogTitle>{tt("Plantillas")}</DialogTitle>
        <DialogDescription>{tt("Guarda el documento actual como plantilla: conserva el texto, la página, los estilos, las fuentes y los datos de combinación.")}</DialogDescription>
        {docTitle !== null && (
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { onSave(name.trim(), desc.trim()); setName(""); setDesc(""); } }}>
            <label className="folio-src-field">{tt("Nombre")}<input className="st-input" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="folio-src-field">{tt("Descripción")}<input className="st-input" value={desc} placeholder={tt("Para qué sirve")} onChange={(e) => setDesc(e.target.value)} /></label>
            <button type="submit" className="st-action is-primary self-end" disabled={!name.trim()}>{tt("Guardar como plantilla")}</button>
          </form>
        )}
        <div className="st-section-title mt-3">{tt("Mis plantillas")}</div>
        <ul className="folio-tpl-list">
          {templates.map((t) => (
            <li key={t.id}><span className="min-w-0"><strong className="block truncate">{t.name}</strong><span className="st-muted text-[11px]">{t.description}</span></span><button type="button" className="st-tool" title={tt("Eliminar la plantilla")} onClick={() => onDelete(t.id)}><Trash2 /></button></li>
          ))}
          {!templates.length && <li className="st-muted text-xs">{tt("Aún no has guardado ninguna.")}</li>}
        </ul>
        <div className="st-dialog-actions"><button type="button" className="st-action" onClick={onClose}>{tt("Cerrar")}</button></div>
      </DialogContent>
    </Dialog>
  );
}
