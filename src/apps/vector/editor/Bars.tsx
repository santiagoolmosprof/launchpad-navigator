import { Check, Cloud, CloudOff, Loader2, Tablet } from "lucide-react";
import {
  Menubar, MenubarContent, MenubarItem, MenubarMenu, MenubarSeparator, MenubarShortcut, MenubarSub, MenubarSubContent, MenubarSubTrigger, MenubarTrigger,
} from "@/components/ui/menubar";
import * as A from "./actions";
import { isSub, useMenus, type FileCmds, type MenuEntry, type MenuItem } from "./menus";
import { SuiteHomeLink } from "@/suite/SuiteHomeLink";
import { toggleSmooth } from "./Canvas";
import { splitSegment } from "./geom";
import { find } from "./ops";
import { BRUSH_TEXTURES } from "./brushTexture";
import { ed, useEd, type BrushTexture } from "./store";
import { TOOLS } from "./Toolbar";
import type { Doc, PathNode } from "./types";
import { Num } from "./ui";

export type { FileCmds } from "./menus";

function Entry({ it }: { it: MenuEntry }) {
  return (
    <MenubarItem disabled={it.disabled} onSelect={it.run} title={it.why}>
      <span className="w-3 shrink-0 text-center">{it.checked ? "✓" : ""}</span>
      <span className="flex-1">{it.label}{it.disabled && it.why ? <span className="vs-muted block text-[10px]">{it.why}</span> : null}</span>
      {it.sc && <MenubarShortcut>{it.sc}</MenubarShortcut>}
    </MenubarItem>
  );
}

function Items({ items }: { items: MenuItem[] }) {
  return (
    <>
      {items.map((it, i) =>
        it === "-" ? <MenubarSeparator key={i} />
        : isSub(it) ? (
          <MenubarSub key={it.sub}><MenubarSubTrigger><span className="w-3 shrink-0" />{it.sub}</MenubarSubTrigger><MenubarSubContent><Items items={it.items} /></MenubarSubContent></MenubarSub>
        ) : <Entry key={it.label} it={it} />,
      )}
    </>
  );
}

export function MenuBar({ f, onTablet }: { f: FileCmds; onTablet: () => void }) {
  const menus = useMenus(f);
  return (
    <Menubar className="vs-menubar">
      <SuiteHomeLink className="mr-1 size-6" />
      <span className="vs-brand">Vector</span>
      {menus.map((m) => (
        <MenubarMenu key={m.title}><MenubarTrigger>{m.title}</MenubarTrigger><MenubarContent><Items items={m.items} /></MenubarContent></MenubarMenu>
      ))}
      <button className="vs-mini ml-auto mr-1 inline-flex items-center gap-1 px-2" title="Cambiar a la interfaz de tableta" aria-label="Interfaz de tableta" onClick={onTablet}>
        <Tablet size={13} /> <span>Tableta</span>
      </button>
    </Menubar>
  );
}

