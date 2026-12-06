import * as A from "./actions";
import { menuCopy, menuCut, menuPaste } from "./clipboard";
import { applyKeyMap, useKeyMap } from "./keys";
import { ed, useEd, type UIState } from "./store";

/** Órdenes de archivo que dependen de la interfaz (selectores de archivo, diálogos). */
export type FileCmds = {
  newDoc: () => void;
  open: () => void;
  importSvg: () => void;
  place: () => void;
  save: () => void;
  saveAs: () => void;
  recent: () => void;
  exportDlg: () => void;
  exportSvgQuick: () => void;
  exportPdf: () => void;
  loadSample: () => void;
};

export type MenuEntry = { label: string; sc?: string; run?: () => void; disabled?: boolean; why?: string; checked?: boolean };
export type MenuSub = { sub: string; items: MenuItem[] };
export type MenuItem = MenuEntry | MenuSub | "-";
export type MenuDef = { title: string; items: MenuItem[] };

export const isSub = (i: MenuItem): i is MenuSub => typeof i === "object" && "sub" in i;

export const mod = typeof navigator !== "undefined" && /Mac|iPad|iPhone/.test(navigator.platform) ? "⌘" : "Ctrl+";

type MenuState = { ui: UIState; sel: number; past: number; fut: number; clip: number; iso: boolean };

/**
 * Modelo único de menús: lo dibujan la barra de menús de escritorio y las hojas de menú de la
 * interfaz de tableta, para que las dos tengan siempre las mismas órdenes.
 */
