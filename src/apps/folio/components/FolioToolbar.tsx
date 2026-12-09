import type { Editor } from "@tiptap/react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Highlighter, ImagePlus, IndentDecrease, IndentIncrease, Italic, Link2, List, ListOrdered, Quote, Redo2, RemoveFormatting, Search, Strikethrough, Table as TableIcon, Underline, Undo2,
} from "lucide-react";
import { ToolButton, ToolGroup, Toolbar } from "@/suite/shell/AppShell";
import { currentStyle, STYLE_LIST, type StyleId } from "../lib/styles";

import { tt } from "@/suite/i18n";
const FONTS = [
  { label: tt("IBM Plex Sans"), value: '"IBM Plex Sans", sans-serif' },
  { label: tt("Source Serif 4"), value: '"Source Serif 4", Georgia, serif' },
  { label: tt("Arial"), value: "Arial, sans-serif" },
  { label: tt("Georgia"), value: "Georgia, serif" },
  { label: tt("IBM Plex Mono"), value: '"IBM Plex Mono", monospace' },
];
const SIZES = ["9pt", "10pt", "11pt", "12pt", "14pt", "16pt", "18pt", "24pt", "32pt"];
const LINE_HEIGHTS = [["1.15", "1,15"], ["1.5", "1,5"], ["1.75", "1,75"], ["2", "2,0"]];

/** Barra de formato de Folio (una sola fila, como el resto de apps de la suite). */
export function FolioToolbar({ editor: e, onFind, onImage, onLink, onStyles }: { editor: Editor | null; onFind: () => void; onImage: () => void; onLink: () => void; onStyles: () => void }) {
  const c = () => e!.chain().focus();
  const style = currentStyle(e);
  return (
    <Toolbar>
      <ToolGroup>
        <ToolButton title={tt("Deshacer (Ctrl+Z)")} disabled={!e?.can().undo()} onClick={() => c().undo().run()}><Undo2 /></ToolButton>
        <ToolButton title={tt("Rehacer (Ctrl+Y)")} disabled={!e?.can().redo()} onClick={() => c().redo().run()}><Redo2 /></ToolButton>
      </ToolGroup>
      <ToolGroup>
        <select className="st-select w-28" aria-label={tt("Estilo")} title={tt("Estilo del párrafo")} value={style} onChange={(ev) => { if (ev.target.value === "__edit") onStyles(); else e?.commands.applyStyle(ev.target.value as StyleId); }}>
          {STYLE_LIST.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          <option value="__edit">{tt("Modificar estilos…")}</option>
        </select>
        <select className="st-select w-32" aria-label={tt("Tipografía")} value={(e?.getAttributes("textStyle").fontFamily as string) || ""} onChange={(ev) => ev.target.value ? c().setFontFamily(ev.target.value).run() : c().unsetFontFamily().run()}>
          <option value="">{tt("Fuente base")}</option>
          {FONTS.map((f) => <option key={f.label} value={f.value}>{f.label}</option>)}
        </select>
        <select className="st-select w-16" aria-label={tt("Tamaño de fuente")} value={(e?.getAttributes("textStyle").fontSize as string) || "11pt"} onChange={(ev) => c().setFontSize(ev.target.value).run()}>
          {SIZES.map((s) => <option key={s} value={s}>{s.replace("pt", "")}</option>)}
        </select>
      </ToolGroup>
      <ToolGroup>
        <ToolButton title={tt("Negrita (Ctrl+B)")} active={e?.isActive("bold")} onClick={() => c().toggleBold().run()}><Bold /></ToolButton>
        <ToolButton title={tt("Cursiva (Ctrl+I)")} active={e?.isActive("italic")} onClick={() => c().toggleItalic().run()}><Italic /></ToolButton>
        <ToolButton title={tt("Subrayado (Ctrl+U)")} active={e?.isActive("underline")} onClick={() => c().toggleUnderline().run()}><Underline /></ToolButton>
        <ToolButton title={tt("Tachado")} active={e?.isActive("strike")} onClick={() => c().toggleStrike().run()}><Strikethrough /></ToolButton>
        <label className="st-tool" title={tt("Color de texto")}><span className="font-semibold">A</span><input type="color" aria-label={tt("Color de texto")} defaultValue="#1e293b" className="folio-color" onChange={(ev) => c().setColor(ev.target.value).run()} /></label>
        <label className="st-tool" title={tt("Resaltado")}><Highlighter /><input type="color" aria-label={tt("Color de resaltado")} defaultValue="#fef08a" className="folio-color" onChange={(ev) => c().toggleHighlight({ color: ev.target.value }).run()} /></label>
        <ToolButton title={tt("Borrar formato")} onClick={() => c().unsetAllMarks().run()}><RemoveFormatting /></ToolButton>
      </ToolGroup>
      <ToolGroup>
        <ToolButton title={tt("Alinear a la izquierda")} active={e?.isActive({ textAlign: "left" })} onClick={() => c().setTextAlign("left").run()}><AlignLeft /></ToolButton>
        <ToolButton title={tt("Centrar")} active={e?.isActive({ textAlign: "center" })} onClick={() => c().setTextAlign("center").run()}><AlignCenter /></ToolButton>
        <ToolButton title={tt("Alinear a la derecha")} active={e?.isActive({ textAlign: "right" })} onClick={() => c().setTextAlign("right").run()}><AlignRight /></ToolButton>
        <ToolButton title={tt("Justificar")} active={e?.isActive({ textAlign: "justify" })} onClick={() => c().setTextAlign("justify").run()}><AlignJustify /></ToolButton>
      </ToolGroup>
      <ToolGroup>
        <ToolButton title={tt("Lista con viñetas")} active={e?.isActive("bulletList")} onClick={() => c().toggleBulletList().run()}><List /></ToolButton>
        <ToolButton title={tt("Lista numerada")} active={e?.isActive("orderedList")} onClick={() => c().toggleOrderedList().run()}><ListOrdered /></ToolButton>
        <ToolButton title={tt("Cita")} active={e?.isActive("blockquote")} onClick={() => c().toggleBlockquote().run()}><Quote /></ToolButton>
        <ToolButton title={tt("Disminuir sangría")} onClick={() => c().decreaseIndent().run()}><IndentDecrease /></ToolButton>
        <ToolButton title={tt("Aumentar sangría")} onClick={() => c().increaseIndent().run()}><IndentIncrease /></ToolButton>
        <select className="st-select" aria-label={tt("Interlineado")} title={tt("Interlineado")} defaultValue="1.5" onChange={(ev) => c().setLineHeight(ev.target.value).run()}>
          {LINE_HEIGHTS.map(([v, l]) => <option key={v} value={v}>{tt("Interl.")} {l}</option>)}
        </select>
      </ToolGroup>
      <ToolGroup>
        <ToolButton title={tt("Insertar imagen")} onClick={onImage}><ImagePlus /></ToolButton>
        <ToolButton title={tt("Insertar tabla")} onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><TableIcon /></ToolButton>
        <ToolButton title={tt("Enlace (Ctrl+K)")} active={e?.isActive("link")} onClick={onLink}><Link2 /></ToolButton>
      </ToolGroup>
      <ToolButton title={tt("Buscar y reemplazar (Ctrl+H)")} onClick={onFind}><Search /> {tt("Buscar")}</ToolButton>
    </Toolbar>
  );
}
