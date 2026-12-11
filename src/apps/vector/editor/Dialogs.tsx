import { Fragment, useEffect, useState } from "react";
import { listRecents, openRecent, removeRecent, type Recent } from "./files";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { fitArtboard } from "./actions";
import { download, exportPDF, exportRaster, exportSVGString, safeName, selectionDoc } from "./io";
import { walk } from "./ops";
import type { Artboard, Doc } from "./types";
import { blankDoc } from "./sample";
import { ed, useEd } from "./store";
import { Num } from "./ui";
import { BlendDlg, RecolorDlg, RepeatDlg, TraceDlg } from "./CreativeDialogs";
import { comboOf, menuCommands, resetKeys, setKey, showCombo, useKeyMap, type Command } from "./keys";
import { currentMenus, type FileCmds } from "./menus";
import { TOOLS } from "./Toolbar";

import { tt } from "@/suite/i18n";
const PRESETS: Record<string, [number, number]> = { A4: [595, 842], A3: [842, 1191], Carta: [612, 792], Cuadrado: [1080, 1080], "Pantalla 1920×1080": [1920, 1080] };

function NewDoc({ close }: { close: () => void }) {
  const [name, setName] = useState("Sin título");
  const [preset, setPreset] = useState("A4");
  const [w, setW] = useState(595);
  const [h, setH] = useState(842);
  const pick = (p: string) => { setPreset(p); if (PRESETS[p]) { setW(PRESETS[p][0]); setH(PRESETS[p][1]); } };
  return (
    <div className="space-y-3 text-[12px]">
      <label className="vs-field">{tt("Nombre")}<input className="vs-text-input" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="flex flex-wrap gap-1">
        {[...Object.keys(PRESETS), "Personalizado"].map((p) => <button key={p} className={`vs-seg ${preset === p ? "is-active" : ""}`} onClick={() => pick(p)}>{p}</button>)}
      </div>
      <div className="flex items-center gap-2">
        <Num label={tt("Anchura")} value={w} min={1} max={20000} width={120} onChange={(v) => { setW(v); setPreset("Personalizado"); }} suffix="pt" />
        <Num label={tt("Altura")} value={h} min={1} max={20000} width={120} onChange={(v) => { setH(v); setPreset("Personalizado"); }} suffix="pt" />
      </div>
      <div className="flex gap-1">
        <button className={`vs-seg ${h >= w ? "is-active" : ""}`} onClick={() => h < w && (setW(h), setH(w))}>{tt("Vertical")}</button>
        <button className={`vs-seg ${w > h ? "is-active" : ""}`} onClick={() => h > w && (setW(h), setH(w))}>{tt("Horizontal")}</button>
      </div>
      <div className="flex justify-end gap-2">
        <button className="vs-btn" onClick={close}>{tt("Cancelar")}</button>
        <button className="vs-btn is-primary" onClick={() => { ed().loadDoc(blankDoc(name, w, h)); close(); setTimeout(fitArtboard, 30); }}>{tt("Crear")}</button>
      </div>
      <p className="vs-muted text-[10px]">{tt("El documento actual se sustituye; guárdalo antes como .json si lo necesitas. Unidades en puntos (1 pt = 1 px a 100 %).")}</p>
    </div>
  );
}

