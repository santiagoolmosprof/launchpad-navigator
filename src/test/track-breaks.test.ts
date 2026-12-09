import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TextSelection } from "@tiptap/pm/state";
import { finalHtml, listChanges, TrackChanges } from "@/apps/folio/lib/track-changes";
import { parseHeading } from "@/apps/guion/lib/utils";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));
function setup(html: string) {
  const e = new Editor({ extensions: [StarterKit, TrackChanges.configure({ author: () => "Ana" })], content: html });
  editors.push(e);
  e.commands.setTrackChanges(true);
  return e;
}
const at = (e: Editor, pos: number) => e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos)));
const paras = (e: Editor) => { const out: string[] = []; e.state.doc.forEach((n) => out.push(n.textContent)); return out; };

describe("control de cambios: marcas de párrafo", () => {
  it("unir dos párrafos queda como eliminación del ¶ y se puede aceptar o rechazar", () => {
    const e = setup("<p>uno</p><p>dos</p>");
    at(e, 6); // inicio de «dos»
    e.commands.joinBackward();
    expect(paras(e)).toEqual(["uno", "dos"]);
    expect(e.state.doc.child(0).attrs.tcBreak).toMatchObject({ kind: "del", author: "Ana" });
    const ch = listChanges(e.state.doc);
    expect(ch).toHaveLength(1);
    expect(ch[0]).toMatchObject({ kind: "deletion" });
    expect(finalHtml(e.getHTML())).toBe("<p>unodos</p>");
    e.commands.acceptChange(ch[0]!.id);
    expect(paras(e)).toEqual(["unodos"]);
    expect(e.state.doc.child(0).attrs.tcBreak).toBeNull();
  });

  it("rechazar una unión deja los párrafos como estaban", () => {
    const e = setup("<p>uno</p><p>dos</p>");
    at(e, 6); e.commands.joinBackward();
    e.commands.rejectChange();
    expect(paras(e)).toEqual(["uno", "dos"]);
    expect(listChanges(e.state.doc)).toHaveLength(0);
  });

  it("Intro queda como párrafo nuevo; rechazarlo vuelve a unir", () => {
    const e = setup("<p>unodos</p>");
    at(e, 4); e.commands.splitBlock();
    expect(paras(e)).toEqual(["uno", "dos"]);
    expect(e.state.doc.child(0).attrs.tcBreak).toMatchObject({ kind: "ins" });
    expect(e.state.doc.child(1).attrs.tcBreak).toBeNull();
    e.commands.rejectChange();
    expect(paras(e)).toEqual(["unodos"]);
  });

  it("borrar un Intro propio lo deshace sin dejar rastro", () => {
    const e = setup("<p>unodos</p>");
    at(e, 4); e.commands.splitBlock();
    e.commands.joinBackward();
    expect(paras(e)).toEqual(["unodos"]);
    expect(e.state.doc.child(0).attrs.tcBreak).toBeNull();
    expect(listChanges(e.state.doc)).toHaveLength(0);
  });

  it("la marca sobrevive al HTML", () => {
    const e = setup("<p>uno</p><p>dos</p>");
    at(e, 6); e.commands.joinBackward();
    const again = setup(e.getHTML());
    expect(again.state.doc.child(0).attrs.tcBreak).toMatchObject({ kind: "del", author: "Ana" });
  });
});

describe("Guion: encabezados de escena", () => {
  it("separa localización, decorado y momento", () => {
    expect(parseHeading("INT. FARO - CUARTO DE LAS MÁQUINAS - DÍA")).toMatchObject({ intExt: "INT", location: "FARO", set: "CUARTO DE LAS MÁQUINAS", dayNight: "DÍA" });
    expect(parseHeading("EXT. PLAYA - NOCHE")).toMatchObject({ location: "PLAYA", set: "", dayNight: "NOCHE" });
    expect(parseHeading("INT. CASA")).toMatchObject({ location: "CASA", dayNight: "DÍA" });
  });
});

describe("control de cambios: Intro y texto", () => {
  it("el párrafo nuevo y lo que se escribe en él son un solo cambio", () => {
    const e = new Editor({ extensions: [StarterKit, TrackChanges.configure({ author: () => "Ana" })], content: "<p>uno</p>" });
    e.commands.setTrackChanges(true);
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 4)));
    e.commands.splitBlock();
    e.view.dispatch(e.state.tr.insertText("dos"));
    const ch = listChanges(e.state.doc);
    expect(ch).toHaveLength(1);
    expect(ch[0]!.text).toBe("¶ dos");
    e.commands.rejectChange(ch[0]!.id);
    expect(e.getText()).toBe("uno");
    e.destroy();
  });
});
