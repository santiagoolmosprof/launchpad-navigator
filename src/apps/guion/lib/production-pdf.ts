import type { jsPDF as JsPDF } from "jspdf";
import { breakdownSheets, callSheet, castList, dood, SHEET_CATEGORIES, STRIP_COLORS, STRIP_LABELS, stripKind } from "./production-docs";
import { doodTable } from "./reports";
import type { Scene, ScreenplayDocument } from "./types";
import { BREAKDOWN_COLORS, deriveScenes, formatEighths } from "./utils";

/*
 * PDF de producción con jsPDF (A4, Helvetica). Una pequeña utilidad de tablas con texto
 * ajustado y saltos de página repite la cabecera de la tabla en cada página.
 */

type Col = { title: string; w: number; align?: "left" | "center" | "right"; fill?: (row: string[]) => [number, number, number] | null };
const M = 12;
const slug = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "guion";
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const fmtDate = (iso: string) => { const d = new Date(`${iso}T12:00:00`); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); };
const short = (iso: string) => { const d = new Date(`${iso}T12:00:00`); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit" }); };

async function newPdf(orientation: "portrait" | "landscape" = "portrait") {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation, unit: "mm", format: "a4" });
  pdf.setLineHeightFactor(1.2);
  return pdf;
}
const W = (pdf: JsPDF) => pdf.internal.pageSize.getWidth();
const H = (pdf: JsPDF) => pdf.internal.pageSize.getHeight();

function footer(pdf: JsPDF, text: string) {
  const n = pdf.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.setTextColor(120);
    pdf.text(text, M, H(pdf) - 6);
    pdf.text(`${i} / ${n}`, W(pdf) - M, H(pdf) - 6, { align: "right" });
    pdf.setTextColor(20);
  }
}

/** Dibuja una tabla desde `y`; devuelve la y final. Las anchuras son proporcionales. */
function table(pdf: JsPDF, y: number, cols: Col[], rows: string[][], opts: { size?: number; head?: [number, number, number]; onNewPage?: () => number } = {}) {
  const size = opts.size ?? 8;
  const total = cols.reduce((n, c) => n + c.w, 0);
  const width = W(pdf) - M * 2;
  const ws = cols.map((c) => (c.w / total) * width);
  const lh = size * 0.42;
  const head = () => {
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(size - 0.5);
    const hh = Math.max(...cols.map((c, i) => (pdf.splitTextToSize(c.title, ws[i]! - 2) as string[]).length)) * lh + 3;
    pdf.setFillColor(...(opts.head ?? [235, 235, 238])); pdf.rect(M, y, width, hh, "F");
    let x = M;
    cols.forEach((c, i) => { pdf.text(pdf.splitTextToSize(c.title, ws[i]! - 2) as string[], c.align === "center" ? x + ws[i]! / 2 : c.align === "right" ? x + ws[i]! - 1 : x + 1, y + lh + 0.6, { align: c.align ?? "left" }); x += ws[i]!; });
    y += hh;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(size);
  };
  head();
  for (const row of rows) {
    const lines = row.map((cell, i) => pdf.splitTextToSize(cell ?? "", ws[i]! - 2) as string[]);
    const rh = Math.max(1, ...lines.map((l) => l.length)) * lh + 2.4;
    if (y + rh > H(pdf) - 14) { pdf.addPage(); y = opts.onNewPage?.() ?? M; head(); }
    let x = M;
    cols.forEach((c, i) => {
      const f = c.fill?.(row);
      if (f) { pdf.setFillColor(...f); pdf.rect(x, y, ws[i]!, rh, "F"); }
      pdf.text(lines[i]!, c.align === "center" ? x + ws[i]! / 2 : c.align === "right" ? x + ws[i]! - 1 : x + 1, y + lh + 0.4, { align: c.align ?? "left" });
      x += ws[i]!;
    });
    pdf.setDrawColor(215); pdf.setLineWidth(0.1); pdf.line(M, y + rh, M + width, y + rh);
    y += rh;
  }
  return y;
}

