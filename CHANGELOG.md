# Changelog

What changed in each release of typed-cql, newest first. Add your change under "Unreleased" in
the same pull request. To release, raise the version and rename "Unreleased" to that version and
the date.

## Unreleased

- First version, published on npm as `@cbs-consulting/typed-cql`. `TypedCQL` wraps CAP's
  `SELECT`, `INSERT`, `UPSERT`, `UPDATE` and `DELETE` for one entity, typed by the classes that
  cds-typer generates: `get`, `getOne`, `getByPK`, `count`, `getOr`, `insert`, `upsert`, `update`,
  `delete` and `deleteByPK`.
- Where clauses, column projections and expands are checked at compile time, and projections and
  expands narrow the return type.
- Queries run on `cds.db`, or through a service or transaction passed as the second constructor
  argument so that its handlers and authorization apply.
- `new TypedCQL(Books)` accepts the cds-typer class without a cast and infers the entity type.
- `getOr` keeps `baseWhere` when a branch filters on the same column, and an empty branch no longer
  produces invalid SQL.
- `Binary`, `LargeBinary` and `many String` columns count as columns, not associations: they can
  be selected in `columns` and stay in the row type of an expand.
- `get` throws when `skip` is given without `limit`, instead of ignoring it.
- The column names in the column/value forms of `insert` and `upsert` are checked against the entity.
- The types `DotPath`, `FlattenDotPaths`, `PickAssociations`, `UpdateData`, `PK`, `ExpandStatement`, `InlineStatement` and `ForUpdateOptions` are exported, so helpers around TypedCQL can name them.
- Supports `@sap/cds` 9 and 10 on Node.js 22 or newer.
