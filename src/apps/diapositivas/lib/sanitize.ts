/** Limpia el HTML de los textos (lo que llega de archivos ajenos, del portapapeles o de PPTX). */
const ALLOWED = new Set(["A", "P", "BR", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "SPAN", "UL", "OL", "LI", "SUB", "SUP", "DIV", "FONT"]);
const cache = new Map<string, string>();

function walk(node: Node, out: Document): Node | null {
  if (node.nodeType === 3) return out.createTextNode(node.textContent ?? "");
  if (node.nodeType !== 1) return null;
  const el = node as HTMLElement;
  const kids = () => { const frag = out.createDocumentFragment(); el.childNodes.forEach((c) => { const n = walk(c, out); if (n) frag.appendChild(n); }); return frag; };
  if (!ALLOWED.has(el.tagName)) return el.tagName === "SCRIPT" || el.tagName === "STYLE" ? null : kids();
  const tag = el.tagName === "DIV" ? "P" : el.tagName === "FONT" ? "SPAN" : el.tagName;
  const copy = out.createElement(tag);
  const st: string[] = [];
  const c = el.style?.color || el.getAttribute("color");
  if (c && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]{3,20})$/i.test(c.trim())) st.push(`color:${c.trim()}`);
  const bg = el.style?.backgroundColor;
  if (bg && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]{3,20})$/i.test(bg.trim())) st.push(`background-color:${bg.trim()}`);
  if (el.style?.fontWeight && /^(bold|[5-9]00)$/.test(el.style.fontWeight)) st.push("font-weight:700");
  if (el.style?.fontStyle === "italic") st.push("font-style:italic");
  if (el.style?.textDecoration && /underline|line-through/.test(el.style.textDecoration)) st.push(`text-decoration:${el.style.textDecoration.match(/underline|line-through/)![0]}`);
  const ta = el.style?.textAlign;
  if (tag === "P" && ta && /^(left|center|right)$/.test(ta)) st.push(`text-align:${ta}`);
  if (st.length) copy.setAttribute("style", st.join(";"));
  if (tag === "A") {
    const href = el.getAttribute("href") ?? "";
    if (/^(https?:|mailto:|#slide:)/i.test(href)) { copy.setAttribute("href", href); if (!href.startsWith("#")) { copy.setAttribute("target", "_blank"); copy.setAttribute("rel", "noopener noreferrer"); } }
  }
  copy.appendChild(kids());
  return copy;
}

export function clean(html: string): string {
  if (typeof DOMParser === "undefined" || !html) return html ?? "";
  const hit = cache.get(html);
  if (hit !== undefined) return hit;
  const src = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const out = document.implementation.createHTMLDocument("");
  const box = out.createElement("div");
  src.body.childNodes.forEach((c) => { const n = walk(c, out); if (n) box.appendChild(n); });
  const res = box.innerHTML;
  if (cache.size > 2000) cache.clear();
  cache.set(html, res);
  return res;
}

/**
 * Limpieza para incrustaciones (dibujos de Gaudí y escenas de Lope generados por la propia suite):
 * conserva estilos en línea e imágenes SVG en data URL, y quita scripts, eventos y enlaces activos.
 */
export function cleanEmbed(html: string): string {
  if (typeof DOMParser === "undefined" || !html) return html ?? "";
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  doc.body.querySelectorAll("script,style,iframe,object,embed,link,meta,form,input,button,svg foreignObject").forEach((n) => n.remove());
  doc.body.querySelectorAll("*").forEach((n) => {
    for (const a of Array.from(n.attributes)) {
      const v = a.value.trim().toLowerCase();
      if (a.name.startsWith("on") || a.name === "href" || a.name === "srcset" || a.name === "xlink:href") n.removeAttribute(a.name);
      else if (a.name === "src" && !/^data:image\/(svg\+xml|png|jpeg|webp)/.test(v)) n.removeAttribute(a.name);
      else if (a.name === "style" && /url\(|expression/.test(v)) n.removeAttribute(a.name);
    }
  });
  return doc.body.innerHTML;
}

const ICON_TAGS = new Set(["path", "circle", "rect", "line", "polyline", "polygon", "ellipse", "g"]);
const ICON_ATTRS = new Set(["d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "points", "transform", "fill", "stroke-width", "opacity"]);
/** Nodos de un icono: solo figuras SVG con atributos geométricos. */
export function cleanIcon(svg: string): string {
  if (typeof DOMParser === "undefined" || !svg) return "";
  const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${svg}</svg>`, "image/svg+xml");
  const out: string[] = [];
  const walk = (n: Element): string => {
    const tag = n.tagName.toLowerCase();
    if (!ICON_TAGS.has(tag)) return "";
    const attrs = Array.from(n.attributes).filter((a) => ICON_ATTRS.has(a.name) && !/[<>"]|url\(/i.test(a.value)).map((a) => ` ${a.name}="${a.value}"`).join("");
    return `<${tag}${attrs}>${Array.from(n.children).map(walk).join("")}</${tag}>`;
  };
  Array.from(doc.documentElement.children).forEach((c) => out.push(walk(c)));
  return out.join("");
}
