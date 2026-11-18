# Changelog

What changed in each release of typed-cql, newest first. Add your change under "Unreleased" in
the same pull request. To release, raise the version in `package.json` and `plugin.json`, and
rename "Unreleased" to that version and the date.

## Unreleased

- First version, published on npm as `@cbs-consulting/typed-cql`. `TypedCQL` wraps CAP's
  `SELECT`, `INSERT`, `UPSERT`, `UPDATE` and `DELETE` for one entity, typed by the classes that
  cds-typer generates: `get`, `getOne`, `getByPK`, `count`, `select`, `insert`, `upsert`, `update`,
  `delete` and `deleteByPK`.
- Where clauses, column projections and expands are checked at compile time, and projections and
  expands narrow the return type.
- Queries run on `cds.db`, or through a service or transaction passed as the second constructor
  argument so that its handlers and authorization apply.
- `new TypedCQL(Books)` accepts the cds-typer class without a cast and infers the entity type.
- `where` takes CAP's `or` and `and` keys, with checked column names on every level. A level with
  only `or` or `and`, which CAP turns into invalid SQL, doesn't compile and throws.
- `update` and `delete` reject a where object without a column, in the types and at runtime,
  because CAP would change every row.
- `orderBy` checks its columns and dot-paths.
- `select` returns CAP's own `SELECT` for what the options leave out, such as `groupBy`, `having`,
  aggregates and `inline`.
- `insert`, `upsert` and `update` use the entry and data types of `@cap-js/cds-types`, so deep
  inserts of compositions are typed.
- `Binary`, `LargeBinary` and `many String` columns count as columns, not associations: they can
  be selected in `columns` and stay in the row type of an expand.
- `get` throws when `skip` is given without `limit`, instead of ignoring it.
- The types `DotPath`, `FlattenDotPaths`, `PickAssociations`, `WhereClause`, `NonEmptyWhereClause`,
  `OrderBy`, `InsertEntry`, `UpdateData`, `PK`, `ExpandStatement` and `ForUpdateOptions` are
  exported, so helpers around TypedCQL can name them.
- An agent skill teaches Claude Code and other coding agents to set up typed-cql and to use its
  API. It ships in the package under `skills/typed-cql` and installs as a Claude Code plugin from
  the cbs marketplace.
- Supports `@sap/cds` 9 and 10 on Node.js 22 or newer. `@cap-js/cds-types` is an optional peer
  dependency for the types.
