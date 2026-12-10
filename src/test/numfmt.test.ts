import { test, expect } from "vitest";
import { formatCode } from "../apps/hojas/lib/numfmt";
const f = (v: number | string, c: string, es = true) => formatCode(v, c, es).text;
test("códigos de formato de número", () => {
  const cases: [number|string, string, string][] = [
    [1234.567, "#,##0.00", "1.234,57"], [1234.567, '#,##0.00 "€"', "1.234,57 €"], [-5, "0.0;[Red]-0.0", "-5,0"],
    [0.1234, "0.0%", "12,3%"], [12345678, "#,##0,", "12.346"], [0, '0;-0;"cero"', "cero"], [12345, "0.00E+00", "1,23E+04"],
    [1.5, "# ?/?", "1 1/2"], [0.75, "?/?", "3/4"], [46000.5, "dd/mm/yyyy h:mm", "09/12/2025 12:00"], [46000, "dddd d \"de\" mmmm", "martes 9 de diciembre"],
    [0.5, "h:mm AM/PM", "12:00 PM"], [1.25, "[h]:mm", "30:00"], ["hola", '@" !"', "hola !"], [7, "000", "007"], [-3, "0", "-3"], [3.1, "#.##", "3,1"],
  ];
  for (const [v, c, want] of cases) expect(`${c} → ${f(v, c)}`).toBe(`${c} → ${want}`);
  expect(formatCode(-5, "0.0;[Red]-0.0", true).color).toBe("#C6413A");
});
