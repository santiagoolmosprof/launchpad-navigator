import type { ScreenplayDocument, ScriptBlock } from "./types";

const b = (
  id: string,
  type: ScriptBlock["type"],
  text: string,
  extra: Partial<ScriptBlock> = {},
): ScriptBlock => ({ id, type, text, ...extra });

const scene = (
  n: number,
  heading: string,
  act: string,
  synopsis: string,
  color: string,
  body: Array<[string, ScriptBlock["type"], string]>,
): ScriptBlock[] => [
  b(`scene-${n}`, "sceneHeading", heading, { act, synopsis, color }),
  ...body.map(([id, type, text]) => b(`${id}-${n}`, type, text)),
];

export const sampleBlocks: ScriptBlock[] = [
  b("section-1", "section", "ACTO I"),
  ...scene(
    1,
    "EXT. FARO DE LA ISLA - AMANECER",
    "ACTO I",
    "Mara regresa al faro donde desapareció su hermano. La marea ha dejado una caja de cintas en las rocas.",
    "ochre",
    [
      ["a1", "action", "Un faro blanco resiste el viento al borde de un acantilado. El mar retumba bajo las rocas. MARA VELA, 34, sube el sendero con una mochila vieja y una grabadora."],
      ["a2", "action", "Junto a la puerta, una caja metálica cubierta de algas. Mara se agacha. Reconoce las iniciales talladas en la tapa: T. V."],
      ["c1", "character", "MARA"],
      ["d1", "dialogue", "Doce años y todavía encuentras la forma de hacerme volver."],
      ["s1", "sound", "El viento abre la puerta de golpe."],
    ],
  ),
  ...scene(
    2,
    "INT. FARO - CUARTO DE LAS MÁQUINAS - DÍA",
    "ACTO I",
    "La primera cinta contiene una grabación imposible: la voz de Tomás fechada ese mismo día.",
    "sage",
    [
      ["a1", "action", "Polvo, herramientas ordenadas y una mesa de trabajo intacta. Mara conecta un viejo magnetófono a la batería de emergencia."],
      ["c1", "character", "TOMÁS (EN CINTA)"],
      ["p1", "parenthetical", "(voz distorsionada)"],
      ["d1", "dialogue", "Si escuchas esto, no enciendas la luz después del anochecer."],
      ["a2", "action", "Mara detiene la cinta. Mira la bombilla sobre su cabeza. El filamento parpadea aunque el interruptor está apagado."],
      ["c2", "character", "MARA"],
      ["d2", "dialogue", "Hoy es siete de noviembre, Tomás. Llevas muerto doce años."],
      ["m1", "music", "Un pulso grave comienza bajo el zumbido de la cinta."],
    ],
  ),
  ...scene(
    3,
    "INT. PUEBLO - BAR NÁUFRAGO - NOCHE",
    "ACTO I",
    "El farero Iker advierte a Mara. Nadie del pueblo se acerca al faro desde la tormenta.",
    "slate",
    [
      ["a1", "action", "Lluvia contra los cristales. Media docena de pescadores guardan silencio cuando Mara entra. IKER SANZ, 61, deja de limpiar un vaso."],
      ["c1", "character", "IKER"],
      ["d1", "dialogue", "Tu hermano no desapareció en el mar, Mara. El mar lo devolvió."],
      ["c2", "character", "MARA"],
      ["p2", "parenthetical", "(sentándose frente a él)"],
      ["d2", "dialogue", "Entonces dime por qué nunca hubo un cuerpo."],
      ["a2", "action", "Iker desliza una fotografía sobre la barra. En ella, Tomás aparece ante el faro. La fecha impresa es de ayer."],
      ["t1", "transition", "CORTE A:"],
    ],
  ),
  b("section-2", "section", "ACTO II"),
  ...scene(
    4,
    "EXT. ACANTILADO - NOCHE",
    "ACTO II",
    "Bajo la tormenta, Mara e Iker siguen unas luces que avanzan contra la corriente.",
    "slate",
    [
      ["a1", "action", "Relámpagos. Mara e Iker avanzan con linternas por el borde del acantilado. Abajo, tres luces amarillas cruzan la bahía sin barco a la vista."],
      ["c1", "character", "IKER"],
      ["d1", "dialogue", "¡No las mires fijamente! ¡Camina!"],
      ["a2", "action", "Una ola golpea las rocas. Cuando el agua se retira, Tomás está allí, con la misma ropa de aquella noche."],
      ["c2", "character", "TOMÁS"],
      ["d2", "dialogue", "Has tardado mucho."],
      ["s1", "sound", "Trueno seco. Silencio absoluto después."],
    ],
  ),
  ...scene(
    5,
    "INT. FARO - LINTERNA - NOCHE",
    "ACTO II",
    "Tomás explica que el faro no alumbra el mar: mantiene algo dormido bajo él.",
    "ochre",
    [
      ["a1", "action", "La gran lente gira despacio. Tomás observa su reflejo multiplicado mientras Mara apunta la grabadora hacia él."],
      ["c1", "character", "TOMÁS"],
      ["d1", "dialogue", "Cada haz de luz cierra una puerta. Por eso nadie puede apagarlo. Por eso no pude irme."],
      ["c2", "character", "MARA"],
      ["d2", "dialogue", "Llevo doce años culpándome. No voy a marcharme ahora."],
      ["a2", "action", "Iker sube la escalera con la última cinta en la mano. Su expresión cambia al ver a Tomás."],
      ["c3", "character", "IKER"],
      ["d3", "dialogue", "Esa no es la cinta que escondimos."],
    ],
  ),
  ...scene(
    6,
    "INT. TÚNEL SUBTERRÁNEO - CONTINUO",
    "ACTO II",
    "Una escalera bajo la sala de máquinas conduce a una cámara llena de magnetófonos.",
    "clay",
    [
      ["a1", "action", "Los tres descienden por una escalera de caracol. Las paredes vibran con un canto que parece venir de dentro de la piedra."],
      ["m1", "music", "Coro grave, casi inaudible, mezclado con el sonido del mar."],
      ["a2", "action", "La cámara se abre de pronto: cientos de cintas giran al mismo tiempo. En cada etiqueta, el nombre de un vecino del pueblo."],
      ["c1", "character", "MARA"],
      ["d1", "dialogue", "No son grabaciones. Son recuerdos."],
      ["c2", "character", "TOMÁS"],
      ["d2", "dialogue", "Y esta noche quiere recuperarlos todos."],
    ],
  ),
  b("section-3", "section", "ACTO III"),
  ...scene(
    7,
    "EXT. FARO DE LA ISLA - AMANECER",
    "ACTO III",
    "Mara toma el lugar de Tomás y le devuelve al pueblo sus recuerdos.",
    "ochre",
    [
      ["a1", "action", "El cielo se aclara. La lente del faro se detiene. Mara coloca la última cinta en el mecanismo mientras Tomás empieza a desvanecerse."],
      ["c1", "character", "MARA"],
      ["d1", "dialogue", "Esta vez elige tú. Puedes volver a casa."],
      ["c2", "character", "TOMÁS"],
      ["d2", "dialogue", "Ya estoy en casa si tú recuerdas el camino."],
      ["a2", "action", "La luz vuelve a girar. En el pueblo, cientos de personas despiertan recordando nombres que habían olvidado."],
      ["m1", "music", "El coro se resuelve en una sola voz infantil."],
    ],
  ),
  ...scene(
    8,
    "INT. BAR NÁUFRAGO - DÍA",
    "ACTO III",
    "Un año después, una nueva cinta llega sin remitente.",
    "sage",
    [
      ["a1", "action", "Un año después. El bar está lleno de luz. Iker cuelga una fotografía nueva: Mara y Tomás sonríen junto al faro."],
      ["c1", "character", "IKER"],
      ["d1", "dialogue", "Nunca cuentes el final dos veces. Siempre cambia."],
      ["a2", "action", "Una niña entrega un paquete sin remitente. Dentro hay una cinta etiquetada con el nombre de Mara."],
      ["c2", "character", "MARA"],
      ["p2", "parenthetical", "(sonriendo)"],
      ["d2", "dialogue", "Entonces tendremos que escuchar el principio."],
      ["t1", "transition", "FUNDIDO A NEGRO."],
    ],
  ),
];

