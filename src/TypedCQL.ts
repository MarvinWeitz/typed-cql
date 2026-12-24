/**
 * TypedCQL: a typed wrapper around CAP's CQL statements for one entity.
 *
 * ```ts
 * // Runs on the database, `cds.db`:
 * const books = new TypedCQL(Books); // TypedCQL<Book>, inferred from the cds-typer class
 *
 * // Runs on a service, so that its handlers and authorization apply:
 * const srv = await cds.connect.to('BookshopService');
 * const serviceBooks = new TypedCQL(ServiceBooks, srv);
 *
 * await books.get();
 * await books.getOne({ where: { title: 'Dune' } });
 * await books.getByPK(42);
 * await books.count({ stock: 0 });
 * await books.insert({ title: 'Moby Dick', stock: 10 });
 * await books.update({ ID: 42 }, { stock: 5 });
 * await books.delete({ stock: 0 });
 * await books.deleteByPK(42);
 * ```
 *
 * Queries are built with CAP's own builders from `cds.ql`, so no CAP globals are needed.
 *
 * @template TSingular - The singular entity type (e.g. `Book`), as emitted by cds-typer.
 *   TypeScript infers this from the plural class passed to the constructor.
 */

import cds, { type column_expr, type ql, type Query, type QueryAPI, type Service } from '@sap/cds';
import type {
  DotPath,
  Expanded,
  ExpandInput,
  FlattenDotPaths,
  InsertEntry,
  InsertResult,
  NonEmptyWhereClause,
  PK,
  Row,
  SelectOptions,
  UpdateData,
  WhereClause,
  WithoutAssociations,
} from './types';

/**
 * Minimal shape required for the plural entity class argument. The constructor takes
 * `never[]` so that cds-typer's classes (`class Books extends Array<Book>`) match without a cast.
 */
type ArrayConstructable<T> = { new (...args: never[]): T[]; readonly name: string };

/**
 * The options of `get`. `expand` can't be combined with `columns`. It is listed twice, because the
 * compiler drops `undefined` when it infers `E` from an optional property, and a value that may be
 * `undefined` returns either row.
 */
type GetOptions<T, K extends DotPath<T>, E> = SelectOptions<T, K>
  & { expand?: E }
  & ([E] extends [undefined] ? unknown : { expand: E })
  & ([K] extends [never] ? unknown : { expand?: never });

export class TypedCQL<TSingular> {

  /** The plural class that cds-typer generated. */
  protected readonly entityClass: ArrayConstructable<TSingular>;

  /** The CAP entity name derived from the plural class, e.g. `bookshop.Books`. */
  protected readonly entityName: string;

  /**
   * The {@link QueryAPI} queries are dispatched to (its `.run()` method).
   * When omitted, queries run against `cds.db` (direct DB access).
   */
  protected readonly queryApi?: QueryAPI;

  /**
   * @param entityClass - The cds-typer-generated plural class (e.g. `Books`).
   *   Its `.name` is used as the CAP entity identifier for all queries.
   * @param queryApi - Optional {@link QueryAPI} to dispatch queries through —
   *   a `Service`, `Transaction`, or `cds.db` (all extend `QueryAPI`). Pass a
   *   connected service (e.g. `await cds.connect.to('BookshopService')`) to route
   *   queries through its handlers (before/on/after) and auth. When omitted,
   *   queries run against `cds.db`, hitting the database directly and bypassing
   *   service handlers.
   */
  constructor(entityClass: ArrayConstructable<TSingular>, queryApi?: QueryAPI) {
    this.entityClass = entityClass;
    this.entityName = entityClass.name;
    this.queryApi = queryApi;
  }

  // ---------------------------------------------------------------------------
  // MARK: READ
  // ---------------------------------------------------------------------------

  /**
   * Returns all rows matching the given options.
   *
   * - Omit `columns` and `expand` to get the entity's columns, without its associations.
   * - Pass `columns` to get only these: {@link FlattenDotPaths}.
   * - Pass `expand` to add associations: {@link Expanded}.
   *
   * No default limit is applied — the query defers to CAP. Pass `limit` to cap
   * the number of rows returned.
   *
   * @example
   * await repo.get()
   * await repo.get({ columns: ['ID', 'title'] })
   * await repo.get({ expand: [{ ref: ['author'], expand: ['*'] }] })
   */
  async get<K extends DotPath<TSingular> = never, const E extends ExpandInput<TSingular> | undefined = undefined>(
    options?: GetOptions<TSingular, K, E>,
  ): Promise<Row<TSingular, K, E>[]> {
    return toRows(await this._run(this._buildSelectQuery('get', options)));
  }