export function ControlBar() {
  const tool = useEd((s) => s.tool);
  const tp = useEd((s) => s.toolParams);
  const doc = useEd((s) => s.doc);
  const sel = useEd((s) => s.selection);
  const anchorSel = useEd((s) => s.anchorSel);
  const setTP = (p: Partial<typeof tp>) => useEd.setState({ toolParams: { ...tp, ...p } });
  const label = TOOLS.find((t) => t.t === tool)?.label;
  const one = sel.length === 1 ? find(doc, sel[0])?.node : null;
  let body: React.ReactNode = null;
  if (tool === "polygon") body = <Num label="Lados" value={tp.sides} min={3} max={64} precision={0} width={90} onChange={(v) => setTP({ sides: Math.round(v) })} />;
  else if (tool === "star") body = <><Num label="Puntas" value={tp.points} min={3} max={64} precision={0} width={90} onChange={(v) => setTP({ points: Math.round(v) })} /><Num label="Interior" value={Math.round(tp.inner * 100)} min={1} max={100} suffix="%" width={100} onChange={(v) => setTP({ inner: v / 100 })} /></>;
  else if (tool === "rrect") body = <Num label="Radio" value={tp.radius} min={0} width={90} onChange={(v) => setTP({ radius: v })} />;
  else if (tool === "brush" || tool === "pencil") body = <>{tool === "brush" && <>
    <Num label="Grosor" value={tp.brushSize} min={0.5} width={90} onChange={(v) => setTP({ brushSize: v })} />
    <span className="flex items-center gap-1 text-[11px]">
      {(["variable", "uniform"] as const).map((m) => <button key={m} className={`vs-seg ${tp.brushMode === m ? "is-active" : ""}`} title={m === "variable" ? "Forma rellena: el grosor sigue la presión del lápiz y se afina en los extremos" : "Trazo de grosor fijo, editable como trazo"} onClick={() => setTP({ brushMode: m })}>{m === "variable" ? "Variable" : "Uniforme"}</button>)}
    </span>
    <select className="vs-select" aria-label="Textura del pincel" title="Textura del pincel" value={tp.brushTexture} onChange={(e) => setTP({ brushTexture: e.target.value as BrushTexture })}>
      {BRUSH_TEXTURES.map((b) => <option key={b.id} value={b.id} title={b.tip}>{b.id === "none" ? "Sin textura" : b.label}</option>)}
    </select>
    {tp.brushMode === "variable" && <Num label="Afinar" value={Math.round(tp.brushTaper * 100)} min={0} max={100} suffix="%" width={100} onChange={(v) => setTP({ brushTaper: v / 100 })} />}
  </>}<Num label="Estabilizador" title="Estabilizador: el trazo sigue al puntero con retraso para salir más limpio (0 = desactivado)" value={tp.stabilizer} min={0} max={10} precision={0} width={120} onChange={(v) => setTP({ stabilizer: Math.round(v) })} /><Num label="Suavizado" value={tp.smooth} min={0.2} max={20} step={0.5} width={110} onChange={(v) => setTP({ smooth: v })} /></>;
  else if (tool === "eraser") body = <><Num label="Tamaño" value={tp.eraserSize} min={1} max={500} width={100} onChange={(v) => setTP({ eraserSize: v })} /><span className="vs-muted">Borra de la selección o, sin selección, de todo lo que toques · [ ] cambia el tamaño</span></>;
  else if (tool === "shapebuilder") body = <span className="vs-muted">{sel.length < 2 ? "Selecciona dos o más formas cerradas superpuestas" : "Arrastra por varias zonas para unirlas · Alt+clic o Alt+arrastrar para eliminarlas"}</span>;
  else if (tool === "width") body = <span className="vs-muted">Arrastra desde un trazado hacia fuera para ensancharlo en ese punto, o hacia dentro para afinarlo · Alt+clic en un punto para quitarlo</span>;
  else if (tool === "scissors") body = <span className="vs-muted">Clic en el contorno de una forma o trazado para abrirlo o partirlo en dos</span>;
  else if (tool === "knife") body = <span className="vs-muted">Arrastra a través de formas cerradas para cortarlas en piezas (la selección o, sin selección, todo lo que cruces)</span>;
  else if (tool === "pen") body = <span className="vs-muted">Clic: esquina · Arrastrar: curva · Alt+arrastrar: romper manejador · Clic en el primer nodo: cerrar · Enter/Esc: terminar</span>;
  else if (tool === "direct") {
    if (one?.type === "path") {
      const editNodes = (label: string, fn: (p: PathNode) => void) => ed().commit(label, (d) => { const n = find(d as Doc, one.id)?.node; if (n?.type === "path") fn(n); });
      body = (<>
        <span className="vs-muted">{anchorSel.length} nodo(s)</span>
        <button className="vs-seg" disabled={!anchorSel.length} onClick={() => toggleSmooth(one.id, anchorSel)}>Suave / esquina</button>
        <button className="vs-seg" disabled={!anchorSel.length} onClick={() => {
          editNodes("Añadir nodo", (p) => { const r = anchorSel[0]; const s = p.subs[r.sub]; const b = (r.idx + 1) % s.pts.length; if (!s.closed && r.idx === s.pts.length - 1) return; const { na, mid, nb } = splitSegment(s.pts[r.idx], s.pts[b], 0.5); s.pts[r.idx] = na; s.pts[b] = nb; s.pts.splice(r.idx + 1, 0, mid); });
        }}>Añadir nodo tras el seleccionado</button>
        <button className="vs-seg" disabled={!anchorSel.length} onClick={() => { A.deleteAnchors(); }}>Eliminar nodo(s)</button>
        <span className="vs-muted">Doble clic en el trazado añade nodo · Alt+clic convierte</span>
      </>);
    } else if (one && ["rect", "ellipse", "polygon", "star"].includes(one.type)) body = <><span className="vs-muted">Las formas paramétricas no tienen nodos editables.</span><button className="vs-seg" onClick={A.convertToPath}>Convertir en trazado</button></>;
    else body = <span className="vs-muted">Selecciona un trazado para editar sus nodos. Arrastra un marco para seleccionar nodos.</span>;
  } else if (tool === "select" && sel.length) body = (<>
    <span className="vs-muted">{sel.length} seleccionado(s)</span>
    <button className="vs-seg" onClick={A.groupSel}>Agrupar</button>
    <button className="vs-seg" onClick={A.ungroupSel}>Desagrupar</button>
    <button className="vs-seg" onClick={A.duplicateSel}>Duplicar</button>
    <span className="vs-muted">Shift: proporción · Alt: desde el centro / duplicar al mover</span>
  </>);
  else if (tool === "gradient") body = <span className="vs-muted">Clic en un objeto para aplicar degradado; arrastra los puntos para dirigirlo.</span>;
  else if (tool === "eyedropper") body = <span className="vs-muted">Clic en un objeto para copiar su apariencia a la selección.</span>;
  else if (tool === "artboard") body = <span className="vs-muted">Arrastra en vacío para crear una mesa; arrastra una mesa para moverla.</span>;
  return <div className="vs-controlbar"><strong className="mr-2">{label}</strong>{body}</div>;
}

