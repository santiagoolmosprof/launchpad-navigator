import { cmykToRgb, outOfGamut, printable, rgbToCmyk } from "./cmyk";
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  ChevronDown, ChevronRight, Copy, Eye, EyeOff, Lock, Plus, Trash2, Unlock, FlipHorizontal2, FlipVertical2,
  AlignHorizontalSpaceAround, AlignVerticalSpaceAround, AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, Layers as LayersIcon, Combine, SquareMinus, SquaresIntersect, SquaresExclude,
} from "lucide-react";
import { useRef, useState } from "react";
import {
  addArtboard, addLayer, align, booleanSel, deleteArtboard, distribute, distributeSpacing, duplicateArtboard, flip, setBounds,
  setPaint, styledSelection, updateNodes, updateStyle, rotateSel, releaseTextPath,
  applyCrop, cropImage, editMask, enterIsolation,
} from "./actions";
import { localBounds, matRotation, mul } from "./geom";
import { find, moveNodeTo, selectionBounds } from "./ops";
import { ed, useEd } from "./store";
import { paintCss, useActiveStyle } from "./Toolbar";
import type { Arrow, Blend, Doc, Node, Paint, PatternKind, Shadow, Stop, SymbolNode, TextNode } from "./types";
import { symbolTexts } from "./symbols";
import { isStyled, paintColor } from "./types";
import { Circle as CircleIcon, Component, Hexagon, Image as ImageIcon, Spline, Square, Star as StarIcon, Type as TypeIcon } from "lucide-react";
import { SymbolsPanel } from "./SymbolsPanel";
import { StylesPanel } from "./StylesPanel";
import { PROFILES } from "./widthProfile";
import { addFontFile } from "./fonts";
import { addGlobal, deleteGlobal, editGlobal, renameGlobal } from "./globals";

const TYPE_ICONS = { rect: Square, ellipse: CircleIcon, polygon: Hexagon, star: StarIcon, path: Spline, text: TypeIcon, image: ImageIcon, symbol: Component } as const;
import { HexInput, IconBtn, Num, Section, hexToRgb, rgbToHex } from "./ui";

import { tt } from "@/suite/i18n";
const FONTS = ["IBM Plex Sans", "IBM Plex Mono", "Fraunces", "Space Grotesk", "Georgia", "Arial", "Helvetica", "Times New Roman", "Courier New", "Verdana", "system-ui"];
const TYPE_NAMES: Record<string, string> = { rect: tt("Rectángulo"), ellipse: tt("Elipse"), polygon: tt("Polígono"), star: tt("Estrella"), path: tt("Trazado"), text: tt("Texto"), image: tt("Imagen"), group: tt("Grupo"), symbol: tt("Símbolo") };

/* ---------------- Properties ---------------- */
export function PropertiesPanel() {
  const doc = useEd((s) => s.doc);
  const sel = useEd((s) => s.selection);
  const b = sel.length ? selectionBounds(doc, sel) : null;
  const [lock, setLock] = useState(false);
  const one = sel.length === 1 ? find(doc, sel[0]) : null;
  const n = one?.node;
  const rotation = one ? matRotation(mul(one.parentM, one.node.m)) : null;
  return (
    <Section id="props" title={tt("Propiedades")}>
      {!sel.length && <DocProps />}
      {sel.length > 0 && (
        <div className="space-y-2">
          <div className="vs-muted text-[11px]">
            {sel.length > 1 ? tt("{0} objetos seleccionados", sel.length) : `${TYPE_NAMES[n!.type]}${n!.type === "group" && n!.clip ? " de recorte" : ""} · ${n!.name}`}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <Num label="X" value={b?.x ?? null} onChange={(v) => setBounds({ x: v })} title={tt("Posición X")} width={100} />
            <Num label="Y" value={b?.y ?? null} onChange={(v) => setBounds({ y: v })} title={tt("Posición Y")} width={100} />
            <Num label={tt("An")} value={b?.w ?? null} min={0.01} onChange={(v) => setBounds({ w: v }, lock)} title={tt("Anchura")} width={100} />
            <Num label={tt("Al")} value={b?.h ?? null} min={0.01} onChange={(v) => setBounds({ h: v }, lock)} title={tt("Altura")} width={100} />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="vs-check"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> {tt("Proporciones")}</label>
            <Num label="∠" value={rotation} onChange={(v) => rotation != null ? rotateSel(v - rotation) : rotateSel(v)} title={tt("Rotación (grados)")} suffix="°" width={80} />
            <IconBtn title={tt("Reflejar horizontal")} onClick={() => flip("h")}><FlipHorizontal2 size={13} /></IconBtn>
            <IconBtn title={tt("Reflejar vertical")} onClick={() => flip("v")}><FlipVertical2 size={13} /></IconBtn>
          </div>
          <OpacityRow />
          {n && <TypeProps n={n} />}
        </div>
      )}
    </Section>
  );
}

function OpacityRow() {
  const doc = useEd((s) => s.doc);
  const sel = useEd((s) => s.selection);
  const n = find(doc, sel[0])?.node;
  return (
    <Num label={tt("Opacidad")} value={n ? Math.round(n.opacity * 100) : null} min={0} max={100} suffix="%" width={130}
      onChange={(v) => updateNodes((x) => { x.opacity = v / 100; }, "Opacidad")} />
  );
}

function DocProps() {
  const doc = useEd((s) => s.doc);
  const ab = doc.artboards.find((a) => a.id === doc.activeArtboard)!;
  const setAb = (p: Partial<typeof ab>) => ed().commit("Editar mesa", (d) => { Object.assign(d.artboards.find((a) => a.id === ab.id)!, p); });
  return (
    <div className="space-y-2">
      <label className="vs-field">{tt("Documento")}
        <input className="vs-text-input" value={doc.name} onChange={(e) => ed().commit("Renombrar documento", (d) => { d.name = e.target.value; })} />
      </label>
      <div className="vs-muted text-[11px]">{tt("Mesa activa:")} {ab.name}</div>
      <div className="grid grid-cols-2 gap-1.5">
        <Num label={tt("An")} value={ab.w} min={1} onChange={(w) => setAb({ w })} width={100} title={tt("Anchura de la mesa")} />
        <Num label={tt("Al")} value={ab.h} min={1} onChange={(h) => setAb({ h })} width={100} title={tt("Altura de la mesa")} />
      </div>
      <p className="vs-muted text-[11px]">{tt("Sin selección: los cambios de color y trazo se aplican a los objetos nuevos.")}</p>
    </div>
  );
}

