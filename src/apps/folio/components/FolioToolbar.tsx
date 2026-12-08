import type { Editor } from "@tiptap/react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Highlighter, ImagePlus, IndentDecrease, IndentIncrease, Italic, Link2, List, ListOrdered, Quote, Redo2, RemoveFormatting, Search, Strikethrough, Table as TableIcon, Underline, Undo2,
} from "lucide-react";
import { ToolButton, ToolGroup, Toolbar } from "@/suite/shell/AppShell";

const FONTS = [
  { label: "IBM Plex Sans", value: '"IBM Plex Sans", sans-serif' },
  { label: "Source Serif 4", value: '"Source Serif 4", Georgia, serif' },
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "IBM Plex Mono", value: '"IBM Plex Mono", monospace' },
];
const SIZES = ["9pt", "10pt", "11pt", "12pt", "14pt", "16pt", "18pt", "24pt", "32pt"];
const LINE_HEIGHTS = [["1.15", "1,15"], ["1.5", "1,5"], ["1.75", "1,75"], ["2", "2,0"]];

/** Barra de formato de Folio (una sola fila, como el resto de apps de la suite). */
export function FolioToolbar({ editor: e, onFind, onImage, onLink }: { editor: Editor | null; onFind: () => void; onImage: () => void; onLink: () => void }) {
  const c = () => e!.chain().focus();
  const block = e?.isActive("heading", { level: 1 }) ? "h1" : e?.isActive("heading", { level: 2 }) ? "h2" : e?.isActive("heading", { level: 3 }) ? "h3" : "p";
  const setBlock = (v: string) => { if (v === "p") c().setParagraph().run(); else c().setHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run(); };
  return (
    <Toolbar>
      <ToolGroup>
        <ToolButton title="Deshacer (Ctrl+Z)" disabled={!e?.can().undo()} onClick={() => c().undo().run()}><Undo2 /></ToolButton>
        <ToolButton title="Rehacer (Ctrl+Y)" disabled={!e?.can().redo()} onClick={() => c().redo().run()}><Redo2 /></ToolButton>
      </ToolGroup>
      <ToolGroup>
        <select className="st-select" aria-label="Estilo de párrafo" value={block} onChange={(ev) => setBlock(ev.target.value)}>
          <option value="p">Normal</option><option value="h1">Título 1</option><option value="h2">Título 2</option><option value="h3">Título 3</option>
        </select>
        <select className="st-select w-32" aria-label="Tipografía" value={(e?.getAttributes("textStyle").fontFamily as string) || ""} onChange={(ev) => ev.target.value ? c().setFontFamily(ev.target.value).run() : c().unsetFontFamily().run()}>
          <option value="">Fuente base</option>
          {FONTS.map((f) => <option key={f.label} value={f.value}>{f.label}</option>)}
        </select>
        <select className="st-select w-16" aria-label="Tamaño de fuente" value={(e?.getAttributes("textStyle").fontSize as string) || "11pt"} onChange={(ev) => c().setFontSize(ev.target.value).run()}>
          {SIZES.map((s) => <option key={s} value={s}>{s.replace("pt", "")}</option>)}
        </select>
      </ToolGroup>
      <ToolGroup>
        <ToolButton title="Negrita (Ctrl+B)" active={e?.isActive("bold")} onClick={() => c().toggleBold().run()}><Bold /></ToolButton>
        <ToolButton title="Cursiva (Ctrl+I)" active={e?.isActive("italic")} onClick={() => c().toggleItalic().run()}><Italic /></ToolButton>
        <ToolButton title="Subrayado (Ctrl+U)" active={e?.isActive("underline")} onClick={() => c().toggleUnderline().run()}><Underline /></ToolButton>
        <ToolButton title="Tachado" active={e?.isActive("strike")} onClick={() => c().toggleStrike().run()}><Strikethrough /></ToolButton>
        <label className="st-tool" title="Color de texto"><span className="font-semibold">A</span><input type="color" aria-label="Color de texto" defaultValue="#1e293b" className="folio-color" onChange={(ev) => c().setColor(ev.target.value).run()} /></label>
        <label className="st-tool" title="Resaltado"><Highlighter /><input type="color" aria-label="Color de resaltado" defaultValue="#fef08a" className="folio-color" onChange={(ev) => c().toggleHighlight({ color: ev.target.value }).run()} /></label>
        <ToolButton title="Borrar formato" onClick={() => c().unsetAllMarks().run()}><RemoveFormatting /></ToolButton>
      </ToolGroup>
      <ToolGroup>
        <ToolButton title="Alinear a la izquierda" active={e?.isActive({ textAlign: "left" })} onClick={() => c().setTextAlign("left").run()}><AlignLeft /></ToolButton>
        <ToolButton title="Centrar" active={e?.isActive({ textAlign: "center" })} onClick={() => c().setTextAlign("center").run()}><AlignCenter /></ToolButton>
        <ToolButton title="Alinear a la derecha" active={e?.isActive({ textAlign: "right" })} onClick={() => c().setTextAlign("right").run()}><AlignRight /></ToolButton>
        <ToolButton title="Justificar" active={e?.isActive({ textAlign: "justify" })} onClick={() => c().setTextAlign("justify").run()}><AlignJustify /></ToolButton>
      </ToolGroup>
      <ToolGroup>
        <ToolButton title="Lista con viñetas" active={e?.isActive("bulletList")} onClick={() => c().toggleBulletList().run()}><List /></ToolButton>
        <ToolButton title="Lista numerada" active={e?.isActive("orderedList")} onClick={() => c().toggleOrderedList().run()}><ListOrdered /></ToolButton>
        <ToolButton title="Cita" active={e?.isActive("blockquote")} onClick={() => c().toggleBlockquote().run()}><Quote /></ToolButton>
        <ToolButton title="Disminuir sangría" onClick={() => c().decreaseIndent().run()}><IndentDecrease /></ToolButton>
        <ToolButton title="Aumentar sangría" onClick={() => c().increaseIndent().run()}><IndentIncrease /></ToolButton>
        <select className="st-select" aria-label="Interlineado" title="Interlineado" defaultValue="1.5" onChange={(ev) => c().setLineHeight(ev.target.value).run()}>
          {LINE_HEIGHTS.map(([v, l]) => <option key={v} value={v}>Interl. {l}</option>)}
        </select>
      </ToolGroup>
      <ToolGroup>
        <ToolButton title="Insertar imagen" onClick={onImage}><ImagePlus /></ToolButton>
        <ToolButton title="Insertar tabla" onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><TableIcon /></ToolButton>
        <ToolButton title="Enlace (Ctrl+K)" active={e?.isActive("link")} onClick={onLink}><Link2 /></ToolButton>
      </ToolGroup>
      <ToolButton title="Buscar y reemplazar (Ctrl+H)" onClick={onFind}><Search /> Buscar</ToolButton>
    </Toolbar>
  );
}
