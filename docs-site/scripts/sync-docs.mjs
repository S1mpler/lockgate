// Copies the Markdown that lives next to the code into the docs site, so the
// package READMEs and /docs stay the single source of truth. Links between the
// copied files point to their pages on the site; every other relative link
// points to the file on GitHub.

import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GITHUB = "https://github.com/S1mpler/lockgate";
const BRANCH = "main";

const site = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(site, "..");

/** Packages whose README is a page of its own. The umbrella package only re-exports. */
const documentedPackages = [
  "core",
  "compiler",
  "executor-quickjs",
  "source-mcp",
  "source-openapi",
  "adapter-ai-sdk",
  "adapter-mcp",
  "adapter-anthropic",
  "adapter-openai",
  "adapter-openai-agents",
  "adapter-langchain",
  "testkit",
  "otel",
  "cli",
];

/** Files in /docs that are an index of their own folder; the site has its own navigation. */
const skippedDocs = new Set(["README.md"]);

async function pagesToCopy() {
  /** @type {Map<string, string>} repository path -> site path, both POSIX */
  const pages = new Map();

  for (const name of documentedPackages) {
    pages.set(`packages/${name}/README.md`, `packages/${name}.md`);
  }
  for (const file of await markdownIn("docs")) {
    if (!skippedDocs.has(file)) pages.set(`docs/${file}`, `project/${file}`);
  }
  for (const file of await markdownIn("docs/decisions")) {
    pages.set(
      `docs/decisions/${file}`,
      `project/decisions/${file === "README.md" ? "index.md" : file}`,
    );
  }
  pages.set("examples/README.md", "examples/index.md");
  pages.set("SECURITY.md", "project/security.md");
  pages.set("CONTRIBUTING.md", "project/contributing.md");

  return pages;
}

async function markdownIn(folder) {
  const entries = await readdir(join(repo, folder), { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && extname(entry.name) === ".md")
    .map((entry) => entry.name)
    .sort();
}

const markdownLink = /(\]\()([^)\s]+)((?:\s+"[^"]*")?\))/g;
const htmlLink = /(\s(?:href|src|srcset)=")([^"]+)(")/g;

function rewriteLinks(text, fromRepoPath, pages) {
  const rewrite = (_match, before, target, after) =>
    `${before}${siteTarget(target, fromRepoPath, pages)}${after}`;
  return text.replace(markdownLink, rewrite).replace(htmlLink, rewrite);
}

function siteTarget(target, fromRepoPath, pages) {
  if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) return target;

  const [path, anchor] = splitAnchor(target);
  const repoPath = posix.normalize(posix.join(posix.dirname(fromRepoPath), path));
  const hash = anchor ? `#${anchor}` : "";

  const page = pages.get(repoPath) ?? pages.get(posix.join(repoPath, "README.md"));
  if (page) return `/${page.replace(/(index)?\.md$/, "")}${hash}`;

  if (isImage(repoPath))
    return `https://raw.githubusercontent.com/S1mpler/lockgate/${BRANCH}/${repoPath}`;
  const kind = extname(repoPath) ? "blob" : "tree";
  return `${GITHUB}/${kind}/${BRANCH}/${repoPath.replace(/\/$/, "")}${hash}`;
}

function splitAnchor(target) {
  const at = target.indexOf("#");
  return at === -1 ? [target, ""] : [target.slice(0, at), target.slice(at + 1)];
}

function isImage(path) {
  return [".png", ".svg", ".jpg", ".jpeg", ".gif", ".webp", ".ico"].includes(extname(path));
}

/** VitePress reads `{{ }}` as a Vue expression; the docs mean it literally. */
function escapeVueInterpolation(text) {
  return text.replaceAll("{{", "&#123;&#123;");
}

/** The site's "Edit this page" link reads `source` to point at the original file. */
function withSource(text, repoPath) {
  return `---\nsource: ${repoPath}\n---\n\n${text}`;
}

async function copyPages(pages) {
  for (const [repoPath, sitePath] of pages) {
    const source = await readFile(join(repo, repoPath), "utf8");
    const page = withSource(
      escapeVueInterpolation(rewriteLinks(source, repoPath, pages)),
      repoPath,
    );
    const destination = join(site, sitePath);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, page);
  }
}

async function copyBrandFiles() {
  const brand = join(repo, "assets/brand");
  const files = {
    "favicon/favicon.ico": "favicon.ico",
    "favicon/favicon.svg": "favicon.svg",
    "favicon/apple-touch-icon.png": "apple-touch-icon.png",
    "svg/lockgate-logo-black.svg": "brand/lockgate-logo-black.svg",
    "svg/lockgate-logo-white.svg": "brand/lockgate-logo-white.svg",
    "svg/lockgate-mark-black.svg": "brand/lockgate-mark-black.svg",
    "svg/lockgate-mark-white.svg": "brand/lockgate-mark-white.svg",
  };
  for (const [from, to] of Object.entries(files)) {
    const source = join(brand, from);
    if (!(await exists(source))) continue;
    const destination = join(site, "public", to);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(source, destination);
  }
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function clean() {
  for (const folder of ["packages", "project", "examples", "api"]) {
    await rm(join(site, folder), { recursive: true, force: true });
  }
}

await clean();
const pages = await pagesToCopy();
await copyPages(pages);
await copyBrandFiles();
process.stdout.write(`Copied ${pages.size} pages into ${relative(repo, site)}/\n`);
