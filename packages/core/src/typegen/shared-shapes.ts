/** A shape shorter than this reads as well inline as by name. */
const SHORTEST_SHARED_SHAPE = 80;

/** Global types a script may use. A shape that took one of these names would hide it. */
const NAMES_OF_THE_LANGUAGE = [
  "Array",
  "Boolean",
  "Date",
  "Error",
  "Function",
  "Map",
  "Number",
  "Object",
  "Promise",
  "Record",
  "RegExp",
  "Set",
  "String",
  "Symbol",
];

const SEEN_BEFORE = "unknown";

/**
 * Gives object shapes that repeat across the API one named declaration each,
 * so a row type that six tools return is printed once.
 *
 * It needs two renderings of the same API. The first counts the shapes.
 * After `startNaming`, the second gets a name for every shape the first saw more than once.
 */
export class SharedShapes {
  private readonly uses = new Map<string, number>();
  private readonly names = new Map<string, string>();
  private readonly taken = new Set(NAMES_OF_THE_LANGUAGE);
  private readonly declared: string[] = [];
  private isCounting = true;

  startNaming(): void {
    this.isCounting = false;
  }

  /** The declarations of the named shapes, each after the shapes it uses. */
  get declarations(): readonly string[] {
    return this.declared;
  }

  /**
   * The type text to print in place of a shape, or nothing to print the shape itself.
   * `shape` is the shape's own text, the same wherever it appears.
   * `declare` renders it for its declaration.
   */
  nameOf(
    shape: string,
    hints: ReadonlyArray<string | undefined>,
    declare: () => string,
  ): string | undefined {
    if (this.isCounting) return this.count(shape);
    if ((this.uses.get(shape) ?? 0) < 2 || shape.length < SHORTEST_SHARED_SHAPE) return undefined;

    const known = this.names.get(shape);
    if (known !== undefined) return known;
    const name = this.freeName(hints);
    this.names.set(shape, name);
    const body = declare();
    this.declared.push(`type ${name} = ${body};`);
    return name;
  }

  /** A shape seen before is not rendered again, so what it contains counts once. */
  private count(shape: string): string | undefined {
    const uses = this.uses.get(shape) ?? 0;
    this.uses.set(shape, uses + 1);
    return uses === 0 ? undefined : SEEN_BEFORE;
  }

  private freeName(hints: ReadonlyArray<string | undefined>): string {
    const wanted = hints.map((hint) => pascalCase(hint ?? "")).find((name) => name !== "");
    const base = wanted ?? "Shape";
    let name = base;
    for (let suffix = 2; this.taken.has(name); suffix++) name = `${base}${suffix}`;
    this.taken.add(name);
    return name;
  }
}

function pascalCase(text: string): string {
  const words = text.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const joined = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("");
  return joined.replace(/^[0-9]+/, "");
}

/** The name of one item of a list: "rows" holds a "row". */
export function singular(listName: string | undefined): string | undefined {
  if (listName === undefined) return undefined;
  if (listName.endsWith("ies")) return `${listName.slice(0, -3)}y`;
  const isPlural = listName.endsWith("s") && !/(ss|us|is)$/.test(listName);
  return isPlural ? listName.slice(0, -1) : listName;
}
