import { ap, apv, deepClone, localBounds, nodeSubs } from "./geom";
import { I, inv, mul, rot, sc, tr } from "./geom";
import {
  allNodeIds, applyWorld, arrange, cloneNode, duplicate, find, groupNodes, isEffectivelyLocked, removeNodes,
  selectionBounds, toPathNode, ungroup, uid, walk, worldBounds, worldM, zSort, type Arrange,
} from "./ops";
import { computeBoolean, outlineStrokeSubs, type BoolOp } from "./paperOps";
import { ed, useEd } from "./store";
import type { Artboard, Doc, GroupNode, Mat, Node, Paint, PathNode, Style, SubPath, SymbolNode } from "./types";
import { symbolContent } from "./symbols";
import { isStyled } from "./types";
import { profileOutline } from "./widthProfile";

import { tt } from "@/suite/i18n";
export let viewportEl: HTMLElement | null = null;
export const setViewportEl = (el: HTMLElement | null) => (viewportEl = el);

const sel = () => ed().selection;
const need = (n = 1) => {
  if (sel().length < n) {
    ed().notify(n === 1 ? tt("Selecciona al menos un objeto.") : tt("Selecciona al menos {0} objetos.", n), "error");
    return false;
  }
  return true;
};

export function deleteSel() {
  if (!sel().length) return;
  const ids = sel();
  ed().commit("Borrar", (d) => removeNodes(d as Doc, ids));
  ed().select([]);
}
export function copySel() {
  const { doc } = ed();
  const nodes = zSort(doc, sel()).map((id) => {
    const f = find(doc, id)!;
    return { ...deepClone(f.node), m: mul(f.parentM, f.node.m) } as Node;
  });
  if (nodes.length) useEd.setState({ clipboard: nodes });
}
export function cutSel() {
  copySel();
  deleteSel();
}
export function paste(inPlace = false) {
  const clip = ed().clipboard;
  if (!clip.length) return;
  const ids: string[] = [];
  ed().commit("Pegar", (d) => {
    const layer = d.layers.find((l) => l.id === d.activeLayer && !l.locked) ?? d.layers.find((l) => !l.locked);
    if (!layer) return;
    for (const n of clip) {
      const c = cloneNode(n as Node);
      if (!inPlace) c.m = mul(tr(10, 10), c.m);
      layer.children.push(c as never);
      ids.push(c.id);
    }
  });
  ed().select(ids);
  useEd.setState({ clipboard: clip.map((n) => ({ ...n, m: inPlace ? n.m : mul(tr(10, 10), n.m) }) as Node) });
}
export function duplicateSel() {
  if (!need()) return;
  let ids: string[] = [];
  ed().commit("Duplicar", (d) => {
    ids = duplicate(d as Doc, sel(), 10);
  });
  ed().select(ids);
}
export function selectAll() {
  ed().set({ tool: ed().tool === "direct" ? "direct" : "select" });
  const iso = isoGroup(ed().doc);
  ed().select(iso ? iso.children.filter((n) => n.visible && !n.locked).map((n) => n.id) : allNodeIds(ed().doc));
}

/* ---------- Modo aislamiento ---------- */
export function isoGroup(doc: Doc): GroupNode | null {
  const id = ed().isolate;
  const n = id ? find(doc, id)?.node : null;
  return n?.type === "group" ? n : null;
}
export function enterIsolation(id: string) {
  const n = find(ed().doc, id)?.node;
  if (n?.type !== "group") return ed().notify(tt("Selecciona un grupo para aislarlo."), "error");
  useEd.setState({ isolate: id, selection: [], anchorSel: [] });
}
export function isolateSel() {
  const id = sel()[0];
  if (id) enterIsolation(id);
}
export function exitIsolation() {
  const id = ed().isolate;
  if (!id) return;
  useEd.setState({ isolate: null, anchorSel: [] });
  ed().select(find(ed().doc, id) ? [id] : []);
}

/* ---------- Máscaras de opacidad ---------- */
export function makeOpacityMask() {
  if (!need(2)) return;
  let id: string | null = null;
  ed().commit("Crear máscara de opacidad", (d) => {
    id = groupNodes(d as Doc, sel());
    const g = id ? find(d as Doc, id)?.node : null;
    if (g?.type === "group") { g.omask = true; g.name = "Máscara de opacidad"; }
  });
  if (id) ed().select([id]);
  ed().notify(tt("El objeto superior es ahora la máscara: lo claro deja ver, lo oscuro oculta. Doble clic para editarla."));
}
export function releaseOpacityMask() {
  const { doc } = ed();
  const ids = sel().filter((id) => { const n = find(doc, id)?.node; return n?.type === "group" && n.omask; });
  if (!ids.length) return ed().notify(tt("Selecciona un grupo con máscara de opacidad."), "error");
  let out: string[] = [];
  ed().commit("Liberar máscara de opacidad", (d) => { for (const id of ids) out = out.concat(ungroup(d as Doc, id)); });
  ed().select(out);
}

/** Aísla un grupo con máscara (recorte u opacidad) y selecciona la máscara para editarla. */
export function editMask(gid?: string) {
  const id = gid ?? sel()[0];
  const n = id ? find(ed().doc, id)?.node : null;
  if (n?.type !== "group" || !(n.clip || n.omask) || n.children.length < 2) return ed().notify(tt("Selecciona un grupo de recorte o con máscara de opacidad."), "error");
  enterIsolation(n.id);
  ed().select([n.children[n.children.length - 1].id]);
}

/* ---------- Recortar imagen ---------- */
export function cropImage() {
  const id = sel()[0];
  const f = id ? find(ed().doc, id) : null;
  if (!f || f.node.type !== "image") return ed().notify(tt("Selecciona una imagen."), "error");
  const parent = f.ancestors.at(-1);
  if (parent?.type === "group" && parent.clip) return editMask(parent.id);
  const img = f.node;
  const rid = uid("r");
  let gid: string | null = null;
  ed().commit("Recortar imagen", (d) => {
    const h = find(d as Doc, img.id)!;
    h.parent.splice(h.index + 1, 0, { id: rid, type: "rect", name: "Recorte", visible: true, locked: false, opacity: 1, m: [...img.m] as Mat, w: img.w, h: img.h, rx: 0, style: { fill: { type: "none" }, stroke: { type: "none" }, strokeWidth: 1, cap: "butt", join: "miter", dash: [] } } as Node);
    gid = groupNodes(d as Doc, [img.id, rid], true);
    const g = gid ? find(d as Doc, gid)?.node : null;
    if (g) g.name = "Imagen recortada";
  });
  if (!gid) return;
  enterIsolation(gid);
  ed().select([rid]);
  ed().notify(tt("Ajusta el marco de recorte con sus tiradores. Esc o doble clic fuera para terminar."));
}

