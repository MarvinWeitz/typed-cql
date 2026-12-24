# Agent instructions

Instructions for AI coding agents (Claude Code, Codex, OpenCode, Copilot and others) working in
this repository. People are welcome to read them too. What the library does is in the
[README](README.md).

## What this repository is

`typed-cql` (npm package `@cbs-consulting/typed-cql`, TypeScript compiled to CommonJS in `lib/`,
Node.js 22+) wraps CAP's CQL statements for one entity in the class `TypedCQL`. The entity type
comes from the classes `cds-typer` generates; the value of the library is in its types. At runtime
it only builds CQL and runs it on `cds.db` or on the `QueryAPI` passed to the constructor.

| Path | What it is |
| --- | --- |
| `src/index.ts` | Public exports. Everything exported here is API. |
| `src/TypedCQL.ts` | The class: query building and dispatch. |
| `src/types.ts` | All type-level logic: columns and associations, `PK`, `WhereClause`, `DotPath`, `FlattenDotPaths`, `ExpandStatement`, `Expanded`. |
| `skills/typed-cql/SKILL.md` | Agent skill for users of the library, shipped in the npm package. |
| `plugin.json` | Agent Plugins manifest for the cbs marketplace. Its version matches `package.json`; the Release workflow checks that. |
| `.claude-plugin/` | Claude Code plugin manifest and icon. The cbs marketplace lists the plugin; this repository has no marketplace of its own. |
| `src/test/cap-project/` | Small CAP bookshop (schema, service, CSV data) used by the integration tests. |
| `src/test/globalSetup.ts` | Runs `cds-typer` into `src/test/@cds-models/` (ignored by Git) before the tests. |
| `src/test/TypedCQL.cds-typer.test.ts` | `unit` suite: checks the queries built with CAP's own builders, on a stand-in for the database. |
| `src/test/TypedCQL.integration.test.ts` | `integration` suite: real `@sap/cds` on in-memory SQLite. |
| `src/test/TypedCQL.types.test-d.ts` | `types` suite: compile-time assertions with `expect-type`, checked with `tsconfig.test.json`. |

## Commands

| What | Command |
| --- | --- |
| Install | `npm ci` |
| Whole suite (always run this) | `npm test` |
| One suite | `npx vitest run --project integration` (or `unit`, `types`) |
| Other `@sap/cds` major | `npm install --no-save --force @sap/cds@10 @cap-js/sqlite@3 && npx vitest run --project unit --project integration`, then `npm ci` to go back |
| Build | `npm run build` |
| Type check without tests | `npx tsc -p tsconfig.test.json` |

There is no linter or formatter configured. Match the style of the surrounding code (two spaces,
semicolons, single quotes).

## Rules

- **The types are the product.** Every change to `src/types.ts` or to a method signature needs a
  type test in `TypedCQL.types.test-d.ts`, including a `// @ts-expect-error` case for what must not
  compile.
- **Test against real cds-typer output.** Import entity classes from `./@cds-models/...`; never
  cast them (`as unknown as ...`). If a cast seems necessary, the public signature is wrong.
- **Stay a thin layer.** Build queries with CAP's own builders and return what CAP returns.
  Deviations from CAP (like `insert([])`) are documented in the README and the method's docstring.
- **Use the project's `@sap/cds`.** It stays a peer dependency; don't add it as a runtime
  dependency.
- **Keep the skill in step with the API.** A change to a public method, an option or a thrown
  error also updates `skills/typed-cql/SKILL.md` and the block "examples in
  skills/typed-cql/SKILL.md" in `TypedCQL.types.test-d.ts`, which checks the skill's examples.
- **Every pull request adds a line under `## Unreleased` in `CHANGELOG.md`**, written for users,
  or gets the label `no changelog`.
- **Dependencies are pinned exactly** (npm versions without `^`, GitHub Actions by commit SHA).
  The package has no runtime dependencies; don't add one without asking.

## Conventions

- **Writing style.** Docs, comments, messages and changelog use short, plain sentences in the
  present tense and say what happens for the user. Docstrings are one line where possible.
- **Commits and PRs.** The subject is an imperative sentence in plain words; the body says why,
  and the PR fills in `.github/pull_request_template.md`.

## Don'ts

- Don't skip, disable or loosen a test to make CI pass.
- Don't run the Release workflow, publish to npm or push tags.
- Don't commit `node_modules/`, `lib/`, `src/test/@cds-models/`, `*.tgz` or `.env*`.