function TypeProps({ n }: { n: Node }) {
  const upd = (fn: (x: Node) => void, label = "Editar propiedad") => updateNodes(fn, label, [n.id]);
  if (n.type === "rect")
    return (
      <div className="flex gap-1.5">
        <Num label={tt("Radio esquina")} value={n.rx} min={0} width={130} onChange={(v) => upd((x) => { if (x.type === "rect") x.rx = v; })} />
        <Num label={tt("Suavizado")} title={tt("Suavizado de esquinas (curvatura continua, como en iOS)")} value={Math.round((n.smooth ?? 0) * 100)} min={0} max={100} suffix="%" width={110}
          onChange={(v) => upd((x) => { if (x.type === "rect") { if (v > 0) x.smooth = v / 100; else delete x.smooth; } }, "Suavizado de esquinas")} />
      </div>
    );
  if (n.type === "polygon")
    return <Num label={tt("Lados")} value={n.sides} min={3} max={64} precision={0} width={120} onChange={(v) => upd((x) => { if (x.type === "polygon") x.sides = Math.round(v); })} />;
  if (n.type === "star")
    return (
      <div className="flex gap-1.5">
        <Num label={tt("Puntas")} value={n.points} min={3} max={64} precision={0} width={100} onChange={(v) => upd((x) => { if (x.type === "star") x.points = Math.round(v); })} />
        <Num label={tt("Interior")} value={Math.round(n.inner * 100)} min={1} max={100} suffix="%" width={110} onChange={(v) => upd((x) => { if (x.type === "star") x.inner = v / 100; })} />
      </div>
    );
  if (n.type === "path")
    return (
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="vs-muted">{n.subs.reduce((a, s) => a + s.pts.length, 0)} {tt("nodos ·")} {n.subs.length} subtrazado(s)</span>
        <select className="vs-select" value={n.fillRule} aria-label={tt("Regla de relleno")} onChange={(e) => upd((x) => { if (x.type === "path") x.fillRule = e.target.value as "nonzero"; })}>
          <option value="nonzero">{tt("No cero")}</option><option value="evenodd">{tt("Par-impar")}</option>
        </select>
        {n.style.stroke.type !== "none" && (
          <select className="vs-select" aria-label={tt("Perfil de anchura")} value={n.widths?.length ? PROFILES.find((pr) => JSON.stringify(pr.ws) === JSON.stringify(n.widths))?.id ?? "custom" : "uniform"}
            onChange={(e) => upd((x) => { const pr = PROFILES.find((q) => q.id === e.target.value); if (x.type !== "path" || !pr) return; if (pr.ws) x.widths = pr.ws.map((q) => ({ ...q })); else delete x.widths; }, "Perfil de anchura")}>
            {n.widths?.length && !PROFILES.some((pr) => JSON.stringify(pr.ws) === JSON.stringify(n.widths)) && <option value="custom">{tt("Perfil propio")}</option>}
            {PROFILES.map((pr) => <option key={pr.id} value={pr.id}>{pr.label}</option>)}
          </select>
        )}
      </div>
    );
  if (n.type === "text") return <TextProps n={n} />;
  if (n.type === "image")
    return (
      <div className="space-y-1.5">
        <div className="vs-muted text-[11px]">{tt("Imagen incrustada")} {Math.round(n.w)}×{Math.round(n.h)} px</div>
        <div className="flex gap-1"><button className="vs-seg" onClick={cropImage}>{tt("Recortar")}</button><button className="vs-seg" onClick={() => ed().setUI({ dialog: "trace" })}>{tt("Vectorizar…")}</button></div>
      </div>
    );
  if (n.type === "symbol") return <SymbolProps n={n} />;
  if (n.type === "group")
    return (
      <div className="space-y-1.5">
        <div className="vs-muted text-[11px]">{n.children.length} objetos{n.clip ? tt(" · el superior recorta") : n.omask ? tt(" · el superior es una máscara de opacidad") : ""}</div>
        <div className="flex flex-wrap gap-1">
          <button className="vs-seg" onClick={() => enterIsolation(n.id)}>{tt("Aislar")}</button>
          {(n.clip || n.omask) && <button className="vs-seg" onClick={() => editMask(n.id)}>{tt("Editar máscara")}</button>}
          {n.clip && n.children.length === 2 && n.children[0].type === "image" && <button className="vs-seg" onClick={() => void applyCrop()}>{tt("Aplicar recorte")}</button>}
        </div>
      </div>
    );
  return null;
}

/** Copia de símbolo: variante y cambios propios (relleno, trazo y textos) sin romper el enlace. */
function SymbolProps({ n }: { n: SymbolNode }) {
  const def = useEd((s) => s.doc.symbols?.find((x) => x.id === n.ref));
  const upd = (fn: (x: SymbolNode) => void, label: string) => updateNodes((x) => { if (x.type === "symbol") { fn(x); if (x.overrides && !x.overrides.fill && !x.overrides.stroke && !Object.keys(x.overrides.texts ?? {}).length) delete x.overrides; } }, label, [n.id]);
  const o = n.overrides ?? {};
  const texts = symbolTexts(n);
  if (!def) return <div className="vs-muted text-[11px]">{tt("Símbolo perdido")}</div>;
  return (
    <div className="space-y-1.5 text-[11px]">
      <div className="vs-muted">{tt("Copia de «")}{def.name}{tt("» · se actualiza al redefinir el símbolo")}</div>
      {!!def.variants?.length && (
        <label className="flex items-center gap-2"><span className="vs-muted w-14">{tt("Variante")}</span>
          <select className="vs-select flex-1" aria-label={tt("Variante")} value={n.variant ?? ""} onChange={(e) => upd((x) => { if (e.target.value) x.variant = e.target.value; else delete x.variant; }, "Cambiar variante")}>
            <option value="">{tt("Principal")}</option>
            {def.variants.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </label>
      )}
      {(["fill", "stroke"] as const).map((k) => (
        <label key={k} className="flex items-center gap-2"><span className="vs-muted w-14">{k === "fill" ? tt("Relleno") : tt("Trazo")}</span>
          <input type="checkbox" aria-label={k === "fill" ? tt("Cambiar relleno de esta copia") : tt("Cambiar trazo de esta copia")} checked={!!o[k]} onChange={(e) => upd((x) => { x.overrides ??= {}; if (e.target.checked) x.overrides[k] = { type: "solid", color: k === "fill" ? "#3e63dd" : "#1b1b1b" }; else delete x.overrides[k]; }, "Cambio en la copia")} />
          {o[k]?.type === "solid" && <input type="color" className="vs-color" aria-label={k === "fill" ? tt("Color de relleno de la copia") : tt("Color de trazo de la copia")} value={(o[k] as { color: string }).color} onChange={(e) => upd((x) => { x.overrides ??= {}; x.overrides[k] = { type: "solid", color: e.target.value }; }, "Cambio en la copia")} />}
        </label>
      ))}
      {texts.map((t) => (
        <input key={t.id} className="vs-text-input w-full" aria-label={tt("Texto de la copia: {0}", t.text.slice(0, 20))} value={o.texts?.[t.id] ?? t.text}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => upd((x) => { x.overrides ??= {}; x.overrides.texts = { ...(x.overrides.texts ?? {}) }; if (e.target.value === t.text) delete x.overrides.texts[t.id]; else x.overrides.texts[t.id] = e.target.value; }, "Texto de la copia")} />
      ))}
      {n.overrides && <button className="vs-btn text-[11px]" onClick={() => upd((x) => { delete x.overrides; }, "Restablecer copia")}>{tt("Restablecer cambios de la copia")}</button>}
    </div>
  );
}

