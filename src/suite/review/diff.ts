/** Comparación por líneas (LCS) que usan los historiales de versiones de la suite. */
export interface DiffLine {
  type: "same" | "added" | "removed";
  text: string;
  lineA?: number;
  lineB?: number;
}

export function diffText(a: string, b: string): DiffLine[] {
  const left = a.split("\n");
  const right = b.split("\n");
  const matrix: number[][] = Array.from({ length: left.length + 1 }, () => Array<number>(right.length + 1).fill(0));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      const row = matrix[i];
      if (!row) continue;
      row[j] = left[i] === right[j] ? (matrix[i + 1]?.[j + 1] ?? 0) + 1 : Math.max(matrix[i + 1]?.[j] ?? 0, matrix[i]?.[j + 1] ?? 0);
    }
  }
  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      result.push({ type: "same", text: left[i] ?? "", lineA: i + 1, lineB: j + 1 });
      i += 1;
      j += 1;
    } else if ((matrix[i + 1]?.[j] ?? 0) >= (matrix[i]?.[j + 1] ?? 0)) {
      result.push({ type: "removed", text: left[i] ?? "", lineA: i + 1 });
      i += 1;
    } else {
      result.push({ type: "added", text: right[j] ?? "", lineB: j + 1 });
      j += 1;
    }
  }
  while (i < left.length) {
    result.push({ type: "removed", text: left[i] ?? "", lineA: i + 1 });
    i += 1;
  }
  while (j < right.length) {
    result.push({ type: "added", text: right[j] ?? "", lineB: j + 1 });
    j += 1;
  }
  return result;
}
