import { getApp } from "@/suite/apps";
import { useEffect, useRef, useState } from "react";
import * as A from "./actions";
import { ControlBar, MenuBar, StatusBar, type FileCmds } from "./Bars";
import { Canvas } from "./Canvas";
import { Dialogs } from "./Dialogs";
import { LibraryView } from "./LibraryView";
import { autosave, download, exportPDF, exportSVGString, importSVG, loadAutosave, safeName, validateDoc } from "./io";
import { uid, walk } from "./ops";
import { exportAtelier, openRecent, openWithPicker, saveDoc, touchRecent, vectorFromAtelier } from "./files";
import { isAtelierName, readAtelierFile } from "@/suite/storage/atelier";
import { clearMenuParam, menuRequested, putInbox, takeDocParam, takeInbox } from "@/suite/storage/registry";
import { RightPanels } from "./Panels";
import { blankDoc, sampleDoc } from "./sample";
import { installClipboard } from "./clipboard";
import { TabletShell, useTabletMode } from "./Tablet";
import { ed, useEd } from "./store";
import { comboOf, getKeyMap, menuCommands } from "./keys";
import { currentMenus } from "./menus";
import { Toolbar } from "./Toolbar";
import type { Tool } from "./types";

import { tt } from "@/suite/i18n";
const KEY_TOOLS: Record<string, Tool> = { v: "select", a: "direct", h: "hand", z: "zoom", m: "rect", l: "ellipse", p: "pen", b: "brush", n: "pencil", t: "text", i: "eyedropper", g: "gradient", c: "scissors", "\\": "line" };
const SHIFT_TOOLS: Record<string, Tool> = { m: "rrect", l: "polygon", s: "star", o: "artboard", e: "eraser", c: "knife", b: "shapebuilder", w: "width" };