function TextProps({ n }: { n: TextNode }) {
  const upd = (p: Partial<TextNode>) => updateNodes((x) => { if (x.type === "text") Object.assign(x, p); }, "Editar texto", [n.id]);
  const own = (useEd((s) => s.doc.fonts) ?? []).map((f) => f.family);
  const fontRef = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-1.5">
      <textarea className="vs-text-input w-full" rows={2} aria-label={tt("Contenido del texto")} value={n.text} onChange={(e) => upd({ text: e.target.value })} />
      <div className="flex gap-1.5">
        <select className="vs-select flex-1" aria-label={tt("Familia")} value={n.font} onChange={(e) => { if (e.target.value === "__load__") fontRef.current?.click(); else upd({ font: e.target.value }); }}>
          {own.length > 0 && <optgroup label={tt("Del documento")}>{own.map((f) => <option key={f} value={f}>{f}</option>)}</optgroup>}
          <optgroup label={tt("Incluidas")}>{[...new Set([n.font, ...FONTS])].filter((f) => !own.includes(f)).map((f) => <option key={f} value={f}>{f}</option>)}</optgroup>
          <option value="__load__">{tt("Cargar fuente…")}</option>
        </select>
        <input ref={fontRef} type="file" hidden accept=".ttf,.otf,.woff,.woff2" aria-label={tt("Archivo de fuente")} onChange={(e) => { const f = e.target.files?.[0]; if (f) void addFontFile(f); e.target.value = ""; }} />
        <select className="vs-select" aria-label={tt("Peso")} value={n.weight} onChange={(e) => upd({ weight: +e.target.value })}>
          {[300, 400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Num label={tt("Tamaño")} value={n.size} min={1} width={100} onChange={(v) => upd({ size: v })} />
        <Num label={tt("Interl.")} value={n.lineHeight} step={0.05} min={0.5} width={100} onChange={(v) => upd({ lineHeight: v })} title={tt("Interlineado (múltiplo)")} />
        <Num label={tt("Espac.")} value={n.tracking} step={10} width={100} onChange={(v) => upd({ tracking: v })} title={tt("Espaciado (milésimas de em)")} />
        <label className="vs-check"><input type="checkbox" checked={n.italic} onChange={(e) => upd({ italic: e.target.checked })} /> {tt("Cursiva")}</label>
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label={tt("Estilo de texto")}>
        <button className={`vs-seg ${n.decoration === "underline" ? "is-active" : ""}`} title={tt("Subrayado")} aria-label={tt("Subrayado")} aria-pressed={n.decoration === "underline"} onClick={() => upd({ decoration: n.decoration === "underline" ? undefined : "underline" })}><u>S</u></button>
        <button className={`vs-seg ${n.decoration === "line-through" ? "is-active" : ""}`} title={tt("Tachado")} aria-label={tt("Tachado")} aria-pressed={n.decoration === "line-through"} onClick={() => upd({ decoration: n.decoration === "line-through" ? undefined : "line-through" })}><s>T</s></button>
        <button className={`vs-seg ${n.caps === "all" ? "is-active" : ""}`} title={tt("Todo mayúsculas")} aria-label={tt("Todo mayúsculas")} aria-pressed={n.caps === "all"} onClick={() => upd({ caps: n.caps === "all" ? undefined : "all" })}>AA</button>
        <button className={`vs-seg ${n.caps === "small" ? "is-active" : ""}`} title={tt("Versalitas")} aria-label={tt("Versalitas")} aria-pressed={n.caps === "small"} onClick={() => upd({ caps: n.caps === "small" ? undefined : "small" })}><span style={{ fontVariantCaps: "small-caps" }}>{tt("Aa")}</span></button>
        <button className={`vs-seg ${n.oldstyle ? "is-active" : ""}`} title={tt("Números de estilo antiguo (OpenType, si la fuente los tiene)")} aria-label={tt("Números de estilo antiguo")} aria-pressed={!!n.oldstyle} onClick={() => upd({ oldstyle: !n.oldstyle || undefined })}>123</button>
        <button className={`vs-seg ${!n.noLigatures ? "is-active" : ""}`} title={tt("Ligaduras (fi, fl…)")} aria-label={tt("Ligaduras (fi, fl…)")} aria-pressed={!n.noLigatures} onClick={() => upd({ noLigatures: !n.noLigatures || undefined })}>fi</button>
      </div>
      <div className="flex gap-1">
        {(["left", "center", "right"] as const).map((a) => (
          <button key={a} className={`vs-seg ${n.align === a ? "is-active" : ""}`} onClick={() => upd({ align: a })}>{a === "left" ? tt("Izquierda") : a === "center" ? tt("Centro") : tt("Derecha")}</button>
        ))}
      </div>
      {n.onPath ? (
        <div className="flex items-center gap-1.5">
          <Num label={tt("Inicio")} value={n.onPath.offset} min={0} max={100} suffix="%" width={110} onChange={(v) => updateNodes((x) => { if (x.type === "text" && x.onPath) x.onPath.offset = v; }, "Posición en el trazado", [n.id])} />
          <button className="vs-btn text-[11px]" onClick={releaseTextPath}>{tt("Soltar del trazado")}</button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <label className="vs-check"><input type="checkbox" checked={!!n.box} onChange={(e) => upd({ box: e.target.checked ? Math.max(40, Math.round(localBounds(n)?.w ?? 200)) : undefined })} /> {tt("Caja de texto")}</label>
          {!!n.box && <Num label={tt("Ancho")} value={n.box} min={5} width={110} suffix="pt" onChange={(v) => upd({ box: v })} title={tt("Las líneas se ajustan a esta anchura")} />}
        </div>
      )}
      {!n.onPath && (
        <div className="grid grid-cols-2 gap-1.5">
          <Num label={tt("Esp. párr.")} title={tt("Espacio después de cada párrafo")} value={n.paraSpace ?? 0} min={0} suffix="pt" width={100} onChange={(v) => upd({ paraSpace: v || undefined })} />
          <Num label={tt("Sangría")} title={tt("Sangría de la primera línea de cada párrafo")} value={n.indent ?? 0} suffix="pt" width={100} onChange={(v) => upd({ indent: v || undefined })} />
          {!!n.box && <Num label={tt("Columnas")} value={n.columns ?? 1} min={1} max={12} precision={0} width={100} onChange={(v) => upd({ columns: Math.round(v) > 1 ? Math.round(v) : undefined })} />}
          {!!n.box && (n.columns ?? 1) > 1 && <Num label={tt("Separación")} title={tt("Separación entre columnas")} value={n.gutter ?? 12} min={0} suffix="pt" width={100} onChange={(v) => upd({ gutter: v })} />}
        </div>
      )}
      <p className="vs-muted text-[10px]">{tt("Doble clic sobre el texto para editar en el lienzo. Arrastra con la herramienta Texto para crear una caja con ajuste de línea.")}</p>
    </div>
  );
}

/* ---------------- Colores globales ---------------- */
function GlobalColors({ focus, color, linked }: { focus: "fill" | "stroke"; color: string; linked?: string }) {
  const globals = useEd((s) => s.doc.globals) ?? [];
  const [editing, setEditing] = useState<string | null>(null);
  const g = globals.find((x) => x.id === editing);
  return (
    <div className="mt-2 space-y-1">
      <div className="flex items-center justify-between text-[11px]"><span className="vs-muted">{tt("Colores globales")}</span>
        <IconBtn title={tt("Convertir el color actual en global")} onClick={() => addGlobal(color)}><Plus size={12} /></IconBtn>
      </div>
      {!globals.length && <p className="vs-muted text-[10px]">{tt("Un color global queda enlazado: al cambiarlo, cambian todos los objetos que lo usan.")}</p>}
      <div className="flex flex-wrap gap-1">
        {globals.map((x) => (
          <button key={x.id} className={`vs-swatch vs-swatch-global ${linked === x.id ? "is-linked" : ""}`} style={{ background: x.color }}
            title={tt("{0} ({1}) · clic: aplicar · doble clic: editar", x.name, x.color)} aria-label={tt("Color global {0}", x.name)}
            onClick={() => setPaint(focus, { type: "solid", color: x.color, ref: x.id })} onDoubleClick={() => setEditing(x.id)} />
        ))}
      </div>
      {g && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border p-1.5">
          <input type="color" className="vs-color" aria-label={tt("Editar {0}", g.name)} value={g.color} onChange={(e) => editGlobal(g.id, e.target.value)} />
          <HexInput value={g.color} onChange={(v) => editGlobal(g.id, v)} />
          <input className="vs-text-input h-6 w-24" aria-label={tt("Nombre del color global")} defaultValue={g.name} key={g.id} onBlur={(e) => e.target.value.trim() && renameGlobal(g.id, e.target.value.trim())} onKeyDown={(e) => e.stopPropagation()} />
          <IconBtn title={tt("Eliminar color global (los objetos conservan el color)")} onClick={() => { deleteGlobal(g.id); setEditing(null); }}><Trash2 size={12} /></IconBtn>
          <button className="vs-btn text-[11px]" onClick={() => setEditing(null)}>{tt("Listo")}</button>
        </div>
      )}
    </div>
  );
}

