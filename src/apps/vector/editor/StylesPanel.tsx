import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { deepClone } from "./geom";
import { find, uid } from "./ops";
import { NameEdit } from "./Panels";
import { paintCss } from "./Toolbar";
import { ed, useEd } from "./store";
import type { Doc, Node, StyleDef } from "./types";
import { IconBtn, Section } from "./ui";

import { tt } from "@/suite/i18n";
/** Copia la apariencia del primer objeto seleccionado. */
function captureStyle(n: Node): Omit<StyleDef, "id" | "name"> | null {
  if (!("style" in n)) return null;
  const def: Omit<StyleDef, "id" | "name"> = { style: deepClone(n.style), opacity: n.opacity };
  if (n.blend) def.blend = n.blend;
  if (n.fx) def.fx = deepClone(n.fx);
  if (n.type === "text") {
    const t: Record<string, unknown> = { font: n.font, size: n.size, weight: n.weight, italic: n.italic, lineHeight: n.lineHeight, tracking: n.tracking };
    for (const k of ["decoration", "caps", "oldstyle", "noLigatures", "paraSpace", "indent", "align"] as const) if (n[k] !== undefined) t[k] = n[k];
    def.text = t as StyleDef["text"];
  }
  return def;
}

function applyTo(n: Node, s: StyleDef) {
  if (n.type === "group") { n.children.forEach((c) => applyTo(c, s)); return; }
  if (!("style" in n)) return;
  n.style = deepClone(s.style);
  n.opacity = s.opacity;
  if (s.blend) n.blend = s.blend; else delete n.blend;
  if (s.fx) n.fx = deepClone(s.fx); else delete n.fx;
  if (n.type === "text" && s.text) {
    for (const k of ["decoration", "caps", "oldstyle", "noLigatures", "paraSpace", "indent"] as const) delete n[k];
    Object.assign(n, s.text);
  }
}

function saveStyle() {
  const { doc, selection } = ed();
  const n = selection.length ? find(doc, selection[0])?.node : null;
  const cap = n ? captureStyle(n) : null;
  if (!cap) return ed().notify(tt("Selecciona una forma, trazado o texto para guardar su estilo."), "error");
  const name = `${cap.text ? "Texto" : "Estilo"} ${(doc.styles?.length ?? 0) + 1}`;
  ed().commit("Guardar estilo", (d) => { (d.styles ??= []).push({ id: uid("st"), name, ...cap } as StyleDef); });
}
function applyStyle(id: string) {
  const { doc, selection } = ed();
  const s = doc.styles?.find((x) => x.id === id);
  if (!s) return;
  if (!selection.length) {
    // Sin selección: pasa a ser el estilo de los objetos nuevos.
    useEd.setState({ defaultStyle: deepClone(s.style) });
    return ed().notify(tt("«{0}» se usará en los objetos nuevos.", s.name));
  }
  ed().commit(`Aplicar estilo «${s.name}»`, (d) => { for (const sid of selection) { const f = find(d as Doc, sid); if (f) applyTo(f.node, s); } });
}
function redefineStyle(id: string) {
  const { doc, selection } = ed();
  const n = selection.length ? find(doc, selection[0])?.node : null;
  const cap = n ? captureStyle(n) : null;
  if (!cap) return ed().notify(tt("Selecciona el objeto con el nuevo aspecto."), "error");
  ed().commit("Redefinir estilo", (d) => { const s = d.styles?.find((x) => x.id === id); if (s) { delete s.blend; delete s.fx; delete s.text; Object.assign(s, cap); } });
}

function Swatch({ s }: { s: StyleDef }) {
  const st = s.style;
  const border = st.stroke.type === "none" ? "1px solid var(--border)" : `${Math.min(4, Math.max(1, st.strokeWidth))}px solid ${st.stroke.type === "solid" ? st.stroke.color : "#888"}`;
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-md bg-white text-[13px] font-semibold" style={{ background: s.text ? "#fff" : paintCss(st.fill), border: s.text ? "1px solid var(--border)" : border, opacity: s.opacity, color: s.text ? (st.fill.type === "solid" ? st.fill.color : "#1b1b1b") : undefined, fontStyle: s.text?.italic ? "italic" : undefined }} aria-hidden>
      {s.text ? tt("Aa") : null}
    </span>
  );
}

/** Panel Estilos: guarda la apariencia de un objeto y aplícala a otros con un clic. */
export function StylesPanel() {
  const styles = useEd((s) => s.doc.styles) ?? [];
  const sel = useEd((s) => s.selection);
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <Section id="styles" title={tt("Estilos")} actions={<IconBtn title={tt("Guardar el estilo del objeto seleccionado")} disabled={!sel.length} onClick={saveStyle}><Plus size={13} /></IconBtn>}>
      {!styles.length && <p className="vs-muted text-[11px]">{tt("Selecciona un objeto y pulsa + para guardar su relleno, trazo, efectos y tipografía. Después, un clic aplica ese estilo a lo seleccionado.")}</p>}
      <ul className="grid grid-cols-1 gap-1">
        {styles.map((s) => (
          <li key={s.id} className="flex items-center gap-2 rounded-md px-1 py-0.5" title={sel.length ? tt("Clic para aplicar a la selección · doble clic en el nombre para renombrar") : tt("Clic para usarlo en los objetos nuevos")}>
            <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-label={tt("Aplicar estilo {0}", s.name)} onClick={() => !editing && applyStyle(s.id)}>
              <Swatch s={s} />
              {editing === s.id
                ? <NameEdit name={s.name} onDone={(v) => { if (v) ed().commit("Renombrar estilo", (d) => { const x = d.styles?.find((y) => y.id === s.id); if (x) x.name = v; }); setEditing(null); }} />
                : <span className="min-w-0 flex-1 truncate text-[12px]" onDoubleClick={(e) => { e.stopPropagation(); setEditing(s.id); }}>{s.name}{s.text && <span className="vs-muted"> · {s.text.font} {s.text.size}</span>}</span>}
            </button>
            <IconBtn title={tt("Redefinir «{0}» con la selección", s.name)} disabled={!sel.length} onClick={() => redefineStyle(s.id)}><RefreshCw size={12} /></IconBtn>
            <IconBtn title={tt("Eliminar «{0}»", s.name)} onClick={() => ed().commit("Eliminar estilo", (d) => { d.styles = d.styles?.filter((x) => x.id !== s.id); })}><Trash2 size={12} /></IconBtn>
          </li>
        ))}
      </ul>
    </Section>
  );
}
