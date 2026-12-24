import type { ql } from '@sap/cds';

/**
 * Value types cds-typer emits for scalar columns: strings (also dates and enums), numbers, booleans,
 * `Binary` (`Buffer`), `LargeBinary` (a `Readable` stream) and arrays of these (`many String`).
 */
type ScalarValueType =
  | string
  | number
  | boolean
  | Uint8Array
  | { pipe(...args: never[]): unknown; read(...args: never[]): unknown }
  | ReadonlyArray<string | number | boolean | null | undefined>;

/**
 * `true` for the type of a column, `false` for the type of an association. cds-typer types an
 * association as its target entity, so this looks for what only one of the two has: a `Map` column
 * has an index signature, and the class of a to-many association has `$count`, which the plain array
 * of a `many { … }` column lacks.
 */
type IsColumn<V> =
  V extends ScalarValueType ? true
  : string extends keyof V ? true
  : V extends readonly unknown[] ? ('$count' extends keyof V ? false : true)
  : false;

/** The row of an entity without its associations: what CAP reads when nothing is expanded. */
export type WithoutAssociations<T> = {
  [K in keyof T as IsColumn<NonNullable<T[K]>> extends true ? K : never]: T[K];
};

/** The column names of `T`, which is what CAP accepts as keys in a where object. */
type Column<T> = keyof WithoutAssociations<T> & string;

/** The names of the associations of `T`, to-one and to-many. */
type AssociationName<T> = Exclude<keyof T & string, Column<T>>;

/** The names of the to-one associations of `T`. */
type ToOneName<T> = {
  [K in AssociationName<T>]: NonNullable<T[K]> extends readonly unknown[] ? never : K;
}[AssociationName<T>];

/** The target entity of an association type. */
type AssociationTarget<V> = NonNullable<V> extends ReadonlyArray<infer Item> ? NonNullable<Item> : NonNullable<V>;

// ---------------------------------------------------------------------------
// Primary keys
// ---------------------------------------------------------------------------

/** A value of one key column. As in where objects, it is not checked against the column's type. */
type KeyValue = string | number | boolean | Uint8Array;

/** The symbols that key values have anyway. cds-typer marks a key with one more: `Key<T>`. */
type PlainSymbol = Extract<keyof string | keyof number | keyof boolean | keyof Uint8Array, symbol>;

type IsKey<V> = V extends KeyValue ? ([Exclude<Extract<keyof V, symbol>, PlainSymbol>] extends [never] ? false : true) : false;

/** The key columns of `T`. `IsActiveEntity`, the second key of a draft-enabled entity, is optional. */
type KeyName<T> = Exclude<{
  [K in Column<T>]-?: true extends IsKey<NonNullable<T[K]>> ? K : never;
}[Column<T>], 'IsActiveEntity'>;

type IsUnion<U, Each = U> = [U] extends [never] ? false : Each extends unknown ? ([U] extends [Each] ? false : true) : never;

/**
 * The primary key of `T`: an object with every key column, such as `{ book_ID: 1, locale: 'en' }`,
 * or just the value if the entity has one key column.
 */
export type PK<T> =
  | (IsUnion<KeyName<T>> extends true ? never : KeyValue)
  | ([KeyName<T>] extends [never]
    ? { [K in Column<T>]?: KeyValue }
    : { [K in KeyName<T>]: KeyValue } & ('IsActiveEntity' extends keyof T ? { IsActiveEntity?: boolean } : unknown));

// ---------------------------------------------------------------------------
// Where objects
// ---------------------------------------------------------------------------

/**
 * A CAP where object with at least one column, for example `{ stock: 0 }` or
 * `{ status: 'open', or: { status: 'pending' } }`.
 *
 * Keys are columns of the entity; values go to CAP as they are (`=`, `in` lists, `null`,
 * `{ '>': 3 }`). `or` and `and` work as in CAP: `{ a, b, or: { c } }` is `(a AND b) OR c`, and
 * `{ a, and: { b, or: { c } } }` is `a AND (b OR c)`. Each level needs a column of its own,
 * because CAP turns a bare `{ or: … }` into invalid SQL.
 */
export type NonEmptyWhereClause<T> = {
  [K in Column<T>]: { [P in K]: unknown } & { [P in Exclude<Column<T>, K>]?: unknown };
}[Column<T>] & {
  and?: NonEmptyWhereClause<T>;
  or?: NonEmptyWhereClause<T>;
};

/**
 * Columns that may all be missing, so that a filter can be built step by step. The lookup doesn't
 * change the type; it lets a class with a generic `T extends { ID?: number }` write `{ ID }`.
 */
type OptionalColumns<T> = { [P in Column<T>]: { [K in Column<T>]?: unknown } }[Column<T>] & { and?: never; or?: never };

