import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, FolderOpen, Plus, Search, Trash2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { getApp, SUITE_APPS, tonesOf, type SuiteApp } from "./apps";
import { AppGlyph, Wordmark } from "./brand/AppGlyph";
import { CardMenu } from "./brand/CardMenu";
import { BAND, Pattern, TILE } from "./brand/Pattern";
import { GREMIO_ORANGE, INK, PALETTES } from "./brand/palette";
import { ATELIER_ACCEPT, readAtelierFile, type AtelierKind } from "./storage/atelier";
import { listEntries, onRegistryChange, openPath, putInbox, removeEntry, type SuiteEntry } from "./storage/registry";
import { useAppTheme } from "./useAppTheme";
import { setThemePref, useTheme, type ThemePref } from "./theme";
import { Download, Languages, Monitor, Moon, Sun } from "lucide-react";
import { locale, LOCALES, setLocale, type Locale } from "./i18n";
import { promptInstall, usePwa } from "./pwa/pwa";

import { tt } from "@/suite/i18n";
const toneVars = (app: SuiteApp) => {
  const t = tonesOf(app.id);
  return { "--tone-dark": t.dark, "--tone-main": t.main, "--tone-medium": t.medium, "--tone-light": t.light, "--tone-sel": t.sel } as React.CSSProperties;
};

/** Bloque de color de una app: patrón al 25 %, icono, nombre y tipo de programa. */
function AppTile({ app }: { app: SuiteApp }) {
  const inner = (
    <>
      <Pattern cells={TILE} cols={3} rows={2} ghost={{ color: "#fff", opacity: 0.25 }} align="right" className="gr-tile-art" />
      <span className="gr-tile-icon" aria-hidden><AppGlyph app={app.id} size={26} color="#fff" /></span>
      <span className="gr-tile-text">
        <strong>{app.name}</strong>
        <span>{app.kind}</span>
      </span>
      {app.path ? <ArrowUpRight className="gr-tile-go" size={18} aria-hidden /> : <span className="gr-chip">{tt("Pronto")}</span>}
    </>
  );
  return app.path ? (
    <Link to={app.path} className="gr-tile" style={toneVars(app)} aria-label={tt("Abrir {0}, {1}", app.name, app.kind)} title={app.description}>{inner}</Link>
  ) : (
    <div className="gr-tile is-soon" style={toneVars(app)} aria-disabled="true" title={app.description}>{inner}</div>
  );
}

/** Tarjeta de «Próximamente»: marfil con el color de la app solo en el icono. */
function SoonTile({ app }: { app?: SuiteApp }) {
  const color = app ? app.color : INK;
  return (
    <div className="gr-soon" aria-disabled="true" title={app?.description}>
      <span className="gr-soon-icon" style={{ background: color }} aria-hidden>{app ? <AppGlyph app={app.id} size={20} color="#fff" /> : <Plus size={20} color="#fff" />}</span>
      <span className="gr-tile-text">
        <strong>{app ? app.name : tt("Extras")}</strong>
        <span>{app ? app.kind : tt("Complementos y plantillas")}</span>
      </span>
    </div>
  );
}

const when = (t: string) => {
  const d = new Date(t);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return tt("hace un momento");
  if (diff < 3600) return tt("hace {0} min", Math.round(diff / 60));
  if (diff < 86400) return tt("hace {0} h", Math.round(diff / 3600));
  return d.toLocaleDateString(locale(), { day: "numeric", month: "short" });
};

