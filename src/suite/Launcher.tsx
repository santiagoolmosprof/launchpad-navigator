import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, FolderOpen, Search } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { getApp, SUITE_APPS, type SuiteApp } from "./apps";
import { readAtelierFile, type AtelierKind } from "./storage/atelier";
import { listEntries, onRegistryChange, openPath, putInbox, type SuiteEntry } from "./storage/registry";
import { useAppTheme } from "./useAppTheme";
import { setThemePref, useTheme, type ThemePref } from "./theme";
import { Download, Languages, Monitor, Moon, Sun } from "lucide-react";
import { locale, LOCALES, setLocale, ttc, type Locale } from "./i18n";
import { promptInstall, usePwa } from "./pwa/pwa";

import { tt } from "@/suite/i18n";
function AppIcon({ app }: { app: SuiteApp }) {
  const Icon = app.icon;
  return (
    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg" style={{ background: app.color }}>
      <Icon className="size-5 text-white" strokeWidth={1.75} />
    </span>
  );
}

function AppTile({ app }: { app: SuiteApp }) {
  const inner = (
    <>
      <div className="flex items-start justify-between">
        <AppIcon app={app} />
        {app.path && (
          <ArrowUpRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
        )}
      </div>
      <div className="mt-6">
        <div className="font-medium">{app.name}</div>
        <div className="mt-0.5 text-sm text-muted-foreground">{app.kind}</div>
      </div>
    </>
  );
  const base = "group flex h-full flex-col rounded-xl border border-border bg-card p-5 text-left transition-colors";
  return app.path ? (
    <Link
      to={app.path}
      className={`${base} hover:border-foreground/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}
      aria-label={tt("Abrir {0}, {1}", app.name, app.kind)}
      title={app.description}
    >
      {inner}
    </Link>
  ) : (
    <div className={`${base} opacity-50`} aria-disabled="true" title={app.description}>
      {inner}
    </div>
  );
}

const when = (t: string) => {
  const d = new Date(t);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "hace un momento";
  if (diff < 3600) return `hace ${Math.round(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.round(diff / 3600)} h`;
  return d.toLocaleDateString("es", { day: "numeric", month: "short" });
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
    <section aria-labelledby="recent-title" className="mb-14">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 id="recent-title" className="mr-auto text-lg font-medium">{tt("Recientes")}</h2>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <input className="w-44 bg-transparent outline-none" placeholder={tt("Buscar en todo…")} aria-label={tt("Buscar en todos los documentos")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {kinds.length > 1 && (
          <select className="h-9 rounded-lg border border-border bg-card px-2 text-sm" aria-label={tt("Filtrar por app")} value={kind} onChange={(e) => setKind(e.target.value as AtelierKind | "all")}>
            <option value="all">{tt("Todas las apps")}</option>
            {kinds.map((k) => <option key={k} value={k}>{getApp(k).name}</option>)}
          </select>
        )}
        <input ref={fileRef} type="file" accept=".atelier" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void openFile(f); e.target.value = ""; }} />
        <button type="button" className="flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm hover:border-foreground/25" onClick={() => fileRef.current?.click()}>
          <FolderOpen className="size-4" aria-hidden /> {tt("Abrir archivo .atelier")}
        </button>
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
          {entries.length ? tt("Ningún documento coincide con la búsqueda.") : tt("Los documentos que crees en cualquier app aparecerán aquí.")}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((e) => {
            const app = getApp(e.kind);
            const Icon = app.icon;
            return (
              <li key={`${e.kind}:${e.id}`}>
                <Link to={openPath(e.kind, e.id)} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:border-foreground/25" aria-label={tt("Abrir {0} en {1}", e.title || "Sin título", app.name)}>
                  {e.thumb
                    ? <img src={e.thumb} alt="" className="size-12 shrink-0 rounded-md border border-border bg-white object-contain" />
                    : <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-md" style={{ background: app.color }}><Icon className="size-5 text-white" strokeWidth={1.75} /></span>}
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{e.title || tt("Sin título")}</span>
                    <span className="block truncate text-xs text-muted-foreground">{app.name} · {e.meta ? `${e.meta} · ` : ""}{when(e.updatedAt)}</span>
                  </span>
                </Link>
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
    <label className="flex h-8 items-center gap-1.5 rounded-lg bg-muted px-2 text-xs text-muted-foreground" title={tt("Idioma")}>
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
    <button type="button" onClick={() => void promptInstall()} title={tt("Instala Atelier como app: se abre en su propia ventana y funciona sin conexión.")}
      className="flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs hover:border-foreground/25">
      <Download className="size-3.5" aria-hidden /> {tt("Instalar Atelier")}
    </button>
  );
}

function ThemeSwitch() {
  const { pref } = useTheme();
  const opts: [ThemePref, string, typeof Sun][] = [["light", tt("Claro"), Sun], ["dark", tt("Oscuro"), Moon], ["system", tt("Según el sistema"), Monitor]];
  return (
    <div role="radiogroup" aria-label={tt("Tema")} className="inline-flex gap-0.5 rounded-lg bg-muted p-0.5">
      {opts.map(([v, label, Icon]) => (
        <button key={v} type="button" role="radio" aria-checked={pref === v} title={label} aria-label={label} onClick={() => setThemePref(v)}
          className={`grid size-7 place-items-center rounded-md ${pref === v ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}

export default function Launcher() {
  useAppTheme("home", "Atelier — Suite creativa");
  const ready = SUITE_APPS.filter((a) => a.path);
  const soon = SUITE_APPS.filter((a) => !a.path);

  return (
    <div className="min-h-full bg-background">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 pt-10">
        <span className="text-sm font-semibold tracking-tight">{tt("Atelier")}</span>
        <div className="flex items-center gap-2">
          <InstallButton />
          <LanguageSwitch />
          <ThemeSwitch />
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 pb-16">
        <h1 className="pt-16 pb-12 text-3xl font-medium tracking-tight">{ttc("portada", "Inicio")}</h1>

        <RecentFiles />

        <h2 className="mb-4 text-lg font-medium">{tt("Aplicaciones")}</h2>

        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {ready.map((a) => (
            <li key={a.id}>
              <AppTile app={a} />
            </li>
          ))}
        </ul>

        {soon.length > 0 && (
          <section aria-labelledby="soon-title" className="mt-14">
            <h2 id="soon-title" className="mb-4 text-sm text-muted-foreground">
              {tt("Próximamente")}
            </h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {soon.map((a) => (
                <li key={a.id}>
                  <AppTile app={a} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
