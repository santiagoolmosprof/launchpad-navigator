import { AlertCircle, Check, Cloud, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import {
  Menubar, MenubarContent, MenubarItem, MenubarMenu, MenubarSeparator, MenubarShortcut, MenubarSub, MenubarSubContent, MenubarSubTrigger, MenubarTrigger,
} from "@/components/ui/menubar";
import { cn } from "@/lib/utils";
import { getApp, type SuiteAppId } from "../apps";
import { AppGlyph, Wordmark } from "../brand/AppGlyph";
import { useAppTheme } from "../useAppTheme";
import { isSub, type MenuDef, type MenuEntry, type MenuItem } from "./menu";

import { tt } from "@/suite/i18n";
/**
 * Estructura común de todas las apps de Atelier:
 *
 *   ┌ cabecera ─ menú de la suite · icono de la app · nombre / título del archivo · estado ┐
 *   │            menús (Archivo, Edición…)                    · modos · acciones a la derecha │
 *   ├ barra de herramientas propia de cada app ─────────────────────────────────────────────┤
 *   │ panel izquierdo │            lienzo / documento              │ panel derecho          │
 *   └ barra de estado ──────────────────────────────────────────────────────────────────────┘
 *
 * Los colores salen del tema de cada app (src/index.css) y el color de marca de SUITE_APPS.
 */

export type SaveState = "saved" | "saving" | "dirty" | "error";

export function AppFrame({ app, title, className, children }: { app: SuiteAppId; title?: string; className?: string; children: React.ReactNode }) {
  const def = getApp(app);
  useAppTheme(app, title ? `${title} — ${def.name}` : `${def.name} — Gremio`);
  return (
    <div className={cn("st-app", className)} style={{ "--app-color": def.color } as React.CSSProperties}>
      {children}
    </div>
  );
}

function Entry({ it }: { it: MenuEntry }) {
  return (
    <MenubarItem disabled={it.disabled} onSelect={it.run} title={it.why}>
      <span className="w-3 shrink-0 text-center">{it.checked ? "✓" : ""}</span>
      <span className="flex-1">{it.label}{it.disabled && it.why ? <span className="st-muted block text-[10px]">{it.why}</span> : null}</span>
      {it.sc && <MenubarShortcut>{it.sc}</MenubarShortcut>}
    </MenubarItem>
  );
}

export function MenuItems({ items }: { items: MenuItem[] }) {
  return (
    <>
      {items.map((it, i) =>
        it === "-" ? <MenubarSeparator key={i} />
        : isSub(it) ? (
          <MenubarSub key={it.sub}><MenubarSubTrigger><span className="w-3 shrink-0" />{it.sub}</MenubarSubTrigger><MenubarSubContent><MenuItems items={it.items} /></MenubarSubContent></MenubarSub>
        ) : <Entry key={it.label} it={it} />,
      )}
    </>
  );
}

export function SaveIndicator({ state, label, tip }: { state: SaveState; label?: string; tip?: string }) {
  const text = label ?? (state === "saving" ? tt("Guardando…") : state === "saved" ? tt("Guardado") : state === "error" ? tt("Error al guardar") : tt("Sin guardar"));
  return (
    <span className={`st-save is-${state}`} title={tip ?? tt("Se guarda automáticamente en este dispositivo")} role="status">
      {state === "saving" ? <Loader2 size={12} className="animate-spin" /> : state === "saved" ? <Check size={12} /> : state === "error" ? <AlertCircle size={12} /> : <Cloud size={12} />}
      <span>{text}</span>
    </span>
  );
}

type HeaderProps = {
  app: SuiteAppId;
  /** Título del archivo abierto. Si hay onTitle se puede editar en la propia cabecera. */
  title?: string;
  onTitle?: (t: string) => void;
  titlePlaceholder?: string;
  save?: SaveState;
  saveLabel?: string;
  saveTip?: string;
  menus?: MenuDef[];
  /** Selector de modos o vistas, centrado en la cabecera. */
  center?: React.ReactNode;
  /** Botones a la derecha (compartir, exportar…). */
  actions?: React.ReactNode;
  /** Pulsar el icono de la app (p. ej. ir a la biblioteca de documentos). */
  onAppClick?: () => void;
};

/** Icono de cuadrícula 2 × 2 que acompaña a «gremio.» (vuelve a la portada). */
function GridDots() {
  return <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" className="st-home-grid">{[[0, 0], [7, 0], [0, 7], [7, 7]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width="5" height="5" rx="1" fill="currentColor" />)}</svg>;
}

export function AppHeader({ app, title, onTitle, titlePlaceholder = "Sin título", save, saveLabel, saveTip, menus, center, actions, onAppClick }: HeaderProps) {
  const def = getApp(app);
  const badge = <span className="st-badge" aria-hidden><AppGlyph app={app} size={17} color="#fff" /></span>;
  return (
    <header className="st-header no-print">
      <Link to="/" className="st-home" title={tt("Portada de Gremio")} aria-label={tt("Volver a la portada de Gremio")}><GridDots /><Wordmark text="gremio" /></Link>
      <span className="st-home-sep" aria-hidden />
      {onAppClick ? <button type="button" className="st-badge-btn" onClick={onAppClick} title={tt("Mis archivos de {0}", def.name)} aria-label={tt("Mis archivos de {0}", def.name)}>{badge}</button> : badge}
      <div className="st-header-main">
        <div className="st-title-row">
          <span className="st-app-name">{def.name}</span>
          {title !== undefined && <span className="st-title-sep">/</span>}
          {title !== undefined && (onTitle
            ? <input className="st-title" aria-label={tt("Nombre del archivo")} value={title} placeholder={titlePlaceholder} size={Math.max(8, Math.min(48, (title || titlePlaceholder).length + 1))} onChange={(e) => onTitle(e.target.value)} />
            : <span className="st-title is-static">{title || titlePlaceholder}</span>)}
          {save && <SaveIndicator state={save} label={saveLabel} tip={saveTip} />}
        </div>
        {menus && menus.length > 0 && (
          <Menubar className="st-menubar">
            {menus.map((m) => (
              <MenubarMenu key={m.title}><MenubarTrigger>{m.title}</MenubarTrigger><MenubarContent><MenuItems items={m.items} /></MenubarContent></MenubarMenu>
            ))}
          </Menubar>
        )}
      </div>
      {center && <div className="st-header-center">{center}</div>}
      <div className="st-header-actions">{actions}</div>
    </header>
  );
}

/** Selector de modos (pestañas segmentadas) con el mismo aspecto en todas las apps. */
export function ModeSwitch<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string; icon?: React.ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="st-modes" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={value === o.id} className={cn("st-mode", value === o.id && "is-on")} onClick={() => onChange(o.id)}>
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  );
}

