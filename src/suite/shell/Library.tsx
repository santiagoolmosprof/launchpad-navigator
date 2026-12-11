import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Copy, FolderOpen, Grid2X2, HardDrive, List, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { getApp, tonesOf, type SuiteAppId } from "../apps";
import { AppGlyph } from "../brand/AppGlyph";
import { CardMenu } from "../brand/CardMenu";
import { APP_BANNERS, BauhausArt } from "../brand/Pattern";
import { LiveAppBanner } from "../brand/LiveBanner";
import { TemplateArt } from "../brand/TemplateArt";

import { locale, tt } from "@/suite/i18n";
export type LibraryItem = { id: string; title: string; updatedAt: string | number; meta?: string; preview?: string; /** Miniatura en imagen (Gaudí). */ thumb?: string };
export type LibraryTemplate = { id: string; name: string; description: string; tag?: string; /** Primera línea bajo el nombre (tipo de documento). */ kind?: string; /** Miniatura que se usa (por defecto, la del mismo id). */ art?: string };

type Props = {
  /** Botón del banner para volver al archivo abierto (no hay barra superior en el menú principal). */
  back?: { label: string; onClick: () => void };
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
  /** Presentación de la miniatura sin imagen: hoja de texto (por defecto) o guion. */
  thumb?: "doc" | "script";
};

const when = (t: string | number) => {
  const d = new Date(t);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return tt("hace un momento");
  if (diff < 3600) return tt("hace {0} min", Math.round(diff / 60));
  if (diff < 86400) return tt("hace {0} h", Math.round(diff / 3600));
  return d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};

/** Apps cuya biblioteca ya mostró la animación de entrada en esta visita (solo se ve la primera vez). */
const entered = new Set<SuiteAppId>();

/** Nombre de la app con las letras listas para subir tras una máscara y el punto como círculo. */
function BannerWord({ text }: { text: string }) {
  const word = text.toLocaleLowerCase("es");
  return (
    <h1 className="gr-app-banner-word" aria-label={`${word}.`}>
      <span className="gr-wordmark gr-word-mask" aria-hidden>
        {[...word].map((ch, i) => <span key={i} className="gr-word-l" style={{ animationDelay: `${320 + i * 34}ms` }}>{ch}</span>)}
        <span className="gr-word-l gr-word-dot gr-dot">.</span>
      </span>
    </h1>
  );
}

