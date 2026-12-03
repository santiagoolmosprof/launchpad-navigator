import { Check, Cloud, CloudOff, Loader2 } from "lucide-react";
import {
  Menubar, MenubarContent, MenubarItem, MenubarMenu, MenubarSeparator, MenubarShortcut, MenubarSub, MenubarSubContent, MenubarSubTrigger, MenubarTrigger,
} from "@/components/ui/menubar";
import * as A from "./actions";
import { SuiteHomeLink } from "@/suite/SuiteHomeLink";
import { toggleSmooth } from "./Canvas";
import { splitSegment } from "./geom";
import { find } from "./ops";
import { ed, useEd } from "./store";
import { TOOLS } from "./Toolbar";
import type { Doc, PathNode } from "./types";
import { Num } from "./ui";

export type FileCmds = { newDoc: () => void; open: () => void; importSvg: () => void; place: () => void; save: () => void; exportDlg: () => void; exportSvgQuick: () => void; loadSample: () => void };

const mod = typeof navigator !== "undefined" && /Mac|iPad|iPhone/.test(navigator.platform) ? "⌘" : "Ctrl+";

function Item({ label, sc, on, disabled, why }: { label: string; sc?: string; on?: () => void; disabled?: boolean; why?: string }) {
  return (
    <MenubarItem disabled={disabled} onSelect={on} title={why}>
      <span className="flex-1">{label}{disabled && why ? <span className="vs-muted block text-[10px]">{why}</span> : null}</span>
      {sc && <MenubarShortcut>{sc}</MenubarShortcut>}
    </MenubarItem>
  );
}

