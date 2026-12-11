/** «Mi biblioteca»: plantillas, temas e imágenes propias guardadas en este navegador. */
import { useEffect, useState } from "react";
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import { tt } from "@/suite/i18n";
import { FONTS, type Deck, type Theme } from "../lib/model";
import { addMyImage, myImages, myTemplates, myThemes, onMineChange, removeMyImage, removeTemplate, removeTheme, saveTemplate, saveTheme, type MyImage, type MyTemplate } from "../lib/mine";

export type MineTab = "templates" | "themes" | "images";

const when = (iso: string) => new Date(iso).toLocaleDateString(document.documentElement.lang || undefined, { day: "numeric", month: "short", year: "numeric" });

function useMine() {
  const [tpl, setTpl] = useState<MyTemplate[] | null>(null);
  const [themes, setThemes] = useState<Theme[] | null>(null);
  const [imgs, setImgs] = useState<MyImage[] | null>(null);
  useEffect(() => {
    const load = () => { void myTemplates().then(setTpl); void myThemes().then(setThemes); void myImages().then(setImgs); };
    load();
    return onMineChange(load);
  }, []);
  return { tpl, themes, imgs };
}

export function ThemeSwatch({ t }: { t: Theme }) {
  return (
    <span className="cl-theme-sw" style={{ background: t.bg }}>
      <span style={{ fontFamily: FONTS.find((f) => f.id === t.head)?.css, color: t.ink, fontWeight: t.headWeight }}>Aa</span>
      <i style={{ background: t.a[0] }} /><i style={{ background: t.a[1] }} /><i style={{ background: t.a[2] }} />
    </span>
  );
}

export function MineDialog({ deck, theme, initial, onClose, onApplyTheme, onInsertImage, readImage }: {
  deck: Deck; theme: Theme; initial: MineTab; onClose: () => void;
  onApplyTheme: (t: Theme) => void; onInsertImage: (img: MyImage) => void;
  readImage: (f: File) => Promise<{ src: string; w: number; h: number }>;
}) {
  const [tab, setTab] = useState<MineTab>(initial);
  const { tpl, themes, imgs } = useMine();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setName(tab === "templates" ? deck.title : tab === "themes" ? tt("{0} (mío)", theme.name) : ""); }, [tab, deck.title, theme.name]);
  const upload = async (files: FileList | null) => {
    if (!files) return;
    setBusy(true);
    for (const f of Array.from(files)) { if (!f.type.startsWith("image/")) continue; try { const r = await readImage(f); await addMyImage({ ...r, name: f.name.replace(/\.[^.]+$/, "") }); } catch { /* imagen ilegible */ } }
    setBusy(false);
  };
  return (
    <div className="cl-modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cl-modal cl-mine-dlg" role="dialog" aria-label={tt("Mi biblioteca")} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <header><h2>{tt("Mi biblioteca")}</h2><button type="button" className="cl-x" onClick={onClose} aria-label={tt("Cerrar")}>×</button></header>
        <div className="cl-tabs" role="tablist">
          {([["templates", tt("Plantillas")], ["themes", tt("Temas")], ["images", tt("Imágenes")]] as const).map(([id, l]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "is-on" : ""} onClick={() => setTab(id)}>{l}</button>
          ))}
        </div>

        {tab === "templates" && <>
          <form className="cl-row" onSubmit={(e) => { e.preventDefault(); setBusy(true); void saveTemplate(name, deck).finally(() => setBusy(false)); }}>
            <input className="st-input" value={name} onChange={(e) => setName(e.target.value)} aria-label={tt("Nombre de la plantilla")} placeholder={tt("Nombre de la plantilla")} />
            <button type="submit" className="st-action is-primary" disabled={busy}><Plus size={13} /> {tt("Guardar esta presentación")}</button>
          </form>
          <p className="cl-hint">{tt("Guarda las diapositivas, el tema, los patrones, el tamaño y las fuentes. Aparecerá en «Empezar con una plantilla» y en Archivo › Nueva.")}</p>
          <div className="cl-mine-list">
            {tpl === null ? <p className="cl-hint">{tt("Cargando…")}</p> : !tpl.length ? <p className="cl-hint">{tt("Aún no has guardado ninguna plantilla.")}</p> : tpl.map((t) => (
              <div key={t.id} className="cl-link-row is-static">
                <strong>{t.name}</strong><span>{tt("{0} diapositivas", t.data.slides.length)} · {when(t.createdAt)}</span>
                <button type="button" className="st-tool cl-mine-del" title={tt("Eliminar")} aria-label={tt("Eliminar «{0}»", t.name)} onClick={() => void removeTemplate(t.id)}><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        </>}

        {tab === "themes" && <>
          <form className="cl-row" onSubmit={(e) => { e.preventDefault(); void saveTheme(theme, name); }}>
            <input className="st-input" value={name} onChange={(e) => setName(e.target.value)} aria-label={tt("Nombre del tema")} placeholder={tt("Nombre del tema")} />
            <button type="submit" className="st-action is-primary"><Plus size={13} /> {tt("Guardar el tema actual")}</button>
          </form>
          <p className="cl-hint">{tt("Personaliza los colores y las fuentes en Diapositiva › Tema de la presentación › Personalizar, y guárdalo aquí para usarlo en otras presentaciones.")}</p>
          <div className="cl-themes">
            {themes === null ? <p className="cl-hint">{tt("Cargando…")}</p> : !themes.length ? <p className="cl-hint">{tt("Aún no has guardado ningún tema.")}</p> : themes.map((t) => (
              <div key={t.id} className="cl-mine-theme">
                <button type="button" className="cl-theme" onClick={() => onApplyTheme(t)} title={tt("Aplicar a esta presentación")}><ThemeSwatch t={t} /><span className="cl-theme-name">{t.name}</span></button>
                <button type="button" className="st-tool cl-mine-del" title={tt("Eliminar")} aria-label={tt("Eliminar «{0}»", t.name)} onClick={() => void removeTheme(t.id)}><Trash2 size={12} /></button>
              </div>
            ))}
          </div>
        </>}

        {tab === "images" && <>
          <div className="cl-row">
            <label className="st-action is-primary"><ImagePlus size={13} /> {busy ? tt("Añadiendo…") : tt("Añadir imágenes")}<input type="file" accept="image/*" multiple hidden onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} /></label>
          </div>
          <p className="cl-hint">{tt("Las imágenes que insertas en cualquier presentación se guardan aquí solas (las {0} últimas). Haz clic para insertarla.", 80)}</p>
          <div className="cl-img-grid">
            {imgs === null ? <p className="cl-hint">{tt("Cargando…")}</p> : !imgs.length ? <p className="cl-hint">{tt("Aún no hay imágenes.")}</p> : imgs.map((m) => (
              <div key={m.id} className="cl-img-cell">
                <button type="button" title={m.name} aria-label={tt("Insertar «{0}»", m.name)} onClick={() => onInsertImage(m)}><img src={m.src} alt="" loading="lazy" /></button>
                <button type="button" className="st-tool cl-mine-del" title={tt("Quitar de la biblioteca")} aria-label={tt("Quitar «{0}» de la biblioteca", m.name)} onClick={() => void removeMyImage(m.id)}><Trash2 size={12} /></button>
              </div>
            ))}
          </div>
        </>}
      </div>
    </div>
  );
}

