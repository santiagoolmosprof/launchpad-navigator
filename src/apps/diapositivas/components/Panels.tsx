/** Paneles de Clara: miniaturas de las diapositivas e inspector (diapositiva, formato y animación). */
import { useEffect, useRef, useState } from "react";
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter,
  ArrowDown, ArrowUp, BringToFront, ChevronDown, ChevronsDown, ChevronsUp, Copy, EyeOff, Group, ImageUp, LayoutTemplate, Lock, Minus, Plus, RotateCw, SendToBack, TableCellsMerge, TableCellsSplit, Trash2, Type, Ungroup, Unlock, Upload, X,
} from "lucide-react";
import { toast } from "sonner";
import { tt } from "@/suite/i18n";
import { openPath } from "@/suite/storage/registry";
import { linkAlive, refreshEl } from "../lib/links";
import { ThemeEditor, type MineTab } from "./Mine";
import { DEFAULT_FRAME, MAIN_MASTER, MAX_SIDE, MIN_SIDE, UNITS_PER_IN, clampSide, cloneEls, elId, getMaster, sizeDims, type FitMode, FONTS, LAYOUTS, SH, SIZES, SW, THEMES, THEME_COLORS, color, frameOf, layoutEls, layoutBg, newSlide, resizeDeck, resizeEls, type AnimKind, type OutKind, type EmphKind, type FxStart, type Fx, type EnterFx, type Dir, type Border, type Section, type ChartEl, type El, type Grad, type Merge, type ShapeEl, type Frame, type LayoutId, type SizeId, type Slide, type TableEl, type TextStyle, type Theme, type ThemeId, type TransKind, type Deck } from "../lib/model";
import { SlideStage, tableCells } from "./SlideView";
import { nextOrder, reorder, sequence, timeline } from "../lib/anim";
import { fontChoices, googleFont, readFontFile, registerFonts, styleCount } from "../lib/fonts";

/** Escala para que una diapositiva de cualquier tamaño quepa en la caja de una de 16:9. */
export const fitScale = (scale: number, f: Frame) => scale * Math.min(SW / f.w, SH / f.h);
import { slideTitle, type Crop } from "../lib/model";

/* ───────────── Controles comunes ───────────── */

