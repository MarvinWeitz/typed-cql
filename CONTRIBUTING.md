# Contributing

Thank you for helping to improve typed-cql. This guide explains how to propose a change. The rules
that tests and CI enforce are collected in [AGENTS.md](AGENTS.md); they apply to people and coding
agents alike.

By taking part in this project you agree to follow our [Code of Conduct](CODE_OF_CONDUCT.md). To
report a security problem, follow the [Security Policy](SECURITY.md) instead of opening an issue.

## Reporting bugs and requesting features

Search the [existing issues](https://github.com/cbs-consulting/typed-cql/issues) first. If nothing
matches, open a new issue with the bug report or feature request form. For a larger change, such
as a new query method or typing for another option, open an issue before you start so we can agree
on the approach.

Remove customer names and internal details from CDS snippets before you paste them.

## Making a change

1. Fork the repository and create a branch from `main`.
2. Install the dependencies (Node.js 22 or newer):

   ```bash
   npm ci
   ```

3. Make your change and add or update the tests for it. There are three suites, all run by
   `npm test`:

   | Suite | File | What it checks |
   | --- | --- | --- |
   | `unit` | `src/test/TypedCQL.cds-typer.test.ts` | The queries that are built, on a stand-in for the database. |
   | `integration` | `src/test/TypedCQL.integration.test.ts` | Real results from `@sap/cds` on in-memory SQLite, with the project in `src/test/cap-project`. |
   | `types` | `src/test/TypedCQL.types.test-d.ts` | Compile-time types only. Nothing runs. |

   Before the tests, `cds-typer` generates the entity classes into `src/test/@cds-models` (ignored
   by Git).

4. Check that everything passes:

   ```bash
   npm test
   ```

   CI runs the runtime suites against `@sap/cds` 9 and 10. To try another major locally:
   `npm install --no-save --force @sap/cds@10 @cap-js/sqlite@3 && npx vitest run --project unit --project integration`.
   `--force` gets past the peer range of the installed SQLite adapter; `npm ci` takes you back.

5. Update the README when the behavior or the API changes.
6. Add a line under "Unreleased" in [CHANGELOG.md](CHANGELOG.md) that describes the change for
   users. A pull request that changes nothing a user notices, such as a CI, test or
   documentation fix, gets the label "no changelog" instead.
7. Open a pull request against `main` and fill in the template. It needs the checks
   **Test features** and **Changelog entry**.

Do not change the version: it is raised only when a release is prepared.

## Commit messages

Write the subject as an imperative sentence in plain words, for example "Type the columns of
orderBy", and say in the body why the change is needed. Keep each pull request to one topic.

## License

By contributing you agree that your contribution is licensed under the
[Apache License 2.0](LICENSE), the license of this project.