function RecentDlg({ close }: { close: () => void }) {
  const [items, setItems] = useState<Recent[] | null>(null);
  const current = useEd((s) => s.doc.id);
  useEffect(() => { void listRecents().then(setItems); }, []);
  if (!items) return <p className="vs-muted text-[12px]">{tt("Cargando…")}</p>;
  if (!items.length) return <p className="text-[12px]">{tt("Aún no hay documentos recientes. Se añaden al guardar, abrir o editar.")}</p>;
  return (
    <div className="grid max-h-[60vh] grid-cols-2 gap-2 overflow-auto sm:grid-cols-3">
      {items.map((r) => (
        <div key={r.id} className={`group relative rounded-lg border p-1.5 ${r.id === current ? "border-primary" : "border-border"}`}>
          <button className="block w-full text-left" onClick={() => { void openRecent(r.id).then(() => { close(); setTimeout(fitArtboard, 30); }); }} aria-label={tt("Abrir {0}", r.name)}>
            <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded bg-white">
              {r.thumb ? <img src={r.thumb} alt="" className="max-h-full max-w-full object-contain" /> : <span className="vs-muted text-[10px]">{tt("Sin vista previa")}</span>}
            </div>
            <div className="mt-1 truncate text-[12px] font-medium">{r.name}{r.id === current ? tt(" (abierto)") : ""}</div>
            <div className="vs-muted truncate text-[10px]">{new Date(r.updated).toLocaleString()}{r.file ? ` · ${r.file}` : ""}</div>
          </button>
          {r.id !== current && (
            <button className="vs-icon-btn absolute right-1 top-1 bg-background/80" title={tt("Quitar de recientes")} aria-label={tt("Quitar {0} de recientes", r.name)} onClick={() => { void removeRecent(r.id).then(() => listRecents().then(setItems)); }}>×</button>
          )}
        </div>
      ))}
    </div>
  );
}

type ExportFmt = "png" | "jpeg" | "webp" | "svg" | "pdf";
const FMT_LABEL: Record<ExportFmt, string> = { png: "PNG", jpeg: "JPEG", webp: "WebP", svg: "SVG", pdf: "PDF" };

