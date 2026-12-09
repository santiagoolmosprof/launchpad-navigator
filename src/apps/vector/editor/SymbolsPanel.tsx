import { CopyPlus, Plus, RefreshCw, Trash2, Unlink } from "lucide-react";
import { useState } from "react";
import { addVariant, createSymbol, deleteSymbol, deleteVariant, renameVariant, detachSymbol, placeSymbol, redefineSymbol, renameSymbol } from "./actions";
import { localBounds, transformRect, unionRects } from "./geom";
import { find, walk } from "./ops";
import { NameEdit } from "./Panels";
import { ArtNode } from "./render";
import { useEd } from "./store";
import type { SymbolDef } from "./types";
import { IconBtn, Section } from "./ui";

import { tt } from "@/suite/i18n";
export const SYMBOL_MIME = "application/x-vector-symbol";

function Thumb({ def }: { def: SymbolDef }) {
  const b = unionRects(def.children.map((c) => { const lb = localBounds(c); return lb && transformRect(c.m, lb); })) ?? { x: 0, y: 0, w: 1, h: 1 };
  const pad = Math.max(b.w, b.h) * 0.06;
  return (
    <svg className="size-9 shrink-0 rounded-md border border-border bg-white" viewBox={`${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}`} aria-hidden>
      {def.children.map((c) => <ArtNode key={c.id} node={c} ctx={{ outline: false, interactive: false, zoom: 1 }} />)}
    </svg>
  );
}

/** Panel Símbolos: objetos reutilizables cuyas copias se actualizan a la vez. */
export function SymbolsPanel() {
  const doc = useEd((s) => s.doc);
  const sel = useEd((s) => s.selection);
  const [editing, setEditing] = useState<string | null>(null);
  const [editingV, setEditingV] = useState<string | null>(null);
  const symbols = doc.symbols ?? [];
  const uses = new Map<string, number>();
  walk(doc, (n) => { if (n.type === "symbol") uses.set(n.ref, (uses.get(n.ref) ?? 0) + 1); });
  const inst = sel.length === 1 ? find(doc, sel[0])?.node : null;
  const selRef = inst?.type === "symbol" ? inst.ref : null;
  return (
    <Section
      id="symbols"
      title={tt("Símbolos")}
      actions={<IconBtn title={tt("Nuevo símbolo con la selección (F8)")} disabled={!sel.length} onClick={createSymbol}><Plus size={13} /></IconBtn>}
    >
      {!symbols.length && <p className="vs-muted text-[11px]">{tt("Selecciona objetos y pulsa + (o F8) para convertirlos en un símbolo reutilizable. Al redefinirlo, todas sus copias cambian a la vez.")}</p>}
      <ul className="flex flex-col gap-1">
        {symbols.map((s) => (
          <li
            key={s.id}
            className={`flex items-center gap-2 rounded-md px-1 py-1 ${selRef === s.id ? "bg-accent" : ""}`}
            draggable
            onDragStart={(e) => { e.dataTransfer.setData(SYMBOL_MIME, s.id); e.dataTransfer.effectAllowed = "copy"; }}
            title={tt("Clic para colocar una copia · arrastra al lienzo · doble clic en el nombre para renombrar")}
          >
            <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-label={tt("Colocar {0}", s.name)} onClick={() => !editing && placeSymbol(s.id)}>
              <Thumb def={s} />
              {editing === s.id
                ? <NameEdit name={s.name} onDone={(v) => { if (v) renameSymbol(s.id, v); setEditing(null); }} />
                : <span className="min-w-0 flex-1 truncate text-[12px]" onDoubleClick={(e) => { e.stopPropagation(); setEditing(s.id); }}>{s.name}<span className="vs-muted"> · {uses.get(s.id) ?? 0}</span></span>}
            </button>
            <IconBtn title={tt("Añadir una variante de «{0}» con la selección", s.name)} disabled={!sel.length} onClick={() => addVariant(s.id)}><CopyPlus size={12} /></IconBtn>
            <IconBtn title={tt("Redefinir «{0}» con la selección", s.name)} disabled={!sel.length} onClick={() => redefineSymbol(s.id)}><RefreshCw size={12} /></IconBtn>
            <IconBtn title={tt("Eliminar «{0}» (sus copias pasan a ser grupos)", s.name)} onClick={() => deleteSymbol(s.id)}><Trash2 size={12} /></IconBtn>
          </li>
        )).flatMap((li, i) => {
          const s = symbols[i];
          if (!s.variants?.length) return [li];
          return [li, (
            <li key={`${s.id}-v`} className="flex flex-wrap gap-1 pb-1 pl-11">
              {s.variants.map((v) => (
                <span key={v.id} className="vs-chip flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[10px]">
                  {editingV === v.id
                    ? <NameEdit name={v.name} onDone={(x) => { if (x) renameVariant(s.id, v.id, x); setEditingV(null); }} />
                    : <span onDoubleClick={() => setEditingV(v.id)} title={tt("Doble clic para renombrar")}>{v.name}</span>}
                  <button aria-label={tt("Eliminar {0}", v.name)} title={tt("Eliminar variante (sus copias vuelven a la principal)")} onClick={() => deleteVariant(s.id, v.id)}>×</button>
                </span>
              ))}
            </li>
          )];
        })}
      </ul>
      {selRef && (
        <button type="button" className="vs-btn mt-2 flex items-center gap-1 text-[11px]" onClick={detachSymbol}><Unlink size={12} /> {tt("Romper enlace (editar esta copia)")}</button>
      )}
    </Section>
  );
}
