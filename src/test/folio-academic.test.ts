import { describe, expect, it } from "vitest";
import { bibliography, citeLabel, parseBibTeX, parseRIS, reference, type Source } from "@/apps/folio/lib/citations";
import { fillMergeFields, mergeAll, parseCSV, tableToMerge, usedFields } from "@/apps/folio/lib/merge";

const book: Source = { id: "a", type: "book", authors: [{ family: "Pérez", given: "Juan Carlos" }, { family: "López", given: "María" }], title: "Historia del cine español", publisher: "Cátedra", place: "Madrid", year: "2020", edition: "2" };
const art: Source = { id: "b", type: "article", authors: [{ family: "Ruiz", given: "Ana" }, { family: "Gil", given: "Luis" }, { family: "Sanz", given: "Eva" }], title: "El guion como documento técnico", container: "Revista de Cine", volume: "12", issue: "3", pages: "45-67", year: "2019", doi: "10.1234/rc.2019.3" };
const t = (segs: { t: string; i?: boolean }[]) => segs.map((s) => (s.i ? `*${s.t}*` : s.t)).join("");

describe("citas", () => {
  it("APA en el texto, con número de página y varias fuentes", () => {
    expect(citeLabel("apa", [book], "23")).toBe("(Pérez y López, 2020, p. 23)");
    expect(citeLabel("apa", [art], "45-50")).toBe("(Ruiz et al., 2019, pp. 45–50)");
    expect(citeLabel("apa", [book, art])).toBe("(Pérez y López, 2020; Ruiz et al., 2019)");
    expect(citeLabel("apa", [{ ...book, year: "" }])).toBe("(Pérez y López, s. f.)");
  });
  it("Chicago, MLA e IEEE", () => {
    expect(citeLabel("chicago", [book], "23")).toBe("(Pérez y López 2020, 23)");
    expect(citeLabel("mla", [art], "50")).toBe("(Ruiz et al. 50)");
    expect(citeLabel("ieee", [art, book], "", new Map([["a", 2], ["b", 1]]))).toBe("[1, 2]");
  });
  it("referencias APA con cursivas en su sitio", () => {
    expect(t(reference("apa", book))).toBe("Pérez, J. C. y López, M. (2020). *Historia del cine español* (2.ª ed.). Cátedra.");
    expect(t(reference("apa", art))).toBe("Ruiz, A., Gil, L. y Sanz, E. (2019). El guion como documento técnico. *Revista de Cine*, *12*(3), 45–67. https://doi.org/10.1234/rc.2019.3");
  });
  it("bibliografía alfabética en APA y por orden de cita en IEEE", () => {
    expect(bibliography("apa", [book, art], ["a", "b"]).map((e) => e[0]!.t.slice(0, 5))).toEqual(["Pérez", "Ruiz,"]);
    const ieee = bibliography("ieee", [book, art], ["b", "a"]);
    expect(ieee[0]![0]!.t).toBe("[1] ");
    expect(t(ieee[0]!)).toContain("A. Ruiz, L. Gil y E. Sanz");
  });
  it("importa BibTeX con acentos de LaTeX y RIS", () => {
    const bib = parseBibTeX(`@book{perez2020, author = {P{\\'e}rez, Juan and L{\\'o}pez, Mar{\\'\\i}a}, title = {Historia del {cine}}, publisher = "Cátedra", year = 2020}
      @article{x, author={Ana Ruiz}, title={Otro}, journal={Revista}, volume={4}, pages={1--9}, year={2018}}`);
    expect(bib).toHaveLength(2);
    expect(bib[0]!.authors).toEqual([{ family: "Pérez", given: "Juan" }, { family: "López", given: "María" }]);
    expect(bib[0]!.title).toBe("Historia del cine");
    expect(bib[1]).toMatchObject({ type: "article", container: "Revista", pages: "1–9", authors: [{ family: "Ruiz", given: "Ana" }] });
    const ris = parseRIS("TY  - JOUR\nAU  - Gil, Luis\nTI  - Un artículo\nT2  - Revista X\nPY  - 2021\nSP  - 10\nEP  - 20\nER  - \n");
    expect(ris[0]).toMatchObject({ type: "article", title: "Un artículo", container: "Revista X", year: "2021", pages: "10-20" });
  });
});

describe("combinación de correspondencia", () => {
  it("lee CSV con punto y coma, comillas y saltos de línea", () => {
    const rows = parseCSV('Nombre;Ciudad;Nota\n"García; Ana";Madrid;"dice ""hola"""\nLuis;"Bilbao\nnorte";\n');
    expect(rows).toEqual([["Nombre", "Ciudad", "Nota"], ["García; Ana", "Madrid", 'dice "hola"'], ["Luis", "Bilbao\nnorte", ""]]);
    const data = tableToMerge("datos.csv", rows);
    expect(data.fields).toEqual(["Nombre", "Ciudad", "Nota"]);
    expect(data.rows[1]).toEqual({ Nombre: "Luis", Ciudad: "Bilbao\nnorte", Nota: "" });
  });
  it("sustituye los campos (escapando el HTML) y une los registros con saltos de página", () => {
    const html = '<p>Hola <span data-merge-field="Nombre" class="folio-merge-field">«Nombre»</span>, de <span data-merge-field="Ciudad">«Ciudad»</span>.</p>';
    expect(usedFields(html)).toEqual(["Nombre", "Ciudad"]);
    expect(fillMergeFields(html, { Nombre: "Ana <b>", Ciudad: "Madrid" })).toBe("<p>Hola Ana &lt;b&gt;, de Madrid.</p>");
    const all = mergeAll(html, [{ Nombre: "A", Ciudad: "X" }, { Nombre: "B", Ciudad: "Y" }]);
    expect(all.split("data-page-break").length).toBe(2);
    expect(all).toContain("Hola B, de Y.");
  });
});