/** Documentos de todas las apps (registro común), con búsqueda y filtro por app. */
function RecentFiles() {
  const [entries, setEntries] = useState<SuiteEntry[]>([]);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<AtelierKind | "all">("all");
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const load = () => void listEntries().then(setEntries).catch(() => setEntries([]));
    load();
    return onRegistryChange(load);
  }, []);

  const kinds = useMemo(() => [...new Set(entries.map((e) => e.kind))], [entries]);
  const list = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("es");
    return entries
      .filter((e) => kind === "all" || e.kind === kind)
      .filter((e) => !q || e.title.toLocaleLowerCase("es").includes(q) || (e.preview ?? "").toLocaleLowerCase("es").includes(q))
      .slice(0, q ? 60 : 12);
  }, [entries, query, kind]);

  const openFile = async (file: File) => {
    try {
      const f = await readAtelierFile(file);
      await putInbox(f);
      navigate(`/${f.kind}?inbox`);
    } catch (e) {
      setError(e instanceof Error ? e.message : tt("No se pudo abrir el archivo."));
    }
  };

  // App instalada: abrir los .atelier con doble clic desde el sistema (File Handling API).
  useEffect(() => {
    const lq = (window as unknown as { launchQueue?: { setConsumer: (cb: (p: { files: FileSystemFileHandle[] }) => void) => void } }).launchQueue;
    lq?.setConsumer(async ({ files }) => {
      const h = files?.[0];
      if (h) void openFile(await h.getFile());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section aria-labelledby="recent-title" className="gr-section">
      <div className="gr-section-head">
        <h2 id="recent-title" className="gr-h2">{tt("Recientes")} {entries.length > 0 && <span className="gr-count">{entries.length}</span>}</h2>
        <div className="gr-controls">
          <label className="gr-search">
            <Search size={15} aria-hidden />
            <input placeholder={tt("Buscar en todo…")} aria-label={tt("Buscar en todos los documentos")} value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <select className="gr-select" aria-label={tt("Filtrar por app")} value={kind} onChange={(e) => setKind(e.target.value as AtelierKind | "all")}>
            <option value="all">{tt("Todas las apps")}</option>
            {kinds.map((k) => <option key={k} value={k}>{getApp(k).name}</option>)}
          </select>
          <input ref={fileRef} type="file" accept={ATELIER_ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void openFile(f); e.target.value = ""; }} />
          <button type="button" className="gr-btn-dark" onClick={() => fileRef.current?.click()}>
            <FolderOpen size={15} aria-hidden /> {tt("Abrir archivo .gremio")}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="gr-error">{error}</p>}
      {list.length === 0 ? (
        <p className="gr-empty">
          {entries.length ? tt("Ningún documento coincide con la búsqueda.") : tt("Los documentos que crees en cualquier app aparecerán aquí.")}
        </p>
      ) : (
        <ul className="gr-recent-grid">
          {list.map((e) => {
            const app = getApp(e.kind);
            const title = e.title || tt("Sin título");
            return (
              <li key={`${e.kind}:${e.id}`} className="gr-file" style={toneVars(app)}>
                <Link to={openPath(e.kind, e.id)} className="gr-file-open" aria-label={tt("Abrir {0} en {1}", title, app.name)}>
                  <span className="gr-file-preview" aria-hidden>
                    {e.thumb
                      ? <img src={e.thumb} alt="" />
                      : <span className={`gr-page${e.kind === "guion" ? " is-script" : ""}`}><strong>{e.title}</strong><span>{e.preview?.slice(0, 220)}</span></span>}
                  </span>
                </Link>
                <div className="gr-file-band">
                  <Pattern cells={BAND} cols={6} rows={1} ghost={{ color: "#fff", opacity: 0.2 }} align="right" className="gr-band-art" />
                  <span className="gr-band-icon" aria-hidden><AppGlyph app={app.id} size={16} color="#fff" /></span>
                  <span className="gr-file-text">
                    <strong>{title}</strong>
                    <span>{app.name} · {e.meta ? `${e.meta} · ` : ""}{when(e.updatedAt)}</span>
                  </span>
                  <CardMenu label={tt("Opciones de {0}", title)} items={[
                    { label: tt("Abrir en {0}", app.name), icon: <ArrowUpRight size={14} />, run: () => navigate(openPath(e.kind, e.id)) },
                    { label: tt("Quitar de recientes"), icon: <Trash2 size={14} />, run: () => void removeEntry(e.kind, e.id), danger: true },
                  ]} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function LanguageSwitch() {
  return (
    <label className="gr-pill" title={tt("Idioma")}>
      <Languages className="size-3.5" aria-hidden />
      <select aria-label={tt("Idioma")} className="bg-transparent text-foreground outline-none" value={locale()} onChange={(e) => setLocale(e.target.value as Locale)}>
        {LOCALES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
    </label>
  );
}

function InstallButton() {
  const { canInstall } = usePwa();
  if (!canInstall) return null;
  return (
    <button type="button" onClick={() => void promptInstall()} title={tt("Instala Gremio como app: se abre en su propia ventana y funciona sin conexión.")}
      className="gr-pill is-button">
      <Download className="size-3.5" aria-hidden /> {tt("Instalar Gremio")}
    </button>
  );
}

function ThemeSwitch() {
  const { pref } = useTheme();
  const opts: [ThemePref, string, typeof Sun][] = [["light", tt("Claro"), Sun], ["dark", tt("Oscuro"), Moon], ["system", tt("Según el sistema"), Monitor]];
  return (
    <div role="radiogroup" aria-label={tt("Tema")} className="gr-pill is-group">
      {opts.map(([v, label, Icon]) => (
        <button key={v} type="button" role="radio" aria-checked={pref === v} title={label} aria-label={label} onClick={() => setThemePref(v)}
          className={`gr-seg${pref === v ? " is-on" : ""}`}>
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}

export default function Launcher() {
  useAppTheme("home", tt("Gremio — Suite creativa"));
  const ready = SUITE_APPS.filter((a) => a.path || a.id === "mesa");
  const soon = SUITE_APPS.filter((a) => !ready.includes(a));

  return (
    <div className="gr-home">
      <div className="gr-home-inner">
        <header className="gr-topbar">
          <span className="gr-topbar-name">{tt("Suite creativa")}</span>
          <div className="flex items-center gap-2">
            <InstallButton />
            <LanguageSwitch />
            <ThemeSwitch />
          </div>
        </header>

        <section className="gr-hero" aria-label="Gremio">
          <div className="gr-hero-brand" style={{ background: GREMIO_ORANGE }}>
            <h1 className="gr-hero-word"><Wordmark text="gremio" /></h1>
            <p className="gr-hero-sub">{tt("Un taller de apps para dibujar, escribir y producir.")}</p>
          </div>
          <div className="gr-hero-art" style={{ background: PALETTES.folio.sel }}>
            <Pattern multicolor repeat={2} className="gr-hero-pattern" />
          </div>
        </section>

        <main>
          <RecentFiles />

          <section aria-labelledby="apps-title" className="gr-section">
            <div className="gr-section-head"><h2 id="apps-title" className="gr-h2">{tt("Aplicaciones")}</h2></div>
            <ul className="gr-tile-grid">
              {ready.map((a) => <li key={a.id}><AppTile app={a} /></li>)}
            </ul>
          </section>

          <section aria-labelledby="soon-title" className="gr-section">
            <div className="gr-section-head"><h2 id="soon-title" className="gr-h2 is-quiet">{tt("Próximamente")}</h2></div>
            <ul className="gr-tile-grid">
              {soon.map((a) => <li key={a.id}><SoonTile app={a} /></li>)}
              <li><SoonTile /></li>
            </ul>
          </section>
        </main>

        <footer className="gr-footer">
          <Wordmark text="gremio" className="gr-footer-word" />
          <span>{tt("Tus archivos se guardan en este dispositivo y funcionan sin conexión.")}</span>
        </footer>
      </div>
    </div>
  );
}
