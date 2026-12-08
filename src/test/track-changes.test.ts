import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TextSelection } from "@tiptap/pm/state";
import { finalHtml, htmlWithComments, listChanges, TrackChanges } from "@/apps/folio/lib/track-changes";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));
function setup(html: string, author = "Ana") {
  const editor = new Editor({ extensions: [StarterKit, TrackChanges.configure({ author: () => author })], content: html });
  editors.push(editor);
  editor.commands.setTrackChanges(true);
  return editor;
}
const typeAt = (e: Editor, pos: number, text: string) => { e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos))); e.view.dispatch(e.state.tr.insertText(text)); };
const backspace = (e: Editor) => { const p = e.state.selection.from; e.view.dispatch(e.state.tr.delete(p - 1, p)); };

describe("Folio: control de cambios", () => {
  it("lo escrito queda como inserción del autor, agrupado en un cambio", () => {
    const e = setup("<p>Hola mundo</p>");
    typeAt(e, 5, " querido");
    typeAt(e, 13, "!");
    const ch = listChanges(e.state.doc);
    expect(ch).toHaveLength(1);
    expect(ch[0]).toMatchObject({ kind: "insertion", author: "Ana", text: " querido!" });
    expect(e.getText()).toBe("Hola querido! mundo");
  });

  it("borrar no elimina: marca, y el cursor retrocede con cada retroceso", () => {
    const e = setup("<p>abcdef</p>");
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 5)));
    backspace(e); backspace(e);
    expect(e.getText()).toBe("abcdef");
    const ch = listChanges(e.state.doc);
    expect(ch).toHaveLength(1);
    expect(ch[0]).toMatchObject({ kind: "deletion", text: "cd" });
    expect(e.state.selection.from).toBe(3);
  });

  it("borrar una inserción propia la elimina de verdad", () => {
    const e = setup("<p>uno</p>");
    typeAt(e, 4, " dos");
    e.view.dispatch(e.state.tr.delete(4, 8));
    expect(e.getText()).toBe("uno");
    expect(listChanges(e.state.doc)).toHaveLength(0);
  });

  it("reemplazar una selección deja eliminación + inserción", () => {
    const e = setup("<p>el gato negro</p>");
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 4, 8)));
    e.view.dispatch(e.state.tr.insertText("perro"));
    const ch = listChanges(e.state.doc);
    expect(ch.map((c) => [c.kind, c.text])).toEqual([["deletion", "gato"], ["insertion", "perro"]]);
  });

  it("aceptar y rechazar", () => {
    const e = setup("<p>el gato negro</p>");
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 4, 8)));
    e.view.dispatch(e.state.tr.insertText("perro"));
    const [del] = listChanges(e.state.doc);
    e.commands.rejectChange(del!.id);
    expect(e.getText()).toBe("el gatoperro negro");
    e.commands.acceptChange();
    expect(listChanges(e.state.doc)).toHaveLength(0);
    expect(e.getText()).toBe("el gatoperro negro");
    e.commands.setTrackChanges(true);
    e.view.dispatch(e.state.tr.delete(4, 8));
    e.commands.acceptChange();
    expect(e.getText()).toBe("el perro negro");
  });

  it("desactivado, edita normal; la vista final y el HTML de exportación", () => {
    const e = setup("<p>abc</p>");
    e.commands.setTrackChanges(false);
    e.view.dispatch(e.state.tr.delete(1, 2));
    expect(e.getText()).toBe("bc");
    expect(finalHtml('<p>a<del data-tc="">x</del><ins data-tc="">y</ins></p>')).toBe("<p>ay</p>");
    expect(htmlWithComments(e, [{ id: "k", from: 1, to: 3 }])).toContain('data-cref="k"');
  });
});