/** Recorta los píxeles de una imagen dentro de un grupo de recorte rectangular (sin girar) y quita el grupo. */
export async function applyCrop() {
  const { doc } = ed();
  // Vale el grupo seleccionado, el grupo aislado o el grupo que contiene la selección.
  const cands = [sel()[0], ed().isolate, sel()[0] ? find(doc, sel()[0])?.ancestors.at(-1)?.id : undefined];
  const g = cands.map((id) => (id ? find(doc, id)?.node : null)).find((n) => n?.type === "group" && n.clip) ?? null;
  const ok = g?.type === "group" && g.clip && g.children.length === 2 && g.children[0].type === "image" && g.children[1].type === "rect";
  if (!ok) return ed().notify(tt("Selecciona una imagen recortada con un marco rectangular (Objeto › Recortar imagen)."), "error");
  const img = g.children[0] as Extract<Node, { type: "image" }>;
  const frame = g.children[1] as Extract<Node, { type: "rect" }>;
  // Marco en coordenadas de la imagen; debe quedar alineado con sus ejes.
  const M = mul(inv(img.m), frame.m);
  if (Math.abs(M[1]) > 1e-6 || Math.abs(M[2]) > 1e-6) return ed().notify(tt("El marco está girado respecto a la imagen: no se pueden recortar los píxeles."), "error");
  const a = ap(M, 0, 0), b = ap(M, frame.w, frame.h);
  const x0 = Math.max(0, Math.min(a.x, b.x)), y0 = Math.max(0, Math.min(a.y, b.y));
  const x1 = Math.min(img.w, Math.max(a.x, b.x)), y1 = Math.min(img.h, Math.max(a.y, b.y));
  if (x1 - x0 < 1 || y1 - y0 < 1) return ed().notify(tt("El marco no cubre la imagen."), "error");
  const el = new Image();
  el.src = img.href;
  try { await el.decode(); } catch { return ed().notify(tt("No se pudo leer la imagen."), "error"); }
  const kx = el.naturalWidth / img.w, ky = el.naturalHeight / img.h;
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round((x1 - x0) * kx));
  cv.height = Math.max(1, Math.round((y1 - y0) * ky));
  cv.getContext("2d")!.drawImage(el, x0 * kx, y0 * ky, cv.width, cv.height, 0, 0, cv.width, cv.height);
  const jpeg = /^data:image\/jpe?g/.test(img.href);
  const href = cv.toDataURL(jpeg ? "image/jpeg" : "image/png", 0.92);
  const nid = uid("img");
  ed().commit("Aplicar recorte", (d) => {
    const h = find(d as Doc, g.id)!;
    h.parent[h.index] = { ...img, id: nid, href, w: x1 - x0, h: y1 - y0, m: mul(g.m, mul(img.m, tr(x0, y0))) } as Node;
  });
  if (ed().isolate === g.id) useEd.setState({ isolate: null });
  ed().select([nid]);
}

