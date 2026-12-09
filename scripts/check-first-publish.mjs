// Trusted publishing cannot create a package on npm: the first version of a new
// package has to be published by hand. Without this check the release publishes
// some packages, fails on the new ones with a 404, and skips every package that
// depends on them. Stop before publishing anything instead.

import { readdir, readFile } from "node:fs/promises";

const packagesDir = new URL("../packages/", import.meta.url);

async function publishablePackageNames() {
  const folders = await readdir(packagesDir, { withFileTypes: true });
  const names = [];
  for (const folder of folders.filter((entry) => entry.isDirectory())) {
    const manifest = JSON.parse(
      await readFile(new URL(`${folder.name}/package.json`, packagesDir), "utf8"),
    );
    if (!manifest.private) names.push({ name: manifest.name, folder: folder.name });
  }
  return names;
}

async function existsOnNpm(name) {
  const response = await fetch(`https://registry.npmjs.org/${name.replace("/", "%2f")}`, {
    method: "HEAD",
  });
  if (response.status === 404) return false;
  if (response.ok) return true;
  throw new Error(`npm registry answered ${response.status} for ${name}`);
}

const packages = await publishablePackageNames();
const missing = [];
for (const pkg of packages) {
  if (!(await existsOnNpm(pkg.name))) missing.push(pkg);
}

function instructionsFor(missing) {
  const list = missing.map(({ name, folder }) => `  ${name} (packages/${folder})`);
  const commands = missing.flatMap(({ name, folder }) => [
    `  (cd packages/${folder} && pnpm publish --access public --no-git-checks)`,
    `  npx npm@12 trust github ${name} --file release.yml --repo S1mpler/lockgate --allow-publish`,
  ]);
  return [
    "These packages are not on npm yet, so trusted publishing cannot publish them:",
    "",
    ...list,
    "",
    "Publish each one by hand once, from main, then make release.yml its trusted publisher:",
    "",
    ...commands,
    "",
    "Then re-run the release workflow. Nothing was published.",
    "",
  ].join("\n");
}

if (missing.length > 0) {
  process.stderr.write(instructionsFor(missing));
  process.exit(1);
}
