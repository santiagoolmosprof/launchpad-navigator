/** Plantillas de Cajal: cada una crea un libro con sus hojas, fórmulas y formato. */
import { tt } from "@/suite/i18n";
import { blankSheet, sheetFrom, type CellStyle, type Sheet } from "./model";
import { PALETTES } from "@/suite/brand/palette";

const T = PALETTES.hojas;
const head: CellStyle = { b: true, bg: T.sel, color: T.dark, border: true };
const title: CellStyle = { b: true, color: T.dark };
const total: CellStyle = { b: true, border: true };
const eur: CellStyle = { fmt: "currency" };

export type HojasTemplate = { id: string; name: string; tag: string; kind: string; description: string; title: string; build: () => Sheet[] };

const withCols = (s: Sheet, w: Record<number, number>, freeze?: number) => { s.colW = w; if (freeze) s.freezeR = freeze; return s; };

export const TEMPLATES: HojasTemplate[] = [
  {
    id: "blank", name: tt("Hoja en blanco"), tag: tt("GENERAL"), kind: tt("Libro vacío"), description: tt("Empieza desde cero."), title: tt("Libro sin título"),
    build: () => [blankSheet(tt("Hoja1"))],
  },
  {
    id: "presupuesto", name: tt("Presupuesto mensual"), tag: tt("FINANZAS"), kind: tt("Ingresos y gastos"), description: tt("Lo previsto frente a lo real, con diferencias y porcentajes."), title: tt("Presupuesto mensual"),
    build: () => [withCols(sheetFrom(tt("Presupuesto"), [
      [tt("Presupuesto mensual")],
      [],
      [tt("Concepto"), tt("Previsto"), tt("Real"), tt("Diferencia"), tt("% del total")],
      [tt("INGRESOS")],
      [tt("Nómina"), 2400, 2400, "=C5-B5", "=C5/C$8"],
      [tt("Proyectos"), 600, 850, "=C6-B6", "=C6/C$8"],
      [tt("Otros"), 0, 120, "=C7-B7", "=C7/C$8"],
      [tt("Total ingresos"), "=SUMA(B5:B7)", "=SUMA(C5:C7)", "=C8-B8", ""],
      [],
      [tt("GASTOS")],
      [tt("Alquiler"), 850, 850, "=B11-C11", "=C11/C$18"],
      [tt("Suministros"), 140, 162.4, "=B12-C12", "=C12/C$18"],
      [tt("Comida"), 380, 341.9, "=B13-C13", "=C13/C$18"],
      [tt("Transporte"), 90, 104, "=B14-C14", "=C14/C$18"],
      [tt("Ocio"), 150, 189.5, "=B15-C15", "=C15/C$18"],
      [tt("Ahorro"), 500, 500, "=B16-C16", "=C16/C$18"],
      [tt("Otros"), 100, 64, "=B17-C17", "=C17/C$18"],
      [tt("Total gastos"), "=SUMA(B11:B17)", "=SUMA(C11:C17)", "=B18-C18", ""],
      [],
      [tt("Saldo del mes"), "=B8-B18", "=C8-C18", "=C20-B20"],
    ], { A1: { ...title, b: true }, "A3:E3": head, A4: title, A10: title, "B5:D8": eur, "B11:D18": eur, "B20:D20": { ...eur, b: true }, "E5:E17": { fmt: "percent", dec: 1 }, "A8:E8": total, "A18:E18": total, A20: { b: true } }), { 0: 170, 1: 110, 2: 110, 3: 110, 4: 100 }, 3)],
  },
  {
    id: "factura", name: tt("Factura"), tag: tt("EMPRESA"), kind: tt("Con IVA e IRPF"), description: tt("Líneas, base imponible, IVA, retención y total."), title: tt("Factura"),
    build: () => [withCols(sheetFrom(tt("Factura"), [
      [tt("FACTURA"), "", "", tt("Nº"), "2026-014"],
      [tt("Tu estudio"), "", "", tt("Fecha"), "=HOY()"],
      [tt("Calle Mayor 1, Madrid"), "", "", tt("Vence"), "=E2+30"],
      [],
      [tt("Cliente"), tt("Productora Faro, S. L.")],
      [tt("NIF"), "B12345678"],
      [],
      [tt("Descripción"), tt("Cantidad"), tt("Precio"), tt("Dto."), tt("Importe")],
      [tt("Guion · primer borrador"), 1, 3200, 0, "=B9*C9*(1-D9)"],
      [tt("Revisión de diálogos"), 12, 45, 0.1, "=B10*C10*(1-D10)"],
      [tt("Lectura con el equipo"), 2, 180, 0, "=B11*C11*(1-D11)"],
      ["", "", "", "", "=SI(B12=\"\";\"\";B12*C12*(1-D12))"],
      [],
      ["", "", "", tt("Base imponible"), "=SUMA(E9:E12)"],
      ["", "", tt("IVA"), 0.21, "=E14*D15"],
      ["", "", tt("IRPF"), 0.15, "=-E14*D16"],
      ["", "", "", tt("TOTAL"), "=E14+E15+E16"],
    ], { A1: { b: true, color: T.dark }, "A8:E8": head, "C9:C12": eur, "D9:D12": { fmt: "percent" }, "E9:E17": eur, "D15:D16": { fmt: "percent" }, E2: { fmt: "date" }, E3: { fmt: "date" }, "D17:E17": { b: true, bg: T.sel }, D4: {}, "D1:D3": { color: T.medium } }), { 0: 220, 1: 90, 2: 90, 3: 120, 4: 120 })],
  },
  {
    id: "produccion", name: tt("Presupuesto de producción"), tag: tt("CINE"), kind: tt("Por departamentos"), description: tt("Jornadas, tarifas y totales por partida con imprevistos."), title: tt("Presupuesto de producción"),
    build: () => [withCols(sheetFrom(tt("Producción"), [
      [tt("La última luz · presupuesto")],
      [],
      [tt("Partida"), tt("Departamento"), tt("Jornadas"), tt("Tarifa"), tt("Total")],
      [tt("Director/a"), tt("Dirección"), 18, 650, "=C4*D4"],
      [tt("Ayudante de dirección"), tt("Dirección"), 20, 320, "=C5*D5"],
      [tt("Director/a de fotografía"), tt("Fotografía"), 18, 560, "=C6*D6"],
      [tt("Equipo de cámara"), tt("Fotografía"), 18, 900, "=C7*D7"],
      [tt("Sonido directo"), tt("Sonido"), 18, 380, "=C8*D8"],
      [tt("Localización · faro"), tt("Arte"), 6, 1200, "=C9*D9"],
      [tt("Vestuario"), tt("Arte"), 1, 4800, "=C10*D10"],
      [tt("Catering"), tt("Producción"), 18, 420, "=C11*D11"],
      [tt("Transporte"), tt("Producción"), 18, 260, "=C12*D12"],
      [],
      ["", "", "", tt("Subtotal"), "=SUMA(E4:E12)"],
      ["", "", tt("Imprevistos"), 0.1, "=E14*D15"],
      ["", "", "", tt("Total"), "=E14+E15"],
      [],
      [tt("Resumen por departamento")],
      [tt("Dirección"), "=SUMAR.SI(B$4:B$12;A19;E$4:E$12)"],
      [tt("Fotografía"), "=SUMAR.SI(B$4:B$12;A20;E$4:E$12)"],
      [tt("Sonido"), "=SUMAR.SI(B$4:B$12;A21;E$4:E$12)"],
      [tt("Arte"), "=SUMAR.SI(B$4:B$12;A22;E$4:E$12)"],
      [tt("Producción"), "=SUMAR.SI(B$4:B$12;A23;E$4:E$12)"],
    ], { A1: title, "A3:E3": head, "D4:E12": eur, "E14:E16": eur, D15: { fmt: "percent" }, "D16:E16": { b: true, bg: T.sel }, A18: title, "B19:B23": eur }), { 0: 200, 1: 120, 2: 80, 3: 100, 4: 120 }, 3)],
  },
  {
    id: "inventario", name: tt("Inventario"), tag: tt("GESTIÓN"), kind: tt("Existencias y avisos"), description: tt("Avisa de lo que hay que pedir y valora el almacén."), title: tt("Inventario"),
    build: () => [withCols(sheetFrom(tt("Inventario"), [
      [tt("Código"), tt("Artículo"), tt("Existencias"), tt("Mínimo"), tt("Coste"), tt("Valor"), tt("Estado")],
      ["A-01", tt("Cinta gaffer"), 24, 10, 8.5, "=C2*E2", "=SI(C2<D2;\"Pedir\";\"OK\")"],
      ["A-02", tt("Baterías V-mount"), 6, 8, 145, "=C3*E3", "=SI(C3<D3;\"Pedir\";\"OK\")"],
      ["A-03", tt("Tarjetas CFexpress"), 12, 6, 210, "=C4*E4", "=SI(C4<D4;\"Pedir\";\"OK\")"],
      ["A-04", tt("Difusor 4×4"), 3, 2, 62, "=C5*E5", "=SI(C5<D5;\"Pedir\";\"OK\")"],
      ["A-05", tt("Pinzas"), 40, 50, 1.2, "=C6*E6", "=SI(C6<D6;\"Pedir\";\"OK\")"],
      [],
      [tt("Total"), "", "=SUMA(C2:C6)", "", "", "=SUMA(F2:F6)", "=CONTAR.SI(G2:G6;\"Pedir\")&\" por pedir\""],
    ], { "A1:G1": head, "E2:F8": eur, "A8:G8": total }), { 0: 70, 1: 180, 2: 95, 3: 80, 4: 90, 5: 100, 6: 110 }, 1)],
  },
  {
    id: "proyecto", name: tt("Plan de proyecto"), tag: tt("PLANIFICACIÓN"), kind: tt("Tareas y fechas"), description: tt("Fechas de inicio y fin, días y avance."), title: tt("Plan de proyecto"),
    build: () => {
      const d = (y: number, m: number, day: number) => String((Date.UTC(y, m - 1, day) - Date.UTC(1899, 11, 30)) / 86400000);
      return [withCols(sheetFrom(tt("Plan"), [
        [tt("Tarea"), tt("Responsable"), tt("Inicio"), tt("Fin"), tt("Días"), tt("Avance"), tt("Estado")],
        [tt("Escritura del guion"), "Ana", d(2026, 1, 12), d(2026, 2, 27), "=D2-C2+1", 1, "=SI(F2=1;\"Hecho\";SI(F2>0;\"En curso\";\"Pendiente\"))"],
        [tt("Localizaciones"), "Luis", d(2026, 2, 16), d(2026, 3, 13), "=D3-C3+1", 0.6, "=SI(F3=1;\"Hecho\";SI(F3>0;\"En curso\";\"Pendiente\"))"],
        [tt("Casting"), "Marta", d(2026, 3, 2), d(2026, 3, 27), "=D4-C4+1", 0.25, "=SI(F4=1;\"Hecho\";SI(F4>0;\"En curso\";\"Pendiente\"))"],
        [tt("Rodaje"), tt("Equipo"), d(2026, 4, 6), d(2026, 4, 30), "=D5-C5+1", 0, "=SI(F5=1;\"Hecho\";SI(F5>0;\"En curso\";\"Pendiente\"))"],
        [tt("Montaje"), "Pablo", d(2026, 5, 4), d(2026, 6, 26), "=D6-C6+1", 0, "=SI(F6=1;\"Hecho\";SI(F6>0;\"En curso\";\"Pendiente\"))"],
        [],
        [tt("Total"), "", "=MIN(C2:C6)", "=MAX(D2:D6)", "=D8-C8+1", "=SUMAPRODUCTO(E2:E6;F2:F6)/SUMA(E2:E6)"],
      ], { "A1:G1": head, "C2:D8": { fmt: "date" }, "F2:F8": { fmt: "percent" }, "A8:G8": total }), { 0: 190, 1: 110, 2: 100, 3: 100, 4: 60, 5: 80, 6: 100 }, 1)];
    },
  },
  {
    id: "sample", name: tt("Ventas 2026"), tag: tt("EJEMPLO"), kind: tt("Varias hojas"), description: tt("Datos en una hoja y resumen con fórmulas en otra."), title: tt("Ventas 2026"),
    build: () => {
      const months = [tt("Enero"), tt("Febrero"), tt("Marzo"), tt("Abril"), tt("Mayo"), tt("Junio")];
      const data = sheetFrom(tt("Datos"), [
        [tt("Mes"), tt("Libros"), tt("Guiones"), tt("Talleres"), tt("Total")],
        ...months.map((m, i) => [m, 1200 + i * 140, 800 + ((i * 370) % 900), 450 + i * 60, `=SUMA(B${i + 2}:D${i + 2})`]),
        [tt("Total"), "=SUMA(B2:B7)", "=SUMA(C2:C7)", "=SUMA(D2:D7)", "=SUMA(E2:E7)"],
      ], { "A1:E1": head, "B2:E8": eur, "A8:E8": total });
      const res = sheetFrom(tt("Resumen"), [
        [tt("Resumen del semestre")],
        [],
        [tt("Ventas totales"), `=${tt("Datos")}!E8`],
        [tt("Media mensual"), `=PROMEDIO(${tt("Datos")}!E2:E7)`],
        [tt("Mejor mes"), `=INDICE(${tt("Datos")}!A2:A7;COINCIDIR(MAX(${tt("Datos")}!E2:E7);${tt("Datos")}!E2:E7;0))`],
        [tt("Peso de los guiones"), `=${tt("Datos")}!C8/${tt("Datos")}!E8`],
        [tt("Meses por encima de 2.800 €"), `=CONTAR.SI(${tt("Datos")}!E2:E7;">2800")`],
      ], { A1: title, "B3:B4": eur, B6: { fmt: "percent", dec: 1 } });
      return [withCols(data, { 0: 110, 1: 100, 2: 100, 3: 100, 4: 110 }, 1), withCols(res, { 0: 220, 1: 120 })];
    },
  },
];
