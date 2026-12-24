<div align="center">

<img src=".github/assets/logo.svg" alt="" width="120" />

# cbs Typed CQL

**CAP queries that the TypeScript compiler checks: column names, filters, projections and expands.**

[![npm](https://img.shields.io/npm/v/@cbs-consulting/typed-cql?logo=npm&logoColor=white)](https://www.npmjs.com/package/@cbs-consulting/typed-cql)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](package.json)
[![SAP CAP](https://img.shields.io/badge/%40sap%2Fcds-9%20%7C%2010-0F4C5C)](#-what-works-where)
[![cds-typer](https://img.shields.io/badge/types-cds--typer-0F4C5C)](https://cap.cloud.sap/docs/tools/cds-typer)

</div>

---

`typed-cql` gives each CAP entity a small typed class around CAP's own `SELECT`, `INSERT`,
`UPSERT`, `UPDATE` and `DELETE`. You pass it the class that
[`cds-typer`](https://cap.cloud.sap/docs/tools/cds-typer) generates for the entity, and from then on
the compiler knows which columns exist, what a projection returns and which associations an expand
loads.

```ts
import { TypedCQL } from '@cbs-consulting/typed-cql';
import { Books } from '#cds-models/bookshop';

const books = new TypedCQL(Books);

const rows = await books.get({ columns: ['ID', 'author.name'], where: { stock: 0 } });
rows[0].author_name; // string | null | undefined
rows[0].title;       // ✗ compile error: 'title' was not selected

await books.get({ where: { stok: 0 } }); // ✗ compile error: Book has no column 'stok'
```

It adds no query language of its own. Every call builds a normal CQL query and runs it on
`cds.db` or on a service you pass in, and returns what CAP returns.

## ✨ What works where

| What | Checked at compile time | Return type |
| --- | --- | --- |
| `where` | Keys must be columns of the entity, also inside `or` and `and`. Values are passed to CAP as they are (`=`, `in` lists, `null`, `{ '>': 3 }`). `update` and `delete` reject `{}`. | – |
| no `columns`, no `expand` | – | The entity's columns, without its associations, as CAP reads them. |
| `columns` | Columns of the entity and of its to-one associations (`'author.name'`). | Narrowed to the selected columns; `'author.name'` becomes `author_name`, as CAP returns it. |
| `expand` | Association names at every level. | The entity's columns plus exactly the expanded associations. |
| `orderBy` | Columns and dot-paths, optionally with `' asc'` or `' desc'`. | – |
| `insert`, `upsert` | CAP's own entry type, including nested compositions. | CAP's `InsertResult` / affected rows. |
| `update` | CAP's own type for `UPDATE.set`, so values may be operators like `{ '-=': 1 }`. | Affected rows. |
| `getByPK`, `deleteByPK` | Every key column, or just the value if there is only one. | Row or `undefined` / affected rows. |
| `select` | The same options as `get`. | CAP's own `SELECT`, for everything else. |

| Requirement | Supported versions |
| --- | --- |
| `@sap/cds` | 9 and 10, tested in CI with `@cap-js/sqlite` 2 and 3 |
| Node.js | 22 or newer, tested in CI on 22 and 24 |
| TypeScript | 5.0 or newer |
| `@cap-js/cds-types` | 0.12 or newer |

## 🚀 Quick start

Your CAP project already uses TypeScript 5 or newer and `cds-typer`:

```bash
npm install @cbs-consulting/typed-cql
```

```ts
import { TypedCQL } from '@cbs-consulting/typed-cql';
import { Books } from '#cds-models/bookshop';

const books = new TypedCQL(Books); // TypedCQL<Book>, inferred from the class

// Read
const all  = await books.get();
const one  = await books.getByPK(1);
const dune = await books.getOne({ where: { title: 'Dune' } });
const open = await books.count({ stock: 0 });

// Write
await books.insert({ ID: 10, title: 'Children of Dune', stock: 7 });
await books.update({ ID: 10 }, { stock: { '-=': 1 } });
await books.deleteByPK(10);
await books.delete({ stock: 0 });
```

`get` applies no default limit, so pass `limit` to cap the result. Single-row reads (`getOne`,
`getByPK`) resolve to `undefined` when nothing matches.

`getByPK` and `deleteByPK` take the value of the key, whatever its name is, or an object if the
entity has several key columns:

```ts
await new TypedCQL(BookTranslations).getByPK({ book_ID: 1, locale: 'en' });
```

A key that is incomplete or `undefined` throws, because CAP would read or delete every row that
matches the rest.

## 🔀 Database or service

By default queries run on `cds.db`: fast, and without service handlers or authorization. To go
through a service, so that its `before`/`on`/`after` handlers, validation and auth apply, pass the
service (or a transaction) as the second argument. Anything with CAP's `QueryAPI` works:
`cds.db`, a `cds.Service`, a `cds.Transaction`.

```ts
import cds from '@sap/cds';
import { Books } from '#cds-models/bookshop';
import { Books as ServiceBooks } from '#cds-models/BookshopService';

const srv = await cds.connect.to('BookshopService');
const books = new TypedCQL(ServiceBooks, srv);

await books.get();                     // runs the service's READ handlers
await books.insert({ title: 'Dune' }); // runs its CREATE handlers

await srv.tx(async (tx) => {
  await new TypedCQL(ServiceBooks, tx).get(); // service transaction: handlers run
});
await cds.tx(async (tx) => {
  await new TypedCQL(Books, tx).get();        // database transaction: handlers don't run
});
```

> [!IMPORTANT]
> The entity must be one the service exposes. Import the class from the service's namespace in
> `#cds-models` (`BookshopService.Books`), not the database entity (`bookshop.Books`). TypeScript
> can't check this, because `cds.connect.to()` returns a generic `Service`.

## 📝 Query options

`get` and `getOne` take one options object:

| Option | Type | What it does |
| --- | --- | --- |
| `where` | `WhereClause<T>` | Filter; keys are columns of the entity. |
| `columns` | `DotPath<T>[]` | Projection; narrows the return type. |
| `expand` | `ExpandStatement<T> \| ExpandStatement<T>[]` | Load associations; adds them to the return type. |
| `orderBy` | `OrderBy<T> \| OrderBy<T>[]` | Sort by columns or dot-paths; append `' desc'` for descending. |
| `limit` | `number` | Maximum number of rows. |
| `skip` | `number` | Rows to skip. Needs `limit`; without it `get` throws instead of ignoring it. |
| `search` | `string` | CAP's full-text search for one term over the searchable columns. |
| `distinct` | `boolean` | Remove duplicate rows. |
| `localized` | `boolean` | Read translated texts for the user's locale. |
| `forUpdate` | `boolean \| ForUpdateOptions` | `SELECT … FOR UPDATE`. SQLite ignores it; HANA and PostgreSQL lock. |

`expand` reads all columns (`*`) plus the association, so it can't be combined with `columns`.
Options that change the shape of a row (`groupBy`, `having`, `inline`, aggregates) are left out,
because the return type could not follow them. Build those on `select`.

> [!WARNING]
> The types check the code you write, not data that arrives at runtime. Don't build column names,
> the keys of a `where` object or `orderBy` from request input: a caller could then filter on or read
> any column. Pick them from a list of allowed names. Values in a `where` object are safe, as long as
> you make sure that they are plain values: an object such as `{ '!=': null }` is an operator.

### Projections

```ts
const rows = await books.get({ columns: ['ID', 'author.name'] });
// { ID?: number; author_name: string | null | undefined }[]
```

A column belongs to the entity or to one of its to-one associations. A bare association (`'author'`)
is not a column; use `expand` for that. Paths into to-many associations (`'chapters.title'`) don't
compile, because CAP would return the book once for each chapter.

### Expands

```ts
const rows = await books.get({ expand: [{ ref: ['author'], expand: ['*'] }] });
rows[0].author?.name; // typed
rows[0].genre;        // ✗ compile error: genre was not expanded

// Nested: the author's columns and the author's books
await books.get({ expand: [{ ref: ['author'], expand: ['*', { ref: ['books'], expand: ['*'] }] }] });
```

`'*'` reads the columns of the association's target. Without it, CAP returns only what is nested
inside, and the type says the same. An `expand` that is missing or empty doesn't compile and throws,
because CAP would leave the association out of the result.

Write `as const` when you keep the list in a variable. Otherwise the compiler forgets which
associations it names:

```ts
const withAuthor = [{ ref: ['author'], expand: ['*'] }] as const;
await books.get({ expand: withAuthor });
```

### Filters

A column takes a plain value, a list, or an object with one operator. Write a range with `between`:

```ts
await books.get({ where: { stock: { between: 1, and: 5 } } });
await books.get({ where: { stock: { '>=': 1 }, and: { stock: { '<=': 5 } } } }); // the same
```

TypedCQL throws on an object with several operators (`{ '>=': 1, '<=': 5 }`), without one (`{}`) or
with an operator whose value is `undefined`. CAP accepts them, but the condition can then be true for
every row.

A filter can also be built step by step:

```ts
const where: WhereClause<Book> = {};
if (authorId) where.author_ID = authorId;
await books.get({ where });
```

### OR and AND

`where` takes CAP's own `or` and `and` keys. They read as in CAP: the keys before `or` are ANDed,
and `and` puts its object in parentheses.

```ts
// author_ID = 1 OR author_ID = 3
await books.get({ where: { author_ID: 1, or: { author_ID: 3 } } });

// genre_ID = 2 AND (author_ID = 1 OR author_ID = 3)
await books.get({ where: { genre_ID: 2, and: { author_ID: 1, or: { author_ID: 3 } } } });
```

Every level needs a column of its own, before its `or` or `and`. CAP turns a bare `{ or: … }` into
invalid SQL, so the types reject it and TypedCQL throws. Reads ignore an `or` or `and` that is
`undefined`; writes throw on it.

### Anything else: `select`

`select` builds the query `get` would run and returns it without running it. It is CAP's own
`SELECT`, so `groupBy`, `having`, aggregates, `inline` and tagged templates work as in CAP, with
CAP's types.

```ts
const query = books.select({ where: { stock: { '>': 0 } } })
  .columns('author_ID', 'count(*) as books')
  .groupBy('author_ID');

const rows = await query; // runs where `books.get()` runs: on the service you passed in, or cds.db
```

## ✏️ Writing

```ts
await books.insert({ ID: 1, title: 'Dune' });
await books.insert([{ ID: 1, title: 'Dune' }, { ID: 2, title: 'Foundation' }]);
await books.insert({ ID: 3, title: 'Emma', chapters: [{ ID: 1, title: 'Volume I' }] }); // deep

await books.update({ ID: 1 }, { stock: { '-=': 1 } }); // also '+=', '*=', '/=', '%='
```

`update`, `upsert`, `delete` and `deleteByPK` return the number of affected rows, for example for
optimistic checks:

```ts
if ((await books.update({ ID: 1 }, { stock: 0 })) === 0) throw new Error('Book 1 is gone');
```

A database always reports this number. A service may not, and then the result is `undefined`:

| Through a service | `@sap/cds` 9 | `@sap/cds` 10 |
| --- | --- | --- |
| `update`, `upsert` | `undefined` | Affected rows |
| `delete`, `deleteByPK` | Affected rows | Affected rows |
| `delete` that matches no row | Rejects with 404 | `0` |
| `deleteByPK` that matches no row | Rejects with 404 | Rejects with 404 |

The result is also `undefined` if a handler of your own returns something else.

`insert` returns CAP's `InsertResult`: iterable over the inserted keys, with `affectedRows` and
`results`. A service on `@sap/cds` 9 returns the inserted data instead, and `insert` builds the same
result from it. `insert([])` returns an empty result without a database call; CAP's own empty insert
returns a result that is not iterable and reports one affected row.

> [!IMPORTANT]
> `update` and `delete` need a where object with at least one column. CAP runs `{}` on every row,
> so the types reject it and TypedCQL throws. To change every row on purpose, use CAP directly:
> `DELETE.from(Books)`. A key whose value is `undefined` (`{ ID: undefined }`) matches no row,
> as in CAP.

## 🧩 Helpers of your own

The package exports the types of its options and rows, so that you can write functions and base
classes around `TypedCQL`. Let the caller pass columns, filters and keys:

```ts
import { TypedCQL, type DotPath, type PK, type WhereClause } from '@cbs-consulting/typed-cql';

class Repository<T> extends TypedCQL<T> {
  find(where: WhereClause<T>) { return this.get({ where, limit: 100 }); }
  load(pk: PK<T>) { return this.getByPK(pk); }
  only<K extends DotPath<T>>(columns: readonly K[]) { return this.get({ columns }); }
}

const books = new Repository(Books);
await books.find({ stock: 0 }); // checked against Book
```

Inside such a generic class the compiler doesn't know the columns of `T` yet, so a literal like
`columns: ['ID']` doesn't compile there.

| Type | What it is |
| --- | --- |
| `WhereClause<T>`, `NonEmptyWhereClause<T>` | The where object of reads, and of `update` and `delete`. |
| `DotPath<T>`, `OrderBy<T>`, `PK<T>` | A column for `columns`, a sort term, a primary key. |
| `SelectOptions<T, K>`, `ForUpdateOptions` | The options of `get` except `expand`; `K` names the columns. |
| `ExpandStatement<T>`, `ExpandInput<T>` | One association to expand, and everything `expand` takes. |
| `InsertEntry<T>`, `UpdateData<T>`, `InsertResult<T>` | What the write methods take, and what `insert` returns. |
| `WithoutAssociations<T>`, `FlattenDotPaths<T, K>`, `Expanded<T, E>`, `Row<T, K, E>` | The row for no options, for `columns`, for `expand`, and for any of them. |

## 🤖 Skill for coding agents

typed-cql comes with an [agent skill](skills/typed-cql/SKILL.md). It tells Claude Code and other
coding agents how to set typed-cql up in a CAP project and how to use its API, and they load it
when they write CAP queries in TypeScript.

**Claude Code plugin.** Install it from the cbs marketplace once, and it updates by itself:

```text
/plugin marketplace add cbs-consulting/agentic-marketplace
/plugin install typed-cql@cbs-consulting
```

**From the npm package.** The package ships the skill in `skills/typed-cql`, so it matches the
version you installed. Copy it into your project's skills, and copy it again after an update:

```bash
mkdir -p .claude/skills && cp -r node_modules/@cbs-consulting/typed-cql/skills/typed-cql .claude/skills/
```

Other agents that read `SKILL.md` files use the same folder; copy it to where your agent looks for
skills.

## ❓ How it works and its limits

- **One class per entity.** `new TypedCQL(Books)` reads the entity name from the class
  (`bookshop.Books`) and the row type from its instances. Passing the wrong class for an explicit
  type argument (`new TypedCQL<Book>(Authors)`) is not always caught, because cds-typer's types are
  structural; let the type be inferred.
- **Types follow cds-typer's output.** cds-typer types an association as its target entity, so
  typed-cql treats every property as an association unless its type is a column type: strings,
  dates and enums, numbers, booleans, `Key<…>`, `Binary` (`Buffer`), `LargeBinary` (`Readable`),
  `Map`, and arrays from `many`. If cds-typer changes how it emits associations, the type tests in
  this repository fail first.
- **Some values differ from cds-typer's types.** `@sap/cds` 10 returns `Decimal` and `Int64` columns
  as strings by default, while cds-typer types them as `number`. Set
  `cds.features.ieee754compatible` to `false` to get numbers, or turn on cds-typer's option
  `IEEE754Compatible` to type `Decimal` as `number | string`.
- **Column paths are one association deep** (`'author.name'`, not `'author.country.name'`), to keep
  the compiler fast.
- **Values are not checked against column types.** `where: { stock: 'many' }` compiles; CAP and the
  database decide.
- **Type definitions** come from `@cap-js/cds-types`, which TypeScript CAP projects already have.
  It is an optional peer dependency: plain JavaScript projects don't need it.
- **Only what CAP doesn't type yet.** cds-types already checks `INSERT` entries and `UPDATE` data
  and types plain reads, so TypedCQL reuses those types. It adds checked where keys, `orderBy`,
  narrowed projections and expands, and numeric results for writes. The type tests pin what
  cds-types leaves out, so a gap that closes in a new version shows up as a failing test.

## 🤝 Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security problems go through the
[Security Policy](SECURITY.md), not public issues.

## 📄 License

[Apache License 2.0](LICENSE), © 2026 cbs Corporate Business Solutions Unternehmensberatung GmbH.