export default function Editor() {
  const openRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const ui = useEd((s) => s.ui);
  const toast = useEd((s) => s.toast);
  const [library, setLibrary] = useState(menuRequested);
  useEffect(clearMenuParam, []);

  // Carga inicial: archivo enviado desde otra app (bandeja), `?doc=` del menú principal,
  // o el autoguardado (o el ejemplo).
  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    (async () => {
      const wanted = takeDocParam();
      const inbox = await takeInbox("vector");
      let opened = false;
      if (inbox) {
        try { ed().loadDoc(vectorFromAtelier(inbox)); opened = true; ed().notify(tt("Abierto «{0}».", inbox.title)); }
        catch (err) { ed().notify((err as Error).message, "error"); }
      } else if (wanted) {
        await openRecent(wanted);
        opened = ed().doc.id === wanted;
      }
      if (!opened) ed().loadDoc((await loadAutosave()) ?? sampleDoc());
      useEd.setState({ saveState: "saved" });
      setTimeout(A.fitArtboard, 30);
    })();
  }, []);

  // autosave
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    let prev = ed().doc;
    return useEd.subscribe((s) => {
      if (s.doc === prev || s.gestureStart) return;
      prev = s.doc;
      clearTimeout(t);
      t = setTimeout(async () => {
        useEd.setState({ saveState: "saving" });
        try { await autosave(ed().doc); useEd.setState({ saveState: "saved" }); void touchRecent(ed().doc).catch(() => undefined); } catch { useEd.setState({ saveState: "error" }); }
      }, 700);
    });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => useEd.setState({ toast: null }), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const f: FileCmds = {
    newDoc: () => ed().setUI({ dialog: "new" }),
    open: () => void openWithPicker((file) => openFile(file)).then((done) => { if (!done) openRef.current?.click(); }),
    importSvg: () => svgRef.current?.click(),
    place: () => imgRef.current?.click(),
    save: () => void saveDoc(),
    saveAs: () => void saveDoc(true),
    exportAtelier,
    recent: () => setLibrary(true),
    exportDlg: () => ed().setUI({ dialog: "export" }),
    exportSvgQuick: async () => { const d = ed().doc; const ab = d.artboards.find((a) => a.id === d.activeArtboard)!; download(new Blob([await exportSVGString(d, ab)], { type: "image/svg+xml" }), `${safeName(d.name)}-${safeName(ab.name)}.svg`); },
    exportPdf: async () => {
      const d = ed().doc;
      ed().notify(tt("Creando PDF…"));
      try {
        download(await exportPDF(d), `${safeName(d.name)}.pdf`);
        let fx = false;
        walk(ed().doc, (n) => { if (n.fx || (n.blend && n.blend !== "normal")) fx = true; });
        ed().notify(tt("PDF exportado. Las fuentes web se sustituyen por fuentes estándar del PDF.{0}", fx ? " Las sombras, desenfoques, ruido, cristal, texturas y modos de fusión no se incluyen en el PDF (usa PNG o SVG)." : ""));
      } catch (err) { ed().notify(tt("No se pudo crear el PDF: {0}", (err as Error).message), "error"); }
    },
    loadSample: () => { ed().loadDoc(sampleDoc()); setTimeout(A.fitArtboard, 30); },
  };

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=menu]")) return;
      const st = ed();
      const m = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      const run = (fn: () => void) => { e.preventDefault(); fn(); };
      // Atajos propios primero: tienen prioridad sobre los de serie.
      const combo = comboOf(e);
      const custom = combo && Object.entries(getKeyMap()).find(([, k]) => k === combo)?.[0];
      if (custom) {
        if (custom.startsWith("tool:")) return run(() => st.setTool(custom.slice(5) as Tool));
        const c = menuCommands(currentMenus(f)).find((x) => x.id === custom);
        if (c?.entry?.run) return run(() => { if (c.entry!.disabled) st.notify(c.entry!.why ?? tt("«{0}» no está disponible ahora.", c.label)); else c.entry!.run!(); });
      }
      if (m) {
        if (k === "z" && e.altKey) return run(A.zoomSelection);
        if (k === "z") return run(e.shiftKey ? st.redo : st.undo);
        // Copiar, cortar y pegar los gestiona clipboard.ts con los eventos del sistema.
        if (e.code === "KeyV" && e.altKey && e.shiftKey) return run(A.pasteReplace);
        if (k === "c" || k === "x" || k === "v") return;
        if (k === "d" && e.shiftKey) return run(() => st.setUI({ checker: !st.ui.checker }));
        if (k === "d") return run(A.duplicateSel);
        if (k === "a") return run(e.shiftKey ? A.deselect : A.selectAll);
        if (k === "s") return run(e.shiftKey ? f.saveAs : f.save);
        if (k === "o" && e.shiftKey) return run(() => void A.outlineText());
        if (k === "o") return run(f.open);
        if (k === "n" && e.altKey) return run(f.newDoc);
        if (k === "e" && e.altKey) return run(f.exportDlg);
        if (k === "i" && e.shiftKey) return run(f.importSvg);
        if (k === "p" && e.shiftKey) return run(f.place);
        if (k === "g") return run(e.shiftKey ? A.ungroupSel : A.groupSel);
        if (e.code === "Digit7") return run(e.altKey ? A.releaseClip : A.makeClip);
        if (e.code === "Digit8") return run(e.altKey && e.shiftKey ? A.releaseCompound : A.makeCompound);
        if (e.code === "Digit3") return run(e.altKey ? A.showAll : A.hideSel);
        if (e.code === "Digit2") return run(e.altKey ? A.unlockAll : A.lockSel);
        if (e.code === "BracketRight") return run(() => A.arrangeSel(e.shiftKey ? "front" : "forward"));
        if (e.code === "BracketLeft") return run(() => A.arrangeSel(e.shiftKey ? "back" : "backward"));
        if (e.code === "Digit0") return run(e.altKey ? A.fitAll : A.fitArtboard);
        if (e.code === "Digit1") return run(() => A.zoomTo(1));
        if (k === "=" || k === "+") return run(() => A.zoomTo(st.view.zoom * 1.25));
        if (k === "-") return run(() => A.zoomTo(st.view.zoom / 1.25));
        if (k === "r") return run(() => st.setUI({ rulers: !st.ui.rulers }));
        if (k === "'") return run(() => st.setUI(e.shiftKey ? { snapGrid: !st.ui.snapGrid } : { grid: !st.ui.grid }));
        if (k === ";") return run(() => st.setUI({ guides: !st.ui.guides }));
        if (k === "y") return run(() => e.shiftKey ? st.setUI({ proof: !st.ui.proof }) : st.setUI({ outline: !st.ui.outline }));
        if (k === "u") return run(() => st.setUI({ snapObjects: !st.ui.snapObjects }));
        return;
      }
      if (e.altKey && e.code === "Digit7") return;
      if (k === "delete" || k === "backspace") return run(() => { if (!(st.tool === "direct" && A.deleteAnchors())) A.deleteSel(); });
      if (k === "escape") return run(() => { st.select([]); });
      if (k.startsWith("arrow")) {
        const d = e.shiftKey ? 10 : 1;
        return run(() => A.nudge(k === "arrowleft" ? -d : k === "arrowright" ? d : 0, k === "arrowup" ? -d : k === "arrowdown" ? d : 0));
      }
      if (k === "tab") return run(() => st.setUI({ rightPanel: !st.ui.rightPanel }));
      if (k === "?") return run(() => st.setUI({ dialog: "shortcuts" }));
      if (k === "x") return run(e.shiftKey ? A.swapFillStroke : () => st.set({ fillFocus: st.fillFocus === "fill" ? "stroke" : "fill" }));
      if (k === "d" && !e.shiftKey) return run(A.defaultFillStroke);
      if (k === "/") return run(() => A.setPaint(st.fillFocus, { type: "none" }));
      if (k === "f8") return run(A.createSymbol);
      if ((k === "[" || k === "]") && (st.tool === "eraser" || st.tool === "brush")) {
        const key = st.tool === "eraser" ? "eraserSize" : "brushSize";
        const v = st.toolParams[key];
        return run(() => useEd.setState({ toolParams: { ...st.toolParams, [key]: Math.max(1, Math.round(k === "]" ? v * 1.25 + 0.5 : v / 1.25)) } }));
      }
      const tool = e.shiftKey ? SHIFT_TOOLS[k] : KEY_TOOLS[k];
      if (tool) run(() => st.setTool(tool));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const readText = (file: File) => file.text();
  const [tablet, setTablet] = useTabletMode();

  /** Coloca una imagen PNG/JPEG centrada en la mesa activa (menú, arrastrar o pegar). */
  const placeImage = async (file: File) => {
    if (file.size > 15_000_000) return ed().notify(tt("Imagen demasiado grande (máx. 15 MB)."), "error");
    const href = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(file); });
    const img = new Image(); img.src = href; await img.decode().catch(() => null);
    const d = ed().doc; const ab = d.artboards.find((a) => a.id === d.activeArtboard)!;
    const s = Math.min(1, (ab.w * 0.8) / (img.naturalWidth || 1), (ab.h * 0.8) / (img.naturalHeight || 1));
    const w = (img.naturalWidth || 200) * s, h = (img.naturalHeight || 200) * s;
    A.insertNode({ id: uid("i"), type: "image", name: file.name || "Imagen pegada", visible: true, locked: false, opacity: 1, href, w, h, m: [1, 0, 0, 1, ab.x + (ab.w - w) / 2, ab.y + (ab.h - h) / 2] }, "Colocar imagen");
  };
  const placeRef = useRef(placeImage);
  placeRef.current = placeImage;
  useEffect(() => installClipboard((f) => void placeRef.current(f)), []);

  /** Abre un SVG como documento nuevo, con la mesa de trabajo del tamaño del dibujo. */
  const openSvgAsDoc = async (file: File) => {
    const text = await readText(file);
    const { node, warnings } = await importSVG(text);
    if (!node) throw new Error(tt("El SVG no contiene elementos compatibles."));
    const svg = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
    const vb = svg.getAttribute("viewBox")?.split(/[\s,]+/).map(Number);
    const w = Math.round(parseFloat(svg.getAttribute("width") ?? "") || vb?.[2] || 800);
    const h = Math.round(parseFloat(svg.getAttribute("height") ?? "") || vb?.[3] || 600);
    const name = file.name.replace(/\.svg$/i, "");
    const doc = blankDoc(name, w, h);
    node.name = name;
    doc.layers[0].children.push(node);
    ed().loadDoc(doc);
    setTimeout(A.fitArtboard, 30);
    ed().notify(warnings.length ? tt("Abierto «{0}». {1}", file.name, warnings.join(" ")) : tt("Abierto «{0}».", file.name));
  };

  /** Abre un PDF o .ai como documento nuevo: una mesa de trabajo por página. */
  const openPdfAsDoc = async (file: File) => {
    ed().notify(tt("Leyendo «{0}»…", file.name));
    const { pdfToSvgs } = await import("./pdfImport");
    const { pages, total } = await pdfToSvgs(await file.arrayBuffer(), file.name);
    const name = file.name.replace(/\.(pdf|ai)$/i, "");
    const doc = blankDoc(name, pages[0]?.w ?? 595, pages[0]?.h ?? 842);
    const warns = new Set<string>();
    let x = 0;
    for (const [i, pg] of pages.entries()) {
      const { node, warnings } = await importSVG(pg.svg);
      warnings.filter((w) => !/Recortes|tspan/.test(w)).forEach((w) => warns.add(w));
      const ab = i === 0 ? doc.artboards[0] : { id: uid("ab"), name: `Página ${i + 1}`, x, y: 0, w: pg.w, h: pg.h };
      if (i === 0) { ab.name = "Página 1"; ab.w = pg.w; ab.h = pg.h; } else doc.artboards.push(ab);
      if (node) {
        node.name = `Página ${i + 1}`;
        node.m = [node.m[0], node.m[1], node.m[2], node.m[3], node.m[4] + ab.x, node.m[5] + ab.y];
        doc.layers[0].children.push(node);
      }
      x += pg.w + 60;
    }
    ed().loadDoc(doc);
    setTimeout(A.fitArtboard, 30);
    const extra = total > pages.length ? ` Solo se han abierto las ${pages.length} primeras páginas de ${total}.` : "";
    ed().notify(`Abierto «${file.name}» (${pages.length} ${pages.length === 1 ? "página" : "páginas"}). Los textos usan una fuente de la app y los recortes del PDF se omiten.${extra} ${[...warns].join(" ")}`.trim());
  };
  const openFile = async (file: File) => {
    try {
      if (/\.(pdf|ai)$/i.test(file.name) || file.type === "application/pdf") return await openPdfAsDoc(file);
      return await openSvgAsDoc(file);
    } catch (err) { ed().notify((err as Error).message || tt("No se pudo abrir el archivo."), "error"); }
  };

  /** Abre un archivo elegido por el usuario: .gremio/.atelier, .json de Gaudí, SVG, PDF o AI. */
  const openAny = async (file: File) => {
    if (isAtelierName(file.name)) {
      try {
        const af = await readAtelierFile(file);
        if (af.kind !== "vector") { await putInbox(af); window.location.assign(`/${af.kind}?inbox`); return; }
        ed().loadDoc(vectorFromAtelier(af)); setTimeout(A.fitArtboard, 30); ed().notify(tt("Abierto «{0}».", af.title));
      } catch (err) { ed().notify((err as Error).message || tt("No se pudo abrir el archivo."), "error"); }
      return;
    }
    if (/\.(svg|pdf|ai)$/i.test(file.name) || file.type === "image/svg+xml" || file.type === "application/pdf") return void openFile(file);
    try { ed().loadDoc(validateDoc(JSON.parse(await readText(file)))); setTimeout(A.fitArtboard, 30); ed().notify(tt("Abierto «{0}».", file.name)); }
    catch (err) { ed().notify((err as Error).message || tt("No se pudo abrir el archivo."), "error"); }
  };

  return (
    <div className={`vs-app ${tablet ? "is-tablet" : ""}`} style={{ "--app-color": getApp("vector").color } as React.CSSProperties}>
      {tablet ? (
        <TabletShell f={f} onDesktop={() => setTablet(false)} />
      ) : (
        <>
          <MenuBar f={f} onTablet={() => setTablet(true)} />
          <ControlBar />
          <div className="vs-main">
            {ui.leftPanel && <Toolbar onPlaceImage={f.place} />}
            <main className="vs-stage" aria-label={tt("Lienzo")}><Canvas /></main>
            {ui.rightPanel && <RightPanels />}
          </div>
          <StatusBar />
        </>
      )}
      {library && <LibraryView onClose={() => setLibrary(false)} onImport={(file) => void openAny(file)} />}
      <Dialogs />
      {toast && <div role="status" className={`vs-toast ${toast.kind === "error" ? "is-error" : ""}`}>{toast.msg}</div>}

      <input ref={openRef} type="file" accept=".gremio,.atelier,.json,application/json,.svg,image/svg+xml,.pdf,application/pdf,.ai" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void openAny(file); }} />
      <input ref={svgRef} type="file" accept=".svg,image/svg+xml" hidden onChange={async (e) => {
        const file = e.target.files?.[0]; e.target.value = "";
        if (!file) return;
        try {
          const { node, warnings } = await importSVG(await readText(file));
          if (!node) return ed().notify(tt("El SVG no contiene elementos compatibles."), "error");
          node.name = file.name.replace(/\.svg$/i, "");
          const d = ed().doc; const ab = d.artboards.find((a) => a.id === d.activeArtboard)!;
          node.m = [node.m[0], node.m[1], node.m[2], node.m[3], node.m[4] + ab.x, node.m[5] + ab.y];
          if (A.insertNode(node, "Importar SVG")) ed().notify(warnings.length ? tt("SVG importado. {0}", warnings.join(" ")) : tt("SVG importado como grupo editable."));
        } catch (err) { ed().notify((err as Error).message, "error"); }
      }} />
      <input ref={imgRef} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => {
        const file = e.target.files?.[0]; e.target.value = "";
        if (file) void placeImage(file);
      }} />
    </div>
  );
}
