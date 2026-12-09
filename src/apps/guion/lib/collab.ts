import { create } from "zustand";
import { getSchema } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { updateYFragment, yXmlFragmentToProseMirrorRootNode } from "@tiptap/y-tiptap";
import type * as Y from "yjs";
import { bindFields } from "@/suite/collab/fields";
import type { CollabSession } from "@/suite/collab/session";
import { blocksToContent, readBlocks, scriptExtensions } from "../editor/schema";
import { updateDoc, useGuion } from "./store";
import type { ScreenplayDocument, ScriptBlock } from "./types";

/**
 * Colaboración en Guion. El texto del guion vive en el Y.Doc de la sala:
 * - con el editor abierto, la extensión Collaboration de TipTap lo sincroniza;
 * - sin él (tarjetas, plan de rodaje…), este módulo pasa los bloques al Y.Doc y al revés.
 * El resto del guion (personajes, desglose, plan, comentarios…) y los datos de cada bloque que no
 * son texto (sinopsis, color, acto, revisión) se comparten campo a campo.
 */
export const useGuionCollab = create<{ session: CollabSession | null; ready: boolean; editorBound: boolean }>(() => ({ session: null, ready: false, editorBound: false }));

const KEYS = [
  "title", "author", "format", "paper", "ideas", "characters", "locations", "revisions", "activeRevisionId",
  "pagesLocked", "sceneNumbersLocked", "lockedPageBaseline", "lockedSceneBaseline", "comments", "breakdown",
  "shots", "storyboards", "days", "avRows", "beats", "plotlines",
] as const;
type Extras = Omit<ScriptBlock, "id" | "type" | "text" | "dual">;
type Shared = Pick<ScreenplayDocument, (typeof KEYS)[number]> & { blockExtras: Record<string, Extras> };

function extrasOf(blocks: ScriptBlock[]) {
  const out: Record<string, Extras> = {};
  for (const { id, type: _t, text: _x, dual: _d, ...rest } of blocks) {
    void _t; void _x; void _d;
    if (Object.keys(rest).length) out[id] = rest;
  }
  return out;
}
const view = (d: ScreenplayDocument): Shared => ({ ...Object.fromEntries(KEYS.map((k) => [k, d[k]])), blockExtras: extrasOf(d.blocks) } as Shared);

const MIRROR = "guion-mirror";
let schema: ReturnType<typeof getSchema> | null = null;
const getGuionSchema = () => (schema ??= getSchema(scriptExtensions()));

/** Bloques del Y.Doc, con los datos extra que ya hubiera en el guion local. */
function blocksFromY(fragment: Y.XmlFragment, prev: ScriptBlock[]): ScriptBlock[] {
  const node = yXmlFragmentToProseMirrorRootNode(fragment, getGuionSchema()) as PMNode;
  const old = new Map(prev.map((b) => [b.id, b]));
  return readBlocks(node).map(({ id, type, text, dual }) => {
    const o = old.get(id);
    const t = ["sceneHeading", "character", "transition", "shot"].includes(type) ? text.toUpperCase() : text;
    if (o && o.type === type && o.text === t && !!o.dual === dual) return o;
    const { dual: _d, ...rest } = o ?? ({} as Partial<ScriptBlock>);
    void _d;
    return { ...rest, id, type, text: t, ...(dual ? { dual: true } : {}) };
  });
}

function writeBlocks(ydoc: Y.Doc, fragment: Y.XmlFragment, blocks: ScriptBlock[]) {
  const node = getGuionSchema().nodeFromJSON(blocksToContent(blocks));
  ydoc.transact(() => updateYFragment(ydoc, fragment, node, { mapping: new Map(), isOMark: new Map() }), MIRROR);
}

/** Empieza a sincronizar el guion abierto con la sala. Devuelve la función para pararlo. */
export function startGuionCollab(session: CollabSession, host: boolean): () => void {
  let stopped = false;
  let cleanup: (() => void) | null = null;
  useGuionCollab.setState({ session, ready: false });
  void session.ready.then(() => {
    if (stopped) return;
    const d0 = useGuion.getState().doc;
    if (!d0) return;
    const ydoc = session.ydoc;
    const fragment = ydoc.getXmlFragment("default");
    let lastBlocks = d0.blocks;
    if (fragment.length === 0) { if (host) writeBlocks(ydoc, fragment, d0.blocks); }
    else if (!useGuionCollab.getState().editorBound) {
      const blocks = blocksFromY(fragment, d0.blocks);
      lastBlocks = blocks;
      updateDoc((d) => ({ ...d, blocks }));
    }
    // Ya hay texto en la sala (o es la primera vez y se acaba de subir): el editor puede ligarse.
    useGuionCollab.setState({ ready: true });
    const fields = bindFields<Shared>(ydoc, [...KEYS, "blockExtras"], view(useGuion.getState().doc!), host, (patch) => {
      const { blockExtras, ...rest } = patch;
      updateDoc((d) => {
        const blocks = blockExtras ? d.blocks.map((b) => ({ id: b.id, type: b.type, text: b.text, ...(b.dual ? { dual: true } : {}), ...blockExtras[b.id] })) : d.blocks;
        if (blockExtras) lastBlocks = blocks;
        return { ...d, ...rest, blocks };
      });
    });
    // Cambios locales: datos del guion siempre; el texto solo si el editor no está abierto.
    const unsub = useGuion.subscribe((s, prev) => {
      if (!s.doc || s.doc === prev.doc) return;
      fields.push(view(s.doc));
      if (s.doc.blocks !== lastBlocks && !useGuionCollab.getState().editorBound) { lastBlocks = s.doc.blocks; writeBlocks(ydoc, fragment, s.doc.blocks); }
      else lastBlocks = s.doc.blocks;
    });
    // Texto que llega de otros con el editor cerrado.
    const observer = (_e: unknown, tr: Y.Transaction) => {
      if (tr.origin === MIRROR || useGuionCollab.getState().editorBound) return;
      const d = useGuion.getState().doc;
      if (!d) return;
      const blocks = blocksFromY(fragment, d.blocks);
      lastBlocks = blocks;
      updateDoc((x) => ({ ...x, blocks }));
    };
    fragment.observeDeep(observer);
    cleanup = () => { unsub(); fields.destroy(); fragment.unobserveDeep(observer); };
  });
  return () => { stopped = true; cleanup?.(); if (useGuionCollab.getState().session === session) useGuionCollab.setState({ session: null, ready: false }); };
}