/* ---------------- Color & swatches ---------------- */
export function ColorPanel() {
  const st = useActiveStyle();
  const focus = useEd((s) => s.fillFocus);
  const doc = useEd((s) => s.doc);
  const p = st[focus];
  const color = paintColor(p);
  const [r, g, b] = hexToRgb(color);
  const [cmykMode, setCmykModeS] = useState(() => localStorage.getItem("vector:colormode") === "cmyk");
  const setCmykMode = (v: boolean) => { setCmykModeS(v); try { localStorage.setItem("vector:colormode", v ? "cmyk" : "rgb"); } catch { /* */ } };
  const cm = p.type === "solid" && p.cmyk ? p.cmyk : rgbToCmyk(r / 255, g / 255, b / 255);
  const proofHex = rgbToHex(...(printable(r / 255, g / 255, b / 255).map((v) => Math.round(v * 255)) as [number, number, number]));
  const apply = (c: string) => {
    if (p.type !== "solid" && p.type !== "none") return; // degradados y patrones: en su panel
    setPaint(focus, { type: "solid", color: c });
  };
  return (
    <Section id="color" title={tt("Color y muestras")}>
      <div className="mb-2 flex gap-1">
        {(["fill", "stroke"] as const).map((w) => (
          <button key={w} className={`vs-seg ${focus === w ? "is-active" : ""}`} onClick={() => ed().set({ fillFocus: w })}>
            <span className="vs-swatch-dot" style={{ background: paintCss(st[w]) }} />{w === "fill" ? tt("Relleno") : tt("Trazo")}
          </button>
        ))}
      </div>
      {p.type !== "solid" && p.type !== "none" ? (
        <p className="vs-muted text-[11px]">{p.type === "pattern" ? tt("Patrón aplicado: edítalo en el panel Patrón") : tt("Degradado aplicado: edítalo en el panel Degradado")} {tt("o pulsa una muestra para volver a color sólido.")}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <input type="color" className="vs-color" aria-label={tt("Selector de color")} value={color} onChange={(e) => apply(e.target.value)} />
          <HexInput value={color} onChange={apply} />
          <button className="vs-seg text-[10px]" title={tt("Cambiar entre valores RGB y CMYK")} aria-label={tt("Modo de color: {0}", cmykMode ? "CMYK" : "RGB")} onClick={() => setCmykMode(!cmykMode)}>{cmykMode ? tt("CMYK") : "RGB"}</button>
          {cmykMode ? (["C", "M", "Y", "K"] as const).map((l, i) => (
            <Num key={l} label={l} value={Math.round(cm[i] * 100)} min={0} max={100} precision={0} width={52} suffix="%" title={["Cian", "Magenta", "Amarillo", "Negro"][i]}
              onChange={(v) => {
                if (p.type !== "solid" && p.type !== "none") return;
                const q = [...cm] as [number, number, number, number]; q[i] = Math.max(0, Math.min(1, v / 100));
                const [rr, gg, bb] = cmykToRgb(...q);
                setPaint(focus, { type: "solid", color: rgbToHex(Math.round(rr * 255), Math.round(gg * 255), Math.round(bb * 255)), cmyk: q });
              }} />
          )) : <>
            <Num label="R" value={r} min={0} max={255} precision={0} width={52} onChange={(v) => apply(rgbToHex(v, g, b))} />
            <Num label="G" value={g} min={0} max={255} precision={0} width={52} onChange={(v) => apply(rgbToHex(r, v, b))} />
            <Num label="B" value={b} min={0} max={255} precision={0} width={52} onChange={(v) => apply(rgbToHex(r, g, v))} />
          </>}
          {p.type === "solid" && !p.cmyk && outOfGamut(r / 255, g / 255, b / 255) && (
            <span className="vs-gamut flex items-center gap-1 text-[10px]" role="note" title={tt("Este color es más vivo de lo que se puede imprimir en CMYK. Pulsa para usar el color imprimible más cercano.")}>
              {tt("⚠ Fuera de gama CMYK")}
              <button className="vs-swatch" style={{ background: proofHex }} aria-label={tt("Usar color imprimible")} title={tt("Usar {0}", proofHex)} onClick={() => apply(proofHex)} />
            </span>
          )}
        </div>
      )}
      <div className="mt-2 grid grid-cols-8 gap-1">
        <button className="vs-swatch vs-swatch-none" title={tt("Ninguno")} aria-label={tt("Ninguno")} onClick={() => setPaint(focus, { type: "none" })} />
        {doc.swatches.map((c, i) => (
          <button key={i} className="vs-swatch" style={{ background: c }} title={tt("{0} · Alt+clic: eliminar · Doble clic: sustituir por el color actual", c)} aria-label={tt("Muestra {0}", c)}
            onClick={(e) => e.altKey ? ed().commit("Eliminar muestra", (d) => { d.swatches.splice(i, 1); }) : setPaint(focus, { type: "solid", color: c })}
            onDoubleClick={() => ed().commit("Editar muestra", (d) => { d.swatches[i] = color; })} />
        ))}
        <button className="vs-swatch vs-swatch-add" title={tt("Añadir color actual a muestras")} aria-label={tt("Añadir muestra")} onClick={() => ed().commit("Nueva muestra", (d) => { d.swatches.push(color); })}><Plus size={10} /></button>
      </div>
      <GlobalColors focus={focus} color={color} linked={p.type === "solid" ? p.ref : undefined} />
    </Section>
  );
}

/* ---------------- Stroke ---------------- */
const BLENDS: [Blend, string][] = [
  ["normal", "Normal"], ["multiply", "Multiplicar"], ["screen", "Trama"], ["overlay", "Superponer"], ["darken", "Oscurecer"],
  ["lighten", "Aclarar"], ["color-dodge", "Sobreexponer color"], ["color-burn", "Subexponer color"], ["hard-light", "Luz fuerte"],
  ["soft-light", "Luz suave"], ["difference", "Diferencia"], ["exclusion", "Exclusión"], ["hue", "Tono"], ["saturation", "Saturación"],
  ["color", "Color"], ["luminosity", "Luminosidad"],
];
const DEFAULT_SHADOW = { x: 4, y: 6, blur: 10, color: "#000000", opacity: 0.35 };

/** Panel Apariencia: modo de fusión, sombra paralela y desenfoque de la selección. */
export function EffectsPanel() {
  const doc = useEd((s) => s.doc);
  const sel = useEd((s) => s.selection);
  const n = sel.length ? find(doc, sel[0])?.node : null;
  if (!n) return null;
  const sh = n.fx?.shadow;
  const nz = n.fx?.noise;
  const gl = n.fx?.glass;
  const tx = n.fx?.texture;
  const setFx = (label: string, fn: (fx: NonNullable<Node["fx"]>) => void) =>
    updateNodes((x) => { x.fx = { ...(x.fx ?? {}) }; fn(x.fx); if (!x.fx.shadow && !x.fx.blur && !x.fx.noise && !x.fx.glass) delete x.fx; }, label);
  const setSh = (p: Partial<Shadow>) => setFx("Sombra", (fx) => { fx.shadow = { ...(fx.shadow ?? DEFAULT_SHADOW), ...p }; });
  return (
    <Section id="effects" title={tt("Apariencia")}>
      <div className="space-y-1.5 text-[11px]">
        <label className="flex items-center gap-2"><span className="vs-muted w-14">{tt("Fusión")}</span>
          <select className="vs-select flex-1" aria-label={tt("Modo de fusión")} value={n.blend ?? "normal"} onChange={(e) => updateNodes((x) => { const v = e.target.value as Blend; if (v === "normal") delete x.blend; else x.blend = v; }, "Modo de fusión")}>
            {BLENDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!!sh} onChange={(e) => setFx(e.target.checked ? "Añadir sombra" : "Quitar sombra", (fx) => { if (e.target.checked) fx.shadow = { ...DEFAULT_SHADOW }; else delete fx.shadow; })} />
          {tt("Sombra paralela")}
        </label>
        {sh && (
          <div className="grid grid-cols-2 gap-1.5 pl-5">
            <Num label="X" value={sh.x} step={1} onChange={(v) => setSh({ x: v })} width={84} />
            <Num label="Y" value={sh.y} step={1} onChange={(v) => setSh({ y: v })} width={84} />
            <Num label={tt("Desenf.")} value={sh.blur} min={0} step={1} onChange={(v) => setSh({ blur: v })} width={84} />
            <Num label={tt("Opac")} value={Math.round(sh.opacity * 100)} min={0} max={100} suffix="%" onChange={(v) => setSh({ opacity: v / 100 })} width={84} />
            <div className="col-span-2"><HexInput value={sh.color} onChange={(v) => setSh({ color: v })} /></div>
          </div>
        )}
        <Num label={tt("Desenfoque")} value={n.fx?.blur ?? 0} min={0} max={200} step={0.5} suffix="pt" width={150} onChange={(v) => setFx("Desenfoque", (fx) => { if (v > 0) fx.blur = v; else delete fx.blur; })} />
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!!nz} onChange={(e) => setFx(e.target.checked ? "Añadir ruido" : "Quitar ruido", (fx) => { if (e.target.checked) fx.noise = { amount: 0.35, size: 1 }; else delete fx.noise; })} />
          {tt("Ruido (grano)")}
        </label>
        {nz && (
          <div className="grid grid-cols-2 gap-1.5 pl-5">
            <Num label={tt("Cantidad")} value={Math.round(nz.amount * 100)} min={0} max={100} suffix="%" width={84} onChange={(v) => setFx("Ruido", (fx) => { fx.noise = { ...nz, amount: v / 100 }; })} />
            <Num label={tt("Grano")} value={nz.size} min={0.2} max={20} step={0.1} suffix="pt" width={84} onChange={(v) => setFx("Ruido", (fx) => { fx.noise = { ...nz, size: v }; })} />
          </div>
        )}
        <label className="flex items-center gap-2" title={tt("Bordes irregulares y grano, como tiza, carboncillo o pincel seco")}>
          <input type="checkbox" checked={!!tx} onChange={(e) => setFx(e.target.checked ? "Añadir textura" : "Quitar textura", (fx) => { if (e.target.checked) fx.texture = { rough: 4, grain: 0.4, size: 1, seed: Math.floor(Math.random() * 1000) }; else delete fx.texture; })} />
          {tt("Textura")}
        </label>
        {tx && (
          <div className="grid grid-cols-2 gap-1.5 pl-5">
            <Num label={tt("Bordes")} title={tt("Irregularidad de los bordes")} value={tx.rough} min={0} max={100} step={0.5} suffix="pt" width={84} onChange={(v) => setFx("Textura", (fx) => { fx.texture = { ...tx, rough: v }; })} />
            <Num label={tt("Poros")} title={tt("Cantidad de poros que dejan ver el fondo")} value={Math.round(tx.grain * 100)} min={0} max={100} suffix="%" width={84} onChange={(v) => setFx("Textura", (fx) => { fx.texture = { ...tx, grain: v / 100 }; })} />
            <Num label={tt("Tamaño")} title={tt("Tamaño del grano")} value={tx.size} min={0.2} max={40} step={0.1} suffix="pt" width={84} onChange={(v) => setFx("Textura", (fx) => { fx.texture = { ...tx, size: v }; })} />
            <button className="vs-btn text-[11px]" title={tt("Otra variación aleatoria de la misma textura")} onClick={() => setFx("Textura", (fx) => { fx.texture = { ...tx, seed: Math.floor(Math.random() * 1000) }; })}>{tt("Variar")}</button>
          </div>
        )}
        {n.type !== "group" && n.type !== "symbol" && (
          <label className="flex items-center gap-2" title={tt("Desenfoca lo que queda debajo del objeto, como un cristal esmerilado")}>
            <input type="checkbox" checked={!!gl} onChange={(e) => setFx(e.target.checked ? "Añadir cristal" : "Quitar cristal", (fx) => { if (e.target.checked) fx.glass = { blur: 10, tint: 0.35, distort: 0 }; else delete fx.glass; })} />
            {tt("Cristal")}
          </label>
        )}
        {gl && (
          <div className="grid grid-cols-2 gap-1.5 pl-5">
            <Num label={tt("Desenf.")} value={gl.blur} min={0} max={100} step={1} width={84} onChange={(v) => setFx("Cristal", (fx) => { fx.glass = { ...gl, blur: v }; })} />
            <Num label={tt("Tinte")} value={Math.round(gl.tint * 100)} min={0} max={100} suffix="%" width={84} onChange={(v) => setFx("Cristal", (fx) => { fx.glass = { ...gl, tint: v / 100 }; })} />
            <Num label={tt("Distorsión")} value={gl.distort} min={0} max={100} step={1} width={176} onChange={(v) => setFx("Cristal", (fx) => { fx.glass = { ...gl, distort: v }; })} />
          </div>
        )}
      </div>
    </Section>
  );
}