  /**
   * Returns the first row matching the given options, or `undefined` if none found.
   * It takes the options of {@link get}, and they narrow the row in the same way.
   *
   * @example
   * await repo.getOne({ where: { ID: 42 } })
   * await repo.getOne({ columns: ['ID', 'title'] })
   * await repo.getOne({ expand: [{ ref: ['author'], expand: ['*'] }] })
   */
  async getOne<K extends DotPath<TSingular> = never, const E extends ExpandInput<TSingular> | undefined = undefined>(
    options?: GetOptions<TSingular, K, E>,
  ): Promise<Row<TSingular, K, E> | undefined> {
    return toRows<Row<TSingular, K, E>>(await this._run(this._buildSelectQuery('getOne', { ...options, limit: 1 })))[0];
  }

  /**
   * Returns the row with the given primary key, or `undefined` if not found.
   *
   * Pass every key column of the entity, or just the value if there is only one. Anything else
   * throws, because CAP would return some other row.
   *
   * Pass `expand` to inline associations on the returned row.
   *
   * @example
   * await repo.getByPK(42)
   * await repo.getByPK({ book_ID: 1, locale: 'en' })
   * await repo.getByPK(42, [{ ref: ['author'], expand: ['*'] }])
   */
  async getByPK(pk: PK<TSingular>): Promise<WithoutAssociations<TSingular> | undefined>;
  async getByPK<const E extends ExpandInput<TSingular> | undefined>(pk: PK<TSingular>, expand: E): Promise<Expanded<TSingular, E> | undefined>;
  async getByPK(pk: PK<TSingular>, expand?: ExpandInput<TSingular>): Promise<unknown> {
    const query = cds.ql.SELECT.from(this.entityName, this._toKey('getByPK', pk));
    if (expand) query.columns('*', ...toExpandColumns('getByPK', expand));
    return toRows(await this._run(query))[0];
  }

  /**
   * Returns the total number of rows matching the optional where clause.
   *
   * @example
   * const openCount = await repo.count({ status: 'open' });
   */
  async count(where: WhereClause<TSingular> = {}): Promise<number> {
    const query = cds.ql.SELECT.from(this.entityName).columns('count(*) as count');
    const [row] = toRows<{ count?: unknown }>(await this._run(withWhere(query, toWhere('count', where, true))));
    if (row === undefined) return 0;
    const count = Number(row.count ?? NaN); // a string if CAP returns the integer types as strings
    if (Number.isNaN(count)) {
      throw new Error(`TypedCQL: the service's READ handler returned rows of ${this.entityName} instead of their count.`);
    }
    return count;
  }

  /**
   * Builds the `SELECT` that {@link get} runs, without running it, for what the options don't
   * cover (`groupBy`, `having`, aggregates, tagged templates).
   *
   * The result is CAP's own query with CAP's own types. `await query` runs it where {@link get}
   * would: on the service or transaction passed to the constructor, or on `cds.db`.
   *
   * @example
   * const rows = await repo.select({ where: { stock: { '>': 0 } } })
   *   .columns('author_ID', 'count(*) as books').groupBy('author_ID');
   */
  select<K extends DotPath<TSingular> = never, const E extends ExpandInput<TSingular> | undefined = undefined>(
    options?: GetOptions<TSingular, K, E>,
  ): ql.SELECT<Row<TSingular, K, E, TSingular>[]> {
    const query = this._buildSelectQuery('select', options);
    return this.queryApi ? query.bind(this.queryApi as Service) : query;
  }

  // ---------------------------------------------------------------------------
  // MARK: WRITE
  // ---------------------------------------------------------------------------