/** Biblioteca de archivos común de Gremio: la misma página de «Mis …» en todas las apps. */
export function Library({ back, app, heading, items, templates = [], newLabel = "Nuevo", accept, onOpen, onCreate, onRename, onDuplicate, onDelete, onImport, thumb = "doc" }: Props) {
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

  const tones = tonesOf(app);
  // Entrada animada solo la primera vez que se abre esta biblioteca; luego, el banner en reposo
  const [entering, setEntering] = useState(() => !entered.has(app));
  useEffect(() => {
    entered.add(app);
    if (!entering) return;
    const t = window.setTimeout(() => setEntering(false), 2600);
    return () => window.clearTimeout(t);
  }, [app, entering]);
  const vars = { "--tone-dark": tones.dark, "--tone-main": tones.main, "--tone-medium": tones.medium, "--tone-light": tones.light, "--tone-sel": tones.sel } as React.CSSProperties;

  return (
    <main className={cn("st-library gr-lib no-print", entering && "is-entering")} style={vars}>
      <section className="gr-app-banner" aria-label={def.name}>
        <div className="gr-app-banner-bar">
          <Link to="/" className="gr-banner-home" title={tt("Portada de Gremio")} aria-label={tt("Volver a la portada de Gremio")}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 12 12">{[[0, 0], [7, 0], [0, 7], [7, 7]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width="5" height="5" rx="1" fill="currentColor" />)}</svg>
          </Link>
          {back && <button type="button" className="gr-banner-back" onClick={back.onClick}>{back.label} <ArrowRight size={14} aria-hidden /></button>}
        </div>
        <div className="gr-app-banner-in">
          <div className="gr-app-banner-id">
            <div className="gr-app-banner-row">
              <AppGlyph app={app} size={64} color="#fff" className="gr-app-banner-glyph" />
              <BannerWord text={def.name} />
            </div>
            <span className="gr-caps">{def.kind}</span>
          </div>
          {app === "guion" || app === "folio" || app === "vector" || app === "hojas" || app === "diapositivas" || app === "foto"
            ? entering
              ? <BauhausArt comp={APP_BANNERS[app]!} palette={app} align="left" className="gr-app-banner-art" enter={[0.4, 1]} />
              : <LiveAppBanner app={app} className="gr-app-banner-art" />
            : APP_BANNERS[app] && <BauhausArt comp={APP_BANNERS[app]} palette={app} align="left" className="gr-app-banner-art" />}
        </div>
      </section>
      <div className="st-lib-inner">

        <div className="gr-lib-head gr-enter" style={{ "--i": 0 } as React.CSSProperties}>
          <div>
            <h2 className="gr-h2">{templates.length > 0 ? tt("Empezar con una plantilla") : heading}</h2>
            <p className="st-muted st-lib-notice"><HardDrive size={13} /> {tt("Guardados en este dispositivo")}</p>
          </div>
          <div className="flex gap-2">
            {onImport && <>
              <input ref={fileRef} type="file" accept={accept} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />
              <button type="button" className="st-action gr-btn" onClick={() => fileRef.current?.click()}><Upload size={14} /> {tt("Importar")}</button>
            </>}
            <button type="button" className="st-action is-primary gr-btn" onClick={() => onCreate()}><Plus size={14} /> {newLabel}</button>
          </div>
        </div>

        {templates.length > 0 && (
          <div className="gr-template-grid">
            {templates.map((t, n) => (
              <button key={t.id} type="button" className="gr-template gr-enter" style={{ "--i": 1 + Math.min(n, 8) } as React.CSSProperties} onClick={() => onCreate(t.id)} title={t.description} aria-label={tt("Nuevo a partir de «{0}»", t.name)}>
                <span className="gr-template-text">
                  <span className="gr-template-tag">{t.tag ?? def.kind}</span>
                  <strong>{t.name}</strong>
                  {t.kind && <span className="gr-template-kind">{t.kind}</span>}
                </span>
                <TemplateArt app={app} id={t.art ?? t.id} className="gr-template-art" />
              </button>
            ))}
          </div>
        )}

        <div className="st-lib-toolbar">
          <h2 className="gr-h2">{def.files ?? tt("Mis archivos")} <span className="gr-count">{items.length}</span></h2>
          <div className="st-lib-controls">
            <label className="st-search"><Search size={14} /><input aria-label={tt("Buscar")} placeholder={tt("Buscar…")} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <select className="st-select" aria-label={tt("Ordenar")} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="recent">{tt("Más recientes")}</option><option value="old">{tt("Más antiguos")}</option><option value="name">{tt("Nombre A–Z")}</option>
            </select>
            <button type="button" className={cn("st-tool", grid && "is-on")} aria-label={tt("Cuadrícula")} aria-pressed={grid} onClick={() => setGrid(true)}><Grid2X2 size={15} /></button>
            <button type="button" className={cn("st-tool", !grid && "is-on")} aria-label={tt("Lista")} aria-pressed={!grid} onClick={() => setGrid(false)}><List size={15} /></button>
          </div>
        </div>

        {list.length === 0 ? (
          <div className="st-empty gr-empty"><p>{items.length ? tt("Ningún archivo coincide con la búsqueda.") : tt("Aún no hay archivos. Crea uno nuevo o empieza con una plantilla.")}</p></div>
        ) : (
          <div className={grid ? "gr-file-grid" : "gr-file-list"}>
            {list.map((d) => (
              <article className="gr-file" key={d.id}>
                <button type="button" className="gr-file-open" onClick={() => onOpen(d.id)} aria-label={tt("Abrir {0}", d.title || tt("Sin título"))}>
                  <span className="gr-file-preview" data-kind={app} aria-hidden>
                    {d.thumb
                      ? <img src={d.thumb} alt="" />
                      : <span className={cn("gr-page", thumb === "script" && "is-script")}><strong>{d.title}</strong><span>{d.preview?.slice(0, 260)}</span></span>}
                  </span>
                </button>
                <div className="gr-file-band">
                  <span className="gr-file-text">
                    <strong>{d.title || tt("Sin título")}</strong>
                    <span>{d.meta ? `${d.meta} · ` : ""}{when(d.updatedAt)}</span>
                  </span>
                  <CardMenu label={tt("Opciones de {0}", d.title || tt("Sin título"))} items={[
                    { label: tt("Abrir"), icon: <FolderOpen size={14} />, run: () => onOpen(d.id) },
                    { label: tt("Renombrar"), icon: <Pencil size={14} />, run: () => { setRenaming(d); setName(d.title); } },
                    { label: tt("Duplicar"), icon: <Copy size={14} />, run: () => onDuplicate(d.id) },
                    { label: tt("Eliminar"), icon: <Trash2 size={14} />, run: () => setDeleting(d), danger: true },
                  ]} />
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