function ExportDlg({ close }: { close: () => void }) {
  const doc = useEd((s) => s.doc);
  const sel = useEd((s) => s.selection);
  const [what, setWhat] = useState<string>(sel.length ? "sel" : doc.activeArtboard);
  const [fmt, setFmt] = useState<ExportFmt>("png");
  const [bleedMm, setBleedMm] = useState(0);
  const [marks, setMarks] = useState(false);
  const [cmyk, setCmyk] = useState(false);
  const [scale, setScale] = useState(2);
  const [quality, setQuality] = useState(90);
  const [transparent, setTransparent] = useState(true);
  const [busy, setBusy] = useState(false);
  const raster = fmt === "png" || fmt === "jpeg" || fmt === "webp";
  // Cada destino es un documento y la zona (mesa) a exportar.
  const targets = (): { d: Doc; ab: Artboard; name: string }[] => {
    if (what === "sel") {
      let pad = 1;
      walk(doc, (n) => { if (sel.includes(n.id) && "style" in n && n.style.stroke.type !== "none") pad = Math.max(pad, n.style.strokeWidth * (n.style.startArrow || n.style.endArrow ? 3 : 0.6)); });
      const d = selectionDoc(doc, sel, pad);
      return d ? [{ d, ab: d.artboards[0], name: `${safeName(doc.name)}-seleccion` }] : [];
    }
    const abs = what === "all" ? doc.artboards : doc.artboards.filter((x) => x.id === what);
    return abs.map((ab) => ({ d: doc, ab, name: `${safeName(doc.name)}-${safeName(ab.name)}` }));
  };
  const first = targets()[0];
  const run = async () => {
    setBusy(true);
    try {
      const ts = targets();
      if (!ts.length) throw new Error(tt("No hay nada que exportar."));
      if (fmt === "pdf") {
        // Un solo PDF con una página por destino.
        const pdfDoc = what === "sel" ? ts[0].d : { ...doc, artboards: ts.map((t) => t.ab) };
        download(await exportPDF(pdfDoc, { bleed: (bleedMm / 25.4) * 72, marks, cmyk }), `${what === "sel" ? ts[0].name : safeName(doc.name)}${marks || bleedMm || cmyk ? "-imprenta" : ""}.pdf`);
        let img = false;
        walk(pdfDoc, (n) => { if (n.type === "image") img = true; });
        if (cmyk && img) { ed().notify(tt("PDF exportado en CMYK. Las imágenes incrustadas siguen en RGB: la imprenta las convertirá."), "info"); close(); return; }
      } else {
        for (const [i, t] of ts.entries()) {
          if (i) await new Promise((r) => setTimeout(r, 350)); // el navegador limita las descargas seguidas
          if (fmt === "svg") download(new Blob([await exportSVGString(t.d, t.ab, transparent ? null : "#ffffff")], { type: "image/svg+xml" }), `${t.name}.svg`);
          else {
            const blob = await exportRaster(t.d, t.ab, scale, transparent && fmt !== "jpeg" ? null : "#ffffff", fmt, quality / 100);
            const ext = blob.type === "image/png" ? "png" : fmt === "jpeg" ? "jpg" : fmt;
            if (ext !== (fmt === "jpeg" ? "jpg" : fmt)) ed().notify(tt("Este navegador no codifica {0}: se ha guardado como PNG.", FMT_LABEL[fmt]), "error");
            download(blob, `${t.name}@${scale}x.${ext}`);
          }
        }
      }
      ed().notify(ts.length > 1 && fmt !== "pdf" ? tt("{0} archivos exportados.", ts.length) : tt("Exportación completada."));
      close();
    } catch (e) { ed().notify((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3 text-[12px]">
      <label className="vs-field">{tt("Qué exportar")}
        <select className="vs-select" aria-label={tt("Qué exportar")} value={what} onChange={(e) => setWhat(e.target.value)}>
          {sel.length > 0 && <option value="sel">{tt("Selección (")}{sel.length} {sel.length === 1 ? "objeto" : "objetos"})</option>}
          {doc.artboards.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.w}×{x.h})</option>)}
          {doc.artboards.length > 1 && <option value="all">{tt("Todas las mesas (")}{doc.artboards.length})</option>}
        </select>
      </label>
      <div className="flex flex-wrap gap-1">
        {(Object.keys(FMT_LABEL) as ExportFmt[]).map((f) => <button key={f} className={`vs-seg ${fmt === f ? "is-active" : ""}`} onClick={() => setFmt(f)}>{FMT_LABEL[f]}</button>)}
      </div>
      {raster && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[1, 2, 3, 4].map((k) => <button key={k} className={`vs-seg ${scale === k ? "is-active" : ""}`} onClick={() => setScale(k)}>{k}×</button>)}
            <Num label={tt("Escala")} value={scale} min={0.1} max={8} step={0.5} width={100} suffix="×" onChange={setScale} />
            {first && <span className="vs-muted">{Math.round(first.ab.w * scale)}×{Math.round(first.ab.h * scale)} px</span>}
          </div>
          {fmt !== "png" && <Num label={tt("Calidad")} value={quality} min={10} max={100} precision={0} suffix="%" width={120} onChange={(v) => setQuality(Math.round(v))} />}
        </div>
      )}
      {fmt === "pdf" && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Num label={tt("Sangrado")} value={bleedMm} min={0} max={20} step={0.5} suffix="mm" width={130} onChange={setBleedMm} />
            <label className="vs-check"><input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} /> {tt("Marcas de corte")}</label>
          </div>
          <label className="vs-check"><input type="checkbox" checked={cmyk} onChange={(e) => setCmyk(e.target.checked)} /> {tt("Colores en CMYK")}</label>
          <p className="vs-muted text-[10px]">{tt("Para imprenta: 3 mm de sangrado y marcas de corte (deja que el fondo pase del borde).")} {cmyk ? tt("CMYK con conversión directa, sin perfil ICC: pide a la imprenta su perfil si necesitas color exacto. Las imágenes siguen en RGB.") : tt("Color en RGB.")} {tt("Los efectos no se incluyen.")}</p>
        </div>
      )}
      {fmt !== "pdf" && fmt !== "jpeg" && <label className="vs-check"><input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} /> {tt("Fondo transparente")}</label>}
      <p className="vs-muted text-[10px]">
        {what === "sel" ? tt("Solo se exportan los objetos seleccionados, recortados a su tamaño.") : tt("Solo se exporta lo que cae dentro de la mesa.")}
        {what === "all" && fmt !== "pdf" ? tt(" Se descarga un archivo por mesa: el navegador puede pedir permiso para varias descargas.") : ""}
        {fmt === "jpeg" ? tt(" JPEG no tiene transparencia: el fondo será blanco.") : ""}
      </p>
      <div className="flex justify-end gap-2"><button className="vs-btn" onClick={close}>{tt("Cancelar")}</button><button className="vs-btn is-primary" disabled={busy || !first} onClick={run}>{busy ? tt("Exportando…") : tt("Exportar")}</button></div>
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  ["V / A", tt("Selección / Selección directa")], ["P", tt("Pluma")], ["N / B", tt("Lápiz / Pincel")], ["T", tt("Texto")], [tt("M / Shift+M"), tt("Rectángulo / redondeado")],
  [tt("L / Shift+L"), tt("Elipse / Polígono")], [tt("Shift+S"), tt("Estrella")], ["\\", tt("Línea")], ["I", tt("Cuentagotas")], ["G", tt("Degradado")], [tt("Shift+O"), tt("Mesa de trabajo")],
  [tt("H / Espacio"), tt("Mano")], [tt("Z (Alt)"), tt("Zoom (alejar)")], [tt("X / Shift+X"), tt("Alternar / intercambiar relleno-trazo")], ["D", tt("Colores por defecto")], ["/", tt("Ninguno")],
  [tt("Ctrl/⌘ Z · Shift Z"), tt("Deshacer · Rehacer")], [tt("Ctrl/⌘ C X V D"), tt("Copiar, cortar, pegar, duplicar")], [tt("Ctrl/⌘ A · Shift A"), tt("Seleccionar todo · Deseleccionar")],
  [tt("Ctrl/⌘ G · Shift G"), tt("Agrupar · Desagrupar")], [tt("Ctrl/⌘ 7 · Alt 7"), tt("Máscara de recorte crear · liberar")], [tt("Ctrl/⌘ 8 · Alt+Shift 8"), tt("Trazado compuesto crear · soltar")], [tt("Shift+Ctrl/⌘ O"), tt("Crear contornos de texto")], [tt("Shift+B"), tt("Constructor de formas (Alt: eliminar zonas)")], [tt("Shift+W"), tt("Anchura del trazo (Alt+clic: quitar punto)")], ["F8", tt("Crear símbolo con la selección")], [tt("Shift+E · [ ]"), tt("Borrador · tamaño")], [tt("C · Shift+C"), tt("Tijeras · cuchillo")], [tt("Ctrl/⌘ 3 · Alt 3"), tt("Ocultar selección · mostrar todo")], [tt("Ctrl/⌘ 2 · Alt 2"), tt("Bloquear selección · desbloquear todo")], [tt("Ctrl/⌘ [ ] (Shift)"), tt("Orden (al fondo/frente)")],
  [tt("Ctrl/⌘ S"), tt("Guardar .json")], [tt("Ctrl/⌘ O"), tt("Abrir .json")], [tt("Alt+Ctrl/⌘ E"), tt("Exportar")], [tt("Ctrl/⌘ 0 · 1 · + · −"), tt("Encajar · 100 % · Acercar · Alejar")],
  [tt("Ctrl/⌘ R ' ; Y"), tt("Reglas, cuadrícula, guías, contornos")], [tt("Flechas (Shift)"), tt("Desplazar 1 pt (10 pt)")], [tt("Supr / Retroceso"), tt("Borrar objetos o nodos")],
  [tt("Enter / Esc"), tt("Terminar trazado de pluma · salir de edición")], [tt("Tab"), tt("Mostrar/ocultar paneles")], [tt("Rueda · Ctrl+rueda · pellizco"), tt("Desplazar · zoom")],
];

