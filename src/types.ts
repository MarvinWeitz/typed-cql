import type { ql } from '@sap/cds';

/**
 * A CAP primary key value. Matches the `PK` type used internally by `@sap/cds`.
 * Scalar for single-key entities; object for composite keys, e.g. `{ ID: 1, locale: 'en' }`.
 */
export type PK = number | string | object;

/** The property names of `T`, which is what CAP accepts as keys in a where object. */
type Columns<T> = Extract<keyof T, string>;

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
  [K in Columns<T>]: { [P in K]: unknown } & { [P in Exclude<Columns<T>, K>]?: unknown };
}[Columns<T>] & {
  and?: NonEmptyWhereClause<T>;
  or?: NonEmptyWhereClause<T>;
};

/** An empty where object, which matches every row. */
type NoFilter<T> = { [K in Columns<T> | 'and' | 'or']?: never };

/**
 * A CAP where object for reads: a {@link NonEmptyWhereClause}, or `{}` for every row.
 * `update` and `delete` take a {@link NonEmptyWhereClause} instead.
 */
export type WhereClause<T> = NonEmptyWhereClause<T> | NoFilter<T>;

/**
 * Value types cds-typer emits for columns, as opposed to associations: strings (also dates and
 * enums), numbers, booleans, `Binary` (`Buffer`), `LargeBinary` (a `Readable` stream) and arrays
 * of these (`many String`). cds-typer types associations as the target entity itself, so anything
 * else is treated as an association.
 */
type ScalarValueType =
  | string
  | number
  | boolean
  | Uint8Array
  | { pipe(...args: never[]): unknown; read(...args: never[]): unknown }
  | ReadonlyArray<string | number | boolean | null | undefined>;

// ---------------------------------------------------------------------------
// Dot-path column projection types
// ---------------------------------------------------------------------------

/**
 * The non-nullable target type of a property, unwrapping arrays to their item.
 * Used when traversing association paths.
 */
type AssocTarget<T> = NonNullable<T> extends Array<infer Item> ? NonNullable<Item> : NonNullable<T>;

/**
 * All valid dot-path strings through `T`.
 * - Scalar properties (including cds-typer branded keys like `Key<number>`)
 *   resolve as plain keys: `'ID'`, `'title'`
 * - Association properties recurse one level: `'author.name'`, `'author.ID'`
 *
 * The scalar check uses {@link ScalarValueType} (not a plain primitive check)
 * so that branded types like `Key<number> = number & {…}` are correctly treated
 * as scalars rather than objects.
 *
 * Depth is intentionally limited to two levels (one association hop) to keep
 * TypeScript instantiation cost bounded.
 */
export type DotPath<T> = {
  [K in Extract<keyof T, string>]:
    NonNullable<T[K]> extends ScalarValueType
      ? K
      : `${K}.${Extract<keyof AssocTarget<T[K]>, string>}`;
}[Extract<keyof T, string>];

/**
 * Resolve a single dot-path string to its leaf value type in `T`.
 * `'author.name'` → the type of `Author['name']`
 * `'ID'` → the type of `T['ID']`
 */
export type ResolveDotPath<T, P extends string> =
  P extends `${infer Head}.${infer Tail}`
    ? Head extends keyof T
      ? Tail extends keyof AssocTarget<T[Head]>
        ? AssocTarget<T[Head]>[Tail]
        : never
      : never
    : P extends keyof T
      ? T[P]
      : never;

/**
 * Maps a union of dot-path strings to a flattened object type, joining
 * path segments with `_` to match CAP's runtime output.
 *
 * `'ID' | 'author.name'` → `{ ID: number | undefined; author_name: string | null | undefined }`
 */
export type FlattenDotPaths<T, Paths extends string> = {
  [P in Paths as P extends `${string}.${string}` ? Join<P, '_'> : P]: ResolveDotPath<T, P>;
};

