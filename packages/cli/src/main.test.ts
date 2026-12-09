import {
  codeMode,
  createRegistry,
  defaultPolicy,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { describe, expect, it } from "vitest";
import type { CliIo } from "./io.js";
import { main } from "./main.js";

/** A host with one tool that reads and one that writes, both also callable directly. */
async function crmHost() {
  const invoked: string[] = [];
  const contexts: unknown[] = [];
  const tool = (name: string, effects: ToolDescriptor["effects"]): ToolDescriptor => ({
    name,
    description: "",
    input: { type: "object" },
    effects,
    effectsSource: "declared",
    invoke: async (_input, { context }) => {
      invoked.push(name);
      contexts.push(context);
      return `${name} done`;
    },
  });
  const code = codeMode({
    registry: await createRegistry([tool("crm.find", "read"), tool("crm.archive", "write")]),
    executor: fakeExecutor(),
    policy: defaultPolicy(),
    direct: "all",
  });
  return { code, invoked, contexts };
}

interface FakeTerminal {
  io: CliIo;
  out: string[];
  err: string[];
  files: Map<string, string>;
  questions: string[];
}

async function terminal(options: { answer?: boolean; exports?: Record<string, unknown> } = {}) {
  const host = await crmHost();
  const out: string[] = [];
  const err: string[] = [];
  const questions: string[] = [];
  const files = new Map<string, string>();
  const io: CliIo = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    confirm: async (question) => {
      questions.push(question);
      return options.answer ?? false;
    },
    readFile: async (path) => {
      const text = files.get(path);
      if (text === undefined) throw new Error(`ENOENT: ${path}`);
      return text;
    },
    writeFile: async (path, text) => {
      files.set(path, text);
    },
    importModule: async () => options.exports ?? { default: host.code },
  };
  const fake: FakeTerminal = { io, out, err, files, questions };
  return { ...fake, invoked: host.invoked, contexts: host.contexts };
}

describe("lockgate init", () => {
  it("writes a starter module and says what to run next", async () => {
    const { io, out, files } = await terminal();

    expect(await main(["init"], io)).toBe(0);

    expect(files.get("lockgate.config.ts")).toContain("export default () => codeTool({");
    expect(out.join("\n")).toContain("npx lockgate typings lockgate.config.ts");
  });

  it("takes another file name", async () => {
    const { io, files } = await terminal();

    expect(await main(["init", "agent/tools.ts"], io)).toBe(0);

    expect([...files.keys()]).toEqual(["agent/tools.ts"]);
  });

  it("leaves a file that is already there as it is", async () => {
    const { io, err, files } = await terminal();
    files.set("lockgate.config.ts", "mine");

    expect(await main(["init"], io)).toBe(2);

    expect(files.get("lockgate.config.ts")).toBe("mine");
    expect(err.join("\n")).toContain("lockgate.config.ts is already there.");
  });
});

describe("lockgate typings", () => {
  it("prints the prompt, the typings and their size", async () => {
    const { io, out } = await terminal();

    expect(await main(["typings", "host.ts"], io)).toBe(0);

    const text = out.join("\n");
    expect(text).toContain("── Typings");
    expect(text).toContain("crm");
    expect(text).toMatch(/typings: \d+ characters, about \d+ tokens/);
    expect(text).toContain("direct tools: crm_find, crm_archive");
    expect(text).toContain("tools without an output type: crm.find, crm.archive");
  });

  it("accepts a function that returns the code tool, exported as code", async () => {
    const host = await crmHost();
    const { io } = await terminal({ exports: { code: async () => host.code } });

    expect(await main(["typings", "host.ts"], io)).toBe(0);
  });

  it("says how to export the code tool when the module has none", async () => {
    const { io, err } = await terminal({ exports: { other: 1 } });

    expect(await main(["typings", "host.ts"], io)).toBe(2);
    expect(err.join("\n")).toContain(
      'host.ts exports no code tool. Export the result of codeMode as "default" or "code"',
    );
  });
});

