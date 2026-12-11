import { useEffect, useState } from "react";
import { ArrowBigUp, ChevronDown, ChevronRight, Combine, Copy, Ellipsis, Group, Image as ImageIcon, Maximize, Monitor, Option, Redo2, SlidersHorizontal, Trash2, Undo2, Ungroup, X } from "lucide-react";
import { SuiteHomeLink } from "@/suite/SuiteHomeLink";
import * as A from "./actions";
import { Canvas } from "./Canvas";
import { isSub, useMenus, type FileCmds, type MenuEntry, type MenuItem } from "./menus";
import { RightPanels } from "./Panels";
import { ed, useEd } from "./store";
import { paintCss, TOOLS, useActiveStyle } from "./Toolbar";
import { useMods } from "./touch";
import type { Tool } from "./types";

import { tt } from "@/suite/i18n";
const KEY = "vector:ui";

/**
 * Interfaz de tableta: se activa sola en pantallas táctiles grandes (iPad) y se recuerda la
 * elección del usuario. `?ui=desktop` o `?ui=tablet` en la dirección la fuerzan.
 */
export function useTabletMode(): [boolean, (v: boolean) => void] {
  const [tablet, setTablet] = useState(() => {
    if (typeof window === "undefined") return false;
    const pick = new URLSearchParams(location.search).get("ui") ?? localStorage.getItem(KEY);
    if (pick === "tablet" || pick === "desktop") return pick === "tablet";
    // Pantallas táctiles (iPad, tabletas y teléfonos) y ventanas muy estrechas: interfaz táctil.
    return matchMedia("(pointer: coarse)").matches || innerWidth < 700;
  });
  return [tablet, (v) => { localStorage.setItem(KEY, v ? "tablet" : "desktop"); setTablet(v); }];
}

/** Herramientas agrupadas por familias: un botón por grupo; tocar el activo despliega el resto. */
const RAIL: Tool[][] = [
  ["select"], ["direct"], ["pen"], ["pencil", "brush", "width"], ["text"],
  ["rect", "rrect", "ellipse", "line", "polygon", "star"], ["shapebuilder"], ["eraser", "scissors", "knife"],
  ["gradient", "eyedropper"], ["artboard"], ["hand", "zoom"],
];
const lastInGroup = new Map<string, Tool>();