  /**
   * Inserts one or more rows; compositions can be nested, as in CAP's `INSERT.entries`.
   *
   * Returns CAP's `InsertResult`: iterable over the keys of the inserted rows, with
   * `.affectedRows` and `.results`. A service on `@sap/cds` 9 returns the inserted data instead,
   * so `insert` builds the same result from it.
   *
   * An empty array returns an empty result without a database call, because CAP's own result for it
   * is not iterable and reports one affected row.
   *
   * @example
   * const res = await repo.insert({ title: 'Moby Dick' });
   * res.affectedRows; // 1
   * [...res];         // [{ ID: … }]
   * await repo.insert([{ title: 'Dune' }, { title: 'Foundation' }]);
   */
  async insert(data: InsertEntry<TSingular> | InsertEntry<TSingular>[]): Promise<InsertResult<TSingular>> {
    const entries = Array.isArray(data) ? data : [data];
    if (!entries.length) return Object.assign([], { affectedRows: 0, results: [] });

    const result = await this._run(cds.ql.INSERT.into(this.entityName).entries(entries));
    if (typeof (result as InsertResult<TSingular> | undefined)?.affectedRows === 'number') {
      return result as InsertResult<TSingular>;
    }
    const results = toRows<Record<string, unknown>>(result);
    const keys = this._keyNames();
    const rows = results.map(row => Object.fromEntries(keys.filter(key => key in row).map(key => [key, row[key]])));
    return Object.assign(rows as Partial<WithoutAssociations<TSingular>>[], { affectedRows: entries.length, results });
  }

  /**
   * Upserts one or more rows (insert, or update by primary key).
   *
   * Returns the number of affected rows, or `undefined` if a service doesn't report it; see
   * {@link update}.
   *
   * @example
   * await repo.upsert([{ ID: 1, title: 'Updated' }]);
   */
  async upsert(data: InsertEntry<TSingular> | InsertEntry<TSingular>[]): Promise<number | undefined> {
    const entries = Array.isArray(data) ? data : [data];
    return toAffectedRows(await this._run(cds.ql.UPSERT.into(this.entityName).entries(entries)));
  }

  /**
   * Updates rows matching `where` with the given `data`.
   * Values may be plain assignments or QBE operator expressions like `{ '-=': 1 }`.
   *
   * Returns the number of updated rows. A database always reports it. A service may not, and then
   * the result is `undefined`: on `@sap/cds` 9 it returns the data of an `update` or `upsert`
   * instead.
   *
   * `where` needs at least one column, and `update` throws on `{}`, because CAP would update
   * every row. To do that on purpose, run CAP's `UPDATE.entity(entity).set(data)` yourself.
   *
   * @example
   * await repo.update({ ID: 42 }, { stock: 0 });
   * await repo.update({ ID: 42 }, { stock: { '-=': 1 } });
   */
  async update(where: NonEmptyWhereClause<TSingular>, data: UpdateData<TSingular>): Promise<number | undefined> {
    const query = cds.ql.UPDATE.entity(this.entityName).set(data);
    return toAffectedRows(await this._run(withWhere(query, toWhere('update', where, false))));
  }

  /**
   * Deletes rows matching a where clause. Returns the number of deleted rows, or `undefined` if a
   * service doesn't report it; see {@link update}. A service on `@sap/cds` 9 rejects with 404 when
   * no row matches.
   *
   * To delete by primary key (CAP's keyed `DELETE`), use {@link deleteByPK}.
   *
   * `where` needs at least one column, and `delete` throws on `{}`, because CAP would delete
   * every row. To do that on purpose, run CAP's `DELETE.from(entity)` yourself.
   *
   * @example
   * await repo.delete({ author_ID: 3 });
   */
  async delete(where: NonEmptyWhereClause<TSingular>): Promise<number | undefined> {
    const query = cds.ql.DELETE.from(this.entityName);
    return toAffectedRows(await this._run(withWhere(query, toWhere('delete', where, false))));
  }

  /**
   * Deletes the row addressed by the given primary key via CAP's keyed `DELETE.from(entity, pk)`.
   * It takes the same keys as {@link getByPK}, and throws on an incomplete one, because CAP would
   * delete every row that matches the rest.
   *
   * Returns the number of deleted rows, or `undefined` if a service doesn't report it; see
   * {@link update}. A service rejects with 404 when no row has the key.
   *
   * @example
   * await repo.deleteByPK(42);
   * await repo.deleteByPK({ book_ID: 1, locale: 'en' });
   */
  async deleteByPK(pk: PK<TSingular>): Promise<number | undefined> {
    return toAffectedRows(await this._run(cds.ql.DELETE.from(this.entityName, this._toKey('deleteByPK', pk))));
  }

  // ---------------------------------------------------------------------------
  // MARK: INTERNALS
  // ---------------------------------------------------------------------------