const ARROWS: [Arrow, string][] = [["none", "ninguna"], ["arrow", "flecha"], ["triangle", "triángulo"], ["circle", "círculo"], ["square", "cuadrado"], ["bar", "barra"]];

export function StrokePanel() {
  const st = useActiveStyle();
  return (
    <Section id="stroke" title={tt("Trazo")}>
      <div className="space-y-1.5">
        <Num label={tt("Grosor")} value={st.strokeWidth} min={0} step={0.5} suffix="pt" width={120} onChange={(v) => updateStyle((s) => { s.strokeWidth = v; if (v > 0 && s.stroke.type === "none") s.stroke = { type: "solid", color: "#1b1b1b" }; }, "Grosor de trazo")} />
        <div className="flex items-center gap-1 text-[11px]"><span className="vs-muted w-12">{tt("Remate")}</span>
          {(["butt", "round", "square"] as const).map((c) => <button key={c} className={`vs-seg ${st.cap === c ? "is-active" : ""}`} onClick={() => updateStyle((s) => { s.cap = c; }, "Remate")}>{{ butt: "Plano", round: "Redondo", square: "Cuadrado" }[c]}</button>)}
        </div>
        <div className="flex items-center gap-1 text-[11px]"><span className="vs-muted w-12">{tt("Unión")}</span>
          {(["miter", "round", "bevel"] as const).map((c) => <button key={c} className={`vs-seg ${st.join === c ? "is-active" : ""}`} onClick={() => updateStyle((s) => { s.join = c; }, "Unión")}>{{ miter: "Inglete", round: "Redonda", bevel: "Biselada" }[c]}</button>)}
        </div>
        <div className="flex items-center gap-1.5 text-[11px]"><span className="vs-muted w-12">{tt("Puntas")}</span>
          {(["startArrow", "endArrow"] as const).map((k) => (
            <select key={k} className="vs-select flex-1" aria-label={k === "startArrow" ? tt("Punta inicial") : tt("Punta final")} value={st[k] ?? "none"}
              onChange={(e) => updateStyle((s) => { const v = e.target.value as Arrow; if (v === "none") delete s[k]; else s[k] = v; }, k === "startArrow" ? "Punta inicial" : "Punta final")}>
              {ARROWS.map(([v, l]) => <option key={v} value={v}>{k === "startArrow" ? tt("Inicio: ") : tt("Final: ")}{l}</option>)}
            </select>
          ))}
        </div>
        <label className="vs-field">{tt("Discontinuo (guion, hueco…)")}
          <DashInput value={st.dash} />
        </label>
      </div>
    </Section>
  );
}
function DashInput({ value }: { value: number[] }) {
  const [t, setT] = useState(value.join(" "));
  const [last, setLast] = useState(value);
  if (last !== value) { setLast(value); setT(value.join(" ")); }
  const commit = () => {
    const arr = t.split(/[\s,]+/).map(Number).filter((v) => !isNaN(v) && v >= 0);
    updateStyle((s) => { s.dash = arr.some((v) => v > 0) ? arr : []; }, "Patrón discontinuo");
  };
  return <input className="vs-text-input" placeholder={tt("p. ej. 6 3")} value={t} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />;
}