function RailGroup({ group }: { group: Tool[] }) {
  const tool = useEd((s) => s.tool);
  const [open, setOpen] = useState(false);
  const active = group.includes(tool);
  if (active) lastInGroup.set(group[0], tool);
  const shown = TOOLS.find((x) => x.t === (active ? tool : lastInGroup.get(group[0]) ?? group[0]))!;
  const multi = group.length > 1;
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!(e.target as Element).closest(".vs-rail-fly, .vs-rail-group")) setOpen(false); };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [open]);
  return (
    <div className="vs-rail-group relative">
      <button
        aria-label={multi ? tt("{0} (más herramientas)", shown.label) : shown.label} title={shown.label} aria-pressed={active} aria-expanded={multi ? open : undefined}
        className={`vs-tb-btn ${active ? "is-tool" : ""}`}
        onClick={() => { if (multi && active) setOpen(!open); else { ed().setTool(shown.t); setOpen(false); } }}
      >
        <shown.Icon />
        {multi && <span aria-hidden className="vs-rail-more" />}
      </button>
      {open && (
        <div className="vs-glass vs-rail-fly" role="menu">
          {group.map((t) => {
            const it = TOOLS.find((x) => x.t === t)!;
            return (
              <button key={t} role="menuitemradio" aria-checked={tool === t} className={`vs-sheet-item ${tool === t ? "is-on" : ""}`} onClick={() => { ed().setTool(t); setOpen(false); }}>
                <it.Icon className="size-5" /> <span>{it.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const flatten = (items: MenuItem[]): MenuEntry[] =>
  items.flatMap((i) => (i === "-" ? [] : isSub(i) ? flatten(i.items).map((e) => ({ ...e, label: `${i.sub} · ${e.label}` })) : [i]));

export function TabletShell({ f, onDesktop }: { f: FileCmds; onDesktop: () => void }) {
  const tool = useEd((s) => s.tool);
  const sel = useEd((s) => s.selection);
  const name = useEd((s) => s.doc.name);
  const canUndo = useEd((s) => s.past.length > 0);
  const canRedo = useEd((s) => s.future.length > 0);
  const zoom = useEd((s) => s.view.zoom);
  const menus = useMenus(f);
  const [inspector, setInspector] = useState(() => typeof window !== "undefined" && innerWidth >= 1000);
  const [menu, setMenu] = useState<string | null>(null);
  const st = useActiveStyle();
  const rulersOn = useEd((s) => s.ui.rulers);
  const go = (fn?: () => void) => () => { setMenu(null); fn?.(); };

  // Las reglas se desplazan bajo la barra flotante para poder sacar guías con el dedo.
  useEffect(() => {
    const place = () => {
      const top = document.querySelector(".vs-tablet-top")?.getBoundingClientRect();
      const vp = document.querySelector(".vs-tablet")?.getBoundingClientRect();
      ed().setUI({ rulerT: top && vp ? Math.round(top.bottom - vp.top + 8) : 84, rulerL: 0 });
    };
    place();
    addEventListener("resize", place);
    return () => { removeEventListener("resize", place); ed().setUI({ rulerT: 0, rulerL: 0 }); };
  }, []);

  // Encaja la mesa al entrar y al girar el iPad.
  useEffect(() => {
    const fit = () => setTimeout(A.fitArtboard, 60);
    fit();
    addEventListener("orientationchange", fit);
    return () => removeEventListener("orientationchange", fit);
  }, []);

  return (
    <div className={`vs-tablet${rulersOn ? " has-rulers" : ""}`}>
      <main className="vs-stage" aria-label={tt("Lienzo")}><Canvas /></main>

      <header className="vs-glass vs-tablet-top">
        <SuiteHomeLink className="size-10 rounded-xl" />
        <button className="vs-tb-btn w-auto max-w-[40%] gap-1 px-3 font-medium" onClick={() => setMenu(menu ? null : "Archivo")} aria-label={tt("Menú Archivo")}>
          <span className="truncate">{name}</span><ChevronDown className="size-4 shrink-0 opacity-60" />
        </button>
        <div className="mx-auto flex items-center gap-1">
          <button aria-label={tt("Deshacer")} disabled={!canUndo} className="vs-tb-btn" onClick={() => ed().undo()}><Undo2 /></button>
          <button aria-label={tt("Rehacer")} disabled={!canRedo} className="vs-tb-btn" onClick={() => ed().redo()}><Redo2 /></button>
          <button aria-label={tt("Encajar mesa de trabajo")} className="vs-tb-btn w-auto gap-1.5 px-3 tabular-nums" onClick={() => A.fitArtboard()}><Maximize className="!size-4" />{Math.round(zoom * 100)} %</button>
        </div>
        <button aria-label={tt("Más órdenes")} className="vs-tb-btn" onClick={() => setMenu(menu ? null : "Objeto")}><Ellipsis /></button>
        <button aria-label={tt("Inspector")} aria-pressed={inspector} className={`vs-tb-btn ${inspector ? "is-on" : ""}`} onClick={() => setInspector(!inspector)}><SlidersHorizontal /></button>
        <button aria-label={tt("Interfaz de escritorio")} title={tt("Interfaz de escritorio")} className="vs-tb-btn" onClick={onDesktop}><Monitor /></button>
      </header>

      {menu && (
        <div className="absolute inset-0 z-30" onPointerDown={() => setMenu(null)}>
          <div role="dialog" aria-label={tt("Menú {0}", menu)} className="vs-glass vs-tablet-sheet" onPointerDown={(e) => e.stopPropagation()}>
            <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border p-2" style={{ scrollbarWidth: "none" }}>
              {menus.map((m) => (
                <button key={m.title} className={`vs-tab-chip ${menu === m.title ? "is-on" : ""}`} onClick={() => setMenu(m.title)}>{m.title}</button>
              ))}
              <button aria-label={tt("Cerrar menú")} className="vs-tb-btn ml-auto size-9" onClick={() => setMenu(null)}><X /></button>
            </div>
            <div className="grid min-h-0 grid-cols-2 content-start gap-1 overflow-y-auto p-2">
              {flatten(menus.find((m) => m.title === menu)?.items ?? []).map((it) => (
                <button key={it.label} disabled={it.disabled} className="vs-sheet-item" onClick={go(it.run)}>
                  <span className="flex-1">{it.checked ? "✓ " : ""}{it.label}</span>
                  {!it.disabled && <ChevronRight className="size-4 opacity-30" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <nav aria-label={tt("Herramientas")} className="vs-glass vs-tablet-rail">
        {RAIL.map((group) => <RailGroup key={group[0]} group={group} />)}
        <button aria-label={tt("Colocar imagen")} title={tt("Colocar imagen")} className="vs-tb-btn" onClick={f.place}><ImageIcon /></button>
        <div className="my-1 h-px w-8 bg-border" />
        <button aria-label={tt("Relleno y trazo")} className="relative size-11 shrink-0" onClick={() => setInspector(true)}>
          <span className="absolute left-1 top-1 size-6 rounded-md border border-border" style={{ background: paintCss(st.fill) }} />
          <span className="absolute bottom-1 right-1 size-6 rounded-md border-4 bg-transparent" style={{ borderColor: st.stroke.type === "solid" ? st.stroke.color : "var(--border)" }} />
        </button>
      </nav>

      <Modifiers />

      {sel.length > 0 && (
        <div className="vs-glass vs-tablet-quick" role="toolbar" aria-label={tt("Acciones rápidas")}>
          <Quick label={tt("Duplicar")} onClick={A.duplicateSel}><Copy /></Quick>
          {sel.length > 1 ? <Quick label={tt("Agrupar")} onClick={A.groupSel}><Group /></Quick> : <Quick label={tt("Desagrupar")} onClick={A.ungroupSel}><Ungroup /></Quick>}
          {sel.length > 1 && <Quick label={tt("Unir")} onClick={() => void A.booleanSel("unite")}><Combine /></Quick>}
          <Quick label={tt("Traer al frente")} onClick={() => A.arrangeSel("front")}><span className="text-xs font-semibold">{tt("Frente")}</span></Quick>
          <Quick label={tt("Enviar al fondo")} onClick={() => A.arrangeSel("back")}><span className="text-xs font-semibold">{tt("Fondo")}</span></Quick>
          <Quick label={tt("Eliminar")} onClick={A.deleteSel}><Trash2 className="text-destructive" /></Quick>
        </div>
      )}

      {inspector && <RightPanels className="vs-glass vs-tablet-inspector" />}
    </div>
  );
}

function Quick({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button aria-label={label} title={label} className="vs-tb-btn w-auto min-w-11 px-2" onClick={onClick}>{children}</button>;
}

/** Shift y Alt en pantalla, para mantener proporciones o duplicar al mover sin teclado. */
function Modifiers() {
  const { shift, alt, set } = useMods();
  return (
    <div className="vs-tablet-mods" aria-label={tt("Modificadores")}>
      <button aria-pressed={shift} className={`vs-mod ${shift ? "is-on" : ""}`} onClick={() => set({ shift: !shift })}><ArrowBigUp />{tt("Proporción")}</button>
      <button aria-pressed={alt} className={`vs-mod ${alt ? "is-on" : ""}`} onClick={() => set({ alt: !alt })}><Option />{tt("Alt")}</button>
    </div>
  );
}
