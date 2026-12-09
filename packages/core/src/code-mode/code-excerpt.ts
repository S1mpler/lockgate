const LINES_AROUND = 2;

/** The failing line with its neighbours, numbered, and a marker on the failing one. */
export function excerptAround(code: string, line: number): string {
  const lines = code.split("\n");
  const first = Math.max(1, line - LINES_AROUND);
  const last = Math.min(lines.length, line + LINES_AROUND);
  const numberWidth = String(last).length;

  return lines
    .slice(first - 1, last)
    .map((text, index) => {
      const number = first + index;
      const marker = number === line ? ">" : " ";
      return `${marker} ${String(number).padStart(numberWidth)} | ${text}`;
    })
    .join("\n");
}
