import { describe, expect, it } from "vitest";
import { bytesOf, millisecondsOf } from "./units.js";

describe("units", () => {
  it("reads a duration with a unit, and a number as milliseconds", () => {
    expect(millisecondsOf("20s", "timeout")).toBe(20_000);
    expect(millisecondsOf("1h", "every")).toBe(3_600_000);
    expect(millisecondsOf(250, "timeout")).toBe(250);
  });

  it("reads a size with a unit, and a number as bytes", () => {
    expect(bytesOf("64kb", "maxOutput")).toBe(64 * 1024);
    expect(bytesOf("64mb", "memory")).toBe(64 * 1024 * 1024);
    expect(bytesOf(512, "maxOutput")).toBe(512);
  });

  it("says which option has a text it cannot read", () => {
    expect(() => millisecondsOf("soon" as never, "timeout")).toThrow(
      '"timeout" is "soon". Give a number of milliseconds or a text such as "20s".',
    );
    expect(() => bytesOf("64 megs" as never, "memory")).toThrow('"memory" is "64 megs".');
  });
});
