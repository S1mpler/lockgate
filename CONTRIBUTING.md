# Contributing

## Setup

You need Node 22 or later and [pnpm](https://pnpm.io) (`corepack enable` picks
the version from `package.json`).

```bash
pnpm install
pnpm check
```

## Commands

| Command              | What it does                                                    |
| -------------------- | --------------------------------------------------------------- |
| `pnpm build`         | Compile every package with TypeScript project references        |
| `pnpm typecheck`     | Same as `build`; incremental, so it is fast after the first run |
| `pnpm test`          | Run all tests with Vitest                                       |
| `pnpm lint`          | Lint and check formatting with Biome                            |
| `pnpm format`        | Fix formatting and safe lint issues                             |
| `pnpm lint:packages` | Build, then check every package with `publint` and `attw`       |
| `pnpm check`         | Lint, typecheck, test and package checks; CI runs the same      |
| `pnpm changeset`     | Describe a change for the next release                          |

Tests run against the TypeScript sources, so you do not need to build first.

## Code style

The full guide is in [AGENTS.md](AGENTS.md). In short: write code that reads
well without comments, keep modules small, and keep the public API minimal.

## Pull requests

- One topic per pull request.
- Add a changeset (`pnpm changeset`) if a published package changes.
- Add tests for new behavior.
- Security-sensitive changes (executors, the bridge, policies) need a short note
  on how they affect the threat model in [SECURITY.md](SECURITY.md).

## Releases

Releases run from `main`, in [.github/workflows/release.yml](.github/workflows/release.yml):

1. A change to a published package comes with a changeset. It names the
   packages, the kind of bump, and the text for the changelog.
2. After every push to `main`, the workflow opens or updates one pull request
   named "chore: release". It holds the new versions and the changelog of every
   package, built from the changesets.
3. Merging that pull request publishes the changed packages to npm, with
   provenance, and creates a GitHub release for each of them.

Nobody publishes from their own machine, and the repository holds no npm token.
Each package on npm names this repository and `release.yml` as its trusted
publisher, so only that workflow can publish. The workflow also needs the
repository setting that lets GitHub Actions create pull requests.

Trusted publishing cannot create a package on npm. A new package needs one
manual first publish, from `main`, before its first release:

```sh
pnpm build
cd packages/<folder> && pnpm publish --access public --no-git-checks
npx npm@12 trust github <name> --file release.yml --repo S1mpler/lockgate --allow-publish
```

Older npm versions, such as 11.3, have no `npm trust` command, so the last line
runs it through npm 12 whatever npm you have. npm asks you to sign in and approve each step with 2FA.

Do this before you merge the release pull request that first includes the
package. If a package is still missing from npm, `pnpm release` stops before it
publishes anything and prints these commands for each missing package. Fix it,
then re-run the release workflow.

Checks do not run on the release pull request, because GitHub does not start
workflows for pull requests that a workflow opened. The release workflow runs
`pnpm check` itself before it publishes.