export function StatusBar() {
  const fileName = useEd((s) => s.fileName);
  const view = useEd((s) => s.view);
  const cursor = useEd((s) => s.cursor);
  const save = useEd((s) => s.saveState);
  const doc = useEd((s) => s.doc);
  const ab = doc.artboards.find((a) => a.id === doc.activeArtboard)!;
  return (
    <footer className="vs-status">
      <Num value={Math.round(view.zoom * 100)} min={2} max={6400} suffix="%" width={78} precision={0} title="Zoom" onChange={(v) => A.zoomTo(v / 100)} />
      <select className="vs-select" aria-label="Mesa de trabajo activa" value={doc.activeArtboard} onChange={(e) => { const id = e.target.value; ed().commit("Activar mesa", (d) => { d.activeArtboard = id; }); setTimeout(A.fitArtboard); }}>
        {doc.artboards.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <span className="vs-muted font-mono">X {(cursor.x - ab.x).toFixed(1)}  Y {(cursor.y - ab.y).toFixed(1)}</span>
      <span className="flex-1" />
      <span className="vs-muted truncate" title={fileName ? `Ctrl/⌘ S guarda sobre «${fileName}»` : "Sin archivo enlazado: Ctrl/⌘ S pedirá dónde guardar"}>{doc.name}{fileName ? ` · ${fileName}` : ""}</span>
      <span className={`vs-save is-${save}`}>
        {save === "saving" ? <><Loader2 size={11} className="animate-spin" /> Guardando…</> : save === "saved" ? <><Check size={11} /> Guardado en este navegador</> : save === "error" ? <><CloudOff size={11} /> Error al autoguardar</> : <><Cloud size={11} /> Cambios sin guardar</>}
      </span>
    </footer>
  );
}