/** Replace the first `.` in a dot-path string with a custom separator. */
type Join<S extends string, Sep extends string> =
  S extends `${infer A}.${infer B}` ? `${A}${Sep}${B}` : S;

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
 * Options accepted by {@link TypedCQL.get} and {@link TypedCQL.getOne}.
 *
 * The second parameter `K` pins which columns are requested (plain keys or
 * dot-paths like `'author.name'`) so the return type can be narrowed.
 * Omit it (or omit `columns`) to get back the full entity type.
 *
 * All fields are optional — omitting `where` returns every row. The options leave out what
 * changes the shape of a row (`groupBy`, `having`, `inline`); build those on
 * {@link TypedCQL.select} instead.
 */
export type SelectOptions<T, K extends DotPath<T> = DotPath<T>> = {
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
   * Narrows the return type to {@link FlattenDotPaths}.
   */
  columns?: K[];
  /**
   * Full-text search term(s). Each string is matched against all searchable string columns
   * by the CAP runtime; multiple terms are combined with OR.
   * Combined with `where` via AND.
   */
  search?: string | string[];
  /**
   * Column(s) to sort by: a column or dot-path, optionally followed by `' asc'` or `' desc'`.
   * @example ['author.name', 'title desc']
   */
  orderBy?: OrderBy<T> | OrderBy<T>[];
  /** Maximum number of rows to return. */
  limit?: number;
  /** Number of rows to skip before returning results. Requires `limit`; `get` throws without it. */
  skip?: number;
};

/**
 * The value CAP resolves an `INSERT` to at runtime. It is iterable over the
 * inserted rows' keys and carries the affected-row count plus the raw results.
 *
 * `@cap-js/cds-types` does not currently export a type for CAP's `InsertResult`,
 * so this mirrors its observed runtime shape. It is a hand-maintained facade: if
 * CAP changes that shape, this type will not automatically reflect it.
 */
