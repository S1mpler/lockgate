import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type DefaultTheme, defineConfig } from "vitepress";

const GITHUB = "https://github.com/S1mpler/lockgate";

/** GitHub Pages serves the landing page at the root and the docs under /docs/. */
const base = process.env.DOCS_BASE ?? "/lockgate/docs/";
const landingPage = process.env.LANDING_URL ?? "https://s1mpler.github.io/lockgate/";

const version: string = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../../packages/lockgate/package.json", import.meta.url)),
    "utf8",
  ),
).version;

function apiSidebar(): DefaultTheme.SidebarItem[] {
  const file = fileURLToPath(new URL("../api/typedoc-sidebar.json", import.meta.url));
  if (!existsSync(file)) return [];
  const items: DefaultTheme.SidebarItem[] = JSON.parse(readFileSync(file, "utf8"));
  return items.map((item) => ({ ...item, text: item.text?.replace("@forceps/", "") }));
}

const packages: DefaultTheme.SidebarItem[] = [
  { text: "core", link: "/packages/core" },
  { text: "compiler", link: "/packages/compiler" },
  { text: "executor-quickjs", link: "/packages/executor-quickjs" },
  { text: "source-mcp", link: "/packages/source-mcp" },
  { text: "source-openapi", link: "/packages/source-openapi" },
  { text: "adapter-ai-sdk", link: "/packages/adapter-ai-sdk" },
  { text: "adapter-mcp", link: "/packages/adapter-mcp" },
  { text: "adapter-anthropic", link: "/packages/adapter-anthropic" },
  { text: "adapter-openai", link: "/packages/adapter-openai" },
  { text: "adapter-openai-agents", link: "/packages/adapter-openai-agents" },
  { text: "adapter-langchain", link: "/packages/adapter-langchain" },
  { text: "testkit", link: "/packages/testkit" },
  { text: "otel", link: "/packages/otel" },
  { text: "cli", link: "/packages/cli" },
];

const guide: DefaultTheme.SidebarItem[] = [
  {
    text: "Getting started",
    items: [
      { text: "What is lockgate?", link: "/guide/introduction" },
      { text: "Installation", link: "/guide/installation" },
      { text: "Quick start", link: "/guide/getting-started" },
    ],
  },
  {
    text: "Core concepts",
    items: [
      { text: "Tools and the registry", link: "/guide/tools" },
      { text: "Policies and approvals", link: "/guide/policies" },
      { text: "Sandbox and limits", link: "/guide/sandbox" },
      { text: "Events and the journal", link: "/guide/events" },
    ],
  },
  {
    text: "Large APIs",
    items: [
      { text: "Search mode", link: "/guide/search-mode" },
      { text: "Direct tools", link: "/guide/direct-tools" },
      { text: "Showing results to the user", link: "/guide/artifacts" },
    ],
  },
  {
    text: "Integrations",
    items: [
      { text: "Agent frameworks", link: "/guide/adapters" },
      { text: "MCP servers as tools", link: "/guide/mcp" },
      { text: "Serve your API to agents", link: "/guide/serve-your-api" },
      { text: "Next.js and serverless", link: "/guide/nextjs" },
      { text: "Testing", link: "/guide/testing" },
      { text: "Command line", link: "/packages/cli" },
      { text: "Troubleshooting", link: "/guide/troubleshooting" },
      { text: "Runnable examples", link: "/examples/" },
    ],
  },
  { text: "Packages", collapsed: true, items: packages },
];

const project: DefaultTheme.SidebarItem[] = [
  {
    text: "Project",
    items: [
      { text: "Proposal", link: "/project/proposal" },
      { text: "Architecture", link: "/project/architecture" },
      { text: "Roadmap", link: "/project/roadmap" },
      { text: "Benchmarks", link: "/project/benchmarks" },
      { text: "Security", link: "/project/security" },
      { text: "Contributing", link: "/project/contributing" },
      { text: "Brand", link: "/project/brand" },
      { text: "Decision records", link: "/project/decisions/" },
    ],
  },
];

export default defineConfig({
  base,
  title: "lockgate",
  description:
    "Code Mode for the agent you already have: one typed code tool, a sandbox and a policy on every tool call.",
  lang: "en-US",
  cleanUrls: true,
  lastUpdated: false,
  appearance: "dark",
  srcExclude: ["README.md"],

  head: [
    ["link", { rel: "icon", href: `${base}favicon.ico`, sizes: "any" }],
    ["link", { rel: "icon", href: `${base}favicon.svg`, type: "image/svg+xml" }],
    ["link", { rel: "apple-touch-icon", href: `${base}apple-touch-icon.png` }],
    ["meta", { name: "theme-color", content: "#0a0a0a" }],
    ["link", { rel: "preconnect", href: "https://fonts.googleapis.com" }],
    ["link", { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "" }],
    [
      "link",
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap",
      },
    ],
  ],

  transformPageData(page) {
    if (page.relativePath.startsWith("api/")) {
      page.frontmatter.editLink = false;
    }
  },

  themeConfig: {
    logo: {
      light: "/brand/lockgate-logo-black.svg",
      dark: "/brand/lockgate-logo-white.svg",
      alt: "lockgate",
    },
    siteTitle: false,

    nav: [
      { text: "Guide", link: "/guide/introduction", activeMatch: "^/(guide|packages|examples)/" },
      { text: "API", link: "/api/", activeMatch: "^/api/" },
      { text: "Project", link: "/project/architecture", activeMatch: "^/project/" },
      {
        text: `v${version}`,
        items: [
          { text: "Changelog", link: `${GITHUB}/releases` },
          { text: "npm", link: "https://www.npmjs.com/package/@forceps/lockgate" },
          { text: "Home page", link: landingPage },
        ],
      },
    ],

    sidebar: {
      "/guide/": guide,
      "/examples/": guide,
      "/packages/": guide,
      "/project/": project,
      "/api/": [{ text: "API reference", link: "/api/", items: apiSidebar() }],
    },

    socialLinks: [
      { icon: "github", link: GITHUB },
      { icon: "npm", link: "https://www.npmjs.com/package/@forceps/lockgate" },
    ],

    editLink: {
      // VitePress sends this function to the browser as source text, so it cannot use names from this file.
      pattern: ({ filePath, frontmatter }) =>
        `https://github.com/S1mpler/lockgate/edit/main/${typeof frontmatter.source === "string" ? frontmatter.source : `docs-site/${filePath}`}`,
      text: "Edit this page on GitHub",
    },

    search: { provider: "local" },
    outline: { level: [2, 3] },

    footer: {
      message: "Released under the Apache-2.0 License.",
      copyright: `<a href="${landingPage}">lockgate</a> · <a href="${GITHUB}">GitHub</a>`,
    },
  },
});
