import { useMemo, useRef, useState } from "react";
import { Copy, Grid2X2, HardDrive, List, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { getApp, type SuiteAppId } from "../apps";

import { tt } from "@/suite/i18n";
export type LibraryItem = { id: string; title: string; updatedAt: string | number; meta?: string; preview?: string };
export type LibraryTemplate = { id: string; name: string; description: string; tag?: string };

type Props = {
  app: SuiteAppId;
  heading: string;
  items: LibraryItem[];
  templates?: LibraryTemplate[];
  newLabel?: string;
  accept?: string;
  onOpen: (id: string) => void;
  onCreate: (templateId?: string) => void;
  onRename: (id: string, title: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onImport?: (file: File) => void;
  /** Presentación de la miniatura: hoja de texto (por defecto) o guion. */
  thumb?: "doc" | "script";
};

const when = (t: string | number) => {
  const d = new Date(t);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "hace un momento";
  if (diff < 3600) return `hace ${Math.round(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.round(diff / 3600)} h`;
  return d.toLocaleDateString("es", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};

/** Biblioteca de archivos común: misma página de «Mis documentos» en todas las apps de texto. */
export function Library({ app, heading, items, templates = [], newLabel = "Nuevo", accept, onOpen, onCreate, onRename, onDuplicate, onDelete, onImport, thumb = "doc" }: Props) {
  const def = getApp(app);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"recent" | "old" | "name">("recent");
  const [grid, setGrid] = useState(true);
  const [renaming, setRenaming] = useState<LibraryItem | null>(null);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState<LibraryItem | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const time = (t: string | number) => new Date(t).getTime();
  const list = useMemo(() => items
    .filter((d) => d.title.toLocaleLowerCase("es").includes(query.toLocaleLowerCase("es")))
    .sort((a, b) => sort === "name" ? a.title.localeCompare(b.title, "es") : sort === "old" ? time(a.updatedAt) - time(b.updatedAt) : time(b.updatedAt) - time(a.updatedAt)), [items, query, sort]);

  return (
    <main className="st-library no-print">
      <div className="st-lib-inner">
        <div className="st-lib-heading">
          <div>
            <span className="st-kicker">{def.name.toUpperCase()} · {def.kind.toUpperCase()}</span>
            <h1>{heading}</h1>
            <p className="st-muted st-lib-notice"><HardDrive size={13} /> {tt("Guardados en este dispositivo")}</p>
          </div>
          <div className="flex gap-2">
            {onImport && <>
              <input ref={fileRef} type="file" accept={accept} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />
              <button type="button" className="st-action" onClick={() => fileRef.current?.click()}><Upload size={14} /> {tt("Importar")}</button>
            </>}
            <button type="button" className="st-action is-primary" onClick={() => onCreate()}><Plus size={14} /> {newLabel}</button>
          </div>
        </div>

        {templates.length > 0 && (
          <section className="st-lib-section">
            <h2>{tt("Empezar con una plantilla")}</h2>
            <div className="st-template-grid">
              {templates.map((t) => (
                <button key={t.id} type="button" className="st-template" onClick={() => onCreate(t.id)}>
                  <span className={cn("st-thumb is-small", thumb === "script" && "is-script")} aria-hidden><span className="st-thumb-tag">{t.tag ?? t.name}</span><i /><i className="short" /><i /><i className="short" /></span>
                  <span><strong>{t.name}</strong><span className="st-muted">{t.description}</span></span>
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="st-lib-toolbar">
          <h2>{tt("Mis archivos")} <span className="st-muted">{items.length}</span></h2>
          <div className="st-lib-controls">
            <label className="st-search"><Search size={14} /><input aria-label={tt("Buscar")} placeholder={tt("Buscar…")} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <select className="st-select" aria-label={tt("Ordenar")} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="recent">{tt("Más recientes")}</option><option value="old">{tt("Más antiguos")}</option><option value="name">{tt("Nombre A–Z")}</option>
            </select>
            <button type="button" className={cn("st-tool", grid && "is-on")} aria-label={tt("Cuadrícula")} onClick={() => setGrid(true)}><Grid2X2 size={15} /></button>
            <button type="button" className={cn("st-tool", !grid && "is-on")} aria-label={tt("Lista")} onClick={() => setGrid(false)}><List size={15} /></button>
          </div>
        </div>

        {list.length === 0 ? (
          <div className="st-empty"><p>{items.length ? tt("Ningún archivo coincide con la búsqueda.") : tt("Aún no hay archivos. Crea uno nuevo o empieza con una plantilla.")}</p></div>
        ) : (
          <div className={grid ? "st-doc-grid" : "st-doc-list"}>
            {list.map((d) => (
              <article className="st-doc" key={d.id}>
                <button type="button" className="st-doc-open" onClick={() => onOpen(d.id)} aria-label={tt("Abrir {0}", d.title)}>
                  <span className={cn("st-thumb", thumb === "script" && "is-script")} aria-hidden>
                    <strong>{d.title}</strong>
                    <span>{d.preview?.slice(0, 260)}</span>
                  </span>
                  <span className="st-doc-info"><strong>{d.title || tt("Sin título")}</strong><span className="st-muted">{d.meta ? `${d.meta} · ` : ""}{when(d.updatedAt)}</span></span>
                </button>
                <div className="st-doc-actions">
                  <button type="button" className="st-tool" title={tt("Renombrar")} aria-label={tt("Renombrar {0}", d.title)} onClick={() => { setRenaming(d); setName(d.title); }}><Pencil size={14} /></button>
                  <button type="button" className="st-tool" title={tt("Duplicar")} aria-label={tt("Duplicar {0}", d.title)} onClick={() => onDuplicate(d.id)}><Copy size={14} /></button>
                  <button type="button" className="st-tool is-danger" title={tt("Eliminar")} aria-label={tt("Eliminar {0}", d.title)} onClick={() => setDeleting(d)}><Trash2 size={14} /></button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <Dialog open={!!renaming} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent className="st-dialog">
          <DialogTitle>{tt("Renombrar")}</DialogTitle>
          <form onSubmit={(e) => { e.preventDefault(); if (renaming && name.trim()) onRename(renaming.id, name.trim()); setRenaming(null); }}>
            <input autoFocus className="st-input w-full" aria-label={tt("Nuevo nombre")} value={name} onChange={(e) => setName(e.target.value)} />
            <div className="st-dialog-actions"><button type="button" className="st-action" onClick={() => setRenaming(null)}>{tt("Cancelar")}</button><button type="submit" className="st-action is-primary">{tt("Guardar")}</button></div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="st-dialog">
          <DialogTitle>{tt("¿Eliminar «")}{deleting?.title}»?</DialogTitle>
          <p className="st-muted">{tt("Se borrará de este dispositivo. No se puede deshacer.")}</p>
          <div className="st-dialog-actions"><button type="button" className="st-action" onClick={() => setDeleting(null)}>{tt("Cancelar")}</button><button type="button" className="st-action is-danger" onClick={() => { if (deleting) onDelete(deleting.id); setDeleting(null); }}>{tt("Eliminar")}</button></div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
