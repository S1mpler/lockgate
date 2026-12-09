/** A length of time: a number of milliseconds, or a number with a unit, such as `"20s"` or `"1h"`. */
export type Duration = number | `${number}${"ms" | "s" | "m" | "h" | "d"}`;

/** An amount of data: a number of bytes, or a number with a unit, such as `"64kb"` or `"64mb"`. */
export type Size = number | `${number}${"b" | "kb" | "mb" | "gb"}`;

const MILLISECONDS = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
const BYTES = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 };

/** Throws on a text that is not a number with one of the units, naming the option it was given for. */
export function millisecondsOf(duration: Duration, option: string): number {
  return amountOf(
    duration,
    MILLISECONDS,
    option,
    'a number of milliseconds or a text such as "20s"',
  );
}

export function bytesOf(size: Size, option: string): number {
  return amountOf(size, BYTES, option, 'a number of bytes or a text such as "64kb"');
}

function amountOf(
  value: number | string,
  units: Record<string, number>,
  option: string,
  expected: string,
): number {
  const amount = typeof value === "number" ? value : parsed(value, units);
  if (amount === undefined || !Number.isFinite(amount) || amount < 0) {
    throw new Error(`"${option}" is ${JSON.stringify(value)}. Give ${expected}.`);
  }
  return amount;
}

function parsed(text: string, units: Record<string, number>): number | undefined {
  const match = /^(\d+(?:\.\d+)?)([a-z]+)$/.exec(text.trim().toLowerCase());
  const unit = match?.[2] === undefined ? undefined : units[match[2]];
  return match?.[1] === undefined || unit === undefined ? undefined : Number(match[1]) * unit;
}