describe("lockgate run", () => {
  it("runs an inline script and prints its steps and its value", async () => {
    const { io, out, invoked } = await terminal();

    const exit = await main(
      ["run", "host.ts", "--code", "return await codemode.crm.find({});"],
      io,
    );

    expect(exit).toBe(0);
    expect(invoked).toEqual(["crm.find"]);
    expect(out.join("\n")).toContain("policy: allow [allow-read]");
    expect(out.at(-1)).toBe('"crm.find done"');
  });

  it("reads the script from a file and passes the host context", async () => {
    const { io, files, contexts } = await terminal();
    files.set("script.js", "return await codemode.crm.find({});");

    await main(["run", "host.ts", "script.js", "--context", '{"userId":"u_1"}'], io);

    expect(contexts).toEqual([{ userId: "u_1" }]);
  });

  it("asks at the terminal before a call that needs a human", async () => {
    const { io, questions, invoked } = await terminal({ answer: true });

    const exit = await main(
      ["run", "host.ts", "--code", "return await codemode.crm.archive({});"],
      io,
    );

    expect(exit).toBe(0);
    expect(questions).toEqual([
      "Allow crm.archive to make changes?\n  crm.archive({}) [rule ask-before-write]",
    ]);
    expect(invoked).toEqual(["crm.archive"]);
  });

  it("fails the run when the person says no, and saves the journal", async () => {
    const { io, err, files, invoked } = await terminal({ answer: false });

    const exit = await main(
      [
        "run",
        "host.ts",
        "--code",
        "return await codemode.crm.archive({});",
        "--journal",
        "run.json",
      ],
      io,
    );

    expect(exit).toBe(1);
    expect(invoked).toEqual([]);
    expect(err.join("\n")).toContain("The person at the terminal said no.");
    expect(JSON.parse(files.get("run.json") ?? "{}")).toMatchObject({ formatVersion: 2 });
  });

  it("approves without asking with --yes", async () => {
    const { io, questions, invoked } = await terminal();

    await main(["run", "host.ts", "--yes", "--code", "return await codemode.crm.archive({});"], io);

    expect(questions).toEqual([]);
    expect(invoked).toEqual(["crm.archive"]);
  });

  it("refuses a context that is not JSON", async () => {
    const { io, err } = await terminal();

    expect(await main(["run", "host.ts", "--code", "return 1;", "--context", "{nope"], io)).toBe(2);
    expect(err.join("\n")).toContain("--context must be JSON");
  });
});

describe("lockgate journal", () => {
  async function savedJournal(fake: FakeTerminal) {
    await main(
      ["run", "host.ts", "--code", "return await codemode.crm.find({});", "--journal", "run.json"],
      fake.io,
    );
    fake.out.length = 0;
  }

  it("prints a stored journal like a live run", async () => {
    const fake = await terminal();
    await savedJournal(fake);

    expect(await main(["journal", "run.json"], fake.io)).toBe(0);
    expect(fake.out.join("\n")).toContain('run completed: "crm.find done"');
  });

  it("writes a timeline page with --html", async () => {
    const fake = await terminal();
    await savedJournal(fake);

    expect(await main(["journal", "run.json", "--html", "run.html"], fake.io)).toBe(0);

    const page = fake.files.get("run.html") ?? "";
    expect(page).toMatch(/^<!DOCTYPE html>/);
    expect(page).toContain("crm.find({})");
    expect(page).toContain('class="status status-completed"');
    expect(page).not.toMatch(/<script|https?:\/\//);
  });

  it("refuses a file that is not a journal", async () => {
    const fake = await terminal();
    fake.files.set("other.json", '{"hello":1}');

    expect(await main(["journal", "other.json"], fake.io)).toBe(2);
    expect(fake.err.join("\n")).toContain("other.json is not a lockgate journal");
  });
});

describe("usage", () => {
  it("prints the usage for no command and for an unknown one", async () => {
    const { io, out, err } = await terminal();

    expect(await main([], io)).toBe(2);
    expect(out.join("\n")).toContain("Usage: lockgate <command>");
    expect(await main(["deploy"], io)).toBe(2);
    expect(err.join("\n")).toContain('No command "deploy"');
  });
});