export function Toolbar({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("st-toolbar no-print", className)}>{children}</div>;
}
export const ToolGroup = ({ children }: { children: React.ReactNode }) => <div className="st-tool-group">{children}</div>;

export function ToolButton({ active, className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return <button type="button" aria-pressed={active} className={cn("st-tool", active && "is-on", className)} aria-label={rest["aria-label"] ?? rest.title} {...rest}>{children}</button>;
}

export function ActionButton({ primary, className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return <button type="button" className={cn("st-action", primary && "is-primary", className)} {...rest}>{children}</button>;
}

/** Panel lateral con cabecera de sección. */
export function SidePanel({ side = "left", title, actions, className, children }: { side?: "left" | "right"; title?: React.ReactNode; actions?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <aside className={cn("st-side no-print", side === "right" && "is-right", className)}>
      {title && <div className="st-side-head"><span>{title}</span>{actions}</div>}
      <div className="st-side-body">{children}</div>
    </aside>
  );
}

export function StatusBar({ children, right }: { children?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <footer className="st-status no-print">
      <div className="st-status-left">{children}</div>
      <div className="st-status-right">{right}</div>
    </footer>
  );
}

/** Control de zoom de la barra de estado. */
export function ZoomControl({ value, onChange, min = 50, max = 200, step = 10 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <span className="st-zoom">
      <button type="button" aria-label={tt("Reducir zoom")} onClick={() => onChange(Math.max(min, value - step))}>−</button>
      <button type="button" className="st-zoom-val" title={tt("Restablecer al 100 %")} onClick={() => onChange(100)}>{value}%</button>
      <button type="button" aria-label={tt("Aumentar zoom")} onClick={() => onChange(Math.min(max, value + step))}>+</button>
    </span>
  );
}
