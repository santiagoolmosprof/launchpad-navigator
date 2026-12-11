/**
 * Traduce la interfaz de Goya al idioma de Gremio sin tocar el código del editor, que está
 * escrito en inglés: un observador sustituye los textos visibles y las etiquetas accesibles
 * (aria-label, title, placeholder, alt) que tienen traducción. React sigue gobernando el DOM:
 * cuando vuelve a escribir un texto, se traduce de nuevo.
 */
import { ES, ES_PATTERNS } from "./es";

const ATTRS = ["aria-label", "title", "placeholder", "alt"];

export function translateText(text: string): string | null {
  const key = text.trim();
  if (!key) return null;
  const hit = ES[key];
  if (hit !== undefined) return hit === key ? null : text.replace(key, hit);
  for (const [re, fn] of ES_PATTERNS) {
    const m = key.match(re);
    if (m) return text.replace(key, fn(...m));
  }
  return null;
}

function translateNode(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const parent = node.parentElement;
    if (!parent || parent.closest("[data-no-translate],textarea,script,style")) return;
    const out = translateText(node.nodeValue ?? "");
    if (out !== null && out !== node.nodeValue) node.nodeValue = out;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  if (el.closest("[data-no-translate]")) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v) { const out = translateText(v); if (out !== null && out !== v) el.setAttribute(a, out); }
  }
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) translateNode(n);
    else for (const a of ATTRS) {
      const e = n as Element, v = e.getAttribute(a);
      if (v) { const out = translateText(v); if (out !== null && out !== v) e.setAttribute(a, out); }
    }
  }
}

/** Empieza a traducir dentro de `root`. Devuelve la función que lo detiene. */
export function translateTree(root: Element) {
  translateNode(root);
  const obs = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") translateNode(m.target);
      else if (m.type === "attributes") translateNode(m.target);
      else m.addedNodes.forEach(translateNode);
    }
  });
  obs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  return () => obs.disconnect();
}
