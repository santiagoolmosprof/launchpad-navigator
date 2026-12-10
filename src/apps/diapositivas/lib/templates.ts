/** Plantillas de Clara: cada una crea una presentación completa con su tema. */
import { tt } from "@/suite/i18n";
import { bullets, elId, newSlide, para, shape, text, type ChartEl, type Slide, type TableEl, type ThemeId } from "./model";

export type ClaraTemplate = { id: string; name: string; tag: string; kind: string; description: string; title: string; theme: ThemeId; build: () => Slide[] };

const note = (s: Slide, n: string): Slide => ({ ...s, notes: n });
const anim = (s: Slide, ...roles: string[]): Slide => {
  let order = 0;
  return { ...s, els: s.els.map((e) => (e.role && roles.includes(e.role) ? { ...e, anim: { kind: "rise" as const, order: ++order } } : e)) };
};
const chart = (x: number, y: number, w: number, h: number, c: Omit<ChartEl, "id" | "kind" | "x" | "y" | "w" | "h">): ChartEl => ({ id: elId(), kind: "chart", x, y, w, h, ...c });
const table = (x: number, y: number, w: number, h: number, rows: string[][]): TableEl => ({ id: elId(), kind: "table", x, y, w, h, rows, header: true });

/** Tres columnas con número, título y texto. */
function trio(title: string, items: [string, string][]): Slide {
  const s = newSlide("titleOnly", { title });
  items.forEach(([h, b], i) => {
    const x = 140 + i * 560;
    s.els.push(shape(i === 0 ? "ellipse" : i === 1 ? "quarter" : "rect", x, 400, 110, 110, `@a${i + 1}`, { flip: 1 }));
    s.els.push(text(x, 560, 480, 80, para(h), { font: "@head", size: 44, bold: true, color: "@ink" }, { role: "body" }));
    s.els.push(text(x, 650, 480, 280, para(b), { font: "@body", size: 32, color: "@muted", lineH: 1.4 }, { role: "body" }));
  });
  return s;
}