export function createSampleDocument(): ScreenplayDocument {
  const now = new Date().toISOString();
  const yesterday = new Date(Date.now() - 86_400_000).toISOString();
  const baseline = structuredClone(sampleBlocks);
  return {
    id: "la-ultima-luz",
    createdAt: now,
    updatedAt: now,
    version: 1,
    title: "La última luz",
    author: "",
    format: "film",
    blocks: structuredClone(sampleBlocks),
    ideas: [
      { id: "idea-1", title: "El mapa incompleto", synopsis: "Una carta náutica donde la isla aparece y desaparece según la marea.", color: "clay", act: "ACTO II" },
      { id: "idea-2", title: "La grabadora de Iker", synopsis: "Revelar por qué Iker conserva una cinta en blanco con su propio nombre.", color: "sage", act: "IDEAS" },
    ],
    characters: {
      MARA: { bio: "Ingeniera de sonido. Regresa a la isla para cerrar la historia de su hermano.", notes: "Voz cercana, contenida. El arco va de la culpa a aceptar la pérdida." },
      TOMÁS: { bio: "Antiguo farero. Conserva la misma edad que tenía al desaparecer.", notes: "Nunca habla en presente del mundo exterior." },
      IKER: { bio: "Farero jubilado y dueño del bar Náufrago.", notes: "Conoce parte de la verdad, pero teme pronunciarla." },
    },
    locations: {
      "FARO DE LA ISLA": { bio: "Faro de piedra construido en 1891 sobre un acantilado.", notes: "Exteriores al amanecer. Viento constante." },
      "FARO": { bio: "Interior del faro: cuarto de máquinas y linterna.", notes: "La lente debe girar de forma continua." },
      "PUEBLO - BAR NÁUFRAGO": { bio: "Bar del puerto frecuentado por los pescadores.", notes: "Madera oscura, fotografías marinas y luz cálida." },
    },
    revisions: [
      { id: "white", name: "Blanca", color: "#e8e6df", date: yesterday.slice(0, 10), baseline, originalPageCount: 5 },
      { id: "blue", name: "Azul", color: "#87a9cf", date: now.slice(0, 10), baseline: structuredClone(sampleBlocks), originalPageCount: 5 },
    ],
    activeRevisionId: "blue",
    pagesLocked: false,
    sceneNumbersLocked: false,
    history: [
      { id: "v1", name: "Primer borrador", date: yesterday, blocks: baseline.map(block => block.id === "d1-1" ? { ...block, text: "Nunca pensé que volvería a este lugar." } : block) },
      { id: "v2", name: "Revisión de estructura", date: now, blocks: structuredClone(sampleBlocks) },
    ],
    breakdown: [
      { id: "tag-1", blockId: "a1-1", text: "grabadora", category: "Atrezo" },
      { id: "tag-2", blockId: "a1-1", text: "MARA VELA", category: "Reparto" },
      { id: "tag-3", blockId: "a2-2", text: "bombilla", category: "Atrezo" },
      { id: "tag-4", blockId: "m1-2", text: "pulso grave", category: "Música" },
    ],
    shots: [
      { id: "shot-1", sceneId: "scene-1", number: "1", size: "Gran general", angle: "Aérea", movement: "Travelling", lens: "24 mm", description: "El faro emerge entre la niebla mientras Mara sube por el sendero.", duration: 8 },
      { id: "shot-2", sceneId: "scene-1", number: "2", size: "Detalle", angle: "Picado", movement: "Fijo", lens: "85 mm", description: "Las iniciales de Tomás bajo las algas.", duration: 4 },
      { id: "shot-3", sceneId: "scene-2", number: "1", size: "Plano medio", angle: "Frontal", movement: "Lento acercamiento", lens: "40 mm", description: "Mara escucha la cinta sin apartar la vista de la bombilla.", duration: 12 },
    ],
    storyboards: {
      "shot-1": { shotId: "shot-1", caption: "La isla aparece como una silueta. Mara, diminuta en el paisaje." },
      "shot-2": { shotId: "shot-2", caption: "Inserto de las iniciales T. V. en la tapa metálica." },
      "shot-3": { shotId: "shot-3", caption: "La bombilla desenfocada entra en cuadro sobre Mara." },
    },
    days: [
      { id: "day-1", name: "Jornada 1", date: now.slice(0, 10), callTime: "06:30", location: "Faro de la isla", notes: "Prever equipo de lluvia y viento. Amanecer a las 07:42.", sceneIds: ["scene-1", "scene-7"] },
      { id: "day-2", name: "Jornada 2", date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), callTime: "08:00", location: "Interior faro", notes: "Grabar primero los diálogos de la linterna.", sceneIds: ["scene-2", "scene-5"] },
    ],
    avRows: [
      { id: "av-1", video: "GRAN GENERAL. El faro al amanecer entre la niebla.", audio: "VIENTO Y MAR. MÚSICA: pulso grave que crece.", duration: 8 },
      { id: "av-2", video: "DETALLE. Las iniciales T. V. aparecen bajo las algas.", audio: "MARA (V.O.): Doce años y todavía encuentras la forma de hacerme volver.", duration: 7 },
      { id: "av-3", video: "PLANO MEDIO. Mara conecta el magnetófono.", audio: "TOMÁS (EN CINTA): Si escuchas esto, no enciendas la luz después del anochecer.", duration: 11 },
    ],
    dailyGoal: 3,
    activity: [
      { date: new Date(Date.now() - 4 * 86_400_000).toISOString().slice(0, 10), pages: 2 },
      { date: new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10), pages: 4 },
      { date: new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10), pages: 3 },
      { date: yesterday.slice(0, 10), pages: 5 },
      { date: now.slice(0, 10), pages: 2 },
    ],
  };
}
