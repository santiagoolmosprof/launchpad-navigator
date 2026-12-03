import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { SUITE_APPS, type SuiteApp } from "./apps";
import { useAppTheme } from "./useAppTheme";

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 6 ? "Buenas noches" : h < 14 ? "Buenos días" : h < 21 ? "Buenas tardes" : "Buenas noches";
}

function AppIcon({ app, size = 56 }: { app: SuiteApp; size?: number }) {
  const Icon = app.icon;
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-2xl shadow-lg ring-1 ring-white/10"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(145deg, color-mix(in oklab, ${app.color} 100%, white 12%), color-mix(in oklab, ${app.color} 80%, black 35%))`,
      }}
    >
      <Icon className="text-white drop-shadow" style={{ width: size * 0.46, height: size * 0.46 }} strokeWidth={1.75} />
    </span>
  );
}

function AppTile({ app }: { app: SuiteApp }) {
  const inner = (
    <>
      <div className="flex items-start justify-between">
        <AppIcon app={app} />
        {app.path ? (
          <ArrowUpRight className="size-5 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
        ) : (
          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Próximamente
          </span>
        )}
      </div>
      <div className="mt-5">
        <div className="text-lg font-semibold tracking-tight">{app.name}</div>
        <div className="text-sm text-muted-foreground">{app.kind}</div>
        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground/80">{app.description}</p>
      </div>
    </>
  );
  const base = "group relative flex h-full flex-col rounded-2xl border border-border bg-card p-5 text-left transition";
  return app.path ? (
    <Link
      to={app.path}
      className={`${base} hover:-translate-y-0.5 hover:border-[color:var(--tile)] hover:shadow-[0_18px_40px_-20px_var(--tile)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
      style={{ ["--tile" as string]: app.color }}
      aria-label={`Abrir ${app.name}, ${app.kind}`}
    >
      {inner}
    </Link>
  ) : (
    <div className={`${base} opacity-60`} aria-disabled="true">
      {inner}
    </div>
  );
}

export default function Launcher() {
  useAppTheme("home", "Atelier — Suite creativa");
  const ready = SUITE_APPS.filter((a) => a.path);
  const soon = SUITE_APPS.filter((a) => !a.path);
  const today = new Intl.DateTimeFormat("es", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  return (
    <div className="min-h-full bg-background">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 opacity-60"
        style={{
          background:
            "radial-gradient(60rem 30rem at 10% -10%, oklch(0.78 0.14 75 / 0.12), transparent 60%), radial-gradient(50rem 30rem at 100% 0%, oklch(0.6 0.15 280 / 0.12), transparent 60%)",
        }}
      />
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-primary font-display text-lg font-semibold italic text-primary-foreground">
            A
          </span>
          <span className="font-display text-2xl font-semibold italic tracking-tight">Atelier</span>
        </div>
        <span className="text-sm capitalize text-muted-foreground">{today}</span>
      </header>

      <main className="relative mx-auto max-w-6xl px-6 pb-16">
        <section className="pb-10 pt-8">
          <h1 className="font-display text-4xl font-medium tracking-tight sm:text-5xl">{greeting()}.</h1>
          <p className="mt-3 max-w-xl text-muted-foreground">¿Qué quieres crear hoy? Abre una app para empezar.</p>
        </section>

        <section aria-labelledby="apps-title">
          <h2 id="apps-title" className="mb-4 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Aplicaciones
          </h2>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ready.map((a) => (
              <li key={a.id}>
                <AppTile app={a} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="soon-title" className="mt-12">
          <h2 id="soon-title" className="mb-4 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            En camino
          </h2>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {soon.map((a) => (
              <li key={a.id}>
                <AppTile app={a} />
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-14 text-xs text-muted-foreground">
          Todo se guarda en este navegador. Ninguna app sube tus archivos a un servidor.
        </p>
      </main>
    </div>
  );
}