export function buildMenus(f: FileCmds, { ui, sel, past, fut, clip, iso }: MenuState): MenuDef[] {
  const setUI = ed().setUI;
  const tg = (k: keyof UIState) => () => setUI({ [k]: !ui[k] } as Partial<UIState>);
  const none = !sel;
  return [
    {
      title: "Archivo",
      items: [
        { label: "Nuevo…", sc: `Alt+${mod}N`, run: f.newDoc },
        { label: "Abrir (.json, .svg, .pdf, .ai)…", sc: `${mod}O`, run: f.open },
        { label: "Documentos recientes…", run: f.recent },
        { label: "Cargar póster de ejemplo", run: f.loadSample },
        "-",
        { label: "Importar SVG…", sc: `Shift+${mod}I`, run: f.importSvg },
        { label: "Colocar imagen PNG/JPEG…", sc: `Shift+${mod}P`, run: f.place },
        "-",
        { label: "Guardar", sc: `${mod}S`, run: f.save },
        { label: "Guardar como…", sc: `Shift+${mod}S`, run: f.saveAs },
        { label: "Exportar…", sc: `Alt+${mod}E`, run: f.exportDlg },
        { label: "Exportar SVG rápido", run: f.exportSvgQuick },
        { label: "Exportar PDF (todas las mesas)", run: f.exportPdf },
      ],
    },
    {
      title: "Edición",
      items: [
        { label: "Deshacer", sc: `${mod}Z`, run: ed().undo, disabled: !past },
        { label: "Rehacer", sc: `Shift+${mod}Z`, run: ed().redo, disabled: !fut },
        "-",
        { label: "Cortar", sc: `${mod}X`, run: menuCut, disabled: none },
        { label: "Copiar", sc: `${mod}C`, run: menuCopy, disabled: none },
        { label: "Pegar", sc: `${mod}V`, run: () => void menuPaste() },
        { label: "Pegar en el mismo sitio", sc: `Shift+${mod}V`, run: () => void menuPaste(true) },
        { label: "Pegar para reemplazar", sc: `Alt+Shift+${mod}V`, run: A.pasteReplace, disabled: none || !clip },
        { label: "Duplicar", sc: `${mod}D`, run: A.duplicateSel, disabled: none },
        { label: "Borrar", sc: "Supr", run: A.deleteSel, disabled: none },
        "-",
        { label: "Seleccionar todo", sc: `${mod}A`, run: A.selectAll },
        { label: "Deseleccionar", sc: `Shift+${mod}A`, run: A.deselect },
      ],
    },
    {
      title: "Objeto",
      items: [
        { label: "Agrupar", sc: `${mod}G`, run: A.groupSel, disabled: none },
        iso ? { label: "Salir del aislamiento", sc: "Esc", run: A.exitIsolation } : { label: "Aislar grupo", run: A.isolateSel, disabled: none },
        { label: "Desagrupar", sc: `Shift+${mod}G`, run: A.ungroupSel, disabled: none },
        {
          sub: "Organizar",
          items: [
            { label: "Traer al frente", sc: `Shift+${mod}]`, run: () => A.arrangeSel("front"), disabled: none },
            { label: "Hacia delante", sc: `${mod}]`, run: () => A.arrangeSel("forward"), disabled: none },
            { label: "Hacia atrás", sc: `${mod}[`, run: () => A.arrangeSel("backward"), disabled: none },
            { label: "Enviar al fondo", sc: `Shift+${mod}[`, run: () => A.arrangeSel("back"), disabled: none },
          ],
        },
        {
          sub: "Transformar",
          items: [
            { label: "Reflejar horizontal", run: () => A.flip("h"), disabled: none },
            { label: "Reflejar vertical", run: () => A.flip("v"), disabled: none },
            { label: "Rotar 90°", run: () => A.rotateSel(90), disabled: none },
          ],
        },
        "-",
        { label: "Ocultar selección", sc: `${mod}3`, run: A.hideSel, disabled: none },
        { label: "Mostrar todo", sc: `Alt+${mod}3`, run: A.showAll },
        { label: "Bloquear selección", sc: `${mod}2`, run: A.lockSel, disabled: none },
        { label: "Desbloquear todo", sc: `Alt+${mod}2`, run: A.unlockAll },
        "-",
        { label: "Crear máscara de recorte", sc: `${mod}7`, run: A.makeClip, disabled: sel < 2 },
        { label: "Liberar máscara de recorte", sc: `Alt+${mod}7`, run: A.releaseClip, disabled: none },
        { label: "Crear máscara de opacidad", run: A.makeOpacityMask, disabled: sel < 2 },
        { label: "Liberar máscara de opacidad", run: A.releaseOpacityMask, disabled: none },
        { label: "Editar máscara", run: () => A.editMask(), disabled: none },
        { label: "Recortar imagen", run: A.cropImage, disabled: none },
        { label: "Aplicar recorte (recortar píxeles)", run: () => void A.applyCrop(), disabled: none && !iso },
        { label: "Crear trazado compuesto", sc: `${mod}8`, run: A.makeCompound, disabled: sel < 2 },
        { label: "Soltar trazado compuesto", sc: `Alt+Shift+${mod}8`, run: A.releaseCompound, disabled: none },
        "-",
        { label: "Convertir forma en trazado", run: A.convertToPath, disabled: none },
        { label: "Contornear trazo", run: () => void A.outlineStroke(), disabled: none },
        { label: "Crear contornos de texto", sc: `Shift+${mod}O`, run: () => void A.outlineText(), disabled: none },
        { label: "Texto en trazado", run: A.textOnPath, disabled: none },
        { label: "Soltar texto del trazado", run: A.releaseTextPath, disabled: none },
        "-",
        "-",
        { label: "Repetir (radial, cuadrícula, espejo)…", run: () => setUI({ dialog: "repeat" }), disabled: none },
        { label: "Fusión…", run: () => setUI({ dialog: "blend" }), disabled: sel !== 2 },
        { label: "Recolorear…", run: () => setUI({ dialog: "recolor" }) },
        { label: "Vectorizar imagen…", run: () => setUI({ dialog: "trace" }), disabled: sel !== 1 },
        {
          sub: "Símbolo",
          items: [
            { label: "Crear símbolo con la selección", sc: "F8", run: A.createSymbol, disabled: none },
            { label: "Romper enlace con símbolo", run: A.detachSymbol, disabled: none },
          ],
        },
        {
          sub: "Buscatrazos",
          items: [
            { label: "Unir", run: () => void A.booleanSel("unite"), disabled: sel < 2 },
            { label: "Menos frente", run: () => void A.booleanSel("subtract"), disabled: sel < 2 },
            { label: "Intersecar", run: () => void A.booleanSel("intersect"), disabled: sel < 2 },
            { label: "Excluir", run: () => void A.booleanSel("exclude"), disabled: sel < 2 },
          ],
        },
      ],
    },
    {
      title: "Ver",
      items: [
        { label: "Acercar", sc: `${mod}+`, run: () => A.zoomTo(ed().view.zoom * 1.25) },
        { label: "Alejar", sc: `${mod}-`, run: () => A.zoomTo(ed().view.zoom / 1.25) },
        { label: "Encajar mesa de trabajo", sc: `${mod}0`, run: A.fitArtboard },
        { label: "Encajar todas las mesas", sc: `Alt+${mod}0`, run: A.fitAll },
        { label: "Zoom a la selección", sc: `Alt+${mod}Z`, run: A.zoomSelection, disabled: none },
        { label: "Tamaño real (100 %)", sc: `${mod}1`, run: () => A.zoomTo(1) },
        "-",
        { label: "Contornos", sc: `${mod}Y`, run: tg("outline"), checked: ui.outline },
        { label: "Prueba de impresión CMYK", sc: `Shift+${mod}Y`, run: tg("proof"), checked: ui.proof },
        { label: "Cuadrícula de transparencia", sc: `Shift+${mod}D`, run: tg("checker"), checked: ui.checker },
        { label: "Reglas", sc: `${mod}R`, run: tg("rulers"), checked: ui.rulers },
        { label: "Cuadrícula", sc: `${mod}'`, run: tg("grid"), checked: ui.grid },
        { label: "Guías", sc: `${mod};`, run: tg("guides"), checked: ui.guides },
        { label: "Borrar guías", run: () => ed().commit("Borrar guías", (d) => { d.guides = []; }) },
        "-",
        { label: "Ajustar a cuadrícula", sc: `Shift+${mod}'`, run: tg("snapGrid"), checked: ui.snapGrid },
        { label: "Guías inteligentes", sc: `${mod}U`, run: tg("snapObjects"), checked: ui.snapObjects },
      ],
    },
    {
      title: "Ventana",
      items: [
        { label: "Herramientas", run: tg("leftPanel"), checked: ui.leftPanel },
        { label: "Paneles", sc: "Tab", run: tg("rightPanel"), checked: ui.rightPanel },
      ],
    },
    {
      title: "Ayuda",
      items: [
        { label: "Atajos de teclado", sc: "?", run: () => setUI({ dialog: "shortcuts" }) },
        { label: "Formatos admitidos y límites", run: () => setUI({ dialog: "about" }) },
      ],
    },
  ];
}

/** Menús según el estado actual del editor, fuera de React (atajos personalizados). */
export function currentMenus(f: FileCmds) {
  const s = ed();
  return buildMenus(f, { ui: s.ui, sel: s.selection.length, past: s.past.length, fut: s.future.length, clip: s.clipboard.length, iso: !!s.isolate });
}

/** Menús con el estado actual (selección, historial, opciones de vista). */
export function useMenus(f: FileCmds) {
  const ui = useEd((s) => s.ui);
  const sel = useEd((s) => s.selection.length);
  const past = useEd((s) => s.past.length);
  const fut = useEd((s) => s.future.length);
  const clip = useEd((s) => s.clipboard.length);
  const iso = useEd((s) => !!s.isolate);
  const km = useKeyMap();
  return applyKeyMap(buildMenus(f, { ui, sel, past, fut, clip, iso }), km);
}