/* ---------------- Gradient ---------------- */
export function GradientPanel() {
  const st = useActiveStyle();
  const focus = useEd((s) => s.fillFocus);
  const p = st[focus];
  const [stopIdx, setStopIdx] = useState(0);
  const [ptIdx, setPtIdx] = useState(0);
  const isG = p.type === "linear" || p.type === "radial" || p.type === "conic";
  const base = paintColor(p);
  const make = (type: "linear" | "radial" | "conic" | "free") => {
    const stops: Stop[] = isG ? (p as { stops: Stop[] }).stops : [{ offset: 0, color: p.type === "solid" ? p.color : "#ffffff", opacity: 1 }, { offset: 1, color: "#1b1b1b", opacity: 1 }];
    if (type === "free") {
      const pts = p.type === "free" ? p.points : [
        { x: 0.15, y: 0.15, color: base === "#000000" ? "#f4b63f" : base }, { x: 0.85, y: 0.2, color: "#e5484d" },
        { x: 0.25, y: 0.85, color: "#3e63dd" }, { x: 0.8, y: 0.8, color: "#46a758" },
      ];
      return setPaint(focus, { type: "free", points: pts });
    }
    if (type === "conic") return setPaint(focus, { type, stops: stops.length > 2 ? stops : [...stops, { offset: 1, color: stops[0].color, opacity: stops[0].opacity }], cx: 0.5, cy: 0.5, angle: 0 });
    setPaint(focus, type === "linear" ? { type, stops, x1: 0, y1: 0.5, x2: 1, y2: 0.5 } : { type, stops, cx: 0.5, cy: 0.5, r: 0.5 });
  };
  const edit = (fn: (g: Extract<Paint, { stops: Stop[] }>) => void) => updateStyle((s) => { const g = s[focus]; if (g.type === "linear" || g.type === "radial" || g.type === "conic") fn(g); }, "Editar degradado");
  const editFree = (fn: (g: Extract<Paint, { type: "free" }>) => void) => updateStyle((s) => { const g = s[focus]; if (g.type === "free") fn(g); }, "Editar degradado libre");
  const stops = isG ? (p as { stops: Stop[] }).stops : [];
  const cur = stops[Math.min(stopIdx, stops.length - 1)];
  const fp = p.type === "free" ? p.points[Math.min(ptIdx, p.points.length - 1)] : null;
  const KINDS = [["linear", "Lineal"], ["radial", "Radial"], ["conic", "Angular"], ["free", "Libre"]] as const;
  return (
    <Section id="gradient" title={tt("Degradado")}>
      <div className="mb-2 flex flex-wrap gap-1">
        {KINDS.map(([k, l]) => <button key={k} className={`vs-seg ${p.type === k ? "is-active" : ""}`} onClick={() => make(k)}>{l}</button>)}
        {(isG || p.type === "free") && <button className="vs-seg" onClick={() => setPaint(focus, { type: "solid", color: base })}>{tt("Quitar")}</button>}
      </div>
      {isG ? (
        <div className="space-y-1.5">
          <div className="vs-grad-bar" style={{ background: `linear-gradient(90deg,${stops.map((s) => `${s.color} ${s.offset * 100}%`).join(",")})` }}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const off = (e.clientX - r.left) / r.width;
              edit((g) => { g.stops.push({ offset: off, color: cur?.color ?? "#888888", opacity: 1 }); g.stops.sort((a, b) => a.offset - b.offset); });
            }} title={tt("Clic para añadir un punto de color")}>
            {stops.map((s, i) => (
              <button key={i} className={`vs-grad-stop ${i === stopIdx ? "is-active" : ""}`} style={{ left: `${s.offset * 100}%`, background: s.color }} aria-label={tt("Punto {0}", i + 1)} onClick={(e) => { e.stopPropagation(); setStopIdx(i); }} />
            ))}
          </div>
          {cur && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input type="color" className="vs-color" aria-label={tt("Color del punto")} value={cur.color} onChange={(e) => edit((g) => { g.stops[stopIdx].color = e.target.value; })} />
              <Num label={tt("Pos")} value={Math.round(cur.offset * 100)} min={0} max={100} suffix="%" width={80} onChange={(v) => edit((g) => { g.stops[stopIdx].offset = v / 100; })} />
              <Num label={tt("Opac")} value={Math.round(cur.opacity * 100)} min={0} max={100} suffix="%" width={84} onChange={(v) => edit((g) => { g.stops[stopIdx].opacity = v / 100; })} />
              <IconBtn title={tt("Eliminar punto")} disabled={stops.length <= 2} onClick={() => { edit((g) => { g.stops.splice(stopIdx, 1); }); setStopIdx(0); }}><Trash2 size={12} /></IconBtn>
            </div>
          )}
          {p.type === "linear" && <Num label={tt("Ángulo")} value={Math.round((Math.atan2(p.y2 - p.y1, p.x2 - p.x1) * 180) / Math.PI)} suffix="°" width={110}
            onChange={(v) => edit((g) => { if (g.type !== "linear") return; const a = (v * Math.PI) / 180; g.x1 = 0.5 - Math.cos(a) / 2; g.y1 = 0.5 - Math.sin(a) / 2; g.x2 = 0.5 + Math.cos(a) / 2; g.y2 = 0.5 + Math.sin(a) / 2; })} />}
          {p.type === "radial" && <Num label={tt("Radio")} value={Math.round(p.r * 100)} min={1} suffix="%" width={100} onChange={(v) => edit((g) => { if (g.type === "radial") g.r = v / 100; })} />}
          {p.type === "conic" && (
            <div className="flex flex-wrap gap-1.5">
              <Num label={tt("Ángulo")} value={p.angle} suffix="°" width={100} onChange={(v) => edit((g) => { if (g.type === "conic") g.angle = v; })} />
              <Num label={tt("Centro X")} value={Math.round(p.cx * 100)} suffix="%" width={100} onChange={(v) => edit((g) => { if (g.type === "conic") g.cx = v / 100; })} />
              <Num label={tt("Centro Y")} value={Math.round(p.cy * 100)} suffix="%" width={100} onChange={(v) => edit((g) => { if (g.type === "conic") g.cy = v / 100; })} />
            </div>
          )}
          <p className="vs-muted text-[10px]">{tt("Con la herramienta Degradado (G) arrastra los puntos sobre el objeto.")}</p>
        </div>
      ) : p.type === "free" ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {p.points.map((q, i) => (
              <button key={i} className={`vs-swatch vs-swatch-global ${i === ptIdx ? "is-linked" : ""}`} style={{ background: q.color }} aria-label={tt("Punto de color {0}", i + 1)} onClick={() => setPtIdx(i)} />
            ))}
            <IconBtn title={tt("Añadir punto de color")} onClick={() => { editFree((g) => { g.points.push({ x: 0.5, y: 0.5, color: fp?.color ?? "#ffffff" }); }); setPtIdx(p.points.length); }}><Plus size={12} /></IconBtn>
          </div>
          {fp && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input type="color" className="vs-color" aria-label={tt("Color del punto libre")} value={fp.color} onChange={(e) => editFree((g) => { g.points[ptIdx].color = e.target.value; })} />
              <Num label="X" value={Math.round(fp.x * 100)} suffix="%" width={80} onChange={(v) => editFree((g) => { g.points[ptIdx].x = v / 100; })} />
              <Num label="Y" value={Math.round(fp.y * 100)} suffix="%" width={80} onChange={(v) => editFree((g) => { g.points[ptIdx].y = v / 100; })} />
              <IconBtn title={tt("Eliminar punto")} disabled={p.points.length <= 2} onClick={() => { editFree((g) => { g.points.splice(ptIdx, 1); }); setPtIdx(0); }}><Trash2 size={12} /></IconBtn>
            </div>
          )}
          <p className="vs-muted text-[10px]">{tt("Los colores se mezclan suavemente según la distancia a cada punto. Con la herramienta Degradado (G) arrastra los puntos sobre el objeto.")}</p>
        </div>
      ) : <p className="vs-muted text-[11px]">{tt("Elige un tipo para aplicar un degradado al")} {focus === "fill" ? tt("relleno") : tt("trazo")}.</p>}
    </Section>
  );
}

