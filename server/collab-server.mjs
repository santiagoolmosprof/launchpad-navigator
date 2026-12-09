#!/usr/bin/env node
/**
 * Servidor de colaboración de Atelier (protocolo y-websocket).
 *
 *   npm run collab-server            # escucha en el puerto 1234
 *   PORT=8080 npm run collab-server
 *
 * Guarda las salas en memoria mientras haya alguien conectado (y 10 minutos más). Detrás de un
 * proxy con HTTPS, la dirección para Atelier es wss://tu-dominio/.
 * Cualquiera que conozca el nombre de una sala puede unirse: los nombres son aleatorios y largos,
 * pero si el servidor es público conviene ponerlo detrás de una autenticación.
 */
import http from "node:http";
import { WebSocketServer } from "ws";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as awarenessProtocol from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";

const PORT = Number(process.env.PORT || 1234);
const KEEP_MS = 10 * 60 * 1000;
const MAX_MESSAGE = 8 * 1024 * 1024;
const MSG_SYNC = 0;
const MSG_AWARENESS = 1;

/** @type {Map<string, { doc: Y.Doc, awareness: awarenessProtocol.Awareness, conns: Map<import("ws").WebSocket, Set<number>>, timer?: NodeJS.Timeout }>} */
const rooms = new Map();

function getRoom(name) {
  let room = rooms.get(name);
  if (room) { clearTimeout(room.timer); return room; }
  const doc = new Y.Doc();
  const awareness = new awarenessProtocol.Awareness(doc);
  awareness.setLocalState(null);
  room = { doc, awareness, conns: new Map() };
  const r = room;
  doc.on("update", (update, origin) => {
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MSG_SYNC);
    syncProtocol.writeUpdate(enc, update);
    const msg = encoding.toUint8Array(enc);
    for (const conn of r.conns.keys()) if (conn !== origin) send(conn, msg);
  });
  awareness.on("update", ({ added, updated, removed }, origin) => {
    const changed = [...added, ...updated, ...removed];
    const ids = origin && r.conns.get(origin);
    if (ids) { added.forEach((id) => ids.add(id)); removed.forEach((id) => ids.delete(id)); }
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MSG_AWARENESS);
    encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(awareness, changed));
    const msg = encoding.toUint8Array(enc);
    for (const conn of r.conns.keys()) send(conn, msg);
  });
  rooms.set(name, room);
  return room;
}

function send(conn, msg) {
  if (conn.readyState !== 1) return;
  try { conn.send(msg); } catch { conn.close(); }
}

function leave(name, conn) {
  const room = rooms.get(name);
  if (!room) return;
  const ids = room.conns.get(conn);
  room.conns.delete(conn);
  if (ids?.size) awarenessProtocol.removeAwarenessStates(room.awareness, [...ids], null);
  if (!room.conns.size) room.timer = setTimeout(() => { if (!room.conns.size) { room.doc.destroy(); rooms.delete(name); } }, KEEP_MS);
}

const server = http.createServer((_req, res) => { res.writeHead(200, { "content-type": "text/plain; charset=utf-8" }); res.end("Servidor de colaboración de Atelier\n"); });
const wss = new WebSocketServer({ server, maxPayload: MAX_MESSAGE });

wss.on("connection", (conn, req) => {
  const name = decodeURIComponent((req.url || "/").slice(1).split("?")[0]);
  if (!/^[\w-]{6,64}$/.test(name)) { conn.close(1008, "Sala no válida"); return; }
  conn.binaryType = "arraybuffer";
  const room = getRoom(name);
  room.conns.set(conn, new Set());

  conn.on("message", (data) => {
    try {
      const dec = decoding.createDecoder(new Uint8Array(data));
      const enc = encoding.createEncoder();
      const type = decoding.readVarUint(dec);
      if (type === MSG_SYNC) {
        encoding.writeVarUint(enc, MSG_SYNC);
        syncProtocol.readSyncMessage(dec, enc, room.doc, conn);
        if (encoding.length(enc) > 1) send(conn, encoding.toUint8Array(enc));
      } else if (type === MSG_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(room.awareness, decoding.readVarUint8Array(dec), conn);
      }
    } catch (err) { console.error("Mensaje no válido:", err.message); }
  });
  conn.on("close", () => leave(name, conn));

  // Saludo: paso 1 de la sincronización y quién está conectado.
  const enc = encoding.createEncoder();
  encoding.writeVarUint(enc, MSG_SYNC);
  syncProtocol.writeSyncStep1(enc, room.doc);
  send(conn, encoding.toUint8Array(enc));
  const states = room.awareness.getStates();
  if (states.size) {
    const a = encoding.createEncoder();
    encoding.writeVarUint(a, MSG_AWARENESS);
    encoding.writeVarUint8Array(a, awarenessProtocol.encodeAwarenessUpdate(room.awareness, [...states.keys()]));
    send(conn, encoding.toUint8Array(a));
  }
});

server.listen(PORT, () => console.log(`Colaboración de Atelier en ws://localhost:${PORT}`));
