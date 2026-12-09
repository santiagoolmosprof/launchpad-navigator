import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Editor } from "@tiptap/react";
import { BookPlus, EyeOff, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { MenuItem } from "../shell/menu";
import type { SpellMenuDetail } from "./extension";
import { addToDictionary, ignoreWord, onSpellChange, personalWords, removeFromDictionary, setSpellEnabled, spellEnabled, suggestions } from "./spell";

import { tt } from "@/suite/i18n";
/** Menú contextual del corrector: sugerencias, añadir al diccionario personal u omitir. */
export function SpellMenu({ editor }: { editor: Editor | null }) {
  const [menu, setMenu] = useState<(SpellMenuDetail & { list: string[] | null }) | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const open = (e: Event) => {
      const d = (e as CustomEvent<SpellMenuDetail>).detail;
      setMenu({ ...d, list: null });
      void suggestions(d.word).then((list) => setMenu((m) => (m && m.from === d.from ? { ...m, list } : m)));
    };
    dom.addEventListener("st-spell-menu", open);
    return () => dom.removeEventListener("st-spell-menu", open);
  }, [editor]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setMenu(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(null); };
    window.addEventListener("mousedown", close); window.addEventListener("keydown", key); window.addEventListener("scroll", close, true);
    ref.current?.querySelector("button")?.focus();
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", key); window.removeEventListener("scroll", close, true); };
  }, [menu]);
  if (!menu || !editor) return null;
  const replace = (s: string) => {
    // Solo si la palabra sigue ahí (el texto pudo cambiar mientras el menú estaba abierto).
    if (editor.state.doc.textBetween(menu.from, menu.to) === menu.word) editor.chain().focus().insertContentAt({ from: menu.from, to: menu.to }, s).run();
    setMenu(null);
  };
  const x = Math.min(menu.x, window.innerWidth - 230);
  const y = Math.min(menu.y, window.innerHeight - 260);
  return (
    <div ref={ref} role="menu" aria-label={tt("Ortografía: {0}", menu.word)} className="st-spell-menu" style={{ left: x, top: y }}>
      {menu.list === null && <div className="st-muted px-2 py-1.5 text-xs">{tt("Buscando sugerencias…")}</div>}
      {menu.list?.length === 0 && <div className="st-muted px-2 py-1.5 text-xs">{tt("Sin sugerencias")}</div>}
      {menu.list?.map((s) => <button key={s} type="button" role="menuitem" className="is-suggestion" onClick={() => replace(s)}>{s}</button>)}
      <hr />
      <button type="button" role="menuitem" onClick={() => { addToDictionary(menu.word); setMenu(null); }}><BookPlus /> {tt("Añadir «")}{menu.word}{tt("» al diccionario")}</button>
      <button type="button" role="menuitem" onClick={() => { ignoreWord(menu.word); setMenu(null); }}><EyeOff /> {tt("Omitir en esta sesión")}</button>
    </div>
  );
}

const useSpellOn = () => useSyncExternalStore(onSpellChange, spellEnabled, () => true);

/** Entradas de menú comunes: activar el corrector y abrir el diccionario personal. */
export function useSpellMenuItems(openDictionary: () => void): MenuItem[] {
  const on = useSpellOn();
  return [
    { label: tt("Revisión ortográfica"), checked: on, run: () => setSpellEnabled(!on) },
    { label: tt("Diccionario personal…"), run: openDictionary },
  ];
}

export function DictionaryDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [list, setList] = useState<string[]>([]);
  const [word, setWord] = useState("");
  useEffect(() => { if (open) setList(personalWords()); }, [open]);
  useEffect(() => onSpellChange(() => setList(personalWords())), []);
  const add = () => { const w = word.trim(); if (w && !/\s/.test(w)) { addToDictionary(w); setWord(""); } };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-md">
        <DialogTitle>{tt("Diccionario personal")}</DialogTitle>
        <DialogDescription>{tt("Palabras que el corrector da por buenas en todas las apps de Atelier (nombres propios, tecnicismos…).")}</DialogDescription>
        <div className="flex gap-2">
          <input className="st-input flex-1" value={word} placeholder={tt("Nueva palabra")} aria-label={tt("Nueva palabra")} onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
          <button type="button" className="st-action is-primary" onClick={add}>{tt("Añadir")}</button>
        </div>
        <ul className="st-dict-list">
          {list.map((w) => (
            <li key={w}><span>{w}</span><button type="button" className="st-tool" aria-label={tt("Quitar {0}", w)} title={tt("Quitar")} onClick={() => removeFromDictionary(w)}><Trash2 /></button></li>
          ))}
          {!list.length && <li className="st-muted">{tt("Aún no has añadido palabras.")}</li>}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