/* ---------------- Patrón ---------------- */
const PATTERNS: [PatternKind, string][] = [["dots", tt("Puntos")], ["stripes", tt("Rayas")], ["grid", tt("Cuadrícula")], ["checker", tt("Damero")], ["waves", tt("Ondas")], ["symbol", tt("Símbolo")]];
export function PatternPanel() {
  const st = useActiveStyle();
  const focus = useEd((s) => s.fillFocus);
  const symbols = useEd((s) => s.doc.symbols) ?? [];
  const p = st[focus];
  const set = (kind: PatternKind) => {
    const prev = p.type === "pattern" ? p : null;
    if (kind === "symbol" && !symbols.length) return ed().notify(tt("Crea primero un símbolo (F8) para usarlo como motivo."), "error");
    setPaint(focus, { type: "pattern", kind, color: prev?.color ?? (paintColor(p) === "#000000" ? "#1b1b1b" : paintColor(p)), bg: prev?.bg, size: kind === "symbol" ? 50 : prev?.kind !== "symbol" && prev ? prev.size : 12, angle: prev?.angle ?? 0, ref: kind === "symbol" ? prev?.ref ?? symbols[0].id : undefined });
  };
  const edit = (fn: (g: Extract<Paint, { type: "pattern" }>) => void) => updateStyle((s) => { const g = s[focus]; if (g.type === "pattern") fn(g); }, "Editar patrón");
  return (
    <Section id="pattern" title={tt("Patrón")}>
      <div className="mb-2 flex flex-wrap gap-1">
        {PATTERNS.map(([k, l]) => <button key={k} className={`vs-seg ${p.type === "pattern" && p.kind === k ? "is-active" : ""}`} onClick={() => set(k)}>{l}</button>)}
        {p.type === "pattern" && <button className="vs-seg" onClick={() => setPaint(focus, { type: "solid", color: p.color })}>{tt("Quitar")}</button>}
      </div>
      {p.type === "pattern" ? (
        <div className="space-y-1.5 text-[11px]">
          {p.kind === "symbol" ? (
            <select className="vs-select w-full" aria-label={tt("Símbolo del patrón")} value={p.ref} onChange={(e) => edit((g) => { g.ref = e.target.value; })}>
              {symbols.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          ) : (
            <label className="flex items-center gap-2"><span className="vs-muted w-12">{tt("Motivo")}</span>
              <input type="color" className="vs-color" aria-label={tt("Color del motivo")} value={p.color} onChange={(e) => edit((g) => { g.color = e.target.value; })} />
            </label>
          )}
          <label className="flex items-center gap-2"><span className="vs-muted w-12">{tt("Fondo")}</span>
            <input type="checkbox" checked={!!p.bg} aria-label={tt("Fondo del patrón")} onChange={(e) => edit((g) => { if (e.target.checked) g.bg = "#ffffff"; else delete g.bg; })} />
            {p.bg && <input type="color" className="vs-color" aria-label={tt("Color de fondo del patrón")} value={p.bg} onChange={(e) => edit((g) => { g.bg = e.target.value; })} />}
          </label>
          <div className="flex flex-wrap gap-1.5">
            <Num label={p.kind === "symbol" ? tt("Escala") : tt("Tamaño")} value={p.size} min={p.kind === "symbol" ? 1 : 0.5} suffix={p.kind === "symbol" ? "%" : "pt"} width={110} onChange={(v) => edit((g) => { g.size = v; })} />
            <Num label={tt("Ángulo")} value={p.angle} suffix="°" width={100} onChange={(v) => edit((g) => { g.angle = v; })} />
          </div>
        </div>
      ) : <p className="vs-muted text-[11px]">{tt("Rellena con un motivo que se repite. «Símbolo» usa uno de tus símbolos como motivo.")}</p>}
    </Section>
  );
}

/* ---------------- Align & Pathfinder ---------------- */
export function AlignPanel() {
  const [toAb, setToAb] = useState(false);
  const I = 14;
  return (
    <Section id="align" title={tt("Alinear")}>
      <div className="flex flex-wrap gap-0.5">
        <IconBtn title={tt("Alinear a la izquierda")} onClick={() => align("left", toAb)}><AlignStartVertical size={I} /></IconBtn>
        <IconBtn title={tt("Centrar horizontalmente")} onClick={() => align("hcenter", toAb)}><AlignCenterVertical size={I} /></IconBtn>
        <IconBtn title={tt("Alinear a la derecha")} onClick={() => align("right", toAb)}><AlignEndVertical size={I} /></IconBtn>
        <IconBtn title={tt("Alinear arriba")} onClick={() => align("top", toAb)}><AlignStartHorizontal size={I} /></IconBtn>
        <IconBtn title={tt("Centrar verticalmente")} onClick={() => align("vcenter", toAb)}><AlignCenterHorizontal size={I} /></IconBtn>
        <IconBtn title={tt("Alinear abajo")} onClick={() => align("bottom", toAb)}><AlignEndHorizontal size={I} /></IconBtn>
        <IconBtn title={tt("Distribuir centros horizontalmente (3+)")} onClick={() => distribute("h")}><AlignHorizontalSpaceAround size={I} /></IconBtn>
        <IconBtn title={tt("Distribuir centros verticalmente (3+)")} onClick={() => distribute("v")}><AlignVerticalSpaceAround size={I} /></IconBtn>
        <IconBtn title={tt("Mismo espacio horizontal entre objetos (3+)")} onClick={() => distributeSpacing("h")}><AlignHorizontalDistributeCenter size={I} /></IconBtn>
        <IconBtn title={tt("Mismo espacio vertical entre objetos (3+)")} onClick={() => distributeSpacing("v")}><AlignVerticalDistributeCenter size={I} /></IconBtn>
      </div>
      <label className="vs-check mt-1.5"><input type="checkbox" checked={toAb} onChange={(e) => setToAb(e.target.checked)} /> {tt("Alinear a la mesa de trabajo")}</label>
    </Section>
  );
}
export function PathfinderPanel() {
  return (
    <Section id="pathfinder" title={tt("Buscatrazos")}>
      <div className="flex gap-0.5">
        <IconBtn title={tt("Unir")} onClick={() => booleanSel("unite")}><Combine size={15} /></IconBtn>
        <IconBtn title={tt("Menos frente")} onClick={() => booleanSel("subtract")}><SquareMinus size={15} /></IconBtn>
        <IconBtn title={tt("Intersecar")} onClick={() => booleanSel("intersect")}><SquaresIntersect size={15} /></IconBtn>
        <IconBtn title={tt("Excluir")} onClick={() => booleanSel("exclude")}><SquaresExclude size={15} /></IconBtn>
      </div>
      <p className="vs-muted mt-1 text-[10px]">{tt("Geometría real (curvas y transformaciones incluidas). Texto e imágenes no participan.")}</p>
    </Section>
  );
}

/* ---------------- Layers ---------------- */
export function LayersPanel() {
  const doc = useEd((s) => s.doc);
  const [drag, setDrag] = useState<string | null>(null);
  return (
    <Section id="layers" title={tt("Capas")} actions={<IconBtn title={tt("Nueva capa")} onClick={addLayer}><Plus size={12} /></IconBtn>}>
      <ul className="vs-layers" role="tree" aria-label={tt("Capas")}>
        {[...doc.layers].reverse().map((l) => (
          <LayerRow key={l.id} layerId={l.id} drag={drag} setDrag={setDrag} />
        ))}
      </ul>
    </Section>
  );
}

function rename(id: string, name: string, isLayer: boolean) {
  ed().commit("Renombrar", (d) => {
    if (isLayer) { const l = d.layers.find((x) => x.id === id); if (l) l.name = name; }
    else { const f = find(d as Doc, id); if (f) f.node.name = name; }
  });
}

export function NameEdit({ name, onDone }: { name: string; onDone: (v: string | null) => void }) {
  const [v, setV] = useState(name);
  return <input autoFocus className="vs-text-input h-5 flex-1" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => onDone(v.trim() || null)} onKeyDown={(e) => { if (e.key === "Enter") onDone(v.trim() || null); if (e.key === "Escape") onDone(null); e.stopPropagation(); }} />;
}

function LayerRow({ layerId, drag, setDrag }: { layerId: string; drag: string | null; setDrag: (s: string | null) => void }) {
  const doc = useEd((s) => s.doc);
  const l = doc.layers.find((x) => x.id === layerId)!;
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const active = doc.activeLayer === l.id;
  const idx = doc.layers.indexOf(l);
  return (
    <li role="treeitem" aria-expanded={open}>
      <div className={`vs-layer-row vs-layer-top ${active ? "is-active" : ""}`} style={{ ["--layer-color" as string]: l.color }}
        onClick={() => ed().commit("Capa activa", (d) => { d.activeLayer = l.id; })}
        onDragOver={(e) => drag && e.preventDefault()}
        onDrop={() => { if (drag) { ed().commit("Mover a capa", (d) => moveNodeTo(d as Doc, drag, l.id, "inside")); setDrag(null); } }}>
        <IconBtn title={l.visible ? tt("Ocultar capa") : tt("Mostrar capa")} onClick={() => ed().commit("Visibilidad de capa", (d) => { const x = d.layers[idx]; x.visible = !x.visible; })}>{l.visible ? <Eye size={12} /> : <EyeOff size={12} />}</IconBtn>
        <IconBtn title={l.locked ? tt("Desbloquear capa") : tt("Bloquear capa")} onClick={() => ed().commit("Bloqueo de capa", (d) => { const x = d.layers[idx]; x.locked = !x.locked; })}>{l.locked ? <Lock size={12} /> : <Unlock size={12} className="opacity-30" />}</IconBtn>
        <button className="vs-tree-caret" aria-label={open ? tt("Contraer") : tt("Expandir")} onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>{open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}</button>
        <span className="vs-layer-swatch" />
        {editing ? <NameEdit name={l.name} onDone={(v) => { if (v) rename(l.id, v, true); setEditing(false); }} /> : <span className="flex-1 truncate font-medium" onDoubleClick={() => setEditing(true)} title={tt("Doble clic para renombrar")}>{l.name}</span>}
        <IconBtn title={tt("Subir capa")} disabled={idx === doc.layers.length - 1} onClick={() => ed().commit("Reordenar capa", (d) => { const [x] = d.layers.splice(idx, 1); d.layers.splice(idx + 1, 0, x); })}>▲</IconBtn>
        <IconBtn title={tt("Bajar capa")} disabled={idx === 0} onClick={() => ed().commit("Reordenar capa", (d) => { const [x] = d.layers.splice(idx, 1); d.layers.splice(idx - 1, 0, x); })}>▼</IconBtn>
        <IconBtn title={tt("Eliminar capa")} disabled={doc.layers.length <= 1} onClick={() => ed().commit("Eliminar capa", (d) => { d.layers.splice(idx, 1); if (d.activeLayer === l.id) d.activeLayer = d.layers[0].id; })}><Trash2 size={11} /></IconBtn>
      </div>
      {open && (
        <ul role="group">
          {[...l.children].reverse().map((n) => <NodeRow key={n.id} n={n} depth={1} drag={drag} setDrag={setDrag} color={l.color} />)}
        </ul>
      )}
    </li>
  );
}

