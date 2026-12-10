/** Cuadros de diálogo de Cajal: notas, funciones, configurar página, ordenar, quitar duplicados, texto en columnas y atajos. */
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { locale, tt } from "@/suite/i18n";
import { mod } from "@/suite/shell/menu";
import { CATEGORIES, FUNCTIONS, type FnCat, type FnInfo } from "../lib/fninfo";
import { colName, parseRange, type PrintSetup } from "../lib/model";

const es = () => locale().startsWith("es");
const Actions = ({ children }: { children: React.ReactNode }) => <div className="st-dialog-actions">{children}</div>;

/* ───────────── Nota ───────────── */

export function NoteDialog({ cell, value, onSave, onClose }: { cell: string; value: string; onSave: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(value);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-md">
        <DialogTitle>{tt("Nota en {0}", cell)}</DialogTitle>
        <DialogDescription className="sr-only">{tt("Escribe una nota para la celda. Se ve al pasar el ratón por encima.")}</DialogDescription>
        <textarea className="st-input cj-textarea" rows={5} autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { onSave(text); onClose(); } }} />
        <Actions>
          {value && <button type="button" className="st-action" onClick={() => { onSave(""); onClose(); }}>{tt("Eliminar nota")}</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
          <button type="button" className="st-action is-primary" onClick={() => { onSave(text); onClose(); }}>{tt("Guardar")}</button>
        </Actions>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Funciones ───────────── */

export const fnName = (f: FnInfo) => (es() ? f.es : f.en);
export const fnArgs = (f: FnInfo) => (es() ? f.args[0] : f.args[1].replace(/,/g, ","));
export const fnDesc = (f: FnInfo) => (es() ? f.desc[0] : f.desc[1]);

export function FunctionsDialog({ onInsert, onClose }: { onInsert: (name: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<FnCat | "all">("all");
  const [pick, setPick] = useState<FnInfo | null>(null);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return FUNCTIONS.filter((f) => (cat === "all" || f.cat === cat) && (!t || f.es.toLowerCase().includes(t) || f.en.toLowerCase().includes(t) || fnDesc(f).toLowerCase().includes(t)))
      .sort((a, b) => { const score = (f: FnInfo) => (!t ? 0 : f.es.toLowerCase().startsWith(t) || f.en.toLowerCase().startsWith(t) ? 0 : f.es.toLowerCase().includes(t) || f.en.toLowerCase().includes(t) ? 1 : 2); return score(a) - score(b) || fnName(a).localeCompare(fnName(b)); });
  }, [q, cat]);
  const cur = pick && list.includes(pick) ? pick : list[0] ?? null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog cj-fn-dialog max-w-3xl">
        <DialogTitle>{tt("Insertar función")}</DialogTitle>
        <DialogDescription className="sr-only">{tt("Busca una función por su nombre o por lo que hace.")}</DialogDescription>
        <div className="cj-fn-search"><Search size={15} /><input className="st-input" autoFocus placeholder={tt("Buscar por nombre o descripción…")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && cur) { onInsert(fnName(cur)); onClose(); } }} /></div>
        <div className="cj-fn-body">
          <div className="cj-fmt-cats" role="listbox" aria-label={tt("Categoría")}>
            <button type="button" role="option" aria-selected={cat === "all"} className={cat === "all" ? "is-on" : undefined} onClick={() => setCat("all")}>{tt("Todas")} <span>{FUNCTIONS.length}</span></button>
            {CATEGORIES.map((c) => <button key={c.id} type="button" role="option" aria-selected={cat === c.id} className={cat === c.id ? "is-on" : undefined} onClick={() => setCat(c.id)}>{es() ? c.es : c.en} <span>{FUNCTIONS.filter((f) => f.cat === c.id).length}</span></button>)}
          </div>
          <div className="cj-fn-list" role="listbox" aria-label={tt("Funciones")}>
            {list.map((f) => (
              <button key={f.en} type="button" role="option" aria-selected={f === cur} className={f === cur ? "is-on" : undefined} onClick={() => setPick(f)} onDoubleClick={() => { onInsert(fnName(f)); onClose(); }}>
                <strong>{fnName(f)}</strong><span>{fnDesc(f)}</span>
              </button>
            ))}
            {!list.length && <p className="cj-hint" style={{ padding: 12 }}>{tt("No hay funciones que coincidan.")}</p>}
          </div>
        </div>
        {cur && (
          <div className="cj-fn-detail">
            <code>{fnName(cur)}({fnArgs(cur)})</code>
            <p>{fnDesc(cur)}</p>
            {es() ? <p className="cj-hint">{tt("En inglés: {0}. Separa los argumentos con «;».", cur.en)}</p> : <p className="cj-hint">{tt("En español: {0}.", cur.es)}</p>}
          </div>
        )}
        <Actions>
          <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
          <button type="button" className="st-action is-primary" disabled={!cur} onClick={() => { if (cur) { onInsert(fnName(cur)); onClose(); } }}>{tt("Insertar")}</button>
        </Actions>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Configurar página ───────────── */

