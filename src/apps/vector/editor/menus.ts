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
  exportAtelier: () => void;
  recent: () => void;
  exportDlg: () => void;
  exportSvgQuick: () => void;
  exportPdf: () => void;
  loadSample: () => void;
};

import { isSub, mod, type MenuDef } from "@/suite/shell/menu";
import { tt } from "@/suite/i18n";
import { languageMenu } from "@/suite/theme";
export { isSub, mod };
export type { MenuDef, MenuEntry, MenuItem, MenuSub } from "@/suite/shell/menu";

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
      title: tt("Archivo"),
      items: [
        { label: tt("Nuevo…"), sc: `Alt+${mod}N`, run: f.newDoc },
        { label: tt("Abrir (.json, .svg, .pdf, .ai)…"), sc: `${mod}O`, run: f.open },
        { label: tt("Mis proyectos…"), run: f.recent },
        { label: tt("Cargar póster de ejemplo"), run: f.loadSample },
        "-",
        { label: tt("Importar SVG…"), sc: `Shift+${mod}I`, run: f.importSvg },
        { label: tt("Colocar imagen PNG/JPEG…"), sc: `Shift+${mod}P`, run: f.place },
        "-",
        { label: tt("Guardar"), sc: `${mod}S`, run: f.save },
        { label: tt("Guardar como…"), sc: `Shift+${mod}S`, run: f.saveAs },
        { label: tt("Exportar…"), sc: `Alt+${mod}E`, run: f.exportDlg },
        { label: tt("Exportar SVG rápido"), run: f.exportSvgQuick },
        { label: tt("Exportar documento de Gremio (.gremio)"), run: f.exportAtelier },
        { label: tt("Exportar PDF (todas las mesas)"), run: f.exportPdf },
      ],
    },
    {
      title: tt("Edición"),
      items: [
        { label: tt("Deshacer"), sc: `${mod}Z`, run: ed().undo, disabled: !past },
        { label: tt("Rehacer"), sc: `Shift+${mod}Z`, run: ed().redo, disabled: !fut },
        "-",
        { label: tt("Cortar"), sc: `${mod}X`, run: menuCut, disabled: none },
        { label: tt("Copiar"), sc: `${mod}C`, run: menuCopy, disabled: none },
        { label: tt("Pegar"), sc: `${mod}V`, run: () => void menuPaste() },
        { label: tt("Pegar en el mismo sitio"), sc: `Shift+${mod}V`, run: () => void menuPaste(true) },
        { label: tt("Pegar para reemplazar"), sc: `Alt+Shift+${mod}V`, run: A.pasteReplace, disabled: none || !clip },
        { label: tt("Duplicar"), sc: `${mod}D`, run: A.duplicateSel, disabled: none },
        { label: tt("Borrar"), sc: "Supr", run: A.deleteSel, disabled: none },
        "-",
        { label: tt("Seleccionar todo"), sc: `${mod}A`, run: A.selectAll },
        { label: tt("Deseleccionar"), sc: `Shift+${mod}A`, run: A.deselect },
      ],
    },
    {
      title: tt("Objeto"),
      items: [
        { label: tt("Agrupar"), sc: `${mod}G`, run: A.groupSel, disabled: none },
        iso ? { label: tt("Salir del aislamiento"), sc: "Esc", run: A.exitIsolation } : { label: tt("Aislar grupo"), run: A.isolateSel, disabled: none },
        { label: tt("Desagrupar"), sc: `Shift+${mod}G`, run: A.ungroupSel, disabled: none },
        {
          sub: tt("Organizar"),
          items: [
            { label: tt("Traer al frente"), sc: `Shift+${mod}]`, run: () => A.arrangeSel("front"), disabled: none },
            { label: tt("Hacia delante"), sc: `${mod}]`, run: () => A.arrangeSel("forward"), disabled: none },
            { label: tt("Hacia atrás"), sc: `${mod}[`, run: () => A.arrangeSel("backward"), disabled: none },
            { label: tt("Enviar al fondo"), sc: `Shift+${mod}[`, run: () => A.arrangeSel("back"), disabled: none },
          ],
        },
        {
          sub: tt("Transformar"),
          items: [
            { label: tt("Reflejar horizontal"), run: () => A.flip("h"), disabled: none },
            { label: tt("Reflejar vertical"), run: () => A.flip("v"), disabled: none },
            { label: tt("Rotar 90°"), run: () => A.rotateSel(90), disabled: none },
          ],
        },
        "-",
        { label: tt("Ocultar selección"), sc: `${mod}3`, run: A.hideSel, disabled: none },
        { label: tt("Mostrar todo"), sc: `Alt+${mod}3`, run: A.showAll },
        { label: tt("Bloquear selección"), sc: `${mod}2`, run: A.lockSel, disabled: none },
        { label: tt("Desbloquear todo"), sc: `Alt+${mod}2`, run: A.unlockAll },
        "-",
        { label: tt("Crear máscara de recorte"), sc: `${mod}7`, run: A.makeClip, disabled: sel < 2 },
        { label: tt("Liberar máscara de recorte"), sc: `Alt+${mod}7`, run: A.releaseClip, disabled: none },
        { label: tt("Crear máscara de opacidad"), run: A.makeOpacityMask, disabled: sel < 2 },
        { label: tt("Liberar máscara de opacidad"), run: A.releaseOpacityMask, disabled: none },
        { label: tt("Editar máscara"), run: () => A.editMask(), disabled: none },
        { label: tt("Recortar imagen"), run: A.cropImage, disabled: none },
        { label: tt("Aplicar recorte (recortar píxeles)"), run: () => void A.applyCrop(), disabled: none && !iso },
        { label: tt("Crear trazado compuesto"), sc: `${mod}8`, run: A.makeCompound, disabled: sel < 2 },
        { label: tt("Soltar trazado compuesto"), sc: `Alt+Shift+${mod}8`, run: A.releaseCompound, disabled: none },
        "-",
        { label: tt("Convertir forma en trazado"), run: A.convertToPath, disabled: none },
        { label: tt("Contornear trazo"), run: () => void A.outlineStroke(), disabled: none },
        { label: tt("Crear contornos de texto"), sc: `Shift+${mod}O`, run: () => void A.outlineText(), disabled: none },
        { label: tt("Texto en trazado"), run: A.textOnPath, disabled: none },
        { label: tt("Soltar texto del trazado"), run: A.releaseTextPath, disabled: none },
        "-",
        "-",
        { label: tt("Repetir (radial, cuadrícula, espejo)…"), run: () => setUI({ dialog: "repeat" }), disabled: none },
        { label: tt("Fusión…"), run: () => setUI({ dialog: "blend" }), disabled: sel !== 2 },
        { label: tt("Recolorear…"), run: () => setUI({ dialog: "recolor" }) },
        { label: tt("Vectorizar imagen…"), run: () => setUI({ dialog: "trace" }), disabled: sel !== 1 },
        {
          sub: tt("Símbolo"),
          items: [
            { label: tt("Crear símbolo con la selección"), sc: "F8", run: A.createSymbol, disabled: none },
            { label: tt("Romper enlace con símbolo"), run: A.detachSymbol, disabled: none },
          ],
        },
        {
          sub: tt("Buscatrazos"),
          items: [
            { label: tt("Unir"), run: () => void A.booleanSel("unite"), disabled: sel < 2 },
            { label: tt("Menos frente"), run: () => void A.booleanSel("subtract"), disabled: sel < 2 },
            { label: tt("Intersecar"), run: () => void A.booleanSel("intersect"), disabled: sel < 2 },
            { label: tt("Excluir"), run: () => void A.booleanSel("exclude"), disabled: sel < 2 },
          ],
        },
      ],
    },
    {
      title: tt("Ver"),
      items: [
        { label: tt("Acercar"), sc: `${mod}+`, run: () => A.zoomTo(ed().view.zoom * 1.25) },
        { label: tt("Alejar"), sc: `${mod}-`, run: () => A.zoomTo(ed().view.zoom / 1.25) },
        { label: tt("Encajar mesa de trabajo"), sc: `${mod}0`, run: A.fitArtboard },
        { label: tt("Encajar todas las mesas"), sc: `Alt+${mod}0`, run: A.fitAll },
        { label: tt("Zoom a la selección"), sc: `Alt+${mod}Z`, run: A.zoomSelection, disabled: none },
        { label: tt("Tamaño real (100 %)"), sc: `${mod}1`, run: () => A.zoomTo(1) },
        "-",
        { label: tt("Contornos"), sc: `${mod}Y`, run: tg("outline"), checked: ui.outline },
        { label: tt("Prueba de impresión CMYK"), sc: `Shift+${mod}Y`, run: tg("proof"), checked: ui.proof },
        { label: tt("Cuadrícula de transparencia"), sc: `Shift+${mod}D`, run: tg("checker"), checked: ui.checker },
        { label: tt("Reglas"), sc: `${mod}R`, run: tg("rulers"), checked: ui.rulers },
        { label: tt("Cuadrícula"), sc: `${mod}'`, run: tg("grid"), checked: ui.grid },
        { label: tt("Guías"), sc: `${mod};`, run: tg("guides"), checked: ui.guides },
        { label: tt("Guía nueva…"), sc: `Alt+${mod};`, run: () => ed().setUI({ dialog: "guide", guideEdit: null, guides: true }) },
        { label: tt("Guías en el centro de la mesa"), run: () => {
          const d0 = ed().doc, ab = d0.artboards.find((a) => a.id === d0.activeArtboard) ?? d0.artboards[0];
          if (!ab) return;
          ed().commit("Guías en el centro", (d) => {
            const has = (axis: "x" | "y", pos: number) => d.guides.some((g) => g.axis === axis && Math.abs(g.pos - pos) < 0.01);
            const cx = ab.x + ab.w / 2, cy = ab.y + ab.h / 2;
            if (!has("x", cx)) d.guides.push({ id: `gd${Date.now().toString(36)}x`, axis: "x", pos: cx });
            if (!has("y", cy)) d.guides.push({ id: `gd${Date.now().toString(36)}y`, axis: "y", pos: cy });
          });
          ed().setUI({ guides: true });
        } },
        { label: tt("Bloquear guías"), sc: `Alt+Shift+${mod};`, run: () => ed().setUI({ guidesLocked: !ed().ui.guidesLocked }), checked: !!ui.guidesLocked },
        { label: tt("Borrar guías"), run: () => ed().commit("Borrar guías", (d) => { d.guides = []; }) },
        "-",
        { label: tt("Ajustar a cuadrícula"), sc: `Shift+${mod}'`, run: tg("snapGrid"), checked: ui.snapGrid },
        { label: tt("Guías inteligentes"), sc: `${mod}U`, run: tg("snapObjects"), checked: ui.snapObjects },
      ],
    },
    {
      title: tt("Ventana"),
      items: [
        { label: tt("Herramientas"), run: tg("leftPanel"), checked: ui.leftPanel },
        { label: tt("Paneles"), sc: "Tab", run: tg("rightPanel"), checked: ui.rightPanel },
        "-",
        languageMenu(),
      ],
    },
    {
      title: tt("Ayuda"),
      items: [
        { label: tt("Atajos de teclado"), sc: "?", run: () => setUI({ dialog: "shortcuts" }) },
        { label: tt("Formatos admitidos y límites"), run: () => setUI({ dialog: "about" }) },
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
