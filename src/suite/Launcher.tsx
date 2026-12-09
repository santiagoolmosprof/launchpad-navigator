import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Plus, Search, Trash2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { getApp, SUITE_APPS, tonesOf, type SuiteApp } from "./apps";
import { AppGlyph, Wordmark } from "./brand/AppGlyph";
import { LiveBanner, LiveBrand } from "./brand/LiveBanner";
import { CardMenu } from "./brand/CardMenu";
import { BauhausArt, HOME_BANNER, HOME_BRAND, TILES } from "./brand/Pattern";
import { GREMIO_ORANGE } from "./brand/palette";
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

/** Bloque de color de una app: patrón tono sobre tono a la derecha, icono, nombre y tipo. */
function AppTile({ app }: { app?: SuiteApp }) {
  const { resolved } = useTheme();
  const color = app ? tonesOf(app.id).main : resolved === "dark" ? "#3A3530" : "#E6E0D5";
  const inner = (
    <>
      <BauhausArt comp={TILES[app?.id ?? "extras"] ?? TILES.vector} base={color} className="gr-tile-art" />
      <span className="gr-tile-icon" aria-hidden>{app ? <AppGlyph app={app.id} size={30} color="#fff" /> : <Plus size={30} strokeWidth={2.2} />}</span>
      <span className="gr-tile-text">
        <strong>{app ? app.name : tt("Extras")}</strong>
        <span>{app ? app.kind : tt("Próximas aplicaciones")}</span>
      </span>
      {app?.path && <ArrowUpRight className="gr-tile-go" size={18} aria-hidden />}
    </>
  );
  const style = app ? toneVars(app) : undefined;
  return app?.path ? (
    <Link to={app.path} className="gr-tile" style={style} aria-label={tt("Abrir {0}, {1}", app.name, app.kind)} title={app.description}>{inner}</Link>
  ) : (
    <div className={`gr-tile is-soon${app ? "" : " is-extras"}`} style={style} aria-disabled="true" title={app?.description ?? tt("Próximas aplicaciones")}>{inner}</div>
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
      <div className="gr-section-head gr-enter" style={{ "--i": 5 } as React.CSSProperties}>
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
          <button type="button" className="gr-btn-pill" onClick={() => fileRef.current?.click()}>
            <Plus size={13} aria-hidden /> {tt("Abrir archivo .gremio")}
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
          {list.map((e, n) => {
            const app = getApp(e.kind);
            const title = e.title || tt("Sin título");
            return (
              <li key={`${e.kind}:${e.id}`} className="gr-file gr-enter" style={{ ...toneVars(app), "--i": 6 + Math.min(n, 4) } as React.CSSProperties}>
                <Link to={openPath(e.kind, e.id)} className="gr-file-open" aria-label={tt("Abrir {0} en {1}", title, app.name)}>
                  <span className="gr-file-preview" data-kind={e.kind} aria-hidden>
                    {e.thumb
                      ? <img src={e.thumb} alt="" />
                      : <span className={`gr-page${e.kind === "guion" ? " is-script" : ""}`}><strong>{e.title}</strong><span>{e.preview?.slice(0, 220)}</span></span>}
                  </span>
                </Link>
                <div className="gr-file-band">
                  <span className="gr-band-icon" aria-hidden><AppGlyph app={app.id} size={20} color="#fff" /></span>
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

/** La entrada animada de la portada solo se ve al abrir Gremio, no al volver desde una app. */
let entered = false;

/** Palabra «gremio.»: las letras suben desde detrás de una máscara y el punto aparece como un círculo. */
function HeroWord() {
  return (
    <h1 className="gr-hero-word" aria-label="gremio.">
      <span className="gr-wordmark gr-word-mask" aria-hidden>
        {"gremio".split("").map((ch, i) => <span key={i} className="gr-word-l" style={{ animationDelay: `${300 + i * 34}ms` }}>{ch}</span>)}
        <span className="gr-word-l gr-word-dot gr-dot">.</span>
      </span>
    </h1>
  );
}

export default function Launcher() {
  useAppTheme("home", tt("Gremio — Suite creativa"));
  const ready = SUITE_APPS.filter((a) => a.path || a.id === "mesa");
  const soon = SUITE_APPS.filter((a) => !ready.includes(a));
  // Animación de entrada solo la primera vez; luego se retira la clase para que filtrar no la repita
  const [entering, setEntering] = useState(() => !entered);
  useEffect(() => {
    entered = true;
    if (!entering) return;
    const t = window.setTimeout(() => setEntering(false), 2600);
    return () => window.clearTimeout(t);
  }, [entering]);

  return (
    <div className={`gr-home${entering ? " is-entering" : ""}`}>
      <section className="gr-hero" aria-label="Gremio">
        <div className="gr-hero-in">
          <div className="gr-hero-brand" style={{ background: GREMIO_ORANGE }}>
            {entering
              ? <BauhausArt comp={HOME_BRAND} className="gr-hero-brand-art" enter={[0, 0.4]} />
              : <LiveBrand className="gr-hero-brand-art" />}
            <HeroWord />
          </div>
          {entering
            ? <BauhausArt comp={HOME_BANNER} align="left" className="gr-hero-art" enter={[0.4, 1]} />
            : <LiveBanner className="gr-hero-art" />}
        </div>
      </section>

      <div className="gr-home-inner">
        <main>
          <section aria-labelledby="apps-title" className="gr-section">
            <div className="gr-section-head gr-enter" style={{ "--i": 0 } as React.CSSProperties}><h2 id="apps-title" className="gr-h2">{tt("Aplicaciones")}</h2></div>
            <ul className="gr-tile-grid">
              {ready.map((a, n) => <li key={a.id} className="gr-enter" style={{ "--i": 1 + n } as React.CSSProperties}><AppTile app={a} /></li>)}
            </ul>
          </section>

          <RecentFiles />


          <section aria-labelledby="soon-title" className="gr-section">
            <div className="gr-section-head gr-enter" style={{ "--i": 10 } as React.CSSProperties}><h2 id="soon-title" className="gr-h3">{tt("Próximamente")}</h2></div>
            <ul className="gr-tile-grid">
              {soon.map((a, n) => <li key={a.id} className="gr-enter" style={{ "--i": 11 + n } as React.CSSProperties}><AppTile app={a} /></li>)}
              <li className="gr-enter" style={{ "--i": 11 + soon.length } as React.CSSProperties}><AppTile /></li>
            </ul>
          </section>
        </main>

        <footer className="gr-footer">
          <Wordmark text="gremio" className="gr-footer-word" />
          <span className="gr-footer-note">{tt("Tus archivos se guardan en este dispositivo y funcionan sin conexión.")}</span>
          <div className="gr-footer-tools">
            <InstallButton />
            <LanguageSwitch />
            <ThemeSwitch />
          </div>
        </footer>
      </div>
    </div>
  );
}
