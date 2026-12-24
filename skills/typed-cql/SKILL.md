---
name: typed-cql
description: Writes typed CAP database queries with @cbs-consulting/typed-cql. Use when writing or changing SELECT, INSERT, UPSERT, UPDATE or DELETE code in a TypeScript SAP CAP project (service handlers, cds.db, cds.ql, cds-typer classes from #cds-models), and when setting up typed-cql in a CAP project.
license: Apache-2.0
---

# typed-cql

`@cbs-consulting/typed-cql` wraps CAP's own `SELECT`, `INSERT`, `UPSERT`, `UPDATE` and `DELETE` for one
entity in the class `TypedCQL`. The compiler then checks where keys, columns, `orderBy` and expands,
and narrows the result to what was selected. At runtime it builds normal CQL and returns what CAP
returns.

Prefer `TypedCQL` over hand-written `SELECT.from(...)` for queries on one entity. Use CAP directly
only for what `TypedCQL` leaves out (see "Escape hatch").

## Set up

Check first: if `package.json` already lists `@cbs-consulting/typed-cql` and `@cap-js/cds-typer`,
skip to "Use".

1. The project needs TypeScript 5.0+ and cds-typer (both commands come with `@sap/cds-dk`):
   - If `typescript` or `@cap-js/cds-types` is missing, run `cds add typescript`.
   - If `@cap-js/cds-typer` is missing, run `cds add typer`. It maps `#cds-models/*` to the
     generated classes in `package.json` and `tsconfig.json`.
   - Then run `npm install`, because `cds add` only edits `package.json`.
2. Install the library: `npm install @cbs-consulting/typed-cql`. It needs Node.js 22+ and
   `@sap/cds` 9 or 10, which stays the project's own dependency.
3. Generate the classes if `@cds-models/` is missing: `npx cds-typer "*"` (or start `cds watch`,
   which runs cds-typer on every model change).
4. Check the setup compiles: `npx tsc --noEmit`.

## Use

```ts
import { TypedCQL } from '@cbs-consulting/typed-cql';
import { Books } from '#cds-models/bookshop';

const books = new TypedCQL(Books); // TypedCQL<Book>, inferred
```

- Pass the **plural** class cds-typer generates (`Books`, not `Book`). If the entity has a singular
  name, such as `Stock`, its plural class gets an underscore: pass `Stock_`.
- Let the type be inferred; don't write `new TypedCQL<Book>(...)`, and never cast the class
  (`as any`, `as unknown as ...`).
- Creating an instance is cheap. Create it where it is used, for example inside a handler.

### Database or service

| Second argument | Runs on | Service handlers and auth |
| --- | --- | --- |
| none | `cds.db` | no |
| `srv` from `cds.connect.to('X')`, or `this` in a service class | the service | yes |
| `tx` from `srv.tx(...)` | the service, in that transaction | yes |
| `tx` from `cds.tx(...)` | the database, in that transaction | no |

With a service, import the class from the **service's** namespace (`#cds-models/BookshopService`),
not the database entity. TypeScript can't check this.

### Read

```ts
await books.get();                                    // rows without associations
await books.get({ where: { stock: 0 }, limit: 20 });  // no default limit: pass one for lists
await books.getOne({ where: { title: 'Dune' } });     // row | undefined
await books.getByPK(1);                               // row | undefined; the key can have any name
await new TypedCQL(BookTranslations).getByPK({ book_ID: 1, locale: 'en' }); // every key column
await books.count({ stock: 0 });                      // number
```

`getByPK` and `deleteByPK` throw on a key that is incomplete or `undefined`. Associations are only in
the result, and in its type, if you `expand` them.

Options of `get` and `getOne`: `where`, `columns`, `expand`, `orderBy`, `limit`, `skip`, `search`,
`distinct`, `localized`, `forUpdate`.

- **`columns`** narrows the result to columns of the entity or of a to-one association:
  `['ID', 'author.name']` returns `{ ID; author_name }[]` (the dot becomes `_`, as in CAP). A bare
  association (`'author'`), a to-many path (`'chapters.title'`) and two hops
  (`'author.country.name'`) don't compile.
- **`expand`** loads associations, with this shape only:
  `[{ ref: ['author'], expand: ['*'] }]`. The result has all columns plus exactly the expanded
  associations. Nest by putting another statement next to `'*'`:
  `[{ ref: ['author'], expand: ['*', { ref: ['books'], expand: ['*'] }] }]`. Without `'*'`, the
  author has only its `books`. `expand` can't be combined with `columns`.
  `getByPK(pk, expand)` takes the same array. Write `as const` when the array is in a variable.
- **`orderBy`**: a column or dot-path, optionally with `' asc'` or `' desc'`:
  `orderBy: ['author.name', 'title desc']`.
- **`skip`** needs `limit` (`{ limit: 20, skip: 40 }`); `skip` alone throws.
- **`search`** takes one string.

### Where

Keys must be columns of the entity, also inside `or` and `and`. Values go to CAP unchanged.

```ts
{ stock: 0 }                                   // =
{ ID: [1, 2, 3] }                              // in
{ author_ID: null }                            // is null
{ stock: { '>': 3 } }                          // also '<', '>=', '<=', '!=', 'like', 'in'
{ stock: { between: 1, and: 5 } }              // a range
{ author_ID: 1, or: { author_ID: 3 } }         // author_ID = 1 OR author_ID = 3
{ genre_ID: 2, and: { author_ID: 1, or: { author_ID: 3 } } } // genre_ID = 2 AND (… OR …)
```

- Filter on a foreign key by its generated name (`author_ID`), not by a path.
- Every level needs a column before `or`/`and`. A bare `{ or: … }` doesn't compile and throws,
  because CAP builds invalid SQL from it.
- One operator per object. `{ '>=': 1, '<=': 5 }`, `{}` and `{ '!=': undefined }` throw, because CAP
  can turn them into a filter that matches every row.
- For optional filters, declare `const where: WhereClause<Book> = {}` and assign to it
  (`where.stock = 0`).
- Values are not checked against the column type; CAP and the database decide.
- Never build column names, where keys or `orderBy` from request input. Pick them from a list of
  allowed names, and check that values from a request are plain values, not objects.

### Write

```ts
await books.insert({ ID: 10, title: 'Children of Dune', stock: 7 });
await books.insert([{ ID: 11, title: 'A' }, { ID: 12, title: 'B' }]);
await books.insert({ ID: 13, title: 'Emma', chapters: [{ ID: 1, title: 'Volume I' }] }); // deep
await books.upsert({ ID: 10, title: 'Children of Dune', stock: 6 });  // number of rows
await books.update({ ID: 10 }, { stock: { '-=': 1 } });               // number of rows
await books.delete({ stock: 0 });                                     // number of rows
await books.deleteByPK(10);                                           // number of rows
```

- `update` and `delete` need a where object with at least one column. `{}` doesn't compile and
  throws, because CAP would change every row. To change every row on purpose, use CAP:
  `DELETE.from(Books)`.
- Use the returned count for checks: `if ((await books.update({ ID: 1 }, { stock: 0 })) === 0) …`.
  Through a service the count can be `undefined`: `update` and `upsert` on `@sap/cds` 9 don't report
  it. `deleteByPK` through a service rejects with 404 when the row doesn't exist.
- `update` values can be CAP operators: `'+='`, `'-='`, `'*='`, `'/='`, `'%='`.
- `insert` returns CAP's `InsertResult` (iterable over the inserted keys, with `affectedRows`).
  `insert([])` returns an empty result without a database call.

### Escape hatch

`groupBy`, `having`, aggregates, `inline` and joins change the row shape, so `get` leaves them out.
`select(options)` takes the same options as `get` and returns CAP's own `SELECT` without running it:

```ts
const query = books.select({ where: { stock: { '>': 0 } } })
  .columns('author_ID', 'count(*) as books')
  .groupBy('author_ID');
const rows = await query; // runs where `books.get()` runs: on the service, or on cds.db
```

## Check your work

- Run `npx tsc --noEmit`. A compile error on a where key, column or expand usually means a typo
  or a column that isn't in the model: read the entity in `db/*.cds` or `@cds-models/`, don't cast.
- After changing `.cds` files, run cds-typer again before type checking.
- Don't silence typed-cql's errors with `as any`, `@ts-ignore` or an explicit type argument. If the
  typed API can't express a query, use `select()` or CAP directly.

## Exported types

For functions and base classes around `TypedCQL`:

- What methods take: `WhereClause<T>`, `NonEmptyWhereClause<T>` (`update`, `delete`), `DotPath<T>`,
  `OrderBy<T>`, `PK<T>`, `SelectOptions<T, K>` (without `expand`), `ForUpdateOptions`,
  `ExpandStatement<T>`, `ExpandInput<T>`, `InsertEntry<T>`, `UpdateData<T>`.
- What they return: `WithoutAssociations<T>` (no options), `FlattenDotPaths<T, K>` (`columns`),
  `Expanded<T, E>` (`expand`), `Row<T, K, E>` (any of them), `InsertResult<T>`.

In a class with a generic `T`, take columns, filters and keys from the caller as these types. A
literal such as `columns: ['ID']` doesn't compile there, because `T`'s columns aren't known yet.