function titleBlock(pdf: JsPDF, title: string, kind: string, sub: string) {
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(15); pdf.text(kind, M, 17);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(90);
  pdf.text(`${title}${sub ? ` · ${sub}` : ""}`, M, 22.5);
  pdf.setTextColor(20);
  pdf.setDrawColor(30); pdf.setLineWidth(0.4); pdf.line(M, 25, W(pdf) - M, 25);
  return 31;
}

/* ------------------------------------------------------------ hoja de desglose */

/** Hojas de desglose estándar (una por escena) con las casillas de cada categoría en su color. */
export async function exportBreakdownSheets(doc: ScreenplayDocument, sceneIds?: string[]) {
  const pdf = await newPdf();
  const sheets = breakdownSheets(doc).filter((s) => !sceneIds || sceneIds.includes(s.scene.id));
  const width = W(pdf) - M * 2;
  sheets.forEach((sheet, n) => {
    if (n > 0) pdf.addPage();
    const s = sheet.scene;
    let y = titleBlock(pdf, doc.title, "HOJA DE DESGLOSE", `Hoja ${sheet.sheetNumber}`);
    // Franja con el color de la tira.
    pdf.setFillColor(...STRIP_COLORS[stripKind(s)]); pdf.setDrawColor(60); pdf.setLineWidth(0.3);
    pdf.rect(M, y, width, 20, "FD");
    const cells: [string, string][] = [["ESCENA", s.number], ["INT / EXT", s.intExt], ["DÍA / NOCHE", s.dayNight], ["PÁGINAS", formatEighths(s.eighths)], ["PÁG. GUION", s.pageLabel], ["JORNADA", sheet.day?.name ?? "—"]];
    const cw = width / cells.length;
    cells.forEach(([k, v], i) => {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(6.5); pdf.setTextColor(70); pdf.text(k, M + i * cw + 2, y + 5);
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(12); pdf.setTextColor(20); pdf.text(pdf.splitTextToSize(v, cw - 4)[0] as string, M + i * cw + 2, y + 13);
      if (i) pdf.line(M + i * cw, y, M + i * cw, y + 20);
    });
    y += 24;
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(7); pdf.setTextColor(90); pdf.text("DECORADO / LOCALIZACIÓN", M, y); pdf.setTextColor(20);
    pdf.setFontSize(11); pdf.text(s.location, M, y + 5);
    y += 10;
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(7); pdf.setTextColor(90); pdf.text("SINOPSIS", M, y); pdf.setTextColor(20);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(9);
    const syn = pdf.splitTextToSize(s.synopsis === "Sin sinopsis" ? "—" : s.synopsis, width) as string[];
    pdf.text(syn.slice(0, 4), M, y + 4.5);
    y += 6 + Math.min(4, syn.length) * 4;
    // Casillas por categoría, a dos columnas, con altura según el contenido.
    const colW = (width - 4) / 2;
    const boxes = SHEET_CATEGORIES.map((cat) => ({ cat, lines: sheet.items[cat].flatMap((t) => pdf.splitTextToSize(`· ${t}`, colW - 4) as string[]) }));
    const heights = boxes.map((b) => 9 + Math.max(2, b.lines.length) * 3.8);
    const colY = [y, y];
    boxes.forEach((b, i) => {
      const c = colY[0]! <= colY[1]! ? 0 : 1;
      let by = colY[c]!;
      const h = heights[i]!;
      if (by + h > H(pdf) - 14) { pdf.addPage(); colY[0] = colY[1] = titleBlock(pdf, doc.title, "HOJA DE DESGLOSE (cont.)", `Escena ${s.number}`); by = colY[c]!; }
      const x = M + c * (colW + 4);
      pdf.setDrawColor(150); pdf.setLineWidth(0.2);
      pdf.setFillColor(...hex(BREAKDOWN_COLORS[b.cat])); pdf.rect(x, by, colW, 6, "FD");
      pdf.rect(x, by, colW, h);
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(8); pdf.text(b.cat.toUpperCase(), x + 2, by + 4.2);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5);
      if (b.lines.length) pdf.text(b.lines, x + 2, by + 10);
      colY[c] = by + h + 3;
    });
  });
  if (!sheets.length) { pdf.setFontSize(12); pdf.text("No hay escenas en el guion.", M, 30); }
  footer(pdf, `${doc.title} · Desglose · ${new Date().toLocaleDateString("es-ES")}`);
  pdf.save(`${slug(doc.title)}-desglose${sceneIds?.length === 1 ? `-escena-${sheets[0]?.scene.number ?? ""}` : ""}.pdf`);
}

