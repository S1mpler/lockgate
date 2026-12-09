import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { stderr, stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import type { CliIo } from "./io.js";

/** The CLI's input and output on a real terminal and disk. */
export function nodeIo(): CliIo {
  return {
    out: (text) => stdout.write(`${text}\n`),
    err: (text) => stderr.write(`${text}\n`),
    async confirm(question) {
      if (!stdin.isTTY) return false;
      const prompt = createInterface({ input: stdin, output: stdout });
      try {
        const answer = await prompt.question(`${question}\nAllow? [y/N] `);
        return /^y(es)?$/i.test(answer.trim());
      } finally {
        prompt.close();
      }
    },
    readFile: (path) => readFile(path, "utf8"),
    writeFile: (path, text) => writeFile(path, text, "utf8"),
    importModule: (path) => import(pathToFileURL(resolve(path)).href),
  };
}