export interface InsertResult<T> extends Iterable<Partial<T>> {
  readonly affectedRows: number;
  readonly results: Partial<T>[];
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
// Expand / association navigation types
// ---------------------------------------------------------------------------


type Prettify<T> = { [K in keyof T]: T[K] } & {};

type EmptyObject = Record<never, never>;

type ArrayItem<T> = T extends (infer Item)[] ? Item : never;

type UnionToIntersection<T> = (T extends unknown ? (arg: T) => void : never) extends (arg: infer I) => void ? I : never;

/** Strip all associations/navigations, keeping only scalar properties. */
export type WithoutAssociations<T> = {
  [K in keyof T as NonNullable<T[K]> extends ScalarValueType ? K : never]: T[K];
};

/** Keep only associations/navigations, dropping scalar properties. */
export type OnlyAssociations<T> = {
  [K in keyof T as NonNullable<T[K]> extends ScalarValueType ? never : K]: T[K];
};

type AssociationKey<T> = Extract<keyof OnlyAssociations<T>, string>;
type AssociationTarget<T> = NonNullable<T> extends Array<infer Item> ? NonNullable<Item> : NonNullable<T>;
type MergeExpandConfigs<T> = [T] extends [never] ? EmptyObject : Prettify<UnionToIntersection<T>>;

/**
 * Configuration for picking associations and their nested fields.
 * - `true` — include the association with only its scalar properties
 * - `PickConfig<AssocTarget>` — recurse into nested associations
 */
export type PickConfig<T> = {
  [K in keyof OnlyAssociations<T>]?:
    | true
    | (NonNullable<T[K]> extends infer U
        ? U extends Array<infer Item>
          ? PickConfig<Item>
          : PickConfig<U>
        : never);
};

/**
 * A single CAP expand statement targeting one association.
 * @example { ref: ['author'], expand: ['*'] }
 * @example { ref: ['author'], expand: [{ ref: ['name'] }] }
 */
export type ExpandStatement = {
  ref: [string];
  expand?: ExpandSelection;
};

/** Nested CAP expand selections. `'*'` keeps all scalar properties on the expanded entity. */
export type ExpandSelection = Array<'*' | ExpandStatement>;

/** Top-level CAP expand input — a single statement or an array of statements. */
export type ExpandInput = ExpandStatement | Array<ExpandStatement>;

/** Make all properties mutable (removes `readonly`). Needed to satisfy `const` inference. */
export type MutableDeep<T> = T extends object ? { -readonly [K in keyof T]: MutableDeep<T[K]> } : T;

// ---- Internal validation helpers -------------------------------------------

type ValidateExpandItem<T, Item> = Item extends '*'
  ? '*'
  : Item extends ExpandStatement
    ? ValidateExpandStatement<T, Item>
    : never;

type ValidateExpandSelection<T, Selection> = Selection extends Array<unknown>
  ? { [Index in keyof Selection]: ValidateExpandItem<T, Selection[Index]> }
  : never;

/** Validates a single expand statement against the entity's association keys. */
export type ValidateExpandStatement<T, Statement extends ExpandStatement> = Statement extends {
  ref: [infer Key extends AssociationKey<T>];
  expand?: infer Selection;
}
  ? { ref: [Key]; expand?: ValidateExpandSelection<AssociationTarget<T[Key]>, Selection> }
  : never;

type ValidateExpandInputArray<T, Input> = Input extends Array<unknown>
  ? { [Index in keyof Input]: Input[Index] extends ExpandStatement ? ValidateExpandStatement<T, Input[Index]> : never }
  : never;

/**
 * Validates a top-level expand input against the associations of entity `T`.
 * Produces a compile error if an unknown association key is referenced.
 */
export type ValidateExpandInput<T, Input extends ExpandInput> = Input extends ExpandStatement
  ? ValidateExpandStatement<T, Input>
  : ValidateExpandInputArray<T, Input>;

// ---- PickConfig derivation from ExpandInput --------------------------------

type ExpandSelectionToPickConfig<T, Selection> =
  MergeExpandConfigs<ExpandStatementToPickConfig<T, Extract<ArrayItem<Selection>, ExpandStatement>>> extends infer Config
    ? [keyof Config] extends [never]
      ? true
      : Config
    : true;

type ExpandInputArrayToPickConfig<T, Input> =
  MergeExpandConfigs<ExpandStatementToPickConfig<T, Extract<ArrayItem<Input>, ExpandStatement>>> extends infer Config
    ? Config extends PickConfig<T>
      ? Config
      : EmptyObject
    : EmptyObject;

/** Converts a single expand statement into the equivalent {@link PickConfig}. */
export type ExpandStatementToPickConfig<T, Statement extends ExpandStatement> = Statement extends {
  ref: [infer Key extends AssociationKey<T>];
  expand?: infer Selection;
}
  ? { [K in Key]: ExpandSelectionToPickConfig<AssociationTarget<T[K]>, Selection> } extends infer Config
    ? Config extends PickConfig<T>
      ? Config
      : EmptyObject
    : EmptyObject
  : EmptyObject;

/** Converts a top-level {@link ExpandInput} into a {@link PickConfig}. */
export type ExpandInputToPickConfig<T, Input extends ExpandInput> = Input extends ExpandStatement
  ? ExpandStatementToPickConfig<T, Input>
  : ExpandInputArrayToPickConfig<T, Input>;

/**
 * Picks the requested associations from entity `T`, keeping all scalar
 * properties intact. Supports arbitrary nesting via recursive `Config`.
 *
 * @example
 * type BookWithAuthor = PickAssociations<Book, { author: true }>
 * // → { ID, title, stock, … } & { author: { ID, name, … } }
 *
 * type BookWithAuthorName = PickAssociations<Book, { author: { name: true } }>
 * // → { ID, title, … } & { author: { name: string } }
 */
export type PickAssociations<T, Config extends PickConfig<T>> = Prettify<
  WithoutAssociations<T> & {
    [K in keyof Config]: K extends keyof T
      ? T[K] extends infer U
        ? U extends null
          ? null
          : U extends Array<infer Item>
            ? Config[K] extends PickConfig<Item>
              ? Array<PickAssociations<Item, Config[K]>>
              : Array<WithoutAssociations<Item>>
            : Config[K] extends PickConfig<NonNullable<U>>
              ? PickAssociations<NonNullable<U>, Config[K]> | Extract<U, null>
              : WithoutAssociations<NonNullable<U>> | Extract<U, null>
        : never
      : never;
  }
>;