/* ------------------------------------------------------------ DOOD */


const CODE_FILL: Record<string, [number, number, number]> = { SW: [200, 230, 200], SWF: [200, 230, 200], WF: [200, 230, 200], W: [226, 240, 226], H: [250, 240, 200] };

export async function exportDood(doc: ScreenplayDocument) {
  const pdf = await newPdf("landscape");
  const { headers, rows, days } = doodTable(doc);
  let y = titleBlock(pdf, doc.title, "DAY OUT OF DAYS (DOOD)", `${days.length} jornadas · ${rows.length} intérpretes`);
  if (!days.length) { pdf.setFontSize(10); pdf.text("Crea jornadas en el plan de rodaje para calcular el DOOD.", M, y + 4); }
  else {
    const cols: Col[] = headers.map((t, i) => {
      const dayCol = i >= 3 && i < 3 + days.length;
      return { title: t, w: i === 0 ? 5 : i === 1 ? 20 : i === 2 ? 18 : dayCol ? 7 : 7, align: i <= 2 ? "left" : "center", ...(dayCol ? { fill: (row: string[]) => CODE_FILL[row[i] ?? ""] ?? null } : {}) };
    });
    y = table(pdf, y, cols, rows, { size: 7.5 });
    pdf.setFontSize(7); pdf.setTextColor(90);
    pdf.text("SW: empieza · W: trabaja · WF: termina · SWF: empieza y termina · H: en espera (cobra sin rodar)", M, Math.min(y + 6, H(pdf) - 10));
  }
  footer(pdf, `${doc.title} · DOOD · ${new Date().toLocaleDateString("es-ES")}`);
  pdf.save(`${slug(doc.title)}-dood.pdf`);
}

/* ------------------------------------------------------------ stripboard */

