import { useMemo, useState } from "react";
import { blendSel, collectColors, hexToHsl, hslToHex, recolor, repeatSel, traceImage, type RepeatOpts } from "./creative";
import { selectionBounds } from "./ops";
import { ed, useEd } from "./store";
import { HexInput, Num } from "./ui";

import { tt } from "@/suite/i18n";
const Actions = ({ close, run, label, busy, disabled }: { close: () => void; run: () => void; label: string; busy?: boolean; disabled?: boolean }) => (
  <div className="flex justify-end gap-2 pt-1">
    <button className="vs-btn" onClick={close}>{tt("Cancelar")}</button>
    <button className="vs-btn is-primary" disabled={busy || disabled} onClick={run}>{busy ? tt("Procesando…") : label}</button>
  </div>
);

export function RepeatDlg({ close }: { close: () => void }) {
  const doc = useEd((s) => s.doc);
  const sel = useEd((s) => s.selection);
  const b = selectionBounds(doc, sel);
  const [mode, setMode] = useState<RepeatOpts["mode"]>("radial");
  const [count, setCount] = useState(8);
  const [radius, setRadius] = useState(() => Math.round((b?.h ?? 100) * 1.2));
  const [rotate, setRotate] = useState(true);
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [gx, setGx] = useState(10);
  const [gy, setGy] = useState(10);
  const [axis, setAxis] = useState<"v" | "h">("v");
  const [gap, setGap] = useState(0);
  const run = () => {
    repeatSel(mode === "radial" ? { mode, count, radius, rotate } : mode === "grid" ? { mode, rows, cols, gx, gy } : { mode, axis, gap });
    close();
  };
  if (!sel.length) return <p className="text-[12px]">{tt("Selecciona primero los objetos que quieres repetir.")}</p>;
  return (
    <div className="space-y-3 text-[12px]">
      <div className="flex gap-1">
        {([["radial", tt("Radial")], ["grid", tt("Cuadrícula")], ["mirror", tt("Espejo")]] as const).map(([m, l]) => <button key={m} className={`vs-seg ${mode === m ? "is-active" : ""}`} onClick={() => setMode(m)}>{l}</button>)}
      </div>
      {mode === "radial" && (
        <div className="flex flex-wrap items-center gap-2">
          <Num label={tt("Copias")} value={count} min={2} max={360} precision={0} width={110} onChange={(v) => setCount(Math.round(v))} />
          <Num label={tt("Radio")} value={radius} min={0} width={120} suffix="pt" onChange={setRadius} />
          <label className="flex items-center gap-1"><input type="checkbox" checked={rotate} onChange={(e) => setRotate(e.target.checked)} /> {tt("Girar las copias")}</label>
          <p className="vs-muted w-full text-[11px]">{tt("Las copias giran alrededor de un punto situado a «Radio» por debajo del centro de la selección.")}</p>
        </div>
      )}
      {mode === "grid" && (
        <div className="grid grid-cols-2 gap-2">
          <Num label={tt("Filas")} value={rows} min={1} max={100} precision={0} width={120} onChange={(v) => setRows(Math.round(v))} />
          <Num label={tt("Columnas")} value={cols} min={1} max={100} precision={0} width={120} onChange={(v) => setCols(Math.round(v))} />
          <Num label={tt("Hueco X")} value={gx} width={120} suffix="pt" onChange={setGx} />
          <Num label={tt("Hueco Y")} value={gy} width={120} suffix="pt" onChange={setGy} />
        </div>
      )}
      {mode === "mirror" && (
        <div className="flex flex-wrap items-center gap-2">
          <button className={`vs-seg ${axis === "v" ? "is-active" : ""}`} onClick={() => setAxis("v")}>{tt("Eje vertical (a la derecha)")}</button>
          <button className={`vs-seg ${axis === "h" ? "is-active" : ""}`} onClick={() => setAxis("h")}>{tt("Eje horizontal (debajo)")}</button>
          <Num label={tt("Separación")} value={gap} width={130} suffix="pt" onChange={setGap} />
        </div>
      )}
      <Actions close={close} run={run} label={tt("Repetir")} />
    </div>
  );
}

export function BlendDlg({ close }: { close: () => void }) {
  const [steps, setSteps] = useState(6);
  const sel = useEd((s) => s.selection);
  return (
    <div className="space-y-3 text-[12px]">
      <p className="vs-muted">{tt("Crea formas intermedias entre los dos objetos seleccionados, mezclando su forma, color, grosor de trazo y opacidad.")}</p>
      {sel.length !== 2 && <p className="text-destructive">{tt("Selecciona exactamente dos formas o trazados.")}</p>}
      <Num label={tt("Pasos")} value={steps} min={1} max={200} precision={0} width={120} onChange={(v) => setSteps(Math.round(v))} />
      <Actions close={close} run={() => { blendSel(steps); close(); }} label={tt("Fusionar")} disabled={sel.length !== 2} />
    </div>
  );
}