  /** Builds the SELECT query for the options of {@link get}. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private _buildSelectQuery(method: string, options: object = {}): ql.SELECT<any> {
    const { distinct, localized, forUpdate, where = {}, columns, expand, search, orderBy, limit, skip } =
      options as SelectOptions<TSingular, DotPath<TSingular>> & { expand?: ExpandInput<TSingular> };
    if (skip !== undefined && limit === undefined) {
      // SQL has no OFFSET without LIMIT, and CAP drops a lone offset silently.
      throw new TypeError(`TypedCQL: \`skip\` needs \`limit\`. Pass both, e.g. { limit: 20, skip: 40 } (in \`${method}\`).`);
    }
    if (expand && columns?.length) {
      throw new TypeError(`TypedCQL: \`expand\` reads every column, so it can't be combined with \`columns\` (in \`${method}\`).`);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query: any = cds.ql.SELECT.from(this.entityName);
    if (distinct) query = query.distinct;
    if (localized) query = query.localized;
    if (forUpdate) query = query.forUpdate(typeof forUpdate === 'object' ? forUpdate : {});

    if (expand) query = query.columns('*', ...toExpandColumns(method, expand));
    else if (columns?.length) query = query.columns(...columns);

    query = withWhere(query, toWhere(method, where, true));
    if (search) query = query.search(search);
    if (orderBy) query = query.orderBy(...(typeof orderBy === 'string' ? [orderBy] : orderBy));
    if (limit !== undefined) query = query.limit(limit, skip);

    return query;
  }

  /** The {@link QueryAPI} that queries run on: the one from the constructor, or `cds.db`. */
  private _runner(): QueryAPI {
    const runner: QueryAPI | undefined = this.queryApi ?? cds.db;
    if (!runner) {
      throw new Error('TypedCQL: no database is connected yet. Run queries after CAP has started, or `await cds.connect.to(\'db\')` first.');
    }
    return runner;
  }

  /** Runs a CQL query through the configured {@link QueryAPI}, or `cds.db` when none was provided. */
  private async _run(query: unknown): Promise<unknown> {
    return this._runner().run(query as Query);
  }

  /**
   * The names of the entity's key columns, from the model that the queries run against. CAP keeps
   * an association in the key as its foreign keys, and adds `IsActiveEntity` for drafts.
   */
  private _keyNames(): string[] {
    const model = (this._runner() as Partial<Service>).model ?? cds.model;
    const { keys } = (model?.definitions[this.entityName] ?? this.entityClass) as { keys?: Iterable<KeyElement> };
    if (!keys) return ['ID']; // what CAP assumes when it doesn't know the entity
    return [...keys].filter(key => !key.isAssociation && !key.virtual).map(key => key.name);
  }

  /** Checks a primary key against the key columns of the entity and returns it as an object for CAP. */
  private _toKey(method: string, pk: PK<TSingular>): object {
    const names = this._keyNames();
    const key: Record<string, unknown> =
      typeof pk === 'object' && !isKeyValue(pk) ? { ...pk } : names.length === 1 ? { [names[0]]: pk } : {};
    const isComplete = names.length > 0 && names.every(name => name in key)
      && Object.entries(key).every(([name, value]) => isKeyValue(value) && (names.includes(name) || name === 'IsActiveEntity'));
    if (!isComplete) {
      throw new TypeError(names.length
        ? `TypedCQL: \`${method}\` needs a value for every key column of ${this.entityName} and nothing else: { ${names.join(', ')} }.`
        : `TypedCQL: \`${method}\` needs an entity with a key, and ${this.entityName} has none.`);
    }
    return escapeNames(key);
  }
}

/** What {@link TypedCQL} reads of a key element in the model. */
type KeyElement = { name: string; isAssociation?: boolean; virtual?: boolean };

/** Whether `value` can identify a row, which excludes `undefined`, lists and operators such as `{ '>': 0 }`. */
function isKeyValue(value: unknown): boolean {
  return ['string', 'number', 'boolean', 'bigint'].includes(typeof value) || value instanceof Uint8Array || value instanceof Date;
}

/** The rows in the result of a SELECT. A service's own READ handler may return one row, or nothing. */
function toRows<R>(result: unknown): R[] {
  if (Array.isArray(result)) return result;
  return result === undefined || result === null ? [] : [result as R];
}

/** The number of rows a write affected: a number from a database, `{ affected }` from a service on `@sap/cds` 10. */
function toAffectedRows(result: unknown): number | undefined {
  const count = typeof result === 'object' ? (result as { affected?: unknown } | null)?.affected : result;
  return typeof count === 'number' ? count : undefined;
}