export async function exportStripboard(doc: ScreenplayDocument) {
  const pdf = await newPdf("landscape");
  const scenes = deriveScenes(doc);
  const cast = new Map(castList(doc).map((c) => [c.name, c.id]));
  let y = titleBlock(pdf, doc.title, "PLAN DE RODAJE · TIRAS", `${doc.days.length} jornadas`);
  const width = W(pdf) - M * 2;
  const strip = (s: Scene) => {
    if (y + 8 > H(pdf) - 14) { pdf.addPage(); y = M; }
    pdf.setFillColor(...STRIP_COLORS[stripKind(s)]); pdf.setDrawColor(120); pdf.setLineWidth(0.15);
    pdf.rect(M, y, width, 7.5, "FD");
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.5); pdf.text(s.number, M + 2, y + 5);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5);
    pdf.text(STRIP_LABELS[stripKind(s)], M + 14, y + 5);
    pdf.setFont("helvetica", "bold");
    pdf.text(pdf.splitTextToSize(s.location, 70)[0] as string, M + 38, y + 5);
    pdf.setFont("helvetica", "normal");
    pdf.text(pdf.splitTextToSize(s.synopsis === "Sin sinopsis" ? "" : s.synopsis, 95)[0] as string ?? "", M + 112, y + 5);
    pdf.text(s.characters.map((c) => cast.get(c)).filter(Boolean).join(", "), M + 210, y + 5);
    pdf.setFont("helvetica", "bold"); pdf.text(formatEighths(s.eighths), M + width - 2, y + 5, { align: "right" });
    y += 7.5;
  };
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(6.5); pdf.setTextColor(90);
  [["ESC.", 2], ["INT/EXT · D/N", 14], ["DECORADO", 38], ["SINOPSIS", 112], ["REPARTO (Nº)", 210]].forEach(([t, x]) => pdf.text(String(t), M + Number(x), y));
  pdf.text("PÁG.", M + width - 2, y, { align: "right" }); pdf.setTextColor(20);
  y += 2;
  doc.days.forEach((day, i) => {
    const list = day.sceneIds.map((id) => scenes.find((s) => s.id === id)).filter((s): s is Scene => !!s);
    list.forEach(strip);
    if (y + 7 > H(pdf) - 14) { pdf.addPage(); y = M; }
    pdf.setFillColor(25, 25, 28); pdf.rect(M, y, width, 6.5, "F");
    pdf.setTextColor(255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(8);
    pdf.text(`FIN DE LA JORNADA ${i + 1} · ${day.name} · ${fmtDate(day.date)}`, M + 2, y + 4.4);
    pdf.text(`${formatEighths(list.reduce((n, s) => n + s.eighths, 0))} pág.`, M + width - 2, y + 4.4, { align: "right" });
    pdf.setTextColor(20);
    y += 9;
  });
  const assigned = new Set(doc.days.flatMap((d) => d.sceneIds));
  const free = scenes.filter((s) => !assigned.has(s.id));
  if (free.length) {
    if (y + 12 > H(pdf) - 14) { pdf.addPage(); y = M; }
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(9); pdf.text("SIN PROGRAMAR", M, y + 4); y += 6;
    free.forEach(strip);
  }
  const legend = (Object.keys(STRIP_LABELS) as (keyof typeof STRIP_LABELS)[]);
  if (y + 10 > H(pdf) - 14) { pdf.addPage(); y = M; }
  y += 4;
  legend.forEach((k, i) => { pdf.setFillColor(...STRIP_COLORS[k]); pdf.setDrawColor(120); pdf.rect(M + i * 34, y, 4, 4, "FD"); pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.text(STRIP_LABELS[k], M + i * 34 + 6, y + 3.2); });
  footer(pdf, `${doc.title} · Tiras · ${new Date().toLocaleDateString("es-ES")}`);
  pdf.save(`${slug(doc.title)}-tiras.pdf`);
}

/* ------------------------------------------------------------ hoja de citación */

