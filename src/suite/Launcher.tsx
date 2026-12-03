import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { SUITE_APPS, type SuiteApp } from "./apps";
import { useAppTheme } from "./useAppTheme";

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
      aria-label={`Abrir ${app.name}, ${app.kind}`}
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

export default function Launcher() {
  useAppTheme("home", "Atelier — Suite creativa");
  const ready = SUITE_APPS.filter((a) => a.path);
  const soon = SUITE_APPS.filter((a) => !a.path);

  return (
    <div className="min-h-full bg-background">
      <header className="mx-auto max-w-5xl px-6 pt-10">
        <span className="text-sm font-semibold tracking-tight">Atelier</span>
      </header>

      <main className="mx-auto max-w-5xl px-6 pb-16">
        <h1 className="pt-16 pb-12 text-3xl font-medium tracking-tight">Aplicaciones</h1>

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
              Próximamente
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