/* ---------- Pegar para reemplazar ---------- */
const nodeWorldBox = (n: Node) => {
  const b = localBounds(n);
  if (!b) return null;
  const c = [ap(n.m, b.x, b.y), ap(n.m, b.x + b.w, b.y), ap(n.m, b.x, b.y + b.h), ap(n.m, b.x + b.w, b.y + b.h)];
  const xs = c.map((p) => p.x), ys = c.map((p) => p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};
/** Sustituye cada objeto seleccionado por lo copiado, centrado en el mismo sitio. */
export function pasteReplace() {
  const clip = ed().clipboard;
  if (!clip.length) return ed().notify(tt("Copia primero lo que quieres pegar."), "error");
  if (!need()) return;
  const boxes = clip.map(nodeWorldBox).filter(Boolean) as { x: number; y: number; w: number; h: number }[];
  if (!boxes.length) return;
  const cx = (Math.min(...boxes.map((b) => b.x)) + Math.max(...boxes.map((b) => b.x + b.w))) / 2;
  const cy = (Math.min(...boxes.map((b) => b.y)) + Math.max(...boxes.map((b) => b.y + b.h))) / 2;
  const { doc } = ed();
  const targets = zSort(doc, sel()).filter((id) => !isEffectivelyLocked(doc, id));
  const out: string[] = [];
  ed().commit("Pegar para reemplazar", (d) => {
    for (const id of targets) {
      const wb = worldBounds(d as Doc, id);
      const h = find(d as Doc, id);
      if (!wb || !h) continue;
      const tx = wb.x + wb.w / 2 - cx, ty = wb.y + wb.h / 2 - cy;
      const nodes = clip.map((n) => { const c = cloneNode(deepClone(n) as Node); c.m = mul(inv(h.parentM), mul(tr(tx, ty), n.m)); return c; });
      h.parent.splice(h.index, 1, ...nodes);
      out.push(...nodes.map((n) => n.id));
    }
  });
  ed().select(out);
}
export const deselect = () => ed().select([]);

export function groupSel() {
  if (!need()) return;
  let id: string | null = null;
  ed().commit("Agrupar", (d) => {
    id = groupNodes(d as Doc, sel());
  });
  if (id) ed().select([id]);
}
export function ungroupSel() {
  const { doc } = ed();
  const groups = sel().filter((id) => find(doc, id)?.node.type === "group");
  if (!groups.length) return ed().notify(tt("La selección no contiene grupos."), "error");
  let out: string[] = [];
  ed().commit("Desagrupar", (d) => {
    for (const g of groups) out = out.concat(ungroup(d as Doc, g));
  });
  ed().select([...sel().filter((i) => !groups.includes(i)), ...out]);
}
export function arrangeSel(how: Arrange) {
  if (!need()) return;
  const labels = { front: "Traer al frente", forward: "Hacia delante", backward: "Hacia atrás", back: "Enviar al fondo" };
  ed().commit(labels[how], (d) => arrange(d as Doc, sel(), how));
}

export function makeClip() {
  if (!need(2)) return;
  const { doc } = ed();
  const top = zSort(doc, sel()).at(-1)!;
  const t = find(doc, top)!.node;
  if (t.type === "group" || t.type === "image" || t.type === "symbol")
    return ed().notify(tt("El objeto superior debe ser una forma, trazado o texto para usarse como máscara."), "error");
  let id: string | null = null;
  ed().commit("Crear máscara de recorte", (d) => {
    id = groupNodes(d as Doc, sel(), true);
  });
  if (id) ed().select([id]);
}
export function releaseClip() {
  const { doc } = ed();
  const ids = sel().filter((id) => {
    const n = find(doc, id)?.node;
    return n?.type === "group" && n.clip;
  });
  if (!ids.length) return ed().notify(tt("Selecciona un grupo de recorte."), "error");
  let out: string[] = [];
  ed().commit("Liberar máscara de recorte", (d) => {
    for (const id of ids) out = out.concat(ungroup(d as Doc, id));
  });
  ed().select(out);
}

export function convertToPath() {
  if (!need()) return;
  const { doc } = ed();
  const ids = sel().filter((id) => {
    const t = find(doc, id)?.node.type;
    return t && ["rect", "ellipse", "polygon", "star"].includes(t);
  });
  if (!ids.length) return ed().notify(tt("Solo rectángulos, elipses, polígonos y estrellas se convierten en trazado."), "error");
  ed().commit("Convertir en trazado", (d) => {
    for (const id of ids) {
      const f = find(d as Doc, id)!;
      const p = toPathNode(f.node);
      if (p) f.parent[f.index] = p;
    }
  });
}

export async function booleanSel(op: BoolOp) {
  if (!need(2)) return;
  const { doc } = ed();
  const sorted = zSort(doc, sel());
  const { subs, skipped } = await computeBoolean(doc, sorted, op);
  if (!subs) return ed().notify(tt("Buscatrazos necesita al menos dos formas o trazados (el texto y las imágenes no se admiten)."), "error");
  const styleSrc = find(doc, op === "subtract" ? sorted[0] : sorted.at(-1)!)!.node;
  const bottom = find(doc, sorted[0])!;
  const names = { unite: "Unir", subtract: "Menos frente", intersect: "Intersecar", exclude: "Excluir" };
  const st: Style = isStyled(styleSrc)
    ? deepClone(styleSrc.style)
    : { fill: { type: "solid", color: "#888888" }, stroke: { type: "none" }, strokeWidth: 1, cap: "butt", join: "miter", dash: [] };
  const id = uid("p");
  ed().commit(`Buscatrazos: ${names[op]}`, (d) => {
    const dd = d as Doc;
    const node: PathNode = {
      id, type: "path", name: names[op], visible: true, locked: false, opacity: styleSrc.opacity,
      m: inv(bottom.parentM), subs, fillRule: "nonzero", style: st,
    };
    const b = find(dd, sorted[0])!;
    b.parent.splice(b.index, 0, node);
    removeNodes(dd, sorted);
  });
  ed().select([id]);
  if (skipped.length) ed().notify(tt("Se omitieron: {0}", skipped.join(", ")));
}

/* ---------- transforms ---------- */
export function transformSel(T: (b: { x: number; y: number; w: number; h: number }) => ReturnType<typeof tr>, label: string) {
  const { doc } = ed();
  const b = selectionBounds(doc, sel());
  if (!b) return;
  const M = T(b);
  ed().commit(label, (d) => sel().forEach((id) => applyWorld(d as Doc, id, M)));
}
export const nudge = (dx: number, dy: number) => sel().length && transformSel(() => tr(dx, dy), "Mover");
export const flip = (axis: "h" | "v") =>
  need() && transformSel((b) => (axis === "h" ? sc(-1, 1, b.x + b.w / 2, 0) : sc(1, -1, 0, b.y + b.h / 2)), axis === "h" ? "Reflejar horizontal" : "Reflejar vertical");
export const rotateSel = (deg: number) => transformSel((b) => rot(deg, b.x + b.w / 2, b.y + b.h / 2), "Rotar");

export function setBounds(p: { x?: number; y?: number; w?: number; h?: number }, keepRatio = false) {
  const { doc } = ed();
  const b = selectionBounds(doc, sel());
  if (!b) return;
  let sx = p.w != null && b.w ? p.w / b.w : 1;
  let sy = p.h != null && b.h ? p.h / b.h : 1;
  if (keepRatio) {
    if (p.w != null) sy = sx;
    else if (p.h != null) sx = sy;
  }
  const nx = p.x ?? b.x;
  const ny = p.y ?? b.y;
  const M = mul(tr(nx, ny), mul(sc(sx, sy), tr(-b.x, -b.y)));
  ed().commit("Transformar", (d) => sel().forEach((id) => applyWorld(d as Doc, id, M)));
}

export type AlignKind = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";
export function align(kind: AlignKind, toArtboard: boolean) {
  const { doc } = ed();
  const ids = sel();
  if (!ids.length || (!toArtboard && ids.length < 2)) return ed().notify(toArtboard ? tt("Selecciona objetos.") : tt("Selecciona 2 o más objetos o alinea a la mesa."), "error");
  const ab = doc.artboards.find((a) => a.id === doc.activeArtboard)!;
  const ref = toArtboard ? { x: ab.x, y: ab.y, w: ab.w, h: ab.h } : selectionBounds(doc, ids)!;
  ed().commit("Alinear", (d) => {
    for (const id of ids) {
      const b = worldBounds(d as Doc, id);
      if (!b) continue;
      let dx = 0, dy = 0;
      if (kind === "left") dx = ref.x - b.x;
      if (kind === "right") dx = ref.x + ref.w - b.x - b.w;
      if (kind === "hcenter") dx = ref.x + ref.w / 2 - b.x - b.w / 2;
      if (kind === "top") dy = ref.y - b.y;
      if (kind === "bottom") dy = ref.y + ref.h - b.y - b.h;
      if (kind === "vcenter") dy = ref.y + ref.h / 2 - b.y - b.h / 2;
      applyWorld(d as Doc, id, tr(dx, dy));
    }
  });
}
export function distribute(axis: "h" | "v") {
  const { doc } = ed();
  if (sel().length < 3) return ed().notify(tt("Distribuir necesita 3 o más objetos."), "error");
  const items = sel().map((id) => ({ id, b: worldBounds(doc, id)! })).filter((i) => i.b);
  const key = axis === "h" ? "x" : "y";
  const size = axis === "h" ? "w" : "h";
  items.sort((a, b) => a.b[key] + a.b[size] / 2 - (b.b[key] + b.b[size] / 2));
  const first = items[0].b[key] + items[0].b[size] / 2;
  const last = items.at(-1)!.b[key] + items.at(-1)!.b[size] / 2;
  const step = (last - first) / (items.length - 1);
  ed().commit("Distribuir", (d) =>
    items.forEach((it, i) => {
      const c = it.b[key] + it.b[size] / 2;
      const delta = first + step * i - c;
      applyWorld(d as Doc, it.id, axis === "h" ? tr(delta, 0) : tr(0, delta));
    }),
  );
}

/** Distribuir espacio: deja el mismo hueco entre objetos consecutivos (no entre centros). */
export function distributeSpacing(axis: "h" | "v") {
  const { doc } = ed();
  if (sel().length < 3) return ed().notify(tt("Distribuir espacio necesita 3 o más objetos."), "error");
  const key = axis === "h" ? "x" : "y";
  const size = axis === "h" ? "w" : "h";
  const items = sel().map((id) => ({ id, b: worldBounds(doc, id)! })).filter((i) => i.b).sort((a, b) => a.b[key] - b.b[key]);
  const start = items[0].b[key];
  const end = Math.max(...items.map((i) => i.b[key] + i.b[size]));
  const gap = (end - start - items.reduce((s, i) => s + i.b[size], 0)) / (items.length - 1);
  ed().commit("Distribuir espacio", (d) => {
    let pos = start;
    for (const it of items) {
      const delta = pos - it.b[key];
      applyWorld(d as Doc, it.id, axis === "h" ? tr(delta, 0) : tr(0, delta));
      pos += it.b[size] + gap;
    }
  });
}

/* ---------- styles ---------- */
export function styledSelection() {
  const { doc } = ed();
  const out: string[] = [];
  const rec = (n: Node) => {
    if (n.type === "group") n.children.forEach(rec);
    else if (isStyled(n)) out.push(n.id);
  };
  sel().forEach((id) => {
    const f = find(doc, id);
    if (f) rec(f.node);
  });
  return out;
}
export function updateStyle(patch: (s: Style) => void, label = "Cambiar apariencia") {
  const ids = styledSelection();
  if (!ids.length) {
    const s = deepClone(ed().defaultStyle);
    patch(s);
    useEd.setState({ defaultStyle: s });
    return;
  }
  ed().commit(label, (d) => {
    for (const id of ids) {
      const n = find(d as Doc, id)?.node;
      if (n && isStyled(n)) patch(n.style);
    }
  });
}
export const setPaint = (which: "fill" | "stroke", p: Paint) =>
  updateStyle((s) => {
    s[which] = deepClone(p);
    if (which === "stroke" && p.type !== "none" && !s.strokeWidth) s.strokeWidth = 1;
  }, which === "fill" ? "Cambiar relleno" : "Cambiar trazo");
export const swapFillStroke = () =>
  updateStyle((s) => {
    const f = s.fill;
    s.fill = s.stroke;
    s.stroke = f;
  }, "Intercambiar relleno y trazo");
export const defaultFillStroke = () =>
  updateStyle((s) => {
    s.fill = { type: "solid", color: "#ffffff" };
    s.stroke = { type: "solid", color: "#000000" };
    s.strokeWidth = 1;
  }, "Relleno y trazo por defecto");

export function updateNodes(patch: (n: Node) => void, label: string, ids = sel()) {
  ed().commit(label, (d) => ids.forEach((id) => {
    const n = find(d as Doc, id)?.node;
    if (n) patch(n as Node);
  }));
}

/* ---------- view ---------- */
export function viewportSize() {
  const r = viewportEl?.getBoundingClientRect();
  return { w: r?.width ?? 800, h: r?.height ?? 600 };
}
export function zoomTo(z: number, cx?: number, cy?: number) {
  const { view } = ed();
  const { w, h } = viewportSize();
  const px = cx ?? w / 2;
  const py = cy ?? h / 2;
  const nz = Math.max(0.02, Math.min(64, z));
  const k = nz / view.zoom;
  ed().setView({ zoom: nz, panX: px - (px - view.panX) * k, panY: py - (py - view.panY) * k });
}
export function fitRect(r: { x: number; y: number; w: number; h: number }, pad = 60) {
  const { w, h } = viewportSize();
  const z = Math.max(0.02, Math.min(64, Math.min((w - pad * 2) / Math.max(r.w, 1), (h - pad * 2) / Math.max(r.h, 1))));
  ed().setView({ zoom: z, panX: w / 2 - (r.x + r.w / 2) * z, panY: h / 2 - (r.y + r.h / 2) * z });
}
export const fitArtboard = () => {
  const { doc } = ed();
  fitRect(doc.artboards.find((a) => a.id === doc.activeArtboard) ?? doc.artboards[0]);
};
export const fitAll = () => {
  const { doc } = ed();
  const ab = doc.artboards;
  const x = Math.min(...ab.map((a) => a.x)), y = Math.min(...ab.map((a) => a.y));
  fitRect({ x, y, w: Math.max(...ab.map((a) => a.x + a.w)) - x, h: Math.max(...ab.map((a) => a.y + a.h)) - y });
};
export const zoomSelection = () => {
  const b = selectionBounds(ed().doc, sel());
  if (b) fitRect(b, 80);
  else ed().notify(tt("No hay selección."), "error");
};

/* ---------- artboards ---------- */
export function addArtboard(ab?: Partial<Artboard>) {
  const { doc } = ed();
  const last = doc.artboards.at(-1)!;
  const id = uid("ab");
  ed().commit("Nueva mesa de trabajo", (d) => {
    d.artboards.push({ id, name: `Mesa de trabajo ${d.artboards.length + 1}`, x: last.x + last.w + 60, y: last.y, w: last.w, h: last.h, ...ab });
    d.activeArtboard = id;
  });
  return id;
}
export function duplicateArtboard(id: string) {
  const a = ed().doc.artboards.find((x) => x.id === id);
  if (a) addArtboard({ name: `${a.name} copia`, w: a.w, h: a.h });
}
export function deleteArtboard(id: string) {
  if (ed().doc.artboards.length <= 1) return ed().notify(tt("El documento necesita al menos una mesa de trabajo."), "error");
  const { doc } = ed();
  const ab = doc.artboards.find((a) => a.id === id);
  if (!ab) return;
  // Objetos que solo están en esta mesa: se ofrece borrarlos con ella para no dejarlos sueltos.
  const inside = allNodeIds(doc, false).filter((nid) => {
    const b = worldBounds(doc, nid);
    if (!b) return false;
    const within = b.x >= ab.x - 0.5 && b.y >= ab.y - 0.5 && b.x + b.w <= ab.x + ab.w + 0.5 && b.y + b.h <= ab.y + ab.h + 0.5;
    return within;
  });
  const withObjects = inside.length > 0 && window.confirm(tt("La mesa «{0}» contiene {1} {2}. ¿Borrarlos también?\n\nAceptar: borrar mesa y objetos · Cancelar: borrar solo la mesa", ab.name, inside.length, inside.length === 1 ? tt("objeto") : tt("objetos")));
  ed().commit(withObjects ? "Eliminar mesa y su contenido" : "Eliminar mesa de trabajo", (d) => {
    if (withObjects) removeNodes(d as Doc, inside);
    d.artboards = d.artboards.filter((a) => a.id !== id);
    if (d.activeArtboard === id) d.activeArtboard = d.artboards[0].id;
  });
}

export function addLayer() {
  const id = uid("l");
  ed().commit("Nueva capa", (d) => {
    d.layers.push({ id, name: `Capa ${d.layers.length + 1}`, visible: true, locked: false, color: ["#3e8bff", "#e8572a", "#2e7d4f", "#c94f6d"][d.layers.length % 4], children: [] });
    d.activeLayer = id;
  });
}

/** Insert node into the active (unlocked) layer; returns false if impossible. */
export function insertNode(n: Node, label: string) {
  const { doc } = ed();
  const layer = doc.layers.find((l) => l.id === doc.activeLayer);
  if (!layer || layer.locked || !layer.visible) {
    ed().notify(tt("La capa activa está bloqueada u oculta."), "error");
    return false;
  }
  ed().commit(label, (d) => {
    d.layers.find((l) => l.id === d.activeLayer)!.children.push(n as never);
  });
  ed().select([n.id]);
  return true;
}

export function deleteAnchors() {
  const { anchorSel, selection } = ed();
  const id = selection[0];
  if (!id || !anchorSel.length) return false;
  ed().commit("Eliminar nodos", (d) => {
    const f = find(d as Doc, id);
    if (!f || f.node.type !== "path") return;
    const n = f.node;
    const bySub = new Map<number, Set<number>>();
    anchorSel.forEach((r) => { if (!bySub.has(r.sub)) bySub.set(r.sub, new Set()); bySub.get(r.sub)!.add(r.idx); });
    n.subs = n.subs.map((s, si) => ({ ...s, pts: s.pts.filter((_, i) => !bySub.get(si)?.has(i)) })).filter((s) => s.pts.length >= 2);
    if (!n.subs.length) f.parent.splice(f.index, 1);
  });
  useEd.setState({ anchorSel: [] });
  return true;
}

export const canSelect = (id: string) => !isEffectivelyLocked(ed().doc, id);
export const identity = () => [...I];

/* ---------- ocultar / bloquear ---------- */
export function hideSel() {
  if (!need()) return;
  updateNodes((n) => { n.visible = false; }, "Ocultar selección");
  ed().select([]);
}
export function lockSel() {
  if (!need()) return;
  updateNodes((n) => { n.locked = true; }, "Bloquear selección");
  ed().select([]);
}
export function showAll() {
  ed().commit("Mostrar todo", (d) => {
    d.layers.forEach((l) => { l.visible = true; });
    walk(d as Doc, (n) => { n.visible = true; });
  });
}
export function unlockAll() {
  ed().commit("Desbloquear todo", (d) => {
    d.layers.forEach((l) => { l.locked = false; });
    walk(d as Doc, (n) => { n.locked = false; });
  });
}

/* ---------- trazados compuestos ---------- */
const transformSubs = (subs: SubPath[], M: Mat): SubPath[] =>
  subs.map((s) => ({
    closed: s.closed,
    pts: s.pts.map((p) => {
      const a = ap(M, p.x, p.y), hi = apv(M, p.hix, p.hiy), ho = apv(M, p.hox, p.hoy);
      return { ...p, x: a.x, y: a.y, hix: hi.x, hiy: hi.y, hox: ho.x, hoy: ho.y };
    }),
  }));

/** Une formas y trazados en un solo trazado; donde se solapan queda un hueco (regla par-impar). */
export function makeCompound() {
  if (!need(2)) return;
  const { doc } = ed();
  const ids = zSort(doc, sel()).filter((id) => nodeSubs(find(doc, id)!.node));
  if (ids.length < 2) return ed().notify(tt("El trazado compuesto necesita al menos dos formas o trazados (no texto, imágenes ni grupos)."), "error");
  const bottom = find(doc, ids[0])!;
  const toLocal = inv(bottom.parentM);
  const subs = ids.flatMap((id) => transformSubs(nodeSubs(find(doc, id)!.node)!, mul(toLocal, worldM(doc, id))));
  const src = find(doc, ids.at(-1)!)!.node;
  const id = uid("p");
  ed().commit("Crear trazado compuesto", (d) => {
    const dd = d as Doc;
    const node: PathNode = {
      id, type: "path", name: "Trazado compuesto", visible: true, locked: false, opacity: src.opacity, m: [...I] as Mat,
      subs, fillRule: "evenodd", style: isStyled(src) ? deepClone(src.style) : deepClone(ed().defaultStyle),
    };
    const b = find(dd, ids[0])!;
    b.parent.splice(b.index, 0, node);
    removeNodes(dd, ids);
  });
  ed().select([id]);
}
/** Separa cada subtrazado de los trazados seleccionados en un trazado propio. */
export function releaseCompound() {
  const { doc } = ed();
  const ids = sel().filter((id) => { const n = find(doc, id)?.node; return n?.type === "path" && n.subs.length > 1; });
  if (!ids.length) return ed().notify(tt("Selecciona un trazado compuesto (con varios subtrazados)."), "error");
  const out: string[] = [];
  ed().commit("Soltar trazado compuesto", (d) => {
    for (const id of ids) {
      const f = find(d as Doc, id)!;
      const n = f.node as PathNode;
      const parts = n.subs.map((s, i) => ({ ...deepClone(n), id: uid("p"), name: `${n.name} ${i + 1}`, subs: [deepClone(s)], fillRule: "nonzero" as const }));
      f.parent.splice(f.index, 1, ...parts);
      out.push(...parts.map((p) => p.id));
    }
  });
  ed().select(out);
}

/* ---------- contornear trazo ---------- */
/**
 * Convierte el trazo en un relleno. Si el objeto también tenía relleno, queda un grupo con el
 * relleno original debajo y el contorno del trazo encima (como en Illustrator).
 */
export async function outlineStroke() {
  if (!need()) return;
  const { doc } = ed();
  const ids = styledSelection().filter((id) => {
    const n = find(doc, id)?.node;
    return n && n.type !== "text" && isStyled(n) && n.style.stroke.type !== "none" && n.style.strokeWidth > 0;
  });
  if (!ids.length) return ed().notify(tt("Selecciona formas o trazados con trazo visible (el texto aún no se admite)."), "error");
  const results = new Map<string, SubPath[]>();
  for (const id of ids) {
    const n = find(doc, id)!.node;
    if (!isStyled(n) || n.type === "text") continue;
    const subs = nodeSubs(n);
    if (!subs) continue;
    results.set(id, n.type === "path" && n.widths?.length ? profileOutline(n) : await outlineStrokeSubs(subs, n.style.strokeWidth, n.style.cap, n.style.join));
  }
  const dashed = ids.some((id) => { const n = find(doc, id)?.node; return n && isStyled(n) && n.style.dash.length; });
  const out: string[] = [];
  ed().commit("Contornear trazo", (d) => {
    for (const [id, subs] of results) {
      const f = find(d as Doc, id);
      if (!f || !subs.length || f.node.type === "text" || !isStyled(f.node)) continue;
      const n = f.node;
      const outline: PathNode = {
        id: uid("p"), type: "path", name: `${n.name} (contorno)`, visible: n.visible, locked: false, opacity: 1, m: [...n.m] as Mat,
        subs, fillRule: "nonzero",
        style: { fill: deepClone(n.style.stroke), stroke: { type: "none" }, strokeWidth: 0, cap: "butt", join: "miter", dash: [] },
      };
      if (n.style.fill.type === "none") {
        outline.opacity = n.opacity;
        f.parent[f.index] = outline;
        out.push(outline.id);
      } else {
        const fillNode = { ...deepClone(n), style: { ...deepClone(n.style), stroke: { type: "none" as const }, dash: [] } } as Node;
        const group: Node = {
          id: uid("g"), type: "group", name: n.name, visible: n.visible, locked: false, opacity: n.opacity, m: [...I] as Mat, clip: false,
          children: [fillNode, outline],
        };
        f.parent[f.index] = group;
        out.push(group.id);
      }
    }
  });
  if (out.length) ed().select(out);
  if (dashed) ed().notify(tt("Los trazos discontinuos se contornean como si fueran continuos."));
}

/** Objeto › Crear contornos de texto: cada texto pasa a ser un trazado editable con su mismo estilo. */
export async function outlineText() {
  if (!need()) return;
  const { doc } = ed();
  const all = styledSelection().filter((id) => find(doc, id)?.node.type === "text");
  const ids = all.filter((id) => { const n = find(doc, id)?.node; return n?.type === "text" && !n.onPath; });
  if (all.length > ids.length) ed().notify(tt("El texto en trazado no se puede contornear todavía: suéltalo del trazado primero."));
  if (!ids.length) return all.length ? undefined : ed().notify(tt("Selecciona uno o más textos."), "error");
  const { textToSubs } = await import("./textOutline");
  const results = new Map<string, SubPath[]>();
  const notes = new Set<string>();
  try {
    for (const id of ids) {
      const n = find(doc, id)!.node;
      if (n.type !== "text") continue;
      const r = await textToSubs(n);
      results.set(id, r.subs);
      r.notes.forEach((t) => notes.add(t));
    }
  } catch (e) {
    return ed().notify(tt("No se pudieron cargar las fuentes: {0}", (e as Error).message), "error");
  }
  const out: string[] = [];
  ed().commit("Crear contornos de texto", (d) => {
    for (const [id, subs] of results) {
      const f = find(d as Doc, id);
      if (!f || f.node.type !== "text" || !subs.length) continue;
      const n = f.node;
      const path: PathNode = {
        id: uid("p"), type: "path", name: n.name, visible: n.visible, locked: false, opacity: n.opacity, m: [...n.m] as Mat,
        subs, fillRule: "nonzero", style: deepClone(n.style),
      };
      f.parent[f.index] = path;
      out.push(path.id);
    }
  });
  if (out.length) ed().select(out);
  if (notes.size) ed().notify([...notes].join(" "));
}

/* ---------- Borrador, tijeras y cuchillo ---------- */
type XY = { x: number; y: number };
const cuttable = (n: Node) => n.type !== "group" && n.type !== "text" && n.type !== "image" && !!nodeSubs(n);

/** Objetos afectados: la selección o, sin selección, todo lo desbloqueado que toque `area`. */
function cutTargets(area: { x: number; y: number; w: number; h: number }) {
  const { doc } = ed();
  if (sel().length) return styledSelection().filter((id) => { const n = find(doc, id)?.node; return n && cuttable(n) && !isEffectivelyLocked(doc, id); });
  const out: string[] = [];
  walk(doc, (n, info) => {
    if (!cuttable(n) || info.layer.locked || !info.layer.visible || n.locked || !n.visible || info.ancestors.some((a) => a.locked || !a.visible)) return;
    const b = worldBounds(doc, n.id);
    if (b && b.x <= area.x + area.w && b.x + b.w >= area.x && b.y <= area.y + area.h && b.y + b.h >= area.y) out.push(n.id);
  });
  return out;
}

const ptsArea = (pts: XY[], pad: number) => {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
};

/** Sustituye cada objeto por sus piezas (trazados con el mismo estilo); sin piezas, lo borra. */
function applyPieces(label: string, results: Map<string, SubPath[][]>, fillRule?: "nonzero") {
  const out: string[] = [];
  ed().commit(label, (d) => {
    for (const [id, parts] of results) {
      const f = find(d as Doc, id);
      const base = f && toPathNode(f.node);
      if (!f || !base) continue;
      const nodes = parts.filter((p) => p.length).map((subs, i): PathNode => ({
        ...deepClone(base), id: i === 0 ? base.id : uid("p"), name: f.node.name, subs, fillRule: fillRule ?? base.fillRule,
      }));
      f.parent.splice(f.index, 1, ...nodes);
      out.push(...nodes.map((n) => n.id));
    }
  });
  return out;
}

export async function eraseAlong(pts: XY[]) {
  const st = ed();
  const w = st.toolParams.eraserSize / st.view.zoom;
  const ids = cutTargets(ptsArea(pts, w / 2));
  if (!ids.length) return;
  const { eraseNodes } = await import("./cutOps");
  const res = await eraseNodes(ed().doc, ids, pts, w, 1 / st.view.zoom);
  if (!res.size) return;
  const keepSel = sel().length > 0;
  const out = applyPieces("Borrador", new Map([...res].map(([id, subs]) => [id, subs.length ? [subs] : []])), "nonzero");
  if (keepSel) ed().select(out);
}

export async function knifeAlong(pts: XY[]) {
  if (pts.length < 2) return;
  const st = ed();
  const ids = cutTargets(ptsArea(pts, 1));
  if (!ids.length) return;
  const { knifeNodes } = await import("./cutOps");
  const res = await knifeNodes(ed().doc, ids, pts, 1 / st.view.zoom);
  if (!res.size) return ed().notify(tt("El corte debe atravesar una forma cerrada."));
  ed().select(applyPieces("Cuchillo", res, "nonzero"));
}

export async function scissorsClick(pt: XY) {
  const st = ed();
  const tol = 8 / st.view.zoom;
  const ids = cutTargets({ x: pt.x - tol, y: pt.y - tol, w: tol * 2, h: tol * 2 });
  const { scissorsAt } = await import("./cutOps");
  const r = ids.length ? await scissorsAt(ed().doc, ids, pt, tol) : null;
  if (!r) return ed().notify(tt("Haz clic sobre el contorno de una forma o un trazado."));
  ed().select(applyPieces("Tijeras", new Map([[r.id, r.b ? [r.a, r.b] : [r.a]]])));
}

/* ---------- Constructor de formas ---------- */
const mapSubs = (subs: SubPath[], m: Mat): SubPath[] => subs.map((s) => ({
  closed: s.closed,
  pts: s.pts.map((p) => {
    const a = ap(m, p.x, p.y), hi = apv(m, p.hix, p.hiy), ho = apv(m, p.hox, p.hoy);
    return { ...p, x: a.x, y: a.y, hix: hi.x, hiy: hi.y, hox: ho.x, hoy: ho.y };
  }),
}));

/** Sustituye las formas `ids` por el resultado del constructor (trazados en coordenadas del mundo). */
export function applyShapeBuild(ids: string[], out: { src: string; subs: SubPath[]; merged: boolean }[], remove: boolean) {
  const { doc } = ed();
  const order = zSort(doc, ids);
  const top = order[order.length - 1];
  const rank = (o: { src: string; merged: boolean }) => order.indexOf(o.src) * 2 + (o.merged ? 1 : 0);
  const made: string[] = [];
  ed().commit(remove ? "Constructor de formas: eliminar" : "Constructor de formas: unir", (d) => {
    const ft = find(d as Doc, top);
    if (!ft) return;
    const im = inv(ft.parentM);
    const nodes = [...out].sort((a, b) => rank(a) - rank(b)).map((o): PathNode | null => {
      const src = find(d as Doc, o.src)?.node;
      const base = src && toPathNode(src);
      if (!src || !base) return null;
      return { ...deepClone(base), id: uid("p"), name: src.name, m: [...I] as Mat, subs: mapSubs(o.subs, im), fillRule: "nonzero" };
    }).filter((n): n is PathNode => !!n);
    ft.parent.splice(ft.index + 1, 0, ...nodes);
    removeNodes(d as Doc, ids);
    made.push(...nodes.map((n) => n.id));
  });
  ed().select(made);
}

/* ---------- Símbolos ---------- */
/** Copia de los objetos con la transformación del mundo aplicada y desplazados a `origin`. */
function bakeNodes(doc: Doc, ids: string[], origin: { x: number; y: number }): Node[] {
  return zSort(doc, ids).map((id) => {
    const c = cloneNode(find(doc, id)!.node);
    c.m = mul(tr(-origin.x, -origin.y), worldM(doc, id));
    c.locked = false;
    return c;
  });
}

const symbolCount = (doc: Doc, ref: string) => { let k = 0; walk(doc, (n) => { if (n.type === "symbol" && n.ref === ref) k++; }); return k; };

/** Sustituye la selección por una instancia del símbolo `ref` en la posición de los objetos. */
function replaceSelWithInstance(d: Doc, ids: string[], ref: string, name: string, origin: { x: number; y: number }) {
  const top = zSort(d, ids).at(-1)!;
  const ft = find(d, top)!;
  const inst: Node = { id: uid("s"), type: "symbol", ref, name, visible: true, locked: false, opacity: 1, m: mul(inv(ft.parentM), tr(origin.x, origin.y)) };
  ft.parent.splice(ft.index + 1, 0, inst);
  removeNodes(d, ids);
  return inst.id;
}

export function createSymbol() {
  if (!need()) return;
  const { doc } = ed();
  const ids = sel();
  const b = selectionBounds(doc, ids);
  if (!b) return;
  const n = (doc.symbols?.length ?? 0) + 1;
  const def = { id: uid("sym"), name: `Símbolo ${n}`, children: bakeNodes(doc, ids, b) };
  let inst = "";
  ed().commit("Crear símbolo", (d) => {
    (d.symbols ??= []).push(def as never);
    inst = replaceSelWithInstance(d as Doc, ids, def.id, def.name, b);
  });
  ed().select([inst]);
  ed().notify(tt("«{0}» creado. Arrástralo desde el panel Símbolos para colocar más copias.", def.name));
}

export function placeSymbol(ref: string, at?: { x: number; y: number }) {
  const { doc } = ed();
  const def = doc.symbols?.find((s) => s.id === ref);
  if (!def) return;
  const tmp: Node = { id: uid("s"), type: "symbol", ref, name: def.name, visible: true, locked: false, opacity: 1, m: [...I] as Mat };
  const b = localBounds(tmp) ?? { x: 0, y: 0, w: 0, h: 0 };
  const ab = doc.artboards.find((a) => a.id === doc.activeArtboard)!;
  const c = at ?? { x: ab.x + ab.w / 2, y: ab.y + ab.h / 2 };
  tmp.m = tr(c.x - b.x - b.w / 2, c.y - b.y - b.h / 2);
  insertNode(tmp, "Colocar símbolo");
}

/** Romper enlace: cada instancia seleccionada pasa a ser un grupo editable. */
export function detachSymbol() {
  const { doc } = ed();
  const ids = sel().filter((id) => find(doc, id)?.node.type === "symbol");
  if (!ids.length) return ed().notify(tt("Selecciona una instancia de símbolo."), "error");
  const out: string[] = [];
  ed().commit("Romper enlace con símbolo", (d) => {
    for (const id of ids) {
      const f = find(d as Doc, id);
      if (!f || f.node.type !== "symbol") continue;
      // Se conserva la variante y los cambios propios de la copia.
      const kids = symbolContent(deepClone(f.node) as SymbolNode) ?? [];
      const g: Node = { id: uid("g"), type: "group", name: f.node.name, visible: f.node.visible, locked: false, opacity: f.node.opacity, m: f.node.m, clip: false, children: kids.map((c) => cloneNode(deepClone(c))) };
      f.parent[f.index] = g;
      out.push(g.id);
    }
  });
  ed().select(out);
}

/** Redefinir: el contenido del símbolo pasa a ser la selección; todas las copias se actualizan. */
export function redefineSymbol(ref: string) {
  if (!need()) return;
  const { doc } = ed();
  const ids = sel();
  if (ids.some((id) => { const n = find(doc, id)?.node; return n?.type === "symbol" && n.ref === ref; }))
    return ed().notify(tt("La selección no puede contener copias del mismo símbolo. Rompe antes el enlace."), "error");
  const b = selectionBounds(doc, ids);
  const def = doc.symbols?.find((s) => s.id === ref);
  if (!b || !def) return;
  const children = bakeNodes(doc, ids, b);
  let inst = "";
  ed().commit("Redefinir símbolo", (d) => {
    const s = (d as Doc).symbols!.find((x) => x.id === ref)!;
    s.children = children as never;
    inst = replaceSelWithInstance(d as Doc, ids, ref, def.name, b);
  });
  ed().select([inst]);
  const k = symbolCount(ed().doc, ref);
  ed().notify(tt("«{0}» redefinido: {1} {2}.", def.name, k, k === 1 ? tt("copia actualizada") : tt("copias actualizadas")));
}

/** Variante: otra versión del símbolo (por ejemplo, botón activo o inactivo) a partir de la selección. */
export function addVariant(ref: string) {
  if (!need()) return;
  const { doc } = ed();
  const ids = sel();
  const def = doc.symbols?.find((s) => s.id === ref);
  const b = selectionBounds(doc, ids);
  if (!def || !b) return;
  if (ids.some((id) => { const n = find(doc, id)?.node; return n?.type === "symbol" && n.ref === ref; }))
    return ed().notify(tt("Rompe antes el enlace de la copia para usarla como variante."), "error");
  const vid = uid("var");
  const name = `Variante ${(def.variants?.length ?? 0) + 1}`;
  let inst = "";
  ed().commit("Nueva variante", (d) => {
    const s = (d as Doc).symbols!.find((x) => x.id === ref)!;
    (s.variants ??= []).push({ id: vid, name, children: bakeNodes(doc, ids, b) as never });
    inst = replaceSelWithInstance(d as Doc, ids, ref, def.name, b);
    const n = find(d as Doc, inst)?.node;
    if (n?.type === "symbol") n.variant = vid;
  });
  ed().select([inst]);
  ed().notify(tt("«{0}» añadida a «{1}». Cambia de variante en cualquier copia desde Propiedades.", name, def.name));
}
export function deleteVariant(ref: string, vid: string) {
  ed().commit("Eliminar variante", (d) => {
    const s = (d as Doc).symbols?.find((x) => x.id === ref);
    if (s) s.variants = s.variants?.filter((v) => v.id !== vid);
    walk(d as Doc, (n) => { if (n.type === "symbol" && n.ref === ref && n.variant === vid) delete (n as SymbolNode).variant; });
  });
}
export function renameVariant(ref: string, vid: string, name: string) {
  ed().commit("Renombrar variante", (d) => { const v = (d as Doc).symbols?.find((x) => x.id === ref)?.variants?.find((x) => x.id === vid); if (v) v.name = name; });
}

export function renameSymbol(ref: string, name: string) {
  ed().commit("Renombrar símbolo", (d) => { const s = (d as Doc).symbols?.find((x) => x.id === ref); if (s) s.name = name; });
}

/** Eliminar un símbolo: sus copias se convierten antes en grupos, para no perder nada. */
export function deleteSymbol(ref: string) {
  const k = symbolCount(ed().doc, ref);
  ed().commit("Eliminar símbolo", (d) => {
    const doc = d as Doc;
    const def = doc.symbols?.find((s) => s.id === ref);
    if (!def) return;
    const hits: { parent: Node[]; index: number; node: Node }[] = [];
    walk(doc, (n, info) => { if (n.type === "symbol" && n.ref === ref) hits.push({ parent: info.parent, index: info.index, node: n }); });
    for (const h of hits) {
      h.parent[h.index] = { id: uid("g"), type: "group", name: h.node.name, visible: h.node.visible, locked: h.node.locked, opacity: h.node.opacity, m: h.node.m, clip: false, children: def.children.map((c) => cloneNode(deepClone(c))) };
    }
    doc.symbols = doc.symbols!.filter((s) => s.id !== ref);
  });
  if (k) ed().notify(tt("Símbolo eliminado. Sus {0} copias se han convertido en grupos.", k));
}

export const symbolUses = (ref: string) => symbolCount(ed().doc, ref);

/* ---------- Texto en trazado ---------- */
/**
 * Con un texto y un trazado (o forma) seleccionados, el texto pasa a seguir el trazado, que deja
 * de dibujarse. Con solo un trazado, se crea un texto nuevo sobre él.
 */
export function textOnPath() {
  const { doc, defaultStyle } = ed();
  const ids = sel();
  const text = ids.map((id) => find(doc, id)).find((f) => f?.node.type === "text");
  const path = ids.map((id) => find(doc, id)).find((f) => f && f.node.type !== "text" && f.node.type !== "group" && !!nodeSubs(f.node));
  if (!path || ids.length > 2) return ed().notify(tt("Selecciona un trazado o forma (y, si quieres, el texto que irá sobre él)."), "error");
  const pathWorld = mul(path.parentM, path.node.m);
  let out = "";
  ed().commit("Texto en trazado", (d) => {
    const pf = find(d as Doc, path.node.id)!;
    if (text) {
      const tf = find(d as Doc, text.node.id)!;
      if (tf.node.type !== "text") return;
      const toText = mul(inv(mul(tf.parentM, tf.node.m)), pathWorld);
      tf.node.onPath = { subs: mapSubsM(nodeSubs(pf.node)!, toText), offset: 0 };
      delete tf.node.box;
      out = tf.node.id;
    } else {
      const fill = defaultStyle.fill.type === "none" ? { type: "solid" as const, color: "#1b1b1b" } : defaultStyle.fill;
      const t: Node = {
        id: uid("t"), type: "text", name: "Texto en trazado", visible: true, locked: false, opacity: 1, m: pf.node.m, text: "Escribe sobre el trazado",
        font: "IBM Plex Sans", size: 24, weight: 400, italic: false, lineHeight: 1.2, tracking: 0, align: "left",
        style: { ...defaultStyle, fill, stroke: { type: "none" } }, onPath: { subs: deepClone(nodeSubs(pf.node)!), offset: 0 },
      };
      pf.parent.splice(pf.index + 1, 0, t);
      out = t.id;
    }
    removeNodes(d as Doc, [path.node.id]);
  });
  ed().select([out]);
  if (!text) useEd.setState({ editingText: out });
}

/** Suelta el texto del trazado: el texto vuelve a ser normal y el trazado reaparece. */
export function releaseTextPath() {
  const { doc } = ed();
  const ids = sel().filter((id) => { const n = find(doc, id)?.node; return n?.type === "text" && !!n.onPath; });
  if (!ids.length) return ed().notify(tt("Selecciona un texto en trazado."), "error");
  ed().commit("Soltar texto del trazado", (d) => {
    for (const id of ids) {
      const f = find(d as Doc, id);
      if (!f || f.node.type !== "text" || !f.node.onPath) continue;
      const path: PathNode = {
        id: uid("p"), type: "path", name: "Trazado", visible: true, locked: false, opacity: 1, m: [...f.node.m] as Mat, subs: deepClone(f.node.onPath.subs), fillRule: "nonzero",
        style: { fill: { type: "none" }, stroke: { type: "solid", color: "#1b1b1b" }, strokeWidth: 1, cap: "butt", join: "miter", dash: [] },
      };
      delete f.node.onPath;
      f.parent.splice(f.index, 0, path);
    }
  });
}

const mapSubsM = (subs: SubPath[], m: Mat): SubPath[] => subs.map((s) => ({
  closed: s.closed,
  pts: s.pts.map((p) => { const a = ap(m, p.x, p.y), hi = apv(m, p.hix, p.hiy), ho = apv(m, p.hox, p.hoy); return { ...p, x: a.x, y: a.y, hix: hi.x, hiy: hi.y, hox: ho.x, hoy: ho.y }; }),
}));
