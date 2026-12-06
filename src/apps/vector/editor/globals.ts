import { uid, walk } from "./ops";
import { ed } from "./store";
import type { Doc, Node, Paint } from "./types";

/** Colores globales: muestras enlazadas. Al editar una, cambian todos los rellenos y trazos que la usan. */
export function addGlobal(color: string) {
  const n = (ed().doc.globals?.length ?? 0) + 1;
  ed().commit("Nuevo color global", (d) => { (d.globals ??= []).push({ id: uid("gc"), name: `Global ${n}`, color }); });
}

const relink = (p: Paint, id: string, color: string | null) => {
  if (p.type !== "solid" || p.ref !== id) return;
  if (color) p.color = color; else delete p.ref;
};
function eachStyle(d: Doc, fn: (s: { fill: Paint; stroke: Paint }) => void) {
  const visit = (n: Node) => { if ("style" in n) fn(n.style); if (n.type === "group") n.children.forEach(visit); };
  walk(d, (n) => { if ("style" in n) fn(n.style); });
  d.symbols?.forEach((s) => s.children.forEach(visit));
  d.styles?.forEach((s) => fn(s.style));
}

export function editGlobal(id: string, color: string) {
  ed().commit("Editar color global", (d) => {
    const g = d.globals?.find((x) => x.id === id);
    if (!g) return;
    g.color = color;
    eachStyle(d as Doc, (s) => { relink(s.fill, id, color); relink(s.stroke, id, color); });
  });
  const ds = ed().defaultStyle;
  if ((ds.fill.type === "solid" && ds.fill.ref === id) || (ds.stroke.type === "solid" && ds.stroke.ref === id)) {
    const fix = (p: Paint): Paint => (p.type === "solid" && p.ref === id ? { ...p, color } : p);
    ed().set({ defaultStyle: { ...ds, fill: fix(ds.fill), stroke: fix(ds.stroke) } });
  }
}

export function renameGlobal(id: string, name: string) {
  ed().commit("Renombrar color global", (d) => { const g = d.globals?.find((x) => x.id === id); if (g) g.name = name; });
}

/** Borra el color global: los objetos conservan el color pero dejan de estar enlazados. */
export function deleteGlobal(id: string) {
  ed().commit("Eliminar color global", (d) => {
    d.globals = d.globals?.filter((x) => x.id !== id);
    eachStyle(d as Doc, (s) => { relink(s.fill, id, null); relink(s.stroke, id, null); });
  });
}