/** Copies expand statements for CAP. Each has to say what to read, because CAP leaves the association out otherwise. */
function toExpandColumns(method: string, expand: object): column_expr[] {
  const statements = (Array.isArray(expand) ? expand : [expand]) as (string | { ref: string[]; expand?: object[] })[];
  return statements.map(statement => {
    if (typeof statement === 'string') return statement; // '*'
    const { ref, expand: selection } = statement;
    if (!selection?.length) {
      throw new TypeError(`TypedCQL: the expand of \`${ref}\` needs to say what to read, e.g. { ref: ['${ref}'], expand: ['*'] } (in \`${method}\`).`);
    }
    return { ref: [...ref], expand: toExpandColumns(method, selection) };
  }) as column_expr[];
}

/** Adds the result of {@link toWhere} to a query. CAP turns an empty object into an empty filter. */
function withWhere<Q extends { where(where: object): unknown }>(query: Q, where: object): Q {
  if (Object.keys(where).length) query.where(where);
  return query;
}

/**
 * Checks a where object and returns it as CAP needs it. It throws on objects that CAP would run
 * differently than they read: an empty one on writes and a column without a condition match every
 * row, and a level that starts with `or` or `and` is invalid SQL.
 */
function toWhere(method: string, where: object, isRead: boolean, isNested = false): object {
  const level = { ...where } as Record<string, unknown>;
  for (const key of ['and', 'or']) {
    if (isRead && level[key] === undefined) delete level[key];
  }

  const [first] = Object.keys(level);
  if (first === undefined && !isNested) {
    if (isRead) return level;
    throw new TypeError(`TypedCQL: \`${method}\` needs a where clause with at least one column, because CAP would change every row. Run CAP's own query for that.`);
  }
  if (first === undefined || first === 'and' || first === 'or') {
    throw new TypeError(`TypedCQL: every level of a where object needs a column before \`or\` and \`and\`, e.g. { status: 'open', or: { status: 'pending' } } (in \`${method}\`).`);
  }

  for (const [key, value] of Object.entries(level)) {
    if (key !== 'and' && key !== 'or') {
      checkCondition(method, key, value);
    } else if (typeof value === 'object' && value !== null) {
      level[key] = toWhere(method, value, isRead, true);
    } else {
      throw new TypeError(`TypedCQL: \`${key}\` in a where object takes an object, e.g. { status: 'open', ${key}: { status: 'pending' } } (in \`${method}\`).`);
    }
  }
  return escapeNames(level);
}

/**
 * Rejects operator objects that don't restrict the column. CAP turns `{}` and `{ '!=': undefined }`
 * into conditions that are always true, and `{ '>': 1, '<': 5 }` into `(stock > 1) < 5`, which
 * SQLite finds true for every row.
 */
function checkCondition(method: string, column: string, condition: unknown): void {
  if (typeof condition !== 'object' || condition === null || Array.isArray(condition) || isKeyValue(condition)
    || condition instanceof RegExp || CQN_PROPERTIES.some(property => property in condition)) return;

  const operators = Object.entries(condition);
  const [[operator, value] = []] = operators;
  const isValid = operator === 'between' ? operators.length === 2 && operators[1][0] === 'and' : operators.length === 1;
  if (!isValid || operators.some(([, operand]) => operand === undefined)) {
    throw new TypeError(`TypedCQL: the condition on \`${column}\` needs one operator with a value, e.g. { ${column}: { '>': 1 } }. Write a range as { ${column}: { between: 1, and: 5 } } (in \`${method}\`).`);
  }
  if (operator === 'not' || operator === 'is' || operator === 'is not') checkCondition(method, column, value);
}

/** The properties by which CAP recognizes an object as a CQN expression. */
const CQN_PROPERTIES = ['ref', 'val', 'xpr', 'list', 'func', 'SELECT'];

/** Names that CAP doesn't read as columns when they are keys of a where object. */
const RESERVED_NAMES = new Set([...CQN_PROPERTIES, 'between', 'not', 'is', 'exists', 'in', 'IN', 'like', 'LIKE']);

/**
 * Quotes column names that mean something else to CAP: it reads `{ val: 5 }` as the constant 5,
 * which is true for every row.
 */
function escapeNames(object: Record<string, unknown>): object {
  return Object.fromEntries(Object.entries(object).map(([name, value]) => [RESERVED_NAMES.has(name) ? `![${name}]` : name, value]));
}