export function RecolorDlg({ close }: { close: () => void }) {
  const doc = useEd((s) => s.doc);
  const sel = useEd((s) => s.selection);
  const colors = useMemo(() => collectColors(doc, sel).slice(0, 40), [doc, sel]);
  const [map, setMap] = useState<Record<string, string>>({});
  const [hue, setHue] = useState(0);
  const target = (c: string) => {
    const base = map[c] ?? c;
    if (!hue) return base;
    const [h, s, l] = hexToHsl(base);
    return hslToHex(h + hue, s, l);
  };
  const quick = (fn: (h: number, s: number, l: number) => [number, number, number]) =>
    setMap(Object.fromEntries(colors.map((c) => { const [h, s, l] = hexToHsl(map[c] ?? c); return [c, hslToHex(...fn(h, s, l))]; })));
  const run = () => { recolor(Object.fromEntries(colors.map((c) => [c, target(c)]).filter(([a, b]) => a !== b))); close(); };
  return (
    <div className="space-y-3 text-[12px]">
      <p className="vs-muted">{sel.length ? tt("Colores de la selección") : tt("Colores de todo el documento")} ({colors.length}{tt("). Cambia cualquiera y se sustituye en todos los objetos a la vez.")}</p>
      <div className="max-h-[40vh] space-y-1 overflow-auto pr-1">
        {colors.map((c) => (
          <div key={c} className="flex items-center gap-2">
            <span className="size-6 shrink-0 rounded border border-border" style={{ background: c }} title={c} />
            <span aria-hidden>→</span>
            <span className="size-6 shrink-0 rounded border border-border" style={{ background: target(c) }} />
            <div className="flex-1"><HexInput value={map[c] ?? c} onChange={(v) => setMap({ ...map, [c]: v })} /></div>
          </div>
        ))}
      </div>
      <Num label={tt("Girar tono")} value={hue} min={-180} max={180} suffix="°" width={140} onChange={setHue} />
      <div className="flex flex-wrap gap-1">
        <button className="vs-seg" onClick={() => quick((h, _s, l) => [h, 0, l])}>{tt("Escala de grises")}</button>
        <button className="vs-seg" onClick={() => quick((h, s, l) => [h + 180, s, l])}>{tt("Complementarios")}</button>
        <button className="vs-seg" onClick={() => quick((h, s, l) => [h, s, 1 - l])}>{tt("Invertir luz")}</button>
        <button className="vs-seg" onClick={() => quick((h, s, l) => [h, Math.min(1, s * 1.3), l])}>{tt("Más saturado")}</button>
        <button className="vs-seg" onClick={() => { setMap({}); setHue(0); }}>{tt("Restablecer")}</button>
      </div>
      <Actions close={close} run={run} label={tt("Aplicar")} />
    </div>
  );
}

export function TraceDlg({ close }: { close: () => void }) {
  const doc = useEd((s) => s.doc);
  const sel = useEd((s) => s.selection);
  const isImg = sel.length === 1 && (() => { let ok = false; for (const l of doc.layers) { const rec = (ns: typeof l.children) => ns.forEach((n) => { if (n.id === sel[0] && n.type === "image") ok = true; if (n.type === "group") rec(n.children); }); rec(l.children); } return ok; })();
  const [colors, setColors] = useState(8);
  const [detail, setDetail] = useState(6);
  const [smooth, setSmooth] = useState(1);
  const [ignoreWhite, setIgnoreWhite] = useState(true);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { await traceImage({ colors, detail, smooth, ignoreWhite }); close(); } catch (e) { ed().notify((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3 text-[12px]">
      <p className="vs-muted">{tt("Convierte una imagen (foto, dibujo escaneado, logotipo) en trazados vectoriales de colores.")}</p>
      {!isImg && <p className="text-destructive">{tt("Selecciona una imagen colocada (Archivo › Colocar imagen).")}</p>}
      <div className="flex flex-wrap gap-1">
        <button className="vs-seg" onClick={() => { setColors(2); setDetail(6); setSmooth(0); }}>{tt("Blanco y negro")}</button>
        <button className="vs-seg" onClick={() => { setColors(6); setDetail(5); setSmooth(2); }}>{tt("Logotipo")}</button>
        <button className="vs-seg" onClick={() => { setColors(16); setDetail(8); setSmooth(1); }}>{tt("Ilustración")}</button>
        <button className="vs-seg" onClick={() => { setColors(32); setDetail(10); setSmooth(0); setIgnoreWhite(false); }}>{tt("Foto (detallada)")}</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Num label={tt("Colores")} value={colors} min={2} max={32} precision={0} width={130} onChange={(v) => setColors(Math.round(v))} />
        <Num label={tt("Detalle")} value={detail} min={0} max={10} precision={0} width={130} onChange={(v) => setDetail(Math.round(v))} />
        <Num label={tt("Suavizado")} value={smooth} min={0} max={5} precision={0} width={130} onChange={(v) => setSmooth(Math.round(v))} />
        <label className="flex items-center gap-1"><input type="checkbox" checked={ignoreWhite} onChange={(e) => setIgnoreWhite(e.target.checked)} /> {tt("Ignorar el blanco")}</label>
      </div>
      <Actions close={close} run={() => void run()} label={tt("Vectorizar")} busy={busy} disabled={!isImg} />
    </div>
  );
}