export async function exportCallSheetPdf(doc: ScreenplayDocument, dayId: string) {
  const cs = callSheet(doc, dayId);
  if (!cs) return;
  const pdf = await newPdf();
  const width = W(pdf) - M * 2;
  const info = cs.day.info ?? {};
  // Cabecera: título, jornada y citación general destacada.
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(16); pdf.text(doc.title.toUpperCase(), M, 17);
  pdf.setFontSize(10); pdf.setFont("helvetica", "normal"); pdf.text(`HOJA DE CITACIÓN · Jornada ${cs.dayNumber} de ${cs.totalDays} · ${cs.day.name}`, M, 23);
  pdf.text(fmtDate(cs.day.date), M, 28);
  pdf.setDrawColor(20); pdf.setLineWidth(0.5); pdf.rect(W(pdf) - M - 52, 10, 52, 21);
  pdf.setFontSize(7); pdf.text("CITACIÓN GENERAL EQUIPO", W(pdf) - M - 49, 15);
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(20); pdf.text(info.crewCall || cs.day.callTime || "—", W(pdf) - M - 26, 25.5, { align: "center" });
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.text(`Primer plano: ${info.shootingCall || "—"}`, W(pdf) - M - 49, 29.5);
  let y = 34;
  // Datos de la jornada.
  const facts: [string, string][] = [
    ["Localización", cs.day.location || "—"], ["Dirección", info.address || "—"], ["Aparcamiento", info.parking || "—"], ["Hospital más cercano", info.hospital || "—"],
    ["Tiempo", info.weather || "—"], ["Amanecer / atardecer", `${info.sunrise || "—"} / ${info.sunset || "—"}`], ["Dirección (realización)", info.director || "—"], ["Producción", info.producer || "—"],
  ];
  const half = width / 2;
  facts.forEach(([k, v], i) => {
    const x = M + (i % 2) * half;
    const yy = y + Math.floor(i / 2) * 9;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(6.5); pdf.setTextColor(100); pdf.text(k.toUpperCase(), x, yy);
    pdf.setTextColor(20); pdf.setFontSize(9); pdf.text(pdf.splitTextToSize(v, half - 4)[0] as string, x, yy + 4);
  });
  y += Math.ceil(facts.length / 2) * 9 + 2;
  const section = (t: string) => { if (y + 12 > H(pdf) - 14) { pdf.addPage(); y = M; } pdf.setFont("helvetica", "bold"); pdf.setFontSize(9.5); pdf.text(t, M, y + 4); y += 6; };
  section(`ESCENAS · ${formatEighths(cs.pages)} pág.`);
  const castIds = new Map(cs.cast.map((c) => [c.member.name, c.member.id]));
  const allCast = new Map(castList(doc).map((c) => [c.name, c.id]));
  y = table(pdf, y, [
    { title: "Esc.", w: 6, align: "center" }, { title: "Decorado / descripción", w: 40 }, { title: "D/N", w: 9, align: "center" }, { title: "Pág.", w: 7, align: "center" }, { title: "Reparto", w: 14 },
  ], cs.scenes.map((s) => [s.number, `${s.intExt}. ${s.location}${s.synopsis !== "Sin sinopsis" ? `\n${s.synopsis}` : ""}`, isNightLabel(s.dayNight), formatEighths(s.eighths), s.characters.map((c) => castIds.get(c) ?? allCast.get(c)).filter(Boolean).join(", ")]), { size: 8 });
  y += 4;
  section("REPARTO");
  y = table(pdf, y, [
    { title: "Nº", w: 4, align: "center" }, { title: "Personaje", w: 18 }, { title: "Intérprete", w: 18 }, { title: "Estado", w: 7, align: "center" },
    { title: "Citación", w: 8, align: "center" }, { title: "Maq. y pel.", w: 8, align: "center" }, { title: "En set", w: 8, align: "center" }, { title: "Notas", w: 16 },
  ], cs.cast.map((c) => [String(c.member.id), c.member.name, c.member.actor, c.code, c.call, c.makeup, c.set, c.notes]), { size: 8 });
  if (!cs.cast.length) { pdf.setFontSize(8); pdf.text("Sin reparto citado.", M, y + 4); y += 6; }
  y += 4;
  if (cs.needs.length) {
    section("NECESIDADES DE LA JORNADA");
    y = table(pdf, y, [{ title: "Departamento", w: 14 }, { title: "Elementos", w: 50 }], cs.needs.map(([cat, items]) => [cat, items.join(", ")]), { size: 8 });
    y += 4;
  }
  if (cs.day.notes) {
    section("NOTAS");
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5);
    const lines = pdf.splitTextToSize(cs.day.notes, width) as string[];
    pdf.text(lines, M, y + 2); y += lines.length * 3.8 + 4;
  }
  if (cs.next) {
    section(`AVANCE · Jornada ${cs.dayNumber + 1} · ${fmtDate(cs.next.day.date)}`);
    y = table(pdf, y, [{ title: "Esc.", w: 6, align: "center" }, { title: "Decorado", w: 40 }, { title: "D/N", w: 9, align: "center" }, { title: "Pág.", w: 7, align: "center" }],
      cs.next.scenes.map((s) => [s.number, `${s.intExt}. ${s.location}`, isNightLabel(s.dayNight), formatEighths(s.eighths)]), { size: 8, head: [245, 240, 225] });
  }
  footer(pdf, `${doc.title} · Hoja de citación · Jornada ${cs.dayNumber}`);
  pdf.save(`${slug(doc.title)}-citacion-jornada-${cs.dayNumber}.pdf`);
}

const isNightLabel = (dn: string) => (/NOCHE|ANOCHECER|MADRUGADA/i.test(dn) ? "N" : "D");