/**
 * A CAP where object for reads. Unlike a {@link NonEmptyWhereClause} it may be empty, which matches
 * every row. `update` and `delete` take a {@link NonEmptyWhereClause} instead.
 */
export type WhereClause<T> = NonEmptyWhereClause<T> | OptionalColumns<T>;

// ---------------------------------------------------------------------------
// Column projections
// ---------------------------------------------------------------------------

/**
 * A column of `T`, or a column of a to-one association: `'title'`, `'author.name'`.
 *
 * To-many associations are left out, because a path into one repeats the row for every target row.
 * The depth is one association, to keep the compiler fast.
 */
export type DotPath<T> =
  | Column<T>
  | { [K in ToOneName<T>]: `${K}.${Column<AssociationTarget<T[K]>>}` }[ToOneName<T>];

/**
 * The value type of a {@link DotPath}. A path through an association that can be empty is `null`
 * for rows without a target.
 */
export type ResolveDotPath<T, P extends string> =
  P extends keyof T
    ? T[P]
    : P extends `${infer Head}.${infer Tail}`
      ? Head extends keyof T
        ? Tail extends keyof AssociationTarget<T[Head]>
          ? AssociationTarget<T[Head]>[Tail] | Extract<T[Head], null>
          : never
        : never
      : never;

/**
 * The row a projection returns. CAP joins the parts of a path with `_`:
 * `'ID' | 'author.name'` → `{ ID: …; author_name: string | null | undefined }`
 */
export type FlattenDotPaths<T, Paths extends string> = {
  [P in Paths as P extends `${infer Head}.${infer Tail}` ? `${Head}_${Tail}` : P]: ResolveDotPath<T, P>;
};

// ---------------------------------------------------------------------------
// SelectOptions
// ---------------------------------------------------------------------------

/** A sort term: a column or dot-path, optionally with a direction, e.g. `'title desc'`. */
export type OrderBy<T> = DotPath<T> | `${DotPath<T>} ${'asc' | 'desc'}`;

/**
 * Options for pessimistic locking via `SELECT … FOR UPDATE`.
 * - `wait` — seconds to wait for the lock; omit to use the CAP default (`cds.env.sql.lock_acquire_timeout`).
 * - `of` — dot-separated column paths to lock specific columns (e.g. `['stock']`).
 * - `ignoreLocked` — skip already-locked rows instead of waiting.
 *
 * Note: SQLite silently ignores locking clauses. Locking is only enforced on HANA and PostgreSQL.
 */
export type ForUpdateOptions = {
  wait?: number;
  of?: string[];
  ignoreLocked?: boolean;
};

/**
 * Options of {@link TypedCQL.get}, {@link TypedCQL.getOne} and {@link TypedCQL.select}, which also
 * take `expand`.
 *
 * `K` names the columns requested in `columns`, so that the return type can be narrowed to them.
 * `SelectOptions<Book>` has no `columns`; use `SelectOptions<Book, 'ID' | 'title'>` for that.
 *
 * All fields are optional; omitting `where` returns every row. The options leave out what
 * changes the shape of a row (`groupBy`, `having`, `inline`); build those on
 * {@link TypedCQL.select} instead.
 */
export type SelectOptions<T, K extends DotPath<T> = never> = {
  /** Remove duplicate rows from the result set. */
  distinct?: boolean;
  /**
   * Read localized texts for the current user's locale (falls back to the default locale).
   * Requires the entity to have `localized` fields in the CDS schema.
   */
  localized?: boolean;
  /**
   * Acquire a pessimistic exclusive lock (`SELECT … FOR UPDATE`).
   * Pass `true` for defaults, or an options object to control `wait`, `of`, and `ignoreLocked`.
   *
   * @see {@link ForUpdateOptions}
   */
  forUpdate?: boolean | ForUpdateOptions;
  /** Filter, as a CAP where object. Keys are columns of the entity; `or` and `and` nest. */
  where?: WhereClause<T>;
  /**
   * Columns to include. Accepts plain keys (`'ID'`) or dot-paths (`'author.name'`).
   * Dot-paths are flattened in the result: `'author.name'` → `{ author_name: … }`.
   * Narrows the return type to {@link FlattenDotPaths}. An empty list reads every column.
   */
  columns?: readonly K[];
  /**
   * CAP's full-text search for one term over the searchable columns. Combined with `where` via AND.
   * It takes no list, because CAP can't search for several terms on SQLite.
   */
  search?: string;
  /**
   * Column(s) to sort by: a column or dot-path, optionally followed by `' asc'` or `' desc'`.
   * @example ['author.name', 'title desc']
   */
  orderBy?: OrderBy<T> | readonly OrderBy<T>[];
  /** Maximum number of rows to return. */
  limit?: number;
  /** Number of rows to skip before returning results. Requires `limit`; `get` throws without it. */
  skip?: number;
};