function NodeRow({ n, depth, drag, setDrag, color }: { n: Node; depth: number; drag: string | null; setDrag: (s: string | null) => void; color: string }) {
  const sel = useEd((s) => s.selection);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [over, setOver] = useState<"before" | "after" | "inside" | null>(null);
  const selected = sel.includes(n.id);
  const toggle = (key: "visible" | "locked") => ed().commit(key === "visible" ? "Visibilidad" : "Bloqueo", (d) => { const f = find(d as Doc, n.id); if (f) (f.node as Node)[key] = !f.node[key]; });
  return (
    <li role="treeitem" aria-selected={selected}>
      <div
        className={`vs-layer-row ${selected ? "is-selected" : ""} ${over ? `drop-${over}` : ""}`}
        style={{ paddingLeft: depth * 12, ["--layer-color" as string]: color }}
        draggable={!editing}
        onDragStart={(e) => { setDrag(n.id); e.dataTransfer.effectAllowed = "move"; }}
        onDragEnd={() => setDrag(null)}
        onDragOver={(e) => {
          if (!drag || drag === n.id) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          const y = (e.clientY - r.top) / r.height;
          setOver(n.type === "group" && y > 0.3 && y < 0.7 ? "inside" : y < 0.5 ? "before" : "after");
        }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => { e.stopPropagation(); if (drag && over) ed().commit("Reordenar", (d) => moveNodeTo(d as Doc, drag, n.id, over)); setOver(null); setDrag(null); }}
        onClick={(e) => {
          const st = ed();
          if (e.shiftKey || e.metaKey || e.ctrlKey) st.select(selected ? st.selection.filter((x) => x !== n.id) : [...st.selection, n.id]);
          else st.select([n.id]);
        }}
      >
        <IconBtn title={n.visible ? tt("Ocultar") : tt("Mostrar")} onClick={() => toggle("visible")}>{n.visible ? <Eye size={11} /> : <EyeOff size={11} />}</IconBtn>
        <IconBtn title={n.locked ? tt("Desbloquear") : tt("Bloquear")} onClick={() => toggle("locked")}>{n.locked ? <Lock size={11} /> : <Unlock size={11} className="opacity-25" />}</IconBtn>
        {n.type === "group" ? <button className="vs-tree-caret" aria-label={open ? tt("Contraer") : tt("Expandir")} onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>{open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}</button> : <span className="w-[14px]" />}
        <span className="vs-node-type" title={TYPE_NAMES[n.type]}>{n.type === "group" ? (n.clip ? "◩" : <LayersIcon size={10} />) : (() => { const I = TYPE_ICONS[n.type]; return <I size={10} />; })()}</span>
        {editing ? <NameEdit name={n.name} onDone={(v) => { if (v) rename(n.id, v, false); setEditing(false); }} /> : <span className="flex-1 truncate" onDoubleClick={() => setEditing(true)} title={tt("Doble clic para renombrar · arrastra para reordenar")}>{n.name}</span>}
        {selected && <span className="vs-sel-dot" />}
      </div>
      {open && n.type === "group" && (
        <ul role="group">{[...n.children].reverse().map((c) => <NodeRow key={c.id} n={c} depth={depth + 1} drag={drag} setDrag={setDrag} color={color} />)}</ul>
      )}
    </li>
  );
}

/* ---------------- Artboards ---------------- */
export function ArtboardsPanel() {
  const doc = useEd((s) => s.doc);
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <Section id="artboards" title={tt("Mesas de trabajo")} actions={<IconBtn title={tt("Nueva mesa de trabajo")} onClick={() => addArtboard()}><Plus size={12} /></IconBtn>}>
      <ul className="space-y-1">
        {doc.artboards.map((a, i) => (
          <li key={a.id} className={`vs-ab-row ${a.id === doc.activeArtboard ? "is-active" : ""}`} onClick={() => ed().commit("Activar mesa", (d) => { d.activeArtboard = a.id; })}>
            <span className="vs-muted w-4 text-right">{i + 1}</span>
            {editing === a.id ? <NameEdit name={a.name} onDone={(v) => { if (v) ed().commit("Renombrar mesa", (d) => { d.artboards[i].name = v; }); setEditing(null); }} /> : <span className="flex-1 truncate" onDoubleClick={() => setEditing(a.id)} title={tt("Doble clic para renombrar")}>{a.name}</span>}
            <Num value={a.w} min={1} width={52} title={tt("Anchura")} onChange={(v) => ed().commit("Tamaño de mesa", (d) => { d.artboards[i].w = v; })} />
            <Num value={a.h} min={1} width={52} title={tt("Altura")} onChange={(v) => ed().commit("Tamaño de mesa", (d) => { d.artboards[i].h = v; })} />
            <IconBtn title={tt("Duplicar mesa")} onClick={() => duplicateArtboard(a.id)}><Copy size={11} /></IconBtn>
            <IconBtn title={tt("Eliminar mesa (no borra el arte)")} onClick={() => deleteArtboard(a.id)}><Trash2 size={11} /></IconBtn>
          </li>
        ))}
      </ul>
      <LayoutGridEditor />
    </Section>
  );
}

/** Rejilla de columnas de la mesa activa (para maquetar; los objetos se ajustan a sus bordes). */
function LayoutGridEditor() {
  const doc = useEd((s) => s.doc);
  const i = doc.artboards.findIndex((a) => a.id === doc.activeArtboard);
  const a = doc.artboards[i];
  if (!a) return null;
  const g = a.layout;
  const set = (p: Partial<NonNullable<typeof g>>) => ed().commit("Rejilla de columnas", (d) => { const ab = d.artboards[i]; ab.layout = { ...(ab.layout ?? { cols: 12, rows: 0, gutter: 20, margin: 40 }), ...p }; });
  return (
    <div className="mt-2 space-y-1.5 border-t border-border pt-2 text-[11px]">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={!!g} onChange={(e) => (e.target.checked ? set({}) : ed().commit("Quitar rejilla", (d) => { delete d.artboards[i].layout; }))} />
        {tt("Rejilla de columnas en «")}{a.name}»
      </label>
      {g && (
        <div className="grid grid-cols-2 gap-1.5">
          <Num label={tt("Columnas")} value={g.cols} min={1} max={48} precision={0} width={100} onChange={(v) => set({ cols: Math.round(v) })} />
          <Num label={tt("Filas")} value={g.rows} min={0} max={48} precision={0} width={100} onChange={(v) => set({ rows: Math.round(v) })} />
          <Num label={tt("Medianil")} title={tt("Separación entre columnas")} value={g.gutter} min={0} suffix="pt" width={100} onChange={(v) => set({ gutter: v })} />
          <Num label={tt("Margen")} title={tt("Margen de la rejilla")} value={g.margin} min={0} suffix="pt" width={100} onChange={(v) => set({ margin: v })} />
        </div>
      )}
      {g && <p className="vs-muted text-[10px]">{tt("Se ve con las guías activadas (Ver › Guías) y no se exporta.")}</p>}
    </div>
  );
}

/* ---------------- History ---------------- */
export function HistoryPanel() {
  const past = useEd((s) => s.past);
  const future = useEd((s) => s.future);
  const last = useEd((s) => s.lastLabel);
  return (
    <Section id="history" title={tt("Historial")}>
      <ol className="vs-history">
        {past.slice(-40).map((h, i, arr) => (
          <li key={i}><button onClick={() => ed().jumpTo(past.length - arr.length + i)}>{tt(h.label)}</button></li>
        ))}
        <li className="is-current">{tt(last)}</li>
        {future.map((h, i) => <li key={`f${i}`} className="is-future"><button onClick={() => { for (let k = 0; k <= i; k++) ed().redo(); }}>{tt(h.label)}</button></li>)}
      </ol>
    </Section>
  );
}

export function RightPanels({ className = "" }: { className?: string }) {
  void styledSelection;
  void isStyled;
  return (
    <aside className={`vs-panels ${className}`} aria-label={tt("Paneles")}>
      <PropertiesPanel />
      <LayersPanel />
      <StylesPanel />
      <SymbolsPanel />
      <ColorPanel />
      <StrokePanel />
      <EffectsPanel />
      <GradientPanel />
      <PatternPanel />
      <AlignPanel />
      <PathfinderPanel />
      <ArtboardsPanel />
      <HistoryPanel />
    </aside>
  );
}