const NOOP_FILES = new Proxy({}, { get: () => () => {} }) as FileCmds;

/** Lista de órdenes con su atajo; «Cambiar» espera la siguiente combinación de teclas. */
function CustomKeys() {
  const km = useKeyMap();
  const [q, setQ] = useState("");
  const [cap, setCap] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const cmds: Command[] = [
    ...TOOLS.map((t) => ({ id: `tool:${t.t}`, label: t.label, path: "Herramientas", sc: t.key })),
    ...menuCommands(currentMenus(NOOP_FILES)),
  ];
  const label = (id: string) => cmds.find((c) => c.id === id)?.label ?? id;
  const shown = cmds.filter((c) => !q || `${c.path} ${c.label}`.toLowerCase().includes(q.toLowerCase()));
  const capture = (id: string) => (e: React.KeyboardEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (e.key === "Escape") { setCap(null); return; }
    if ((e.key === "Backspace" || e.key === "Delete") && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) { setKey(id, null); setCap(null); setMsg(`«${label(id)}» vuelve a su atajo de serie.`); return; }
    const c = comboOf(e.nativeEvent);
    if (!c) return;
    const stolen = setKey(id, c);
    setCap(null);
    setMsg(`${showCombo(c)} → «${label(id)}»${stolen ? `. Se ha quitado de «${label(stolen)}».` : "."}`);
  };
  return (
    <div className="space-y-2 text-[12px]">
      <div className="flex gap-2">
        <input className="vs-text-input flex-1" placeholder={tt("Buscar orden…")} aria-label={tt("Buscar orden")} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="vs-btn" disabled={!Object.keys(km).length} onClick={() => { resetKeys(); setMsg("Atajos restablecidos."); }}>{tt("Restablecer todos")}</button>
      </div>
      <p className="vs-muted text-[11px]" aria-live="polite">{msg || tt("Pulsa «Cambiar» y luego la combinación. Esc cancela; Retroceso vuelve al atajo de serie. Los atajos propios se guardan en este navegador.")}</p>
      <ul className="max-h-[50vh] overflow-auto">
        {shown.map((c) => {
          const own = km[c.id];
          return (
            <li key={c.id} className="flex items-center gap-2 border-b border-border py-1">
              <span className="min-w-0 flex-1 truncate"><span className="vs-muted text-[10px]">{c.path} › </span>{c.label}</span>
              <span className={`font-mono text-[11px] ${own ? "vs-accent-text" : "vs-muted"}`}>{own ? showCombo(own) : c.sc ?? "—"}</span>
              <button className="vs-btn text-[11px]" aria-label={tt("Cambiar atajo de {0}", c.label)} autoFocus={cap === c.id} onClick={() => setCap(c.id)} onKeyDown={cap === c.id ? capture(c.id) : undefined} onBlur={() => cap === c.id && setCap(null)}>
                {cap === c.id ? tt("Pulsa teclas…") : tt("Cambiar")}
              </button>
              {own && <button className="vs-btn text-[11px]" aria-label={tt("Restablecer atajo de {0}", c.label)} onClick={() => { setKey(c.id, null); setMsg(`«${c.label}» vuelve a su atajo de serie.`); }}>↺</button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ShortcutsDlg() {
  const [tab, setTab] = useState<"list" | "custom">("list");
  return (
    <div className="space-y-2">
      <div className="flex gap-1" role="tablist">
        <button role="tab" aria-selected={tab === "list"} className={`vs-seg ${tab === "list" ? "is-active" : ""}`} onClick={() => setTab("list")}>{tt("Resumen")}</button>
        <button role="tab" aria-selected={tab === "custom"} className={`vs-seg ${tab === "custom" ? "is-active" : ""}`} onClick={() => setTab("custom")}>{tt("Personalizar")}</button>
      </div>
      {tab === "list" ? (
        <dl className="grid max-h-[60vh] grid-cols-[auto_1fr] gap-x-4 gap-y-1 overflow-auto text-[12px]">
          {SHORTCUTS.map(([k, v]) => <Fragment key={k}><dt className="font-mono text-[11px] vs-accent-text">{k}</dt><dd>{v}</dd></Fragment>)}
        </dl>
      ) : <CustomKeys />}
    </div>
  );
}

function About() {
  return (
    <div className="space-y-2 text-[12px] leading-relaxed">
      <p><b>{tt("Formatos admitidos")}</b>{tt(": documento nativo")} <code>.json</code> {tt("(capas, grupos, máscaras, estilos, degradados, curvas, imágenes incrustadas, mesas y guías); apertura e importación de SVG; exportación SVG, PNG y PDF vectorial (una página por mesa de trabajo).")}</p>
      <p><b>{tt("Importación SVG")}</b>{tt(": rect, circle, ellipse, line, polyline, polygon, path (incluidos arcos), text simple, g e imágenes incrustadas. Se eliminan scripts, manejadores de eventos y enlaces externos. Se omiten use/symbol, filtros, máscaras, patrones y recortes del archivo original (se avisa).")}</p>
      <p><b>{tt("Límites reales")}</b>{tt(": abre PDF y .ai guardados con compatibilidad PDF (una mesa por página, hasta 30; textos con una fuente de la app y sin los recortes del PDF); no lee EPS. En el PDF, las fuentes web se sustituyen por fuentes estándar. Color: valores CMYK en el panel de color, aviso de fuera de gama, prueba de impresión (Ver) y PDF en CMYK, todo con un modelo aproximado de imprenta estándar sin perfiles ICC; las imágenes del PDF siguen en RGB y no hay tintas planas. Contornear trazo convierte los trazos discontinuos como continuos; crear contornos de texto usa fuentes libres incluidas y sustituye Georgia, Verdana y fuentes desconocidas por equivalentes. Incluye borrador, tijeras, cuchillo y constructor de formas (solo sobre formas y trazados, no sobre texto ni imágenes). Símbolos: crea con F8, coloca copias desde su panel y redefínelos para actualizar todas. Efectos (sombra, desenfoque, ruido, cristal y modos de fusión): se ven en pantalla, PNG y SVG, pero el PDF los omite. El pincel «Variable» crea formas rellenas que siguen la presión del Apple Pencil. El pincel tiene texturas (lápiz, tiza, carboncillo, pincel seco), que como los demás efectos no salen en el PDF. Doble clic en un grupo lo aísla para editarlo (Esc para salir). PNG máximo 8192 px por lado.")}</p>
      <p><b>{tt("Tableta")}</b>{tt(": en iPad se usa una interfaz táctil con botones grandes, menús en hojas y teclas Shift/Alt en pantalla. Se puede cambiar entre tableta y escritorio desde la barra superior.")}</p>
      <p><b>{tt("Guardado")}</b>{tt(": autoguardado en este navegador (IndexedDB). Nada se sube a servidores.")}</p>
    </div>
  );
}

export function Dialogs() {
  const d = useEd((s) => s.ui.dialog);
  const close = () => ed().setUI({ dialog: null });
  const titles = { recent: "Documentos recientes", new: "Nuevo documento", export: "Exportar", shortcuts: "Atajos de teclado", about: "Formatos y límites", repeat: "Repetir", blend: "Fusión", recolor: "Recolorear", trace: "Vectorizar imagen", guide: "Guía" } as const;
  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && close()}>
      <DialogContent className="vs-dialog max-w-lg">
        <DialogHeader><DialogTitle>{d ? titles[d] : ""}</DialogTitle><DialogDescription className="sr-only">{d ? titles[d] : ""}</DialogDescription></DialogHeader>
        {d === "new" && <NewDoc close={close} />}
        {d === "export" && <ExportDlg close={close} />}
        {d === "about" && <About />}
        {d === "recent" && <RecentDlg close={close} />}
        {d === "repeat" && <RepeatDlg close={close} />}
        {d === "blend" && <BlendDlg close={close} />}
        {d === "recolor" && <RecolorDlg close={close} />}
        {d === "trace" && <TraceDlg close={close} />}
        {d === "shortcuts" && <ShortcutsDlg />}
        {d === "guide" && <GuideDlg close={close} />}
      </DialogContent>
    </Dialog>
  );
}

/** Crear una guía en una posición exacta o editar la que se ha tocado dos veces. */
function GuideDlg({ close }: { close: () => void }) {
  const doc = useEd((s) => s.doc);
  const editId = useEd((s) => s.ui.guideEdit);
  const editing = editId ? doc.guides.find((g) => g.id === editId) : undefined;
  const ab = doc.artboards.find((a) => a.id === doc.activeArtboard) ?? doc.artboards[0];
  const [axis, setAxis] = useState<"x" | "y">(editing?.axis ?? "x");
  const origin = (ax: "x" | "y") => (ab ? (ax === "x" ? ab.x : ab.y) : 0);
  const [pos, setPos] = useState(() => editing ? Math.round((editing.pos - origin(editing.axis)) * 100) / 100 : ab ? Math.round((axis === "x" ? ab.w : ab.h) / 2) : 0);
  const apply = () => {
    const abs = pos + origin(axis);
    if (editing) ed().commit("Mover guía", (d) => { const g = d.guides.find((q) => q.id === editing.id); if (g) { g.axis = axis; g.pos = abs; } });
    else ed().commit("Nueva guía", (d) => { d.guides.push({ id: `gd${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, axis, pos: abs }); });
    ed().setUI({ guides: true, guideEdit: null });
    close();
  };
  const remove = () => { if (editing) ed().commit("Eliminar guía", (d) => { d.guides = d.guides.filter((q) => q.id !== editing.id); }); ed().setUI({ guideEdit: null }); close(); };
  const len = ab ? (axis === "x" ? ab.w : ab.h) : 0;
  return (
    <form className="grid gap-3 text-sm" onSubmit={(e) => { e.preventDefault(); apply(); }}>
      <div className="flex gap-1" role="radiogroup" aria-label={tt("Orientación")}>
        {(["x", "y"] as const).map((a) => (
          <button key={a} type="button" role="radio" aria-checked={axis === a} className={`vs-btn flex-1 ${axis === a ? "is-primary" : ""}`} onClick={() => setAxis(a)}>{a === "x" ? tt("Vertical") : tt("Horizontal")}</button>
        ))}
      </div>
      <label className="flex items-center gap-2">
        <span className="w-28">{axis === "x" ? tt("Desde la izquierda") : tt("Desde arriba")}</span>
        <Num value={pos} onChange={setPos} step={1} />
        <span className="text-muted-foreground">px</span>
      </label>
      {ab && (
        <div className="flex flex-wrap gap-1">
          {[[tt("Inicio"), 0], [tt("Centro"), len / 2], [tt("Final"), len]].map(([l, v]) => (
            <button key={String(l)} type="button" className="vs-btn" onClick={() => setPos(Math.round(Number(v) * 100) / 100)}>{l}</button>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{tt("La posición se mide desde la mesa de trabajo activa. Arrastra desde una regla para crear guías, y arrástralas de vuelta a la regla para borrarlas.")}</p>
      <div className="flex justify-end gap-2">
        {editing && <button type="button" className="vs-btn mr-auto" onClick={remove}>{tt("Eliminar")}</button>}
        <button type="button" className="vs-btn" onClick={close}>{tt("Cancelar")}</button>
        <button type="submit" className="vs-btn is-primary">{editing ? tt("Aplicar") : tt("Crear guía")}</button>
      </div>
    </form>
  );
}