/** Editor de los colores y las fuentes del tema (crea o cambia el tema «Personalizado» de la presentación). */
export function ThemeEditor({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  const set = (p: Partial<Theme>) => onChange({ ...theme, ...p, id: "custom", name: theme.id === "custom" ? theme.name : tt("{0} personalizado", theme.name) });
  const colors: [keyof Theme | number, string][] = [["bg", tt("Fondo")], ["ink", tt("Texto")], ["muted", tt("Texto secundario")], ["alt", tt("Fondo alternativo")], ["altInk", tt("Texto sobre el alternativo")], [0, tt("Acento 1")], [1, tt("Acento 2")], [2, tt("Acento 3")], [3, tt("Acento 4")]];
  return (
    <div className="cl-theme-edit">
      <div className="cl-theme-colors">
        {colors.map(([k, l]) => {
          const v = typeof k === "number" ? theme.a[k] : (theme[k] as string);
          return (
            <label key={String(k)} className="cl-theme-color" title={l}>
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(v) ? v : "#000000"} onChange={(e) => {
                const c = e.target.value;
                if (typeof k === "number") { const a = [...theme.a] as Theme["a"]; a[k] = c; set({ a }); } else set({ [k]: c } as Partial<Theme>);
              }} />
              <span>{l}</span>
            </label>
          );
        })}
      </div>
      <label className="cl-field"><span>{tt("Fuente de los títulos")}</span>
        <select className="st-input" value={theme.head} onChange={(e) => set({ head: e.target.value })}>{FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      <label className="cl-field"><span>{tt("Fuente del texto")}</span>
        <select className="st-input" value={theme.body} onChange={(e) => set({ body: e.target.value })}>{FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      <label className="cl-field"><span>{tt("Peso de los títulos")}</span>
        <select className="st-input" value={theme.headWeight ?? 700} onChange={(e) => set({ headWeight: Number(e.target.value) })}>{[400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
    </div>
  );
}