/**
 * What `insert` returns: iterable over the keys of the inserted rows, with the number of rows.
 * `results` holds what the database driver reported, which differs between databases.
 *
 * `@cap-js/cds-types` has no type for CAP's `InsertResult`, so this describes it by hand.
 */
export interface InsertResult<T> extends Iterable<Partial<WithoutAssociations<T>>> {
  readonly affectedRows: number;
  readonly results: readonly unknown[];
}

/**
 * One row for {@link TypedCQL.insert} and {@link TypedCQL.upsert}: CAP's own entry type, so
 * compositions can be written deeply, as in `INSERT.entries`.
 */
export type InsertEntry<T> = Parameters<ql.INSERT<T>['entries']>[0][number];

/**
 * Data for {@link TypedCQL.update}: CAP's own type for `UPDATE.set`, so a value can be a plain
 * value or an operator such as `{ '-=': 1 }`.
 */
export type UpdateData<T> = Parameters<ql.UPDATE<T>['set']>[0];

// ---------------------------------------------------------------------------
// Expands
// ---------------------------------------------------------------------------

/**
 * A CAP expand of one association of `T`. `expand` lists what to read from the target: `'*'` for
 * its columns, further statements for its associations, or both.
 * @example { ref: ['author'], expand: ['*'] }
 * @example { ref: ['author'], expand: ['*', { ref: ['books'], expand: ['*'] }] }
 */
export type ExpandStatement<T> = {
  [K in AssociationName<T>]: {
    readonly ref: readonly [K];
    readonly expand: readonly [ExpandItem<AssociationTarget<T[K]>>, ...ExpandItem<AssociationTarget<T[K]>>[]];
  };
}[AssociationName<T>];

type ExpandItem<T> = '*' | ExpandStatement<T>;

/** What `expand` takes: one {@link ExpandStatement} or a list of them. */
export type ExpandInput<T> = ExpandStatement<T> | readonly ExpandStatement<T>[];

type Prettify<T> = { [K in keyof T]: T[K] } & {};

/** Any {@link ExpandStatement}, for reading what a statement selects. */
type AnyStatement = { readonly ref: readonly [string]; readonly expand: readonly unknown[] };

/** The statements in an {@link ExpandInput}, as a union. */
type StatementOf<Input> = Extract<Input extends readonly unknown[] ? Input[number] : Input, AnyStatement>;

/** The associations that the union `Statement` expands, each with what was read from its target. */
type ExpandedAssociations<T, Statement extends AnyStatement> = {
  [S in Statement as S['ref'][0]]: S['ref'][0] extends keyof T ? ExpandedValue<T[S['ref'][0]], S['expand'][number]> : never;
};

/** Reads `Selected` from the target of an association: a list, or a row that is `null` if the association can be empty. */
type ExpandedValue<V, Selected> =
  NonNullable<V> extends readonly unknown[]
    ? ExpandedTarget<AssociationTarget<V>, Selected>[]
    : ExpandedTarget<AssociationTarget<V>, Selected> | Extract<V, null>;

type ExpandedTarget<T, Selected> = Prettify<
  ('*' extends Selected ? WithoutAssociations<T> : unknown) & ExpandedAssociations<T, Extract<Selected, AnyStatement>>
>;

/**
 * The row an expand returns: the columns of `T` plus the expanded associations. A nested level has
 * the target's columns only if its `expand` contains `'*'`, as in CAP.
 *
 * If the compiler doesn't know which associations `Input` names, it is `T`, where each may be missing.
 * An `Input` of `undefined` is the plain row.
 *
 * @example
 * type BookWithAuthor = Expanded<Book, { ref: ['author']; expand: ['*'] }>;
 * // { ID, title, stock, …, author: { ID, name, … } | null }
 */
export type Expanded<T, Input extends ExpandInput<T> | undefined, Plain = WithoutAssociations<T>> =
  [Input] extends [undefined] ? Plain
  : [ExpandStatement<T>] extends [StatementOf<Input>] ? T
  : Input extends undefined ? Plain
  : ExpandedTarget<T, '*' | StatementOf<Input>>;

/**
 * The row {@link TypedCQL.get} returns for the columns `K` or the expand `E`, or `Plain` if both
 * are left out.
 */
export type Row<T, K extends string, E extends ExpandInput<T> | undefined = undefined, Plain = WithoutAssociations<T>> =
  [NoInference<K>] extends [never] ? Expanded<T, E, Plain> : FlattenDotPaths<T, NoInference<K>>;

/** Keeps the compiler from inferring `K` from the type that the caller expects of the result. */
type NoInference<K> = [K][K extends unknown ? 0 : never];
