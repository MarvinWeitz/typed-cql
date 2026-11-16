# Copilot instructions

Follow [AGENTS.md](../AGENTS.md) at the repository root. It holds the layout, the test commands
and the rules CI enforces.

The short version:

- The types are the product: every signature change gets a type test, with a `@ts-expect-error` case.
- Tests use the real cds-typer classes from `src/test/@cds-models` and never cast them.
- Build queries with CAP's own builders and return what CAP returns.
- Every pull request adds a user-facing line under `## Unreleased` in `CHANGELOG.md`, or gets the label `no changelog`.
- Code runs on Node.js 22 or newer against `@sap/cds` 9 and 10.
- Dependencies and GitHub Actions are pinned exactly.