export const TEMPLATES: ClaraTemplate[] = [
  {
    id: "blank", name: tt("Presentación en blanco"), tag: tt("GENERAL"), kind: tt("Tema Gremio"), description: tt("Una portada para empezar desde cero."), title: tt("Presentación sin título"), theme: "gremio",
    build: () => [newSlide("title", { title: tt("Título de la presentación"), sub: tt("Subtítulo · fecha") })],
  },
  {
    id: "pitch", name: tt("Propuesta de proyecto"), tag: tt("EMPRESA"), kind: tt("Pitch en 8 diapositivas"), description: tt("Problema, solución, mercado, plan y equipo."), title: tt("Propuesta de proyecto"), theme: "bauhaus",
    build: () => [
      note(newSlide("title", { title: tt("Nombre del proyecto"), sub: tt("Una frase que explique qué hacéis y para quién") }), tt("Preséntate en menos de 20 segundos.")),
      anim(newSlide("content", { title: tt("El problema"), body: bullets(tt("Quién lo sufre y con qué frecuencia"), tt("Cuánto cuesta hoy resolverlo"), tt("Por qué las alternativas no bastan")) }), "body"),
      newSlide("number", { title: "3 h", sub: tt("es lo que pierde cada semana un equipo medio buscando archivos") }),
      trio(tt("Nuestra solución"), [[tt("Sencilla"), tt("Se aprende en una tarde y no necesita formación.")], [tt("Conectada"), tt("Funciona con las herramientas que ya usáis.")], [tt("Segura"), tt("Tus datos se quedan en tu equipo.")]]),
      (() => { const s = newSlide("titleOnly", { title: tt("Mercado") }); s.els.push(chart(140, 360, 1000, 620, { chart: "bar", labels: ["2024", "2025", "2026", "2027"], series: [{ name: tt("Millones de €"), values: [120, 168, 231, 310] }], legend: false })); s.els.push(text(1240, 400, 540, 500, bullets(tt("Crecimiento anual del 37 %"), tt("Sin un líder claro en España"), tt("Clientes dispuestos a pagar")), { font: "@body", size: 36, color: "@ink", lineH: 1.5 }, { role: "body" })); return s; })(),
      (() => { const s = newSlide("titleOnly", { title: tt("Plan") }); s.els.push(table(140, 380, 1640, 480, [[tt("Fase"), tt("Objetivo"), tt("Fecha")], [tt("Piloto"), tt("10 clientes"), tt("Marzo")], [tt("Lanzamiento"), tt("Versión pública"), tt("Junio")], [tt("Escala"), tt("1.000 clientes"), tt("Diciembre")]])); return s; })(),
      trio(tt("Equipo"), [["Ana Ruiz", tt("Producto. Diez años diseñando herramientas.")], ["Luis Gil", tt("Tecnología. Antes en sistemas de pago.")], ["Marta Sanz", tt("Ventas. Conoce a todo el sector.")]]),
      newSlide("quote", { title: tt("Buscamos 400.000 € para llegar a 1.000 clientes en un año."), sub: tt("hola@proyecto.es") }),
    ],
  },
  {
    id: "dossier", name: tt("Dossier de película"), tag: tt("CINE"), kind: tt("Para productoras y festivales"), description: tt("Logline, sinopsis, personajes, equipo y calendario."), title: tt("Dossier de película"), theme: "noche",
    build: () => [
      newSlide("title", { title: tt("La última luz"), sub: tt("Largometraje · drama · 95 min") }),
      newSlide("quote", { title: tt("Una farera a punto de jubilarse descubre que el faro va a apagarse para siempre la misma noche que vuelve su hijo."), sub: tt("Logline") }),
      newSlide("image", { title: tt("Sinopsis"), body: para(tt("Elena lleva treinta años encendiendo el faro de Cabo Gris. Cuando la automatización la deja sin trabajo, su hijo Mateo regresa para llevársela a la ciudad. Una tormenta los obliga a pasar juntos la última noche del faro.")) }),
      trio(tt("Personajes"), [["Elena, 64", tt("Terca, irónica, incapaz de pedir ayuda.")], ["Mateo, 35", tt("Ingeniero. Volvió solo por obligación.")], ["Tomás, 70", tt("El patrón del puerto. Sabe más de lo que dice.")]]),
      newSlide("section", { title: tt("Tono y referencias"), sub: tt("Luz natural, planos largos, el mar siempre presente") }),
      (() => { const s = newSlide("titleOnly", { title: tt("Calendario") }); s.els.push(table(140, 380, 1640, 520, [[tt("Etapa"), tt("Semanas"), tt("Lugar")], [tt("Preproducción"), "8", "Madrid"], [tt("Rodaje"), "5", "Costa da Morte"], [tt("Montaje"), "12", "Madrid"], [tt("Estreno en festivales"), "—", tt("Otoño 2027")]])); return s; })(),
      (() => { const s = newSlide("titleOnly", { title: tt("Presupuesto") }); s.els.push(chart(260, 340, 1400, 660, { chart: "pie", labels: [tt("Equipo"), tt("Reparto"), tt("Rodaje"), tt("Posproducción")], series: [{ name: "€", values: [420000, 260000, 380000, 190000] }] })); return s; })(),
      newSlide("quote", { title: tt("Gracias"), sub: tt("produccion@faro.es · +34 600 000 000") }),
    ],
  },
  {
    id: "clase", name: tt("Clase"), tag: tt("EDUCACIÓN"), kind: tt("Lección con repaso"), description: tt("Objetivos, contenidos, actividad y repaso final."), title: tt("Clase"), theme: "clara",
    build: () => [
      newSlide("title", { title: tt("La Bauhaus"), sub: tt("Historia del diseño · Tema 4") }),
      anim(newSlide("content", { title: tt("Objetivos de hoy"), body: bullets(tt("Situar la escuela en su contexto"), tt("Reconocer sus formas y colores"), tt("Relacionarla con el diseño actual")) }), "body"),
      newSlide("section", { title: tt("1. Contexto"), sub: tt("Weimar, 1919") }),
      newSlide("two", { title: tt("Antes y después"), body: bullets(tt("Ornamento"), tt("Artesanía separada de la industria"), tt("Arte para pocos")) }),
      newSlide("number", { title: "14", sub: tt("años duró la escuela, de 1919 a 1933") }),
      trio(tt("Formas básicas"), [[tt("Círculo"), tt("Asociado al azul por Kandinsky.")], [tt("Cuadrado"), tt("Asociado al rojo.")], [tt("Triángulo"), tt("Asociado al amarillo.")]]),
      newSlide("quote", { title: tt("Menos es más."), sub: "Ludwig Mies van der Rohe" }),
      anim(newSlide("content", { title: tt("Repaso"), body: bullets(tt("¿Dónde y cuándo nació la Bauhaus?"), tt("¿Qué tres formas usaban?"), tt("Busca un objeto de hoy con su influencia")) }), "body"),
    ],
  },
  {
    id: "informe", name: tt("Informe trimestral"), tag: tt("INFORME"), kind: tt("Cifras y gráficos"), description: tt("Resultados, comparativas y próximos pasos."), title: tt("Informe trimestral"), theme: "gremio",
    build: () => [
      newSlide("title", { title: tt("Resultados del tercer trimestre"), sub: tt("Equipo de operaciones · octubre 2026") }),
      newSlide("number", { title: "+18 %", sub: tt("de ingresos frente al trimestre anterior") }),
      (() => { const s = newSlide("titleOnly", { title: tt("Ingresos por mes") }); s.els.push(chart(140, 350, 1640, 640, { chart: "line", labels: [tt("Ene"), tt("Feb"), tt("Mar"), tt("Abr"), tt("May"), tt("Jun"), tt("Jul"), tt("Ago"), tt("Sep")], series: [{ name: "2025", values: [42, 44, 47, 45, 49, 52, 50, 48, 55] }, { name: "2026", values: [48, 51, 55, 54, 58, 63, 61, 60, 68] }] })); return s; })(),
      (() => { const s = newSlide("titleOnly", { title: tt("Por línea de negocio") }); s.els.push(chart(140, 350, 1000, 640, { chart: "bar", labels: ["T1", "T2", "T3"], series: [{ name: tt("Servicios"), values: [120, 135, 158] }, { name: tt("Licencias"), values: [80, 84, 97] }] })); s.els.push(text(1240, 400, 540, 520, bullets(tt("Servicios tira del crecimiento"), tt("Licencias se recupera tras el verano"), tt("El margen sube dos puntos")), { font: "@body", size: 34, color: "@ink", lineH: 1.5 }, { role: "body" })); return s; })(),
      (() => { const s = newSlide("titleOnly", { title: tt("Indicadores") }); s.els.push(table(140, 360, 1640, 560, [[tt("Indicador"), "T2", "T3", tt("Variación")], [tt("Clientes activos"), "1.240", "1.415", "+14 %"], [tt("Ticket medio"), "182 €", "191 €", "+5 %"], [tt("Bajas"), "3,1 %", "2,4 %", "−0,7 pp"], [tt("Satisfacción"), "8,2", "8,6", "+0,4"]])); return s; })(),
      anim(newSlide("content", { title: tt("Próximos pasos"), body: bullets(tt("Abrir la oficina de Valencia"), tt("Lanzar el plan anual con descuento"), tt("Reducir el tiempo de respuesta a 4 horas")) }), "body"),
    ],
  },
  {
    id: "portfolio", name: tt("Portfolio"), tag: tt("CREATIVO"), kind: tt("Proyectos con imagen"), description: tt("Presentación personal y proyectos destacados."), title: tt("Portfolio"), theme: "minimo",
    build: () => [
      newSlide("title", { title: tt("Tu nombre"), sub: tt("Diseño gráfico e ilustración") }),
      newSlide("quote", { title: tt("Diseño identidades claras para proyectos culturales."), sub: tt("Sobre mí") }),
      newSlide("image", { title: tt("Festival Mar"), body: para(tt("Identidad, cartelería y señalética para un festival de música junto al mar. 2025.")) }),
      newSlide("image", { title: tt("Editorial Norte"), body: para(tt("Colección de cubiertas para una editorial independiente. 24 títulos.")) }),
      newSlide("number", { title: "40+", sub: tt("proyectos para museos, editoriales y festivales") }),
      newSlide("quote", { title: tt("¿Hablamos?"), sub: tt("hola@tunombre.es") }),
    ],
  },
  {
    id: "sample", name: tt("Conoce Gremio"), tag: tt("EJEMPLO"), kind: tt("Presentación de muestra"), description: tt("Un recorrido por las apps de la suite."), title: tt("Conoce Gremio"), theme: "gremio",
    build: () => [
      newSlide("title", { title: tt("Gremio"), sub: tt("Un taller de apps para dibujar, escribir y producir") }),
      trio(tt("Tres apps para crear"), [["Gaudí", tt("Dibujo vectorial para carteles, logotipos e iconos.")], ["Pardo", tt("Documentos con estilos, índices y notas al pie.")], ["Lope", tt("Guiones de cine, televisión, teatro y cómic.")]]),
      trio(tt("Y para producir"), [["Cajal", tt("Hojas de cálculo con fórmulas y gráficos.")], ["Clara", tt("Presentaciones como esta.")], ["Mallo", tt("Un tablero para reunirlo todo.")]]),
      newSlide("number", { title: "100 %", sub: tt("en tu navegador: funciona sin conexión") }),
      newSlide("quote", { title: tt("Pulsa «Presentar» y avanza con las flechas o con un toque."), sub: tt("Consejo") }),
    ],
  },
];