export function ColorField({ value, theme, onChange, none, label }: { value?: string; theme: Theme; onChange: (c: string | undefined) => void; none?: boolean; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  const shown = value === "@none" || !value ? "transparent" : color(value, theme);
  return (
    <div className="cl-color" ref={ref}>
      <button type="button" className="cl-color-btn" aria-label={label} title={label} onClick={() => setOpen((o) => !o)}>
        <span className={`cl-chip${shown === "transparent" ? " is-none" : ""}`} style={{ background: shown }} />
      </button>
      {open && (
        <div className="cl-pop" role="dialog" aria-label={label}>
          <div className="cl-pop-label">{tt("Colores del tema")}</div>
          <div className="cl-swatches">
            {THEME_COLORS.map((c) => <button key={c} type="button" className={value === c ? "is-on" : ""} style={{ background: color(c, theme) }} title={c} aria-label={c} onClick={() => { onChange(c); setOpen(false); }} />)}
          </div>
          <div className="cl-pop-row">
            <label className="cl-pop-custom">{tt("Personalizado")}<input type="color" value={/^#[0-9a-f]{6}$/i.test(shown) ? shown : "#000000"} onChange={(e) => onChange(e.target.value)} /></label>
            {none && <button type="button" className="cl-pop-none" onClick={() => { onChange("@none"); setOpen(false); }}>{tt("Sin color")}</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function Num({ label, value, onChange, step = 1, min, max, suffix }: { label: string; value: number; onChange: (n: number) => void; step?: number; min?: number; max?: number; suffix?: string }) {
  const [v, setV] = useState(String(Math.round(value * 100) / 100));
  useEffect(() => setV(String(Math.round(value * 100) / 100)), [value]);
  const commit = () => { const n = Number(v.replace(",", ".")); if (Number.isFinite(n)) onChange(min !== undefined || max !== undefined ? Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n)) : n); else setV(String(value)); };
  return (
    <label className="cl-num">
      <span>{label}</span>
      <input type="number" step={step} value={v} min={min} max={max} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") { commit(); (e.target as HTMLInputElement).blur(); } }} />
      {suffix && <em>{suffix}</em>}
    </label>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="cl-sec"><h3>{title}</h3>{children}</section>;
const IconBtn = ({ title, onClick, children, active, disabled }: { title: string; onClick: () => void; children: React.ReactNode; active?: boolean; disabled?: boolean }) =>
  <button type="button" className={`cl-ibtn${active ? " is-on" : ""}`} title={title} aria-label={title} onClick={onClick} disabled={disabled}>{children}</button>;

/* ───────────── Miniaturas ───────────── */

export function Thumbs({ deck, theme, current, onPick, onMove, onContext, onAdd, scale = 0.08, grid, onOpen, onSections }: {
  deck: Deck; theme: Theme; current: number; onPick: (i: number) => void; onMove: (from: number, to: number) => void; onContext: (e: React.MouseEvent, i: number) => void; onAdd: () => void;
  scale?: number; grid?: boolean; onOpen?: (i: number) => void;
  onSections?: (f: (s: Section[]) => Section[]) => void;
}) {
  const [over, setOver] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const secs = deck.sections ?? [];
  const secAt = new Map(secs.map((x) => [x.start, x]));
  // Sección a la que pertenece cada diapositiva (para plegar)
  let curSec: Section | undefined;
  const owner = deck.slides.map((s) => { curSec = secAt.get(s.id) ?? curSec; return curSec; });
  const countIn = (sec: Section) => owner.filter((o) => o?.id === sec.id).length;
  const drag = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => { listRef.current?.querySelector(`[data-i="${current}"]`)?.scrollIntoView({ block: "nearest" }); }, [current]);
  return (
    <div className={`cl-thumbs${grid ? " is-grid" : ""}`} ref={listRef} role="listbox" aria-label={tt("Diapositivas")}>
      {deck.slides.map((s, i) => {
        const sec = secAt.get(s.id);
        const hiddenBySec = owner[i]?.collapsed && i !== current;
        return [
        sec && (
          <div key={`sec-${sec.id}`} className={`cl-sec-head${sec.collapsed ? " is-collapsed" : ""}`} onContextMenu={(e) => e.preventDefault()}>
            <button type="button" className="cl-sec-tog" aria-expanded={!sec.collapsed} aria-label={sec.collapsed ? tt("Desplegar la sección") : tt("Plegar la sección")} onClick={() => onSections?.((l) => l.map((x) => (x.id === sec.id ? { ...x, collapsed: !x.collapsed || undefined } : x)))}><ChevronDown size={13} /></button>
            {renaming === sec.id
              ? <input className="st-input cl-sec-input" autoFocus defaultValue={sec.name} aria-label={tt("Nombre de la sección")}
                  onBlur={(e) => { const v = e.target.value.trim(); setRenaming(null); if (v) onSections?.((l) => l.map((x) => (x.id === sec.id ? { ...x, name: v } : x))); }}
                  onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setRenaming(null); }} />
              : <span className="cl-sec-name" onDoubleClick={() => setRenaming(sec.id)} title={tt("Doble clic para cambiar el nombre")}>{sec.name}</span>}
            <em className="cl-sec-n">{countIn(sec)}</em>
            <button type="button" className="cl-sec-x" title={tt("Quitar la sección (las diapositivas se quedan)")} aria-label={tt("Quitar la sección")} onClick={() => onSections?.((l) => l.filter((x) => x.id !== sec.id))}><X size={12} /></button>
          </div>
        ),
        hiddenBySec ? null : (
        <div key={s.id} data-i={i} role="option" aria-selected={i === current} tabIndex={-1}
          className={`cl-thumb${i === current ? " is-on" : ""}${over === i ? " is-over" : ""}${s.hidden ? " is-hidden" : ""}`}
          draggable onDragStart={(e) => { drag.current = i; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); }}
          onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragLeave={() => setOver((o) => (o === i ? null : o))}
          onDrop={(e) => { e.preventDefault(); setOver(null); if (drag.current !== null && drag.current !== i) onMove(drag.current, i); drag.current = null; }}
          onClick={() => onPick(i)} onDoubleClick={onOpen ? () => onOpen(i) : undefined} onContextMenu={(e) => { e.preventDefault(); onPick(i); onContext(e, i); }}>
          <span className="cl-thumb-n">{i + 1}</span>
          <div className="cl-thumb-img"><SlideStage slide={s} theme={theme} scale={fitScale(scale, frameOf(deck))} frame={frameOf(deck)} footer={deck.footer ? { f: deck.footer, n: i + 1 } : undefined} /></div>
          {s.hidden && <EyeOff className="cl-thumb-hid" size={13} />}
          {s.trans?.kind && s.trans.kind !== "none" && <span className="cl-thumb-tr" title={tt("Con transición")} />}
          {grid && <span className="cl-thumb-cap">{slideTitle(s) || tt("Diapositiva {0}", i + 1)}{s.auto ? ` · ${s.auto} s` : ""}</span>}
        </div>
        )];
      })}
      <button type="button" className="cl-thumb-add" onClick={onAdd}><Plus size={16} /> {tt("Nueva diapositiva")}</button>
    </div>
  );
}

/* ───────────── Inspector ───────────── */

export type InspectorTab = "slide" | "format" | "anim";
type Props = {
  tab: InspectorTab; setTab: (t: InspectorTab) => void;
  deck: Deck; slide: Slide; theme: Theme; sel: El[];
  setTheme: (t: ThemeId | "custom") => void;
  editDeck: (f: (d: Deck) => Deck) => void;
  group: () => void; ungroup: () => void;
  editSlide: (f: (s: Slide) => Slide) => void;
  editEls: (f: (e: El) => El) => void;
  editAll: (f: (s: Slide) => Slide) => void;
  arrange: (op: "front" | "forward" | "backward" | "back") => void;
  align: (op: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" | "dh" | "dv") => void;
  remove: () => void; duplicate: () => void; replaceImage: () => void;
  /** Editando el patrón de diapositivas en lugar de una diapositiva. */
  /** Id del patrón que se está editando («main» es el principal). */
  master?: string;
  setMaster: (id: string | false) => void;
  /** Abre «Mi biblioteca» (temas, plantillas, imágenes). */
  openMine?: (tab: MineTab) => void;
};

const TRANS: { id: TransKind; label: string }[] = [
  { id: "none", label: tt("Ninguna") }, { id: "fade", label: tt("Fundido") }, { id: "push", label: tt("Empujar") },
  { id: "wipe", label: tt("Barrido") }, { id: "zoom", label: tt("Zoom") }, { id: "cover", label: tt("Cubrir") }, { id: "morph", label: "Morph" },
];
const ANIMS: { id: AnimKind | "none"; label: string }[] = [
  { id: "none", label: tt("Ninguna") }, { id: "fade", label: tt("Aparecer") }, { id: "rise", label: tt("Subir") },
  { id: "fly", label: tt("Entrar volando") }, { id: "zoom", label: tt("Crecer") }, { id: "wipe", label: tt("Barrido") },
  { id: "pop", label: tt("Rebote") }, { id: "spin", label: tt("Girar") },
];
const OUTS: { id: OutKind; label: string }[] = [
  { id: "fade", label: tt("Desvanecer") }, { id: "sink", label: tt("Bajar") }, { id: "fly", label: tt("Salir volando") },
  { id: "shrink", label: tt("Encoger") }, { id: "wipe", label: tt("Barrido") }, { id: "spin", label: tt("Girar") },
];
const EMPHS: { id: EmphKind; label: string }[] = [
  { id: "pulse", label: tt("Latido") }, { id: "grow", label: tt("Crecer y volver") }, { id: "spin", label: tt("Vuelta") },
  { id: "teeter", label: tt("Balanceo") }, { id: "shake", label: tt("Sacudida") }, { id: "flash", label: tt("Parpadeo") },
];
const STARTS: { id: FxStart; label: string }[] = [{ id: "click", label: tt("Al hacer clic") }, { id: "with", label: tt("Con la anterior") }, { id: "after", label: tt("Después de la anterior") }];
const FX_CLASS: Record<string, string> = { in: tt("Entrada"), out: tt("Salida"), emph: tt("Énfasis"), path: tt("Trayectoria") };
const DIRS = [{ id: "left", label: tt("Desde la izquierda") }, { id: "right", label: tt("Desde la derecha") }, { id: "up", label: tt("Desde abajo") }, { id: "down", label: tt("Desde arriba") }] as const;
const KIND_LABEL: Record<El["kind"], string> = { text: tt("Texto"), shape: tt("Forma"), image: tt("Imagen"), line: tt("Línea"), table: tt("Tabla"), chart: tt("Gráfico"), media: tt("Vídeo o audio"), embed: tt("Incrustación") };

/** Aplica un diseño conservando los textos con el mismo papel y los elementos añadidos a mano. */
export function applyLayout(s: Slide, id: LayoutId, frame: Frame = DEFAULT_FRAME): Slide {
  const fresh = resizeEls(layoutEls(id), [SW, SH], [frame.w, frame.h]);
  const pool = { title: s.els.filter((e) => e.role === "title"), subtitle: s.els.filter((e) => e.role === "subtitle" || e.role === "number"), body: s.els.filter((e) => e.role === "body") };
  const els = fresh.map((e) => {
    const key = e.role === "number" ? "subtitle" : e.role;
    const list = key && key in pool ? pool[key as keyof typeof pool] : null;
    const src = list?.shift();
    return src && "html" in src && "html" in e ? { ...e, html: src.html } as El : e;
  });
  const kept = s.els.filter((e) => !e.role);
  const leftovers = [...pool.title, ...pool.subtitle, ...pool.body];
  return { ...s, layout: id, bg: layoutBg(id), els: [...els, ...leftovers, ...kept] };
}

export function Inspector(p: Props) {
  const { tab, setTab, sel } = p;
  return (
    <aside className="cl-inspector" aria-label={tt("Propiedades")}>
      <div className="cl-tabs" role="tablist">
        {([["slide", tt("Diapositiva")], ["format", tt("Formato")], ["anim", tt("Animación")]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "is-on" : ""} onClick={() => setTab(id)} disabled={id === "format" && !sel.length}>{label}</button>
        ))}
      </div>
      <div className="cl-insp-body">
        {tab === "slide" && <SlidePanel {...p} />}
        {tab === "format" && sel.length > 0 && <FormatPanel {...p} />}
        {tab === "format" && !sel.length && <p className="cl-hint">{tt("Selecciona un elemento para cambiar su formato.")}</p>}
        {tab === "anim" && <AnimPanel {...p} />}
      </div>
    </aside>
  );
}

function SlidePanel(p: Props) {
  const { deck, slide, theme, editSlide, editDeck, master, setMaster } = p;
  if (master) return <>
    <div className="cl-master-note">
      <LayoutTemplate size={16} />
      <p>{tt("Lo que pongas en el patrón aparece detrás de las diapositivas que lo usan. Cada diapositiva elige su patrón o ninguno.")}</p>
      <button type="button" className="st-action is-primary" onClick={() => setMaster(false)}>{tt("Cerrar el patrón")}</button>
    </div>
    <MastersSection deck={deck} editDeck={editDeck} master={master} setMaster={setMaster} />
    <Section title={tt("Fondo")}>
      <div className="cl-row">
        <ColorField label={tt("Color de fondo")} value={slide.bg ?? "@bg"} theme={theme} onChange={(c) => editSlide((s) => ({ ...s, bg: c === "@bg" ? undefined : c }))} />
      </div>
    </Section>
    <SizeSection deck={deck} editDeck={editDeck} />
    <FontsSection deck={deck} editDeck={editDeck} />
  </>;
  return <SlideOptions {...p} />;
}

/** Lista de patrones: elegir cuál se edita, crear, duplicar, renombrar y eliminar. */
function MastersSection({ deck, editDeck, master, setMaster }: Pick<Props, "deck" | "editDeck" | "setMaster"> & { master: string }) {
  const named = deck.masters ?? [];
  const cur = named.find((m) => m.id === master);
  const add = (copy: boolean) => {
    const id = `m${elId()}`;
    const src = getMaster(deck, master);
    editDeck((d) => ({ ...d, masters: [...(d.masters ?? []), { id, name: tt("Patrón {0}", (d.masters?.length ?? 0) + 2), els: copy ? cloneEls(src.els) : [], ...(copy && src.bg ? { bg: src.bg } : {}) }] }));
    setMaster(id);
  };
  const remove = () => {
    if (!cur) return;
    editDeck((d) => ({ ...d, masters: (d.masters ?? []).filter((m) => m.id !== cur.id), slides: d.slides.map((s) => (s.master === cur.id ? { ...s, master: undefined } : s)) }));
    setMaster(MAIN_MASTER);
  };
  const uses = deck.slides.filter((s) => !s.noMaster && (s.master ?? MAIN_MASTER) === master).length;
  return (
    <Section title={tt("Patrones")}>
      <select className="st-select" aria-label={tt("Patrón que editas")} value={master} onChange={(e) => setMaster(e.target.value)}>
        <option value={MAIN_MASTER}>{tt("Principal")}</option>
        {named.map((m) => <option key={m.id} value={m.id}>{m.name || tt("Sin nombre")}</option>)}
      </select>
      {cur && <label className="cl-field"><span>{tt("Nombre")}</span><input className="st-input" value={cur.name} onChange={(e) => editDeck((d) => ({ ...d, masters: (d.masters ?? []).map((m) => (m.id === cur.id ? { ...m, name: e.target.value } : m)) }))} /></label>}
      <p className="cl-hint">{uses === 1 ? tt("Lo usa 1 diapositiva.") : tt("Lo usan {0} diapositivas.", uses)}</p>
      <div className="cl-row">
        <button type="button" className="cl-small" onClick={() => add(false)}><Plus size={12} /> {tt("Nuevo patrón")}</button>
        <button type="button" className="cl-small" onClick={() => add(true)}><Copy size={12} /> {tt("Duplicar")}</button>
        {cur && <button type="button" className="cl-small" onClick={remove}><Trash2 size={12} /> {tt("Eliminar")}</button>}
      </div>
    </Section>
  );
}

type Unit = "cm" | "in" | "px";
const UNIT_K: Record<Unit, number> = { cm: UNITS_PER_IN / 2.54, in: UNITS_PER_IN, px: 1 };
const fmt = (n: number, u: Unit) => (u === "px" ? String(Math.round(n)) : (Math.round((n / UNIT_K[u]) * 100) / 100).toLocaleString());

function SizeSection({ deck, editDeck }: Pick<Props, "deck" | "editDeck">) {
  const cur = sizeDims(deck);
  const [unit, setUnitState] = useState<Unit>(() => (localStorage.getItem("clara.unit") as Unit) || "cm");
  const setUnit = (u: Unit) => { setUnitState(u); localStorage.setItem("clara.unit", u); };
  const [fit, setFit] = useState<FitMode>("fit");
  const [custom, setCustom] = useState(deck.size === "custom");
  const apply = (size: SizeId, dims?: { w: number; h: number }) => editDeck((d) => resizeDeck(d, size, dims, fit));
  const setSide = (side: "w" | "h", v: number) => apply("custom", { ...cur, [side]: clampSide(v * UNIT_K[unit]) });
  const k = UNIT_K[unit];
  return (
    <Section title={tt("Tamaño de las diapositivas")}>
      <select className="st-select" aria-label={tt("Tamaño de las diapositivas")} value={custom || deck.size === "custom" ? "custom" : deck.size ?? "16:9"}
        onChange={(e) => { const v = e.target.value as SizeId; if (v === "custom") { setCustom(true); apply("custom", cur); } else { setCustom(false); apply(v); } }}>
        {SIZES.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        <option value="custom">{tt("Personalizado…")}</option>
      </select>
      {(custom || deck.size === "custom") && <>
        <div className="cl-row">
          <Num label={tt("An.")} value={Math.round((cur.w / k) * 100) / 100} step={unit === "px" ? 10 : 0.1} min={MIN_SIDE / k} max={MAX_SIDE / k} onChange={(n) => setSide("w", n)} />
          <Num label={tt("Al.")} value={Math.round((cur.h / k) * 100) / 100} step={unit === "px" ? 10 : 0.1} min={MIN_SIDE / k} max={MAX_SIDE / k} onChange={(n) => setSide("h", n)} />
        </div>
        <div className="cl-row">
          <div className="cl-row cl-seg" style={{ flex: 1 }} role="group" aria-label={tt("Unidades")}>
            {(["cm", "in", "px"] as Unit[]).map((u) => <button key={u} type="button" className={unit === u ? "is-on" : ""} onClick={() => setUnit(u)}>{u === "in" ? tt("pulg.") : u}</button>)}
          </div>
          <button type="button" className="cl-small" title={tt("Girar")} onClick={() => apply("custom", { w: cur.h, h: cur.w })}><RotateCw size={12} /> {tt("Girar")}</button>
        </div>
      </>}
      <p className="cl-hint">{tt("{0} × {1} cm · {2} × {3} px", fmt(cur.w, "cm"), fmt(cur.h, "cm"), cur.w, cur.h)}</p>
      <div className="cl-row cl-seg" role="group" aria-label={tt("Al cambiar el tamaño")}>
        <button type="button" className={fit === "fit" ? "is-on" : ""} onClick={() => setFit("fit")} title={tt("Todo cabe en la diapositiva nueva")}>{tt("Ajustar")}</button>
        <button type="button" className={fit === "max" ? "is-on" : ""} onClick={() => setFit("max")} title={tt("El contenido llena la diapositiva y puede salirse por los bordes")}>{tt("Maximizar")}</button>
      </div>
      <p className="cl-hint">{fit === "fit" ? tt("Al cambiar el tamaño, todo cabe y el texto se recoloca en líneas.") : tt("Al cambiar el tamaño, el contenido llena la diapositiva y puede salirse por los bordes.")}</p>
    </Section>
  );
}

function FontsSection({ deck, editDeck }: Pick<Props, "deck" | "editDeck">) {
  const ref = useRef<HTMLInputElement>(null);
  const [gf, setGf] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async (list: NonNullable<Deck["fonts"]>) => {
    await registerFonts(list);
    editDeck((d) => ({ ...d, fonts: [...(d.fonts ?? []).filter((f) => !list.some((n) => n.name === f.name && (n.weight ?? 400) === (f.weight ?? 400) && n.weightMax === f.weightMax && n.style === f.style && n.range === f.range)), ...list] }));
    toast.success(tt("Fuente «{0}» añadida", list[0].name));
  };
  const names = [...new Set((deck.fonts ?? []).map((f) => f.name))];
  return (
    <Section title={tt("Fuentes propias")}>
      {names.length > 0 && <ul className="cl-fonts">
        {names.map((n) => (
          <li key={n}><span style={{ fontFamily: `'${n}'` }}>{n}</span><em>{((c) => (c === 1 ? tt("1 estilo") : tt("{0} estilos", c)))(styleCount(deck.fonts, n))}</em>
            <button type="button" className="cl-ibtn" title={tt("Quitar fuente")} aria-label={tt("Quitar fuente")} onClick={() => editDeck((d) => ({ ...d, fonts: (d.fonts ?? []).filter((f) => f.name !== n) }))}><X size={13} /></button></li>
        ))}
      </ul>}
      <input ref={ref} type="file" hidden multiple accept=".ttf,.otf,.woff,.woff2" onChange={(e) => {
        const files = [...(e.target.files ?? [])]; e.target.value = "";
        void Promise.all(files.map(readFontFile)).then(add, () => toast.error(tt("No se pudo leer la fuente. Usa archivos TTF, OTF, WOFF o WOFF2.")));
      }} />
      <button type="button" className="cl-small" onClick={() => ref.current?.click()}><Upload size={12} /> {tt("Subir fuente…")}</button>
      <div className="cl-row">
        <input className="st-input" placeholder={tt("Nombre en Google Fonts")} aria-label={tt("Nombre en Google Fonts")} value={gf} onChange={(e) => setGf(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") (e.currentTarget.nextElementSibling as HTMLButtonElement | null)?.click(); }} />
        <button type="button" className="st-action" disabled={!gf.trim() || busy} onClick={() => {
          setBusy(true);
          void googleFont(gf).then((l) => { setGf(""); return add(l); }, () => toast.error(tt("No se encontró «{0}» en Google Fonts o no hay conexión.", gf))).finally(() => setBusy(false));
        }}><Type size={13} /> {busy ? tt("Descargando…") : tt("Añadir")}</button>
      </div>
      <p className="cl-hint">{tt("Las fuentes se guardan dentro de la presentación y funcionan sin conexión.")}</p>
    </Section>
  );
}

function SlideOptions({ deck, slide, theme, setTheme, editSlide, editAll, editDeck, setMaster, openMine }: Props) {
  const [customize, setCustomize] = useState(false);
  const ids: (ThemeId | "custom")[] = [...(deck.custom ? ["custom" as const] : []), ...(Object.keys(THEMES) as ThemeId[])];
  const ft = deck.footer ?? {};
  const setF = (p: Partial<NonNullable<Deck["footer"]>>) => editDeck((d) => ({ ...d, footer: { ...d.footer, ...p } }));
  return <>
    <Section title={tt("Tema de la presentación")}>
      <div className="cl-themes">
        {ids.map((id) => {
          const t = id === "custom" ? deck.custom! : THEMES[id];
          return (
            <button key={id} type="button" className={`cl-theme${deck.theme === id ? " is-on" : ""}`} onClick={() => setTheme(id)} aria-pressed={deck.theme === id}>
              <span className="cl-theme-sw" style={{ background: t.bg }}>
                <span style={{ fontFamily: FONTS.find((f) => f.id === t.head)?.css, color: t.ink, fontWeight: t.headWeight }}>Aa</span>
                <i style={{ background: t.a[0] }} /><i style={{ background: t.a[1] }} /><i style={{ background: t.a[2] }} />
              </span>
              <span className="cl-theme-name">{t.name}</span>
            </button>
          );
        })}
      </div>
      <div className="cl-row">
        <button type="button" className="st-action" aria-expanded={customize} onClick={() => setCustomize(!customize)}>{customize ? tt("Cerrar el editor") : tt("Personalizar…")}</button>
        {openMine && <button type="button" className="st-action" onClick={() => openMine("themes")}>{tt("Mis temas…")}</button>}
      </div>
      {customize && <ThemeEditor theme={theme} onChange={(t) => editDeck((d) => ({ ...d, theme: "custom", custom: t }))} />}
    </Section>
    <Section title={tt("Diseño")}>
      <div className="cl-layouts">
        {LAYOUTS.map((l) => (
          <button key={l.id} type="button" className={`cl-layout${slide.layout === l.id ? " is-on" : ""}`} title={l.name} onClick={() => editSlide((s) => applyLayout(s, l.id, frameOf(deck)))}>
            <SlideStage slide={{ ...newSlide(l.id, { title: l.id === "number" ? "87 %" : l.name, sub: " ", body: "<p> </p>" }), id: `lay-${l.id}` }} theme={theme} scale={0.052} />
            <span>{l.name}</span>
          </button>
        ))}
      </div>
    </Section>
    <Section title={tt("Fondo")}>
      <div className="cl-row">
        <ColorField label={tt("Color de fondo")} value={slide.bg ?? "@bg"} theme={theme} onChange={(c) => editSlide((s) => ({ ...s, bg: c === "@bg" ? undefined : c }))} />
        <button type="button" className="cl-link" onClick={() => editAll((s) => ({ ...s, bg: slide.bg }))}>{tt("Aplicar a todas")}</button>
      </div>
    </Section>
    <Section title={tt("Transición")}>
      <div className="cl-chips">
        {TRANS.map((t) => <button key={t.id} type="button" className={(slide.trans?.kind ?? "none") === t.id ? "is-on" : ""} onClick={() => editSlide((s) => ({ ...s, trans: t.id === "none" ? undefined : { kind: t.id, dur: s.trans?.dur ?? (t.id === "morph" ? 1 : 0.6) } }))}>{t.label}</button>)}
      </div>
      {slide.trans?.kind === "morph" && <p className="cl-hint">{tt("Morph anima los elementos que siguen en esta diapositiva desde la anterior: duplica la diapositiva y cambia posiciones, tamaños o colores, o da el mismo nombre a los elementos (pestaña Animación).")}</p>}
      {slide.trans && slide.trans.kind !== "none" && <div className="cl-row"><Num label={tt("Duración")} value={slide.trans.dur ?? 0.6} step={0.1} min={0.2} max={3} suffix="s" onChange={(n) => editSlide((s) => ({ ...s, trans: { ...s.trans!, dur: n } }))} /></div>}
      <button type="button" className="cl-link" onClick={() => editAll((s) => ({ ...s, trans: slide.trans }))}>{tt("Aplicar a todas")}</button>
    </Section>
    <Section title={tt("Pie de diapositiva")}>
      <label className="cl-check"><input type="checkbox" checked={!!ft.number} onChange={(e) => setF({ number: e.target.checked || undefined })} /> {tt("Número de diapositiva")}</label>
      <label className="cl-check"><input type="checkbox" checked={!!ft.date} onChange={(e) => setF({ date: e.target.checked || undefined })} /> {tt("Fecha")}</label>
      <label className="cl-field"><span>{tt("Texto del pie")}</span><input className="st-input" value={ft.text ?? ""} onChange={(e) => setF({ text: e.target.value || undefined })} /></label>
      <label className="cl-check"><input type="checkbox" checked={!!ft.skipTitle} onChange={(e) => setF({ skipTitle: e.target.checked || undefined })} /> {tt("No mostrar en la portada")}</label>
    </Section>
    <Section title={tt("Opciones")}>
      <label className="cl-check"><input type="checkbox" checked={!!slide.hidden} onChange={(e) => editSlide((s) => ({ ...s, hidden: e.target.checked || undefined }))} /> {tt("Ocultar al presentar")}</label>
      <label className="cl-check"><input type="checkbox" checked={!!slide.auto} onChange={(e) => editSlide((s) => ({ ...s, auto: e.target.checked ? 5 : undefined }))} /> {tt("Avanzar sola")}</label>
      {!!slide.auto && <div className="cl-row"><Num label={tt("Tras")} value={slide.auto} min={1} max={600} suffix="s" onChange={(n) => editSlide((s) => ({ ...s, auto: n }))} />
        <button type="button" className="cl-link" onClick={() => editAll((s) => ({ ...s, auto: slide.auto }))}>{tt("Aplicar a todas")}</button></div>}
      <label className="cl-check"><input type="checkbox" checked={!!deck.loop} onChange={(e) => editDeck((d) => ({ ...d, loop: e.target.checked || undefined }))} /> {tt("Repetir al terminar")}</label>
    </Section>
    <Section title={tt("Patrón de diapositivas")}>
      <select className="st-select" aria-label={tt("Patrón de esta diapositiva")} value={slide.noMaster ? "" : slide.master ?? MAIN_MASTER}
        onChange={(e) => { const v = e.target.value; editSlide((s) => ({ ...s, noMaster: v === "" || undefined, master: v && v !== MAIN_MASTER ? v : undefined })); }}>
        <option value={MAIN_MASTER}>{tt("Principal")}</option>
        {(deck.masters ?? []).map((m) => <option key={m.id} value={m.id}>{m.name || tt("Sin nombre")}</option>)}
        <option value="">{tt("Ninguno")}</option>
      </select>
      <div className="cl-row">
        <button type="button" className="cl-small" onClick={() => setMaster(slide.noMaster ? MAIN_MASTER : slide.master ?? MAIN_MASTER)}><LayoutTemplate size={12} /> {tt("Editar el patrón…")}</button>
        <button type="button" className="cl-link" onClick={() => editAll((s) => ({ ...s, master: slide.master, noMaster: slide.noMaster }))}>{tt("Aplicar a todas")}</button>
      </div>
    </Section>
    <SizeSection deck={deck} editDeck={editDeck} />
    <FontsSection deck={deck} editDeck={editDeck} />
  </>;
}

function TextSection({ st, theme, set, deck }: { st: TextStyle; theme: Theme; set: (f: (s: TextStyle) => TextStyle) => void; deck: Deck }) {
  return (
    <Section title={tt("Texto")}>
      <div className="cl-row">
        <select className="st-select" aria-label={tt("Tipo de letra")} value={st.font ?? "@body"} onChange={(e) => set((s) => ({ ...s, font: e.target.value }))}>
          <option value="@head">{tt("Títulos del tema ({0})", theme.head)}</option>
          <option value="@body">{tt("Cuerpo del tema ({0})", theme.body)}</option>
          {fontChoices(deck).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          {st.font && st.font[0] !== "@" && !fontChoices(deck).some((f) => f.id === st.font) && <option value={st.font}>{st.font}</option>}
        </select>
      </div>
      <div className="cl-row">
        <Num label={tt("Tamaño")} value={st.size ?? 40} min={8} max={600} onChange={(n) => set((s) => ({ ...s, size: n }))} />
        <ColorField label={tt("Color del texto")} value={st.color ?? "@ink"} theme={theme} onChange={(c) => set((s) => ({ ...s, color: c }))} />
      </div>
      <div className="cl-row">
        <Num label={tt("Interlineado")} value={st.lineH ?? 1.3} step={0.05} min={0.7} max={3} onChange={(n) => set((s) => ({ ...s, lineH: n }))} />
        <Num label={tt("Espaciado")} value={st.spacing ?? 0} step={0.01} min={-0.1} max={0.5} onChange={(n) => set((s) => ({ ...s, spacing: n || undefined }))} />
      </div>
      <div className="cl-row cl-seg" role="group" aria-label={tt("Alineación vertical")}>
        {([["top", tt("Arriba")], ["middle", tt("En medio")], ["bottom", tt("Abajo")]] as const).map(([v, l]) => <button key={v} type="button" className={(st.valign ?? "top") === v ? "is-on" : ""} onClick={() => set((s) => ({ ...s, valign: v }))}>{l}</button>)}
      </div>
      <label className="cl-check"><input type="checkbox" checked={!!st.upper} onChange={(e) => set((s) => ({ ...s, upper: e.target.checked || undefined }))} /> {tt("Mayúsculas")}</label>
    </Section>
  );
}

function TableEditor({ el, set }: { el: TableEl; set: (f: (e: TableEl) => TableEl) => void }) {
  const cols = Math.max(1, ...el.rows.map((r) => r.length));
  const [cur, setCur] = useState<{ r: number; c: number } | null>(null);
  const cells = tableCells(el);
  const covered = new Set<string>();
  cells.flat().forEach((c) => { for (let i = c.r; i < c.r + c.rs; i++) for (let j = c.c; j < c.c + c.cs; j++) if (i !== c.r || j !== c.c) covered.add(`${i},${j}`); });
  const mergeAt = cur ? cells.flat().find((c) => c.r === cur.r && c.c === cur.c) : undefined;
  const grow = (dr: number, dc: number) => cur && mergeAt && set((e) => {
    const rs = mergeAt.rs + dr, cs = mergeAt.cs + dc;
    if (cur.r + rs > e.rows.length || cur.c + cs > cols) return e;
    // Absorbe las combinaciones que caigan dentro del nuevo bloque
    const inside = (m: Merge) => m.r >= cur.r && m.c >= cur.c && m.r < cur.r + rs && m.c < cur.c + cs;
    const rest = (e.merges ?? []).filter((m) => !(m.r === cur.r && m.c === cur.c) && !inside(m));
    return { ...e, merges: [...rest, { r: cur.r, c: cur.c, rs, cs }] };
  });
  const split = () => cur && set((e) => ({ ...e, merges: (e.merges ?? []).filter((m) => !(m.r === cur.r && m.c === cur.c)) || undefined }));
  const setCell = (i: number, j: number, v: string) => set((e) => ({ ...e, rows: e.rows.map((r, a) => (a === i ? Array.from({ length: cols }, (_, b) => (b === j ? v : r[b] ?? "")) : r)) }));
  const paste = (i: number, j: number, ev: React.ClipboardEvent) => {
    const txt = ev.clipboardData.getData("text/plain");
    if (!txt.includes("\t") && !txt.includes("\n")) return;
    ev.preventDefault();
    const grid = txt.replace(/\r/g, "").replace(/\n$/, "").split("\n").map((l) => l.split("\t"));
    set((e) => {
      const rows = e.rows.map((r) => [...r]);
      grid.forEach((line, a) => line.forEach((v, b) => { while (rows.length <= i + a) rows.push(Array(cols).fill("")); rows[i + a][j + b] = v; }));
      const w = Math.max(...rows.map((r) => r.length));
      return { ...e, rows: rows.map((r) => Array.from({ length: w }, (_, b) => r[b] ?? "")) };
    });
  };
  return (
    <Section title={tt("Datos de la tabla")}>
      <div className="cl-grid-edit" style={{ gridTemplateColumns: `repeat(${cols}, minmax(70px, 1fr))` }}>
        {el.rows.map((r, i) => Array.from({ length: cols }, (_, j) => covered.has(`${i},${j}`) ? <span key={`${i}-${j}`} className="cl-cell-covered" aria-hidden /> : <input key={`${i}-${j}`} className={`${i === 0 && el.header !== false ? "is-head" : ""}${cur?.r === i && cur?.c === j ? " is-cur" : ""}`} onFocus={() => setCur({ r: i, c: j })} value={r[j] ?? ""} onChange={(e) => setCell(i, j, e.target.value)} onPaste={(e) => paste(i, j, e)} aria-label={tt("Fila {0}, columna {1}", i + 1, j + 1)} />))}
      </div>
      <div className="cl-row">
        <button type="button" className="cl-small" onClick={() => set((e) => ({ ...e, rows: [...e.rows, Array(cols).fill("")], h: e.h + e.h / Math.max(1, e.rows.length) }))}><Plus size={12} /> {tt("Fila")}</button>
        <button type="button" className="cl-small" disabled={el.rows.length < 2} onClick={() => set((e) => ({ ...e, rows: e.rows.slice(0, -1), h: e.h - e.h / e.rows.length }))}><Minus size={12} /> {tt("Fila")}</button>
        <button type="button" className="cl-small" onClick={() => set((e) => ({ ...e, rows: e.rows.map((r) => [...r, ""]) }))}><Plus size={12} /> {tt("Columna")}</button>
        <button type="button" className="cl-small" disabled={cols < 2} onClick={() => set((e) => ({ ...e, rows: e.rows.map((r) => r.slice(0, cols - 1)) }))}><Minus size={12} /> {tt("Columna")}</button>
      </div>
      <div className="cl-row">
        <button type="button" className="cl-small" disabled={!mergeAt || cur!.c + mergeAt.cs >= cols} onClick={() => grow(0, 1)}><TableCellsMerge size={12} /> {tt("Combinar a la derecha")}</button>
        <button type="button" className="cl-small" disabled={!mergeAt || cur!.r + mergeAt.rs >= el.rows.length} onClick={() => grow(1, 0)}><TableCellsMerge size={12} /> {tt("Combinar abajo")}</button>
        <button type="button" className="cl-small" disabled={!mergeAt || (mergeAt.rs === 1 && mergeAt.cs === 1)} onClick={split}><TableCellsSplit size={12} /> {tt("Separar")}</button>
      </div>
      <label className="cl-check"><input type="checkbox" checked={el.header !== false} onChange={(e) => set((x) => ({ ...x, header: e.target.checked }))} /> {tt("Primera fila como encabezado")}</label>
      <p className="cl-hint">{tt("Puedes pegar aquí un rango copiado de Cajal o de Excel.")}</p>
    </Section>
  );
}

function ChartEditor({ el, set }: { el: ChartEl; set: (f: (e: ChartEl) => ChartEl) => void }) {
  const n = el.labels.length;
  const paste = (ev: React.ClipboardEvent) => {
    const txt = ev.clipboardData.getData("text/plain");
    if (!txt.includes("\t")) return;
    ev.preventDefault();
    const grid = txt.replace(/\r/g, "").replace(/\n$/, "").split("\n").map((l) => l.split("\t"));
    const head = grid[0];
    const num = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, "")) || 0;
    set((e) => ({ ...e, labels: grid.slice(1).map((r) => r[0]), series: head.slice(1).map((name, j) => ({ name, values: grid.slice(1).map((r) => num(r[j + 1] ?? "")) })) }));
  };
  return (
    <Section title={tt("Datos del gráfico")}>
      <div className="cl-row cl-seg" role="group" aria-label={tt("Tipo de gráfico")}>
        {([["bar", tt("Columnas")], ["line", tt("Líneas")], ["pie", tt("Anillo")]] as const).map(([v, l]) => <button key={v} type="button" className={el.chart === v ? "is-on" : ""} onClick={() => set((e) => ({ ...e, chart: v }))}>{l}</button>)}
      </div>
      <label className="cl-field"><span>{tt("Título")}</span><input className="st-input" value={el.title ?? ""} onChange={(e) => set((x) => ({ ...x, title: e.target.value || undefined }))} /></label>
      {!el.source && <>
      <div className="cl-grid-edit" style={{ gridTemplateColumns: `minmax(80px, 1.2fr) repeat(${el.series.length}, minmax(60px, 1fr))` }} onPaste={paste}>
        <span className="cl-grid-corner" />
        {el.series.map((s, j) => <input key={`h${j}`} className="is-head" value={s.name} aria-label={tt("Serie {0}", j + 1)} onChange={(e) => set((x) => ({ ...x, series: x.series.map((y, b) => (b === j ? { ...y, name: e.target.value } : y)) }))} />)}
        {el.labels.map((l, i) => [
          <input key={`l${i}`} value={l} aria-label={tt("Categoría {0}", i + 1)} onChange={(e) => set((x) => ({ ...x, labels: x.labels.map((y, a) => (a === i ? e.target.value : y)) }))} />,
          ...el.series.map((s, j) => <input key={`v${i}-${j}`} type="number" value={s.values[i] ?? 0} aria-label={`${l} · ${s.name}`} onChange={(e) => set((x) => ({ ...x, series: x.series.map((y, b) => (b === j ? { ...y, values: Array.from({ length: n }, (_, a) => (a === i ? Number(e.target.value) : y.values[a] ?? 0)) } : y)) }))} />),
        ])}
      </div>
      <div className="cl-row">
        <button type="button" className="cl-small" onClick={() => set((e) => ({ ...e, labels: [...e.labels, tt("Nueva")], series: e.series.map((s) => ({ ...s, values: [...s.values, 0] })) }))}><Plus size={12} /> {tt("Categoría")}</button>
        <button type="button" className="cl-small" disabled={n < 2} onClick={() => set((e) => ({ ...e, labels: e.labels.slice(0, -1), series: e.series.map((s) => ({ ...s, values: s.values.slice(0, -1) })) }))}><Minus size={12} /> {tt("Categoría")}</button>
        <button type="button" className="cl-small" disabled={el.chart === "pie"} onClick={() => set((e) => ({ ...e, series: [...e.series, { name: tt("Serie {0}", e.series.length + 1), values: e.labels.map(() => 0) }] }))}><Plus size={12} /> {tt("Serie")}</button>
        <button type="button" className="cl-small" disabled={el.series.length < 2} onClick={() => set((e) => ({ ...e, series: e.series.slice(0, -1) }))}><Minus size={12} /> {tt("Serie")}</button>
      </div>
      </>}
      <label className="cl-check"><input type="checkbox" checked={el.legend !== false} onChange={(e) => set((x) => ({ ...x, legend: e.target.checked }))} /> {tt("Leyenda")}</label>
      {el.source ? <p className="cl-hint">{tt("Los datos vienen de Cajal: cámbialos en el libro y se actualizarán aquí.")}</p> :
      <p className="cl-hint">{tt("Pega un rango de Cajal o de Excel con las categorías en la primera columna y las series en la primera fila.")}</p>}
    </Section>
  );
}

function FormatPanel({ deck, sel, theme, editEls, arrange, align, remove, duplicate, replaceImage, group, ungroup, master }: Props) {
  const grouped = sel.some((e) => e.group);
  const one = sel.length === 1 ? sel[0] : null;
  const same = sel.every((e) => e.kind === sel[0].kind) ? sel[0].kind : null;
  const first = sel[0];
  const setT = (f: (s: TextStyle) => TextStyle) => editEls((e) => (e.kind === "text" || e.kind === "shape" ? { ...e, style: f(e.style ?? {}) } as El : e));
  return <>
    <div className="cl-kind">{one ? KIND_LABEL[one.kind] : tt("{0} elementos", sel.length)}</div>
    <Section title={tt("Organizar")}>
      <div className="cl-row cl-icons">
        <IconBtn title={tt("Alinear a la izquierda")} onClick={() => align("left")}><AlignStartVertical size={15} /></IconBtn>
        <IconBtn title={tt("Centrar en horizontal")} onClick={() => align("hcenter")}><AlignCenterVertical size={15} /></IconBtn>
        <IconBtn title={tt("Alinear a la derecha")} onClick={() => align("right")}><AlignEndVertical size={15} /></IconBtn>
        <IconBtn title={tt("Alinear arriba")} onClick={() => align("top")}><AlignStartHorizontal size={15} /></IconBtn>
        <IconBtn title={tt("Centrar en vertical")} onClick={() => align("vcenter")}><AlignCenterHorizontal size={15} /></IconBtn>
        <IconBtn title={tt("Alinear abajo")} onClick={() => align("bottom")}><AlignEndHorizontal size={15} /></IconBtn>
        <IconBtn title={tt("Distribuir en horizontal")} disabled={sel.length < 3} onClick={() => align("dh")}><AlignHorizontalDistributeCenter size={15} /></IconBtn>
        <IconBtn title={tt("Distribuir en vertical")} disabled={sel.length < 3} onClick={() => align("dv")}><AlignVerticalDistributeCenter size={15} /></IconBtn>
      </div>
      <p className="cl-hint">{sel.length === 1 ? tt("Con un solo elemento se alinea con la diapositiva.") : tt("Se alinean entre sí.")}</p>
      <div className="cl-row cl-icons">
        <IconBtn title={tt("Traer al frente")} onClick={() => arrange("front")}><BringToFront size={15} /></IconBtn>
        <IconBtn title={tt("Traer adelante")} onClick={() => arrange("forward")}><ChevronsUp size={15} /></IconBtn>
        <IconBtn title={tt("Enviar atrás")} onClick={() => arrange("backward")}><ChevronsDown size={15} /></IconBtn>
        <IconBtn title={tt("Enviar al fondo")} onClick={() => arrange("back")}><SendToBack size={15} /></IconBtn>
        <IconBtn title={first.locked ? tt("Desbloquear") : tt("Bloquear")} active={!!first.locked} onClick={() => editEls((e) => ({ ...e, locked: !first.locked || undefined }))}>{first.locked ? <Lock size={15} /> : <Unlock size={15} />}</IconBtn>
        <IconBtn title={tt("Agrupar")} disabled={sel.length < 2} onClick={group}><Group size={15} /></IconBtn>
        <IconBtn title={tt("Desagrupar")} disabled={!grouped} onClick={ungroup}><Ungroup size={15} /></IconBtn>
        <IconBtn title={tt("Duplicar")} onClick={duplicate}><Copy size={15} /></IconBtn>
        <IconBtn title={tt("Eliminar")} onClick={remove}><Trash2 size={15} /></IconBtn>
      </div>
    </Section>
    {one && (
      <Section title={tt("Posición y tamaño")}>
        <div className="cl-row"><Num label="X" value={one.x} onChange={(n) => editEls((e) => ({ ...e, x: n }))} /><Num label="Y" value={one.y} onChange={(n) => editEls((e) => ({ ...e, y: n }))} /></div>
        <div className="cl-row"><Num label={tt("An.")} value={one.w} min={1} onChange={(n) => editEls((e) => ({ ...e, w: n }))} /><Num label={tt("Al.")} value={one.h} min={1} onChange={(n) => editEls((e) => ({ ...e, h: n }))} /></div>
        <div className="cl-row"><Num label={tt("Giro")} value={one.rot ?? 0} min={-360} max={360} suffix="°" onChange={(n) => editEls((e) => ({ ...e, rot: n || undefined }))} /></div>
      </Section>
    )}
    <Section title={tt("Apariencia")}>
      {(same === "shape" || same === "text") && (
        <div className="cl-row"><span className="cl-lbl">{tt("Relleno")}</span>
          <ColorField label={tt("Relleno")} none value={first.kind === "shape" ? first.fill : first.kind === "text" ? first.fill ?? "@none" : undefined} theme={theme} onChange={(c) => editEls((e) => (e.kind === "shape" ? { ...e, fill: c ?? "@none" } : e.kind === "text" ? { ...e, fill: c === "@none" ? undefined : c } : e))} />
        </div>
      )}
      {same === "text" && first.kind === "text" && <>
        <GradEditor g={first.grad} base={first.fill} theme={theme} set={(g) => editEls((e) => (e.kind === "text" ? { ...e, grad: g } : e))} />
        <BorderEditor b={first.border} theme={theme} set={(b) => editEls((e) => (e.kind === "text" ? { ...e, border: b } : e))} />
      </>}
      {same === "shape" && first.kind === "shape" && <>
        <div className="cl-row"><span className="cl-lbl">{tt("Borde")}</span>
          <ColorField label={tt("Color del borde")} none value={first.stroke ?? "@none"} theme={theme} onChange={(c) => editEls((e) => (e.kind === "shape" ? { ...e, stroke: c === "@none" ? undefined : c, strokeW: e.strokeW || 4 } : e))} />
          <Num label={tt("Grosor")} value={first.strokeW ?? 0} min={0} max={60} onChange={(n) => editEls((e) => (e.kind === "shape" ? { ...e, strokeW: n } : e))} />
        </div>
        {!first.icon && <div className="cl-row"><select className="st-input cl-select" aria-label={tt("Estilo del borde")} value={first.dash ?? "solid"} onChange={(ev) => editEls((e) => (e.kind === "shape" ? { ...e, dash: ev.target.value === "solid" ? undefined : ev.target.value as ShapeEl["dash"] } : e))}>{DASHES.map(([id, l]) => <option key={id} value={id}>{tt(l)}</option>)}</select></div>}
        {!first.icon && <GradEditor g={first.grad} base={first.fill} theme={theme} set={(g) => editEls((e) => (e.kind === "shape" ? { ...e, grad: g } : e))} />}
        {first.pts && <>
          <label className="cl-check"><input type="checkbox" checked={!!first.smooth} onChange={(ev) => editEls((e) => (e.kind === "shape" ? { ...e, smooth: ev.target.checked || undefined } : e))} /> {tt("Curvas suaves")}</label>
          <label className="cl-check"><input type="checkbox" checked={first.closed !== false} onChange={(ev) => editEls((e) => (e.kind === "shape" ? { ...e, closed: ev.target.checked ? undefined : false } : e))} /> {tt("Forma cerrada")}</label>
          <p className="cl-hint">{tt("Arrastra los puntos para editar la forma. Doble clic en un punto lo elimina; doble clic en un lado añade uno.")}</p>
        </>}
        {first.icon && <p className="cl-hint">{tt("El color de relleno pinta el icono; el grosor del borde cambia el trazo.")}</p>}
        {(first.shape === "quarter" || first.shape === "half") && !first.pts && !first.icon && <button type="button" className="cl-small" onClick={() => editEls((e) => (e.kind === "shape" ? { ...e, flip: (((e.flip ?? 0) + 1) % 4) as 0 | 1 | 2 | 3 } : e))}><RotateCw size={12} /> {tt("Girar orientación")}</button>}
      </>}
      {same === "line" && first.kind === "line" && <>
        <div className="cl-row"><span className="cl-lbl">{tt("Color")}</span><ColorField label={tt("Color de la línea")} value={first.stroke} theme={theme} onChange={(c) => editEls((e) => (e.kind === "line" ? { ...e, stroke: c ?? "@ink" } : e))} />
          <Num label={tt("Grosor")} value={first.strokeW} min={1} max={60} onChange={(n) => editEls((e) => (e.kind === "line" ? { ...e, strokeW: n } : e))} /></div>
        <label className="cl-check"><input type="checkbox" checked={!!first.arrow} onChange={(ev) => editEls((e) => (e.kind === "line" ? { ...e, arrow: ev.target.checked || undefined } : e))} /> {tt("Punta de flecha")}</label>
        <label className="cl-check"><input type="checkbox" checked={!!first.dash} onChange={(ev) => editEls((e) => (e.kind === "line" ? { ...e, dash: ev.target.checked || undefined } : e))} /> {tt("Discontinua")}</label>
      </>}
      {same === "image" && first.kind === "image" && <>
        <div className="cl-row cl-seg" role="group" aria-label={tt("Ajuste de la imagen")}>
          <button type="button" className={(first.fit ?? "cover") === "cover" ? "is-on" : ""} onClick={() => editEls((e) => (e.kind === "image" ? { ...e, fit: "cover" } : e))}>{tt("Rellenar")}</button>
          <button type="button" className={first.fit === "contain" ? "is-on" : ""} onClick={() => editEls((e) => (e.kind === "image" ? { ...e, fit: "contain" } : e))}>{tt("Encajar")}</button>
        </div>
        <div className="cl-row"><Num label={tt("Esquinas")} value={first.radius ?? 0} min={0} max={540} onChange={(n) => editEls((e) => (e.kind === "image" ? { ...e, radius: n || undefined } : e))} /></div>
        <BorderEditor b={first.border ? { ...first.border, radius: undefined } : undefined} theme={theme} set={(b) => editEls((e) => (e.kind === "image" ? { ...e, border: b ? { ...b, radius: e.radius } : undefined } : e))} />
        {one && <button type="button" className="cl-small" onClick={replaceImage}><ImageUp size={12} /> {tt("Cambiar imagen…")}</button>}
        {one && <CropEditor crop={first.crop} set={(c) => editEls((e) => {
          if (e.kind !== "image") return e;
          // Mantiene la escala de la imagen: la caja crece o encoge con el recorte
          const o = e.crop ?? { l: 0, t: 0, r: 0, b: 0 };
          const w = Math.max(20, Math.round(e.w * (1 - c.l - c.r) / Math.max(0.05, 1 - o.l - o.r)));
          const h = Math.max(20, Math.round(e.h * (1 - c.t - c.b) / Math.max(0.05, 1 - o.t - o.b)));
          const x = Math.round(e.x + (e.w * (c.l - o.l)) / Math.max(0.05, 1 - o.l - o.r));
          const y = Math.round(e.y + (e.h * (c.t - o.t)) / Math.max(0.05, 1 - o.t - o.b));
          return { ...e, x, y, w, h, crop: c.l || c.t || c.r || c.b ? c : undefined };
        })} />}
        <label className="cl-check"><input type="checkbox" checked={!!first.gray} onChange={(ev) => editEls((e) => (e.kind === "image" ? { ...e, gray: ev.target.checked || undefined } : e))} /> {tt("Blanco y negro")}</label>
        <div className="cl-row"><span className="cl-lbl">{tt("Brillo")}</span><input type="range" min={-60} max={60} value={first.bright ?? 0} onChange={(ev) => editEls((e) => (e.kind === "image" ? { ...e, bright: Number(ev.target.value) || undefined } : e))} aria-label={tt("Brillo")} /><em className="cl-pct">{first.bright ?? 0}</em></div>
        <div className="cl-row"><span className="cl-lbl">{tt("Contraste")}</span><input type="range" min={-60} max={60} value={first.contrast ?? 0} onChange={(ev) => editEls((e) => (e.kind === "image" ? { ...e, contrast: Number(ev.target.value) || undefined } : e))} aria-label={tt("Contraste")} /><em className="cl-pct">{first.contrast ?? 0}</em></div>
        <label className="cl-field"><span>{tt("Texto alternativo")}</span><input className="st-input" value={first.alt ?? ""} onChange={(ev) => editEls((e) => (e.kind === "image" ? { ...e, alt: ev.target.value || undefined } : e))} /></label>
      </>}
      {same === "media" && first.kind === "media" && <>
        {first.name && <p className="cl-hint">{first.name}</p>}
        <label className="cl-check"><input type="checkbox" checked={!!first.autoplay} onChange={(ev) => editEls((e) => (e.kind === "media" ? { ...e, autoplay: ev.target.checked || undefined } : e))} /> {tt("Reproducir al llegar a la diapositiva")}</label>
        <label className="cl-check"><input type="checkbox" checked={!!first.loop} onChange={(ev) => editEls((e) => (e.kind === "media" ? { ...e, loop: ev.target.checked || undefined } : e))} /> {tt("Repetir")}</label>
        {first.media === "video" && <label className="cl-check"><input type="checkbox" checked={!!first.muted} onChange={(ev) => editEls((e) => (e.kind === "media" ? { ...e, muted: ev.target.checked || undefined } : e))} /> {tt("Sin sonido")}</label>}
        <p className="cl-hint">{tt("Al presentar, haz clic en el elemento para reproducir o pausar.")}</p>
      </>}
      {same === "table" && first.kind === "table" && <>
        <div className="cl-row"><span className="cl-lbl">{tt("Encabezado")}</span><ColorField label={tt("Color del encabezado")} value={first.accent ?? "@a1"} theme={theme} onChange={(c) => editEls((e) => (e.kind === "table" ? { ...e, accent: c } : e))} />
          <Num label={tt("Tamaño")} value={first.size ?? 28} min={10} max={80} onChange={(n) => editEls((e) => (e.kind === "table" ? { ...e, size: n } : e))} /></div>
        <div className="cl-tstyles" role="radiogroup" aria-label={tt("Estilo de tabla")}>
          {TSTYLES.map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={(first.tstyle ?? "banded") === id} className={`cl-tstyle is-${id}${(first.tstyle ?? "banded") === id ? " is-on" : ""}`} style={{ "--cl-acc": color(first.accent ?? "@a1", theme) } as React.CSSProperties} onClick={() => editEls((e) => (e.kind === "table" ? { ...e, tstyle: id } : e))} title={tt(l)}><i /><i /><i /><span>{tt(l)}</span></button>)}
        </div>
        <label className="cl-check"><input type="checkbox" checked={!!first.firstCol} onChange={(ev) => editEls((e) => (e.kind === "table" ? { ...e, firstCol: ev.target.checked || undefined } : e))} /> {tt("Resaltar la primera columna")}</label>
        <BorderEditor b={first.border} theme={theme} set={(b) => editEls((e) => (e.kind === "table" ? { ...e, border: b } : e))} />
      </>}
      {same !== "line" && <label className="cl-check"><input type="checkbox" checked={!!first.shadow} onChange={(ev) => editEls((e) => ({ ...e, shadow: ev.target.checked || undefined }))} /> {tt("Sombra")}</label>}
      <div className="cl-row"><span className="cl-lbl">{tt("Opacidad")}</span><input type="range" min={0} max={100} value={Math.round((first.opacity ?? 1) * 100)} onChange={(ev) => editEls((e) => ({ ...e, opacity: Number(ev.target.value) >= 100 ? undefined : Number(ev.target.value) / 100 }))} aria-label={tt("Opacidad")} /><em className="cl-pct">{Math.round((first.opacity ?? 1) * 100)} %</em></div>
    </Section>
    {(same === "text" || (same === "shape" && first.kind === "shape" && first.html)) && <TextSection st={(first as { style?: TextStyle }).style ?? {}} theme={theme} set={setT} deck={deck} />}
    {one?.kind === "text" && master && (
      <Section title={tt("Marcador de posición")}>
        <select className="st-input cl-select" aria-label={tt("Marcador de posición")} value={one.ph ?? ""} onChange={(ev) => editEls((e) => ({ ...e, ph: ev.target.value || undefined }))}>
          <option value="">{tt("No es un marcador")}</option>
          <option value="title">{tt("Título")}</option><option value="subtitle">{tt("Subtítulo")}</option><option value="body">{tt("Texto")}</option><option value="free">{tt("Texto libre")}</option>
        </select>
        <p className="cl-hint">{tt("Los marcadores no se dibujan detrás de las diapositivas: marcan dónde va cada texto. Su texto es la indicación que verás en las diapositivas nuevas (Insertar › Nueva diapositiva › Desde el patrón).")}</p>
      </Section>
    )}
    {one?.ph && !master && (
      <Section title={tt("Marcador de posición")}>
        <label className="cl-check"><input type="checkbox" checked={!one.phLocal} onChange={(ev) => editEls((e) => ({ ...e, phLocal: ev.target.checked ? undefined : true }))} /> {tt("Seguir la posición y el estilo del patrón")}</label>
      </Section>
    )}
    {one && one.kind !== "line" && (
      <Section title={tt("Accesibilidad")}>
        {one.kind !== "image" && one.kind !== "text" && <label className="cl-field"><span>{tt("Descripción para lectores de pantalla")}</span><input className="st-input" value={one.desc ?? ""} onChange={(ev) => editEls((e) => ({ ...e, desc: ev.target.value || undefined }))} /></label>}
        <label className="cl-check"><input type="checkbox" checked={!!one.decorative} onChange={(ev) => editEls((e) => ({ ...e, decorative: ev.target.checked || undefined }))} /> {tt("Decorativo (los lectores de pantalla lo saltan)")}</label>
        <label className="cl-field"><span>{tt("Nombre (para Morph y la lista de capas)")}</span><input className="st-input" value={one.name ?? ""} onChange={(ev) => editEls((e) => ({ ...e, name: ev.target.value || undefined }))} /></label>
      </Section>
    )}
    {one && <LinkSection deck={deck} link={one.link} set={(l) => editEls((e) => ({ ...e, link: l }))} />}
    {one?.kind === "table" && <TableEditor el={one} set={(f) => editEls((e) => (e.kind === "table" ? f(e) : e))} />}
    {one && (one.kind === "embed" || (one.kind === "chart" && one.source)) && <LiveLinkSection el={one} editEls={editEls} />}
    {one?.kind === "chart" && <ChartEditor el={one} set={(f) => editEls((e) => (e.kind === "chart" ? f(e) : e))} />}
  </>;
}

/** Degradado de relleno (formas y textos). */
function GradEditor({ g, theme, base, set }: { g?: Grad; theme: Theme; base?: string; set: (g: Grad | undefined) => void }) {
  return <>
    <label className="cl-check"><input type="checkbox" checked={!!g} onChange={(ev) => set(ev.target.checked ? { type: "linear", angle: 90, from: base && base !== "@none" ? base : "@a1", to: "@a2" } : undefined)} /> {tt("Degradado")}</label>
    {g && <>
      <div className="cl-row cl-seg" role="group" aria-label={tt("Tipo de degradado")}>
        <button type="button" className={g.type === "linear" ? "is-on" : ""} onClick={() => set({ ...g, type: "linear" })}>{tt("Lineal")}</button>
        <button type="button" className={g.type === "radial" ? "is-on" : ""} onClick={() => set({ ...g, type: "radial" })}>{tt("Radial")}</button>
      </div>
      <div className="cl-row"><span className="cl-lbl">{tt("De")}</span><ColorField label={tt("Color inicial")} value={g.from} theme={theme} onChange={(c) => set({ ...g, from: c ?? g.from })} />
        <span className="cl-lbl">{tt("a")}</span><ColorField label={tt("Color final")} value={g.to} theme={theme} onChange={(c) => set({ ...g, to: c ?? g.to })} /></div>
      {g.type === "linear" && <div className="cl-row"><Num label={tt("Ángulo")} value={g.angle} min={0} max={360} suffix="°" onChange={(n) => set({ ...g, angle: n })} />
        <button type="button" className="cl-small" onClick={() => set({ ...g, from: g.to, to: g.from })}>{tt("Invertir")}</button></div>}
    </>}
  </>;
}

const TSTYLES = [["banded", "Bandas"], ["lines", "Líneas"], ["grid", "Cuadrícula"], ["minimal", "Mínimo"], ["accent", "Color"]] as const;
const DASHES = [["solid", "Continuo"], ["dash", "Rayas"], ["dot", "Puntos"]] as const;
/** Borde de imágenes, textos y tablas. */
function BorderEditor({ b, theme, set }: { b?: Border; theme: Theme; set: (b: Border | undefined) => void }) {
  const v = b ?? { color: "@ink", w: 0 };
  const put = (n: Partial<Border>) => { const x = { ...v, ...n }; set(x.w || x.radius ? x : undefined); };
  return <>
    <div className="cl-row"><span className="cl-lbl">{tt("Borde")}</span><ColorField label={tt("Color del borde")} value={v.color} theme={theme} onChange={(c) => put({ color: c ?? "@ink", w: v.w || 4 })} />
      <Num label={tt("Grosor")} value={v.w} min={0} max={60} onChange={(n) => put({ w: n })} /></div>
    <div className="cl-row">
      <select className="st-input cl-select" aria-label={tt("Estilo del borde")} value={v.dash ?? "solid"} onChange={(ev) => put({ dash: ev.target.value === "solid" ? undefined : ev.target.value as Border["dash"] })}>{DASHES.map(([id, l]) => <option key={id} value={id}>{tt(l)}</option>)}</select>
      <Num label={tt("Esquinas")} value={v.radius ?? 0} min={0} max={540} onChange={(n) => put({ radius: n || undefined })} />
    </div>
  </>;
}

/** Recorte de una imagen: cuánto se quita de cada lado. */
function CropEditor({ crop, set }: { crop?: Crop; set: (c: Crop) => void }) {
  const c = crop ?? { l: 0, t: 0, r: 0, b: 0 };
  const side = (k: keyof Crop, label: string) => (
    <Num label={label} value={Math.round(c[k] * 100)} min={0} max={80} suffix="%" onChange={(n) => {
      const v = Math.max(0, Math.min(0.8, n / 100));
      const next = { ...c, [k]: v };
      if (next.l + next.r > 0.9 || next.t + next.b > 0.9) return;
      set(next);
    }} />
  );
  return (
    <div className="cl-crop">
      <span className="cl-lbl">{tt("Recorte")}</span>
      <div className="cl-row">{side("l", tt("Izq."))}{side("r", tt("Der."))}</div>
      <div className="cl-row">{side("t", tt("Arriba"))}{side("b", tt("Abajo"))}</div>
      {crop && <button type="button" className="cl-link" onClick={() => set({ l: 0, t: 0, r: 0, b: 0 })}>{tt("Quitar recorte")}</button>}
    </div>
  );
}

/** Enlace del elemento al presentar: a una web o a otra diapositiva. */
/** Elemento vinculado a Cajal, Gaudí o Lope: estado, actualizar, fijar y abrir el original. */
function LiveLinkSection({ el, editEls }: { el: El; editEls: Props["editEls"] }) {
  const [alive, setAlive] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const src = el.kind === "chart" ? el.source : null;
  const app = el.kind === "embed" ? el.app : "hojas";
  const doc = el.kind === "embed" ? el.doc : src?.doc;
  const pinned = el.kind === "embed" ? el.pinned : src?.pinned;
  const at = el.kind === "embed" ? el.updatedAt : src?.updatedAt;
  useEffect(() => { let ok = true; void linkAlive(el).then((v) => { if (ok) setAlive(v); }); return () => { ok = false; }; }, [el]);
  if (!doc) return null;
  const name = app === "hojas" ? "Cajal" : app === "vector" ? "Gaudí" : "Lope";
  const from = el.kind === "embed" ? el.title : src?.title ?? "";
  const update = async () => {
    setBusy(true);
    const n = await refreshEl(el, true);
    setBusy(false);
    if (!n) { setAlive(false); return; }
    editEls((e) => (e.id === el.id ? { ...n, x: e.x, y: e.y, w: e.w, h: e.h } : e));
  };
  const pin = (v: boolean) => editEls((e) => (e.id !== el.id ? e : e.kind === "embed" ? { ...e, pinned: v || undefined } : e.kind === "chart" && e.source ? { ...e, source: { ...e.source, pinned: v || undefined } } : e));
  const unlink = () => editEls((e) => (e.id === el.id && e.kind === "chart" ? { ...e, source: undefined } : e));
  return (
    <Section title={tt("Vínculo con {0}", name)}>
      <p className="cl-hint">{from}{at ? ` · ${tt("versión del {0}", new Date(at).toLocaleString(document.documentElement.lang || undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}` : ""}</p>
      {alive === false && <p className="cl-hint is-warn">{tt("El original ya no está en este navegador. Se conserva la última copia.")}</p>}
      <label className="cl-check"><input type="checkbox" checked={!!pinned} onChange={(e) => pin(e.target.checked)} /> {tt("Fijar (no actualizar al guardar el original)")}</label>
      <div className="cl-row">
        <button type="button" className="st-action" disabled={busy || alive === false} onClick={() => void update()}>{busy ? tt("Actualizando…") : tt("Actualizar ahora")}</button>
        {alive !== false && <a className="st-action" href={openPath(app as "hojas", doc)} target="_blank" rel="noreferrer">{tt("Abrir el original")}</a>}
      </div>
      {el.kind === "chart" && <button type="button" className="st-action" onClick={unlink}>{tt("Desvincular (editar los datos aquí)")}</button>}
    </Section>
  );
}

function LinkSection({ deck, link, set }: { deck: Deck; link?: string; set: (l: string | undefined) => void }) {
  const toSlide = link?.startsWith("#slide:");
  return (
    <Section title={tt("Enlace al presentar")}>
      <div className="cl-row cl-seg" role="group" aria-label={tt("Tipo de enlace")}>
        <button type="button" className={!link ? "is-on" : ""} onClick={() => set(undefined)}>{tt("Ninguno")}</button>
        <button type="button" className={link && !toSlide ? "is-on" : ""} onClick={() => set(link && !toSlide ? link : "https://")}>{tt("Web")}</button>
        <button type="button" className={toSlide ? "is-on" : ""} onClick={() => set(`#slide:${deck.slides[0].id}`)}>{tt("Diapositiva")}</button>
      </div>
      {link && !toSlide && <input className="st-input" value={link} aria-label={tt("Dirección web")} onChange={(e) => set(e.target.value || undefined)} />}
      {toSlide && (
        <select className="st-select" aria-label={tt("Diapositiva de destino")} value={link!.slice(7)} onChange={(e) => set(`#slide:${e.target.value}`)}>
          {deck.slides.map((s, i) => <option key={s.id} value={s.id}>{`${i + 1}. ${slideTitle(s) || tt("Diapositiva {0}", i + 1)}`}</option>)}
        </select>
      )}
    </Section>
  );
}

function AnimPanel({ slide, sel, editEls, editSlide }: Props) {
  const one = sel.length >= 1 ? sel[0] : null;
  const seq = sequence(slide);
  const tl = timeline(slide);
  const stepOf = (id: string, fx: string) => tl.entries.find((e) => e.el === id && e.fx === fx)?.step ?? 0;
  const label = (e: El) => e.name || ("html" in e && e.html ? e.html.replace(/<[^>]+>/g, " ").trim().slice(0, 30) : "") || KIND_LABEL[e.kind];
  const selIds = new Set(sel.map((x) => x.id));
  const keys = seq.map((x) => `${x.el.id}:${x.fx}`);
  const setFx = (elIdv: string, fx: string, f: (v: Fx) => Fx | null) => editSlide((s) => ({
    ...s, els: s.els.map((e) => {
      if (e.id !== elIdv) return e;
      if (fx === "in") { if (!e.anim) return e; const r = f({ ...e.anim, id: "in", cls: "out" } as unknown as Fx); if (!r) return { ...e, anim: undefined }; const { id: _i, cls: _c, dx: _x, dy: _y, ...rest } = r; void _i; void _c; void _x; void _y; return { ...e, anim: { ...e.anim, ...rest } as EnterFx }; }
      const list = (e.fx ?? []).map((v) => (v.id === fx ? f(v) : v)).filter(Boolean) as Fx[];
      return { ...e, fx: list.length ? list : undefined };
    }),
  }));
  const addFx = (cls: Fx["cls"], kind: string) => {
    let n = nextOrder(slide);
    editEls((e) => ({ ...e, fx: [...(e.fx ?? []), { id: `f${elId()}`, cls, kind, order: n++, ...(cls === "path" ? { dx: 400, dy: 0 } : {}), ...(kind === "fly" || kind === "wipe" ? { dir: "right" as Dir } : {}) }] }));
  };
  const move = (i: number, d: -1 | 1) => { const k = [...keys]; [k[i], k[i + d]] = [k[i + d], k[i]]; editSlide((s) => reorder(s, k)); };
  return <>
    <Section title={tt("Entrada del elemento")}>
      {!one ? <p className="cl-hint">{tt("Selecciona un elemento para animarlo al presentar.")}</p> : <>
        <div className="cl-chips">
          {ANIMS.map((a) => <button key={a.id} type="button" className={(one.anim?.kind ?? "none") === a.id ? "is-on" : ""} onClick={() => {
            if (a.id === "none") { editEls((e) => ({ ...e, anim: undefined })); return; }
            let next = nextOrder(slide);
            editEls((e) => ({ ...e, anim: { ...e.anim, kind: a.id as AnimKind, order: e.anim?.order ?? next++, dir: a.id === "fly" || a.id === "wipe" ? e.anim?.dir ?? "left" : undefined } }));
          }}>{a.label}</button>)}
        </div>
        {(one.anim?.kind === "fly" || one.anim?.kind === "wipe") && (
          <select className="st-select" aria-label={tt("Dirección")} value={one.anim.dir ?? "left"} onChange={(ev) => editEls((e) => (e.anim ? { ...e, anim: { ...e.anim, dir: ev.target.value as Dir } } : e))}>
            {DIRS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        )}
        {one.anim && one.kind === "text" && <label className="cl-check"><input type="checkbox" checked={!!one.anim.byPara} onChange={(ev) => editEls((e) => (e.anim && e.kind === "text" ? { ...e, anim: { ...e.anim, byPara: ev.target.checked || undefined } } : e))} /> {tt("Viñeta a viñeta (un clic por párrafo)")}</label>}
      </>}
    </Section>
    {one && (
      <Section title={tt("Más efectos")}>
        <div className="cl-fx-add">
          <label><span>{tt("Salida")}</span><select className="st-select" value="" onChange={(e) => e.target.value && addFx("out", e.target.value)}><option value="">{tt("Añadir…")}</option>{OUTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
          <label><span>{tt("Énfasis")}</span><select className="st-select" value="" onChange={(e) => e.target.value && addFx("emph", e.target.value)}><option value="">{tt("Añadir…")}</option>{EMPHS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
          <label><span>{tt("Trayectoria")}</span><select className="st-select" value="" onChange={(e) => e.target.value && addFx("path", e.target.value)}><option value="">{tt("Añadir…")}</option><option value="line">{tt("Línea recta")}</option></select></label>
        </div>
        <label className="cl-field"><span>{tt("Nombre (para Morph)")}</span><input className="st-input" value={one.name ?? ""} placeholder={KIND_LABEL[one.kind]} onChange={(ev) => editEls((e) => ({ ...e, name: ev.target.value || undefined }))} /></label>
      </Section>
    )}
    <Section title={tt("Secuencia")}>
      {!seq.length ? <p className="cl-hint">{tt("Esta diapositiva no tiene animaciones.")}</p> : (
        <ol className="cl-fx-list">
          {seq.map((it, i) => {
            const opts = it.cls === "in" ? ANIMS.filter((a) => a.id !== "none") : it.cls === "out" ? OUTS : it.cls === "emph" ? EMPHS : [{ id: "line", label: tt("Línea recta") }];
            const upd = (f: (v: Fx) => Fx | null) => setFx(it.el.id, it.fx, f);
            return (
              <li key={`${it.el.id}:${it.fx}`} className={`is-${it.cls}${selIds.has(it.el.id) ? " is-on" : ""}`}>
                <div className="cl-fx-head">
                  <span className="cl-anim-n" title={tt("Clic")}>{stepOf(it.el.id, it.fx) || "▶"}</span>
                  <span className="cl-fx-cls">{FX_CLASS[it.cls]}</span>
                  <span className="cl-anim-t">{label(it.el)}</span>
                  <IconBtn title={tt("Antes")} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={13} /></IconBtn>
                  <IconBtn title={tt("Después")} disabled={i === seq.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} /></IconBtn>
                  <IconBtn title={tt("Quitar")} onClick={() => upd(() => null)}><X size={13} /></IconBtn>
                </div>
                <div className="cl-fx-body">
                  <select className="st-select" aria-label={tt("Efecto")} value={it.kind} onChange={(e) => upd((v) => ({ ...v, kind: e.target.value }))}>{opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
                  <select className="st-select" aria-label={tt("Inicio")} value={it.start} onChange={(e) => upd((v) => ({ ...v, start: e.target.value === "click" ? undefined : e.target.value as FxStart }))}>{STARTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
                  <div className="cl-row">
                    <Num label={tt("Duración")} value={it.dur} step={0.1} min={0.1} max={20} suffix="s" onChange={(n) => upd((v) => ({ ...v, dur: n }))} />
                    <Num label={tt("Retraso")} value={it.delay} step={0.1} min={0} max={60} suffix="s" onChange={(n) => upd((v) => ({ ...v, delay: n || undefined }))} />
                  </div>
                  {(it.kind === "fly" || it.kind === "wipe") && (
                    <select className="st-select" aria-label={tt("Dirección")} value={it.dir ?? "left"} onChange={(e) => upd((v) => ({ ...v, dir: e.target.value as Dir }))}>
                      {(it.cls === "out" ? DIRS_OUT : DIRS).map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                    </select>
                  )}
                  {it.cls === "path" && (
                    <div className="cl-row">
                      <Num label="X" value={it.dx ?? 0} step={10} suffix="px" onChange={(n) => upd((v) => ({ ...v, dx: n }))} />
                      <Num label="Y" value={it.dy ?? 0} step={10} suffix="px" onChange={(n) => upd((v) => ({ ...v, dy: n }))} />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Section>
  </>;
}
const DIRS_OUT = [{ id: "left", label: tt("Hacia la izquierda") }, { id: "right", label: tt("Hacia la derecha") }, { id: "up", label: tt("Hacia abajo") }, { id: "down", label: tt("Hacia arriba") }] as const;
