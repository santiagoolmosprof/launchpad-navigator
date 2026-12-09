/**
 * Reglas que el diccionario Hunspell es_ES no cubre bien:
 * - verbos con pronombres pegados (enclíticos): «apagarlo», «dándoselo», «apágalo», «dime»;
 * - palabras habituales en documentos de trabajo que faltan en el diccionario.
 */
export const EXTRA_WORDS = [
  "entregable", "entregables", "escalable", "escalables", "usabilidad", "accesible", "online", "offline",
  "email", "emails", "software", "hardware", "backend", "frontend", "smartphone", "app", "apps", "web", "webs",
  "wifi", "streaming", "podcast", "podcasts", "feedback", "dashboard", "startup", "startups", "hashtag", "link", "links",
  "storyboard", "storyboards", "casting", "castings", "atrezo", "atrezzo", "plató", "platós", "travelling", "ráccord", "raccord",
];

const CLITIC = /(me|te|se|nos|os|lo|la|los|las|le|les)$/;
const unaccent = (s: string) => s.replace(/[áéíóú]/g, (c) => "aeiou"["áéíóú".indexOf(c)]!);

/** ¿Es una forma verbal correcta con uno o dos pronombres pegados? */
export function encliticOk(word: string, correct: (w: string) => boolean): boolean {
  let w = word.toLowerCase();
  for (let i = 0; i < 2; i++) {
    const m = w.match(CLITIC);
    if (!m || w.length - m[0].length < 2) break;
    w = w.slice(0, -m[0].length);
    const plain = unaccent(w);
    const accented = plain !== w;
    // Infinitivo y gerundio llevan el pronombre detrás; el imperativo, también (con tilde si hace falta).
    const verbal = /(ar|er|ir|ír|ando|iendo|yendo)$/.test(w) || /(ando|iendo|yendo)$/.test(plain) || accented || plain.length <= 3;
    if (verbal && (correct(plain) || correct(w))) return true;
  }
  return false;
}