export function MenuBar({ f }: { f: FileCmds }) {
  const ui = useEd((s) => s.ui);
  const sel = useEd((s) => s.selection);
  const past = useEd((s) => s.past.length);
  const fut = useEd((s) => s.future.length);
  const clip = useEd((s) => s.clipboard.length);
  const setUI = ed().setUI;
  const tg = (k: keyof typeof ui) => () => setUI({ [k]: !ui[k] } as never);
  const ck = (on: boolean) => (on ? "✓ " : "   ");
  const none = !sel.length;
  return (
    <Menubar className="vs-menubar">
      <SuiteHomeLink className="mr-1 size-6" />
      <span className="vs-brand">Vector&nbsp;Studio</span>
      <MenubarMenu><MenubarTrigger>Archivo</MenubarTrigger><MenubarContent>
        <Item label="Nuevo…" sc={`Alt+${mod}N`} on={f.newDoc} />
        <Item label="Abrir documento (.json)…" sc={`${mod}O`} on={f.open} />
        <Item label="Cargar póster de ejemplo" on={f.loadSample} />
        <MenubarSeparator />
        <Item label="Importar SVG…" sc={`Shift+${mod}I`} on={f.importSvg} />
        <Item label="Colocar imagen PNG/JPEG…" sc={`Shift+${mod}P`} on={f.place} />
        <MenubarSeparator />
        <Item label="Guardar como .json" sc={`${mod}S`} on={f.save} />
        <Item label="Exportar…" sc={`Alt+${mod}E`} on={f.exportDlg} />
        <Item label="Exportar SVG rápido" on={f.exportSvgQuick} />
        <Item label="Exportar PDF" disabled why="No disponible: aún no hay exportación PDF vectorial fiable." />
      </MenubarContent></MenubarMenu>
      <MenubarMenu><MenubarTrigger>Edición</MenubarTrigger><MenubarContent>
        <Item label="Deshacer" sc={`${mod}Z`} on={ed().undo} disabled={!past} />
        <Item label="Rehacer" sc={`Shift+${mod}Z`} on={ed().redo} disabled={!fut} />
        <MenubarSeparator />
        <Item label="Cortar" sc={`${mod}X`} on={A.cutSel} disabled={none} />
        <Item label="Copiar" sc={`${mod}C`} on={A.copySel} disabled={none} />
        <Item label="Pegar" sc={`${mod}V`} on={() => A.paste()} disabled={!clip} />
        <Item label="Pegar en el mismo sitio" sc={`Shift+${mod}V`} on={() => A.paste(true)} disabled={!clip} />
        <Item label="Duplicar" sc={`${mod}D`} on={A.duplicateSel} disabled={none} />
        <Item label="Borrar" sc="Supr" on={A.deleteSel} disabled={none} />
        <MenubarSeparator />
        <Item label="Seleccionar todo" sc={`${mod}A`} on={A.selectAll} />
        <Item label="Deseleccionar" sc={`Shift+${mod}A`} on={A.deselect} />
      </MenubarContent></MenubarMenu>
      <MenubarMenu><MenubarTrigger>Objeto</MenubarTrigger><MenubarContent>
        <Item label="Agrupar" sc={`${mod}G`} on={A.groupSel} disabled={none} />
        <Item label="Desagrupar" sc={`Shift+${mod}G`} on={A.ungroupSel} disabled={none} />
        <MenubarSub><MenubarSubTrigger>Organizar</MenubarSubTrigger><MenubarSubContent>
          <Item label="Traer al frente" sc={`Shift+${mod}]`} on={() => A.arrangeSel("front")} disabled={none} />
          <Item label="Hacia delante" sc={`${mod}]`} on={() => A.arrangeSel("forward")} disabled={none} />
          <Item label="Hacia atrás" sc={`${mod}[`} on={() => A.arrangeSel("backward")} disabled={none} />
          <Item label="Enviar al fondo" sc={`Shift+${mod}[`} on={() => A.arrangeSel("back")} disabled={none} />
        </MenubarSubContent></MenubarSub>
        <MenubarSub><MenubarSubTrigger>Transformar</MenubarSubTrigger><MenubarSubContent>
          <Item label="Reflejar horizontal" on={() => A.flip("h")} disabled={none} />
          <Item label="Reflejar vertical" on={() => A.flip("v")} disabled={none} />
          <Item label="Rotar 90°" on={() => A.rotateSel(90)} disabled={none} />
        </MenubarSubContent></MenubarSub>
        <MenubarSeparator />
        <Item label="Crear máscara de recorte" sc={`${mod}7`} on={A.makeClip} disabled={sel.length < 2} />
        <Item label="Liberar máscara de recorte" sc={`Alt+${mod}7`} on={A.releaseClip} disabled={none} />
        <MenubarSeparator />
        <Item label="Convertir forma en trazado" on={A.convertToPath} disabled={none} />
        <Item label="Contornear trazo" disabled why="No implementado: requiere desplazamiento de curvas fiable." />
        <Item label="Crear contornos de texto" disabled why="No implementado: necesitaría los datos de glifos de cada fuente." />
        <MenubarSeparator />
        <MenubarSub><MenubarSubTrigger>Buscatrazos</MenubarSubTrigger><MenubarSubContent>
          <Item label="Unir" on={() => A.booleanSel("unite")} disabled={sel.length < 2} />
          <Item label="Menos frente" on={() => A.booleanSel("subtract")} disabled={sel.length < 2} />
          <Item label="Intersecar" on={() => A.booleanSel("intersect")} disabled={sel.length < 2} />
          <Item label="Excluir" on={() => A.booleanSel("exclude")} disabled={sel.length < 2} />
        </MenubarSubContent></MenubarSub>
      </MenubarContent></MenubarMenu>
      <MenubarMenu><MenubarTrigger>Ver</MenubarTrigger><MenubarContent>
        <Item label="Acercar" sc={`${mod}+`} on={() => A.zoomTo(ed().view.zoom * 1.25)} />
        <Item label="Alejar" sc={`${mod}-`} on={() => A.zoomTo(ed().view.zoom / 1.25)} />
        <Item label="Encajar mesa de trabajo" sc={`${mod}0`} on={A.fitArtboard} />
        <Item label="Encajar todas las mesas" sc={`Alt+${mod}0`} on={A.fitAll} />
        <Item label="Zoom a la selección" sc={`Alt+${mod}Z`} on={A.zoomSelection} disabled={none} />
        <Item label="Tamaño real (100 %)" sc={`${mod}1`} on={() => A.zoomTo(1)} />
        <MenubarSeparator />
        <Item label={`${ck(ui.outline)}Contornos`} sc={`${mod}Y`} on={tg("outline")} />
        <Item label={`${ck(ui.checker)}Cuadrícula de transparencia`} sc={`Shift+${mod}D`} on={tg("checker")} />
        <Item label={`${ck(ui.rulers)}Reglas`} sc={`${mod}R`} on={tg("rulers")} />
        <Item label={`${ck(ui.grid)}Cuadrícula`} sc={`${mod}'`} on={tg("grid")} />
        <Item label={`${ck(ui.guides)}Guías`} sc={`${mod};`} on={tg("guides")} />
        <Item label="Borrar guías" on={() => ed().commit("Borrar guías", (d) => { d.guides = []; })} />
        <MenubarSeparator />
        <Item label={`${ck(ui.snapGrid)}Ajustar a cuadrícula`} sc={`Shift+${mod}'`} on={tg("snapGrid")} />
        <Item label={`${ck(ui.snapObjects)}Guías inteligentes / ajustar a objetos`} sc={`${mod}U`} on={tg("snapObjects")} />
      </MenubarContent></MenubarMenu>
      <MenubarMenu><MenubarTrigger>Ventana</MenubarTrigger><MenubarContent>
        <Item label={`${ck(ui.leftPanel)}Herramientas`} on={tg("leftPanel")} />
        <Item label={`${ck(ui.rightPanel)}Paneles`} sc="Tab" on={tg("rightPanel")} />
      </MenubarContent></MenubarMenu>
      <MenubarMenu><MenubarTrigger>Ayuda</MenubarTrigger><MenubarContent>
        <Item label="Atajos de teclado" sc="?" on={() => setUI({ dialog: "shortcuts" })} />
        <Item label="Formatos admitidos y límites" on={() => setUI({ dialog: "about" })} />
      </MenubarContent></MenubarMenu>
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
  else if (tool === "brush" || tool === "pencil") body = <>{tool === "brush" && <Num label="Grosor" value={tp.brushSize} min={0.5} width={90} onChange={(v) => setTP({ brushSize: v })} />}<Num label="Suavizado" value={tp.smooth} min={0.2} max={20} step={0.5} width={110} onChange={(v) => setTP({ smooth: v })} /></>;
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
      <span className="vs-muted truncate">{doc.name}</span>
      <span className={`vs-save is-${save}`}>
        {save === "saving" ? <><Loader2 size={11} className="animate-spin" /> Guardando…</> : save === "saved" ? <><Check size={11} /> Guardado en este navegador</> : save === "error" ? <><CloudOff size={11} /> Error al autoguardar</> : <><Cloud size={11} /> Cambios sin guardar</>}
      </span>
    </footer>
  );
}