export function PageSetupDialog({ value, selection, onSave, onPrint, onClose }: { value: PrintSetup; selection: string; onSave: (v: PrintSetup) => void; onPrint: (v: PrintSetup) => void; onClose: () => void }) {
  const [v, setV] = useState<PrintSetup>({ ...value });
  const set = (p: Partial<PrintSetup>) => setV((x) => ({ ...x, ...p }));
  const areaOk = !v.area || !!parseRange(v.area);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-lg">
        <DialogTitle>{tt("Configurar página")}</DialogTitle>
        <DialogDescription className="sr-only">{tt("Orientación, escala, márgenes y lo que se imprime de esta hoja.")}</DialogDescription>
        <div className="cj-setup">
          <div className="cj-seg" role="radiogroup" aria-label={tt("Orientación")}>
            <button type="button" role="radio" aria-checked={!v.landscape} className={!v.landscape ? "is-on" : undefined} onClick={() => set({ landscape: false })}>{tt("Vertical")}</button>
            <button type="button" role="radio" aria-checked={!!v.landscape} className={v.landscape ? "is-on" : undefined} onClick={() => set({ landscape: true })}>{tt("Horizontal")}</button>
          </div>
          <label className="st-field">{tt("Escala")}
            <select className="st-select" value={v.fit ?? "none"} onChange={(e) => set({ fit: e.target.value as PrintSetup["fit"] })}>
              <option value="none">{tt("Tamaño real")}</option>
              <option value="width">{tt("Ajustar al ancho de la página")}</option>
              <option value="page">{tt("Ajustar a una página")}</option>
            </select>
          </label>
          <label className="st-field">{tt("Márgenes")}
            <select className="st-select" value={v.margins ?? "normal"} onChange={(e) => set({ margins: e.target.value as PrintSetup["margins"] })}>
              <option value="normal">{tt("Normales")}</option><option value="narrow">{tt("Estrechos")}</option><option value="wide">{tt("Anchos")}</option>
            </select>
          </label>
          <label className="st-field">{tt("Área de impresión")}
            <span className="cj-row"><input className="st-input" value={v.area ?? ""} placeholder={tt("Todo lo usado")} aria-invalid={!areaOk} onChange={(e) => set({ area: e.target.value.toUpperCase() || undefined })} />
              <button type="button" className="st-action" onClick={() => set({ area: selection })}>{tt("Usar la selección")}</button></span>
          </label>
          <label className="st-field">{tt("Filas que se repiten arriba")}
            <input className="st-input" type="number" min={0} max={50} value={v.repeat ?? 0} onChange={(e) => set({ repeat: Math.max(0, Math.min(50, Number(e.target.value) || 0)) || undefined })} />
          </label>
          <label className="st-field">{tt("Encabezado")}<input className="st-input" value={v.header ?? ""} placeholder={tt("Texto en la parte superior de cada página")} onChange={(e) => set({ header: e.target.value || undefined })} /></label>
          <label className="st-field">{tt("Pie de página")}<input className="st-input" value={v.footer ?? ""} placeholder={tt("Escribe {0} y {1} para numerar", es() ? "{página}" : "{page}", es() ? "{páginas}" : "{pages}")} onChange={(e) => set({ footer: e.target.value || undefined })} /></label>
          <div className="cj-checks">
            <label><input type="checkbox" checked={!!v.grid} onChange={(e) => set({ grid: e.target.checked })} /> {tt("Imprimir la cuadrícula")}</label>
            <label><input type="checkbox" checked={!!v.headings} onChange={(e) => set({ headings: e.target.checked })} /> {tt("Imprimir los encabezados de filas y columnas")}</label>
            <label><input type="checkbox" checked={!!v.center} onChange={(e) => set({ center: e.target.checked })} /> {tt("Centrar en la página")}</label>
          </div>
        </div>
        <Actions>
          <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
          <button type="button" className="st-action" disabled={!areaOk} onClick={() => { onSave(v); onClose(); }}>{tt("Guardar")}</button>
          <button type="button" className="st-action is-primary" disabled={!areaOk} onClick={() => { onSave(v); onPrint(v); onClose(); }}>{tt("Imprimir")}</button>
        </Actions>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Ordenar por varias columnas ───────────── */

export type SortKey = { col: number; asc: boolean };
export function SortDialog({ cols, headers, header: header0, onSort, onClose }: { cols: [number, number]; headers: string[]; header: boolean; onSort: (keys: SortKey[], header: boolean) => void; onClose: () => void }) {
  const [header, setHeader] = useState(header0);
  const [keys, setKeys] = useState<SortKey[]>([{ col: cols[0], asc: true }]);
  const label = (c: number) => (header && headers[c - cols[0]] ? headers[c - cols[0]] : tt("Columna {0}", colName(c)));
  const options = Array.from({ length: cols[1] - cols[0] + 1 }, (_, i) => cols[0] + i);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-lg">
        <DialogTitle>{tt("Ordenar rango")}</DialogTitle>
        <DialogDescription className="sr-only">{tt("Ordena las filas por una o varias columnas.")}</DialogDescription>
        <div className="cj-checks"><label><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> {tt("La primera fila es una cabecera")}</label></div>
        <div className="cj-sort-keys">
          {keys.map((k, i) => (
            <div key={i} className="cj-row">
              <span className="cj-sort-lbl">{i === 0 ? tt("Ordenar por") : tt("Luego por")}</span>
              <select className="st-select" value={k.col} onChange={(e) => setKeys(keys.map((x, j) => (j === i ? { ...x, col: Number(e.target.value) } : x)))}>{options.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select>
              <select className="st-select" value={k.asc ? "a" : "d"} onChange={(e) => setKeys(keys.map((x, j) => (j === i ? { ...x, asc: e.target.value === "a" } : x)))}>
                <option value="a">{tt("De A a Z / menor a mayor")}</option><option value="d">{tt("De Z a A / mayor a menor")}</option>
              </select>
              {i > 0 && <button type="button" className="st-action" aria-label={tt("Quitar")} onClick={() => setKeys(keys.filter((_, j) => j !== i))}>×</button>}
            </div>
          ))}
        </div>
        {keys.length < 4 && options.length > keys.length && <button type="button" className="cj-add" onClick={() => setKeys([...keys, { col: options.find((c) => !keys.some((k) => k.col === c)) ?? cols[0], asc: true }])}>+ {tt("Añadir otro nivel")}</button>}
        <Actions>
          <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
          <button type="button" className="st-action is-primary" onClick={() => { onSort(keys, header); onClose(); }}>{tt("Ordenar")}</button>
        </Actions>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Quitar duplicados ───────────── */

export function DedupeDialog({ cols, headers, header: header0, onApply, onClose }: { cols: [number, number]; headers: string[]; header: boolean; onApply: (cols: number[], header: boolean) => void; onClose: () => void }) {
  const all = Array.from({ length: cols[1] - cols[0] + 1 }, (_, i) => cols[0] + i);
  const [header, setHeader] = useState(header0);
  const [on, setOn] = useState<Set<number>>(new Set(all));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-md">
        <DialogTitle>{tt("Quitar duplicados")}</DialogTitle>
        <DialogDescription>{tt("Se borran las filas repetidas y se queda la primera. Elige qué columnas deben coincidir.")}</DialogDescription>
        <div className="cj-checks"><label><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> {tt("La primera fila es una cabecera")}</label></div>
        <div className="cj-checks cj-scroll-list">
          {all.map((c) => <label key={c}><input type="checkbox" checked={on.has(c)} onChange={(e) => { const n = new Set(on); if (e.target.checked) n.add(c); else n.delete(c); setOn(n); }} /> {header && headers[c - cols[0]] ? headers[c - cols[0]] : tt("Columna {0}", colName(c))}</label>)}
        </div>
        <Actions>
          <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
          <button type="button" className="st-action is-primary" disabled={!on.size} onClick={() => { onApply([...on].sort((a, b) => a - b), header); onClose(); }}>{tt("Quitar duplicados")}</button>
        </Actions>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Texto en columnas ───────────── */

export function SplitDialog({ sample, onApply, onClose }: { sample: string[]; onApply: (sep: string) => void; onClose: () => void }) {
  const [kind, setKind] = useState<"auto" | "," | ";" | "\t" | " " | "custom">("auto");
  const [custom, setCustom] = useState("-");
  const guess = useMemo(() => { const s = sample.join("\n"); return s.includes("\t") ? "\t" : s.includes(";") ? ";" : s.includes(",") ? "," : s.includes("|") ? "|" : " "; }, [sample]);
  const sep = kind === "auto" ? guess : kind === "custom" ? custom : kind;
  const LABEL: Record<string, string> = { ",": tt("Coma"), ";": tt("Punto y coma"), "\t": tt("Tabulación"), " ": tt("Espacio"), "|": tt("Barra vertical") };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-lg">
        <DialogTitle>{tt("Dividir texto en columnas")}</DialogTitle>
        <DialogDescription>{tt("Separa el contenido de cada celda en varias columnas a la derecha.")}</DialogDescription>
        <label className="st-field">{tt("Separador")}
          <select className="st-select" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="auto">{tt("Detectar ({0})", LABEL[guess] ?? guess)}</option>
            <option value=",">{LABEL[","]}</option><option value=";">{LABEL[";"]}</option><option value={"\t"}>{LABEL["\t"]}</option><option value=" ">{LABEL[" "]}</option><option value="custom">{tt("Otro")}</option>
          </select>
        </label>
        {kind === "custom" && <label className="st-field">{tt("Carácter")}<input className="st-input" value={custom} maxLength={5} onChange={(e) => setCustom(e.target.value)} /></label>}
        <div className="cj-split-preview">
          {sample.slice(0, 5).map((s, i) => <div key={i}>{(sep ? s.split(sep) : [s]).map((p, j) => <span key={j}>{p || " "}</span>)}</div>)}
        </div>
        <Actions>
          <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
          <button type="button" className="st-action is-primary" disabled={!sep} onClick={() => { onApply(sep); onClose(); }}>{tt("Dividir")}</button>
        </Actions>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Atajos ───────────── */

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const groups: [string, [string, string][]][] = [
    [tt("Moverse"), [["↑ ↓ ← →", tt("Mover la celda activa")], [`${mod}+↑ ↓ ← →`, tt("Ir al borde de los datos")], [`${mod}+Inicio / Fin`, tt("Ir a A1 / a la última celda usada")], ["Re Pág / Av Pág", tt("Subir o bajar una pantalla")], [`${mod}+Re Pág / Av Pág`, tt("Hoja anterior o siguiente")], ["Mayús+flechas", tt("Ampliar la selección")]]],
    [tt("Editar"), [["F2", tt("Editar la celda")], ["Intro / Tab", tt("Confirmar y bajar / ir a la derecha")], ["Alt+Intro", tt("Salto de línea en la celda")], ["Esc", tt("Cancelar la edición")], ["F4", tt("Alternar $ en la referencia")], ["Supr", tt("Borrar el contenido")], [`${mod}+D / ${mod}+R`, tt("Rellenar hacia abajo / a la derecha")], ["Alt+=", tt("Autosuma")], [`${mod}+;`, tt("Fecha de hoy")], ["Mayús+F2", tt("Nota de la celda")]]],
    [tt("Formato"), [[`${mod}+B`, tt("Negrita")], [`${mod}+I`, tt("Cursiva")], [`${mod}+U`, tt("Subrayado")], [`${mod}+1`, tt("Formato de número…")], [`${mod}+Mayús+$`, tt("Moneda")], [`${mod}+Mayús+%`, tt("Porcentaje")]]],
    [tt("Libro"), [[`${mod}+Z / ${mod}+Y`, tt("Deshacer / rehacer")], [`${mod}+C / X / V`, tt("Copiar / cortar / pegar")], [`${mod}+F / ${mod}+H`, tt("Buscar / reemplazar")], [`${mod}+P`, tt("Imprimir")], [`${mod}+O`, tt("Abrir")], ["Mayús+F3", tt("Insertar función")]]],
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-2xl">
        <DialogTitle>{tt("Atajos de teclado")}</DialogTitle>
        <DialogDescription className="sr-only">{tt("Combinaciones de teclas de Cajal.")}</DialogDescription>
        <div className="cj-keys">
          {groups.map(([g, list]) => (
            <section key={g}><h3>{g}</h3>{list.map(([k, d]) => <div key={k + d}><kbd>{k}</kbd><span>{d}</span></div>)}</section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Rangos con nombre ───────────── */

/** Un nombre válido: empieza por letra o _, sin espacios y que no parezca una celda (A1, XFD10, R1C1). */
export function nameError(name: string, taken: string[]): string | null {
  if (!/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(name)) return tt("Usa letras, números, «_» o «.», empezando por una letra y sin espacios.");
  if (/^[A-Za-z]{1,3}\d+$/.test(name) || /^R\d*C\d*$/i.test(name) || /^(TRUE|FALSE|VERDADERO|FALSO)$/i.test(name)) return tt("Ese nombre se confunde con una celda o un valor.");
  if (taken.some((t) => t.toLowerCase() === name.toLowerCase())) return tt("Ya hay un rango con ese nombre.");
  return null;
}

export function NamesDialog({ names, selection, onChange, onGo, onClose }: { names: Record<string, string>; selection: string; onChange: (n: Record<string, string>) => void; onGo: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [ref, setRef] = useState(selection);
  const list = Object.entries(names).sort(([a], [b]) => a.localeCompare(b));
  const err = name ? nameError(name, Object.keys(names)) : null;
  const refOk = /^=?('?[^']*'?!)?\$?[A-Za-z]{1,3}\$?\d+(:\$?[A-Za-z]{1,3}\$?\d+)?$/.test(ref.trim()) || /^=/.test(ref.trim());
  const add = () => { if (!name || err || !refOk) return; onChange({ ...names, [name]: ref.trim().startsWith("=") ? ref.trim() : `=${ref.trim()}` }); setName(""); };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-lg">
        <DialogTitle>{tt("Rangos con nombre")}</DialogTitle>
        <DialogDescription>{tt("Pon nombre a una celda o un rango para usarlo en las fórmulas, por ejemplo =SUMA(Ventas).")}</DialogDescription>
        <div className="cj-names">
          {list.length ? list.map(([n, r]) => (
            <div key={n} className="cj-name-row">
              <button type="button" className="cj-name-go" onClick={() => { onGo(n); onClose(); }} title={tt("Ir al rango")}><strong>{n}</strong><span className="cj-mono">{r.replace(/^=/, "")}</span></button>
              <button type="button" className="st-action" aria-label={tt("Eliminar {0}", n)} onClick={() => { const x = { ...names }; delete x[n]; onChange(x); }}>×</button>
            </div>
          )) : <p className="cj-hint">{tt("Aún no hay rangos con nombre.")}</p>}
        </div>
        <div className="cj-row cj-name-new">
          <input className="st-input" placeholder={tt("Nombre")} value={name} aria-invalid={!!err} onChange={(e) => setName(e.target.value.trim())} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
          <input className="st-input cj-mono" placeholder="Hoja1!$A$1:$A$10" value={ref} aria-invalid={!refOk} onChange={(e) => setRef(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
          <button type="button" className="st-action is-primary" disabled={!name || !!err || !refOk} onClick={add}>{tt("Añadir")}</button>
        </div>
        {err && <p className="cj-hint is-error">{err}</p>}
        <Actions><button type="button" className="st-action" onClick={onClose}>{tt("Cerrar")}</button></Actions>
      </DialogContent>
    </Dialog>
  );
}
