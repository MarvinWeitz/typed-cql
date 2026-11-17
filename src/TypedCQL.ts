/**
 * TypedCQL — a typed wrapper around CAP CQL for a single entity.
 *
 * Usage:
 * ```ts
 * // Direct DB access (default) — queries run through `cds.db`:
 * const repo = new TypedCQL(Books); // TypedCQL<Book>, inferred from the cds-typer class
 *
 * // Route through a service so its handlers (before/on/after) and auth apply —
 * // pass any QueryAPI (a Service, Transaction, or cds.db) as the second argument:
 * const srv  = await cds.connect.to('BookshopService');
 * const repo = new TypedCQL(ServiceBooks, srv);
 *
 * const all   = await repo.get();
 * const one   = await repo.getOne({ where: { ID: 42 } });
 * const byPK  = await repo.getByPK(42);
 * const count = await repo.count({ status: 'open' });
 * await repo.insert({ title: 'Moby Dick', stock: 10 });
 * await repo.update({ ID: 42 }, { stock: 5 });
 * await repo.delete({ stock: 0 });
 * await repo.deleteByPK(42);
 * ```
 *
 * Queries are built with CAP's own builders from `cds.ql`, so no CAP globals are needed.
 *
 * @template TSingular - The singular entity type (e.g. `Book`), as emitted by cds-typer.
 *   TypeScript infers this from the plural class passed to the constructor.
 */

import cds, { type column_expr, type ql, type Query, type QueryAPI } from '@sap/cds';
import type {
  DotPath,
  ExpandInput,
  ExpandInputToPickConfig,
  FlattenDotPaths,
  InsertEntry,
  InsertResult,
  MutableDeep,
  NonEmptyWhereClause,
  PickAssociations,
  PK,
  SelectOptions,
  UpdateData,
  ValidateExpandInput,
  WhereClause,
} from './types';

/**
 * Minimal shape required for the plural entity class argument. The constructor takes
 * `never[]` so that cds-typer's classes (`class Books extends Array<Book>`) match without a cast.
 */
type ArrayConstructable<T> = { new (...args: never[]): T[]; readonly name: string };

export class TypedCQL<TSingular> {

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
    this.entityName = entityClass.name;
    this.queryApi = queryApi;
  }

  // ---------------------------------------------------------------------------
  // MARK: READ
  // ---------------------------------------------------------------------------

  /**
   * Returns all rows matching the given options.
   *
   * - Omit `columns` and `expand` to get `TSingular[]`.
   * - Pass `columns` to narrow to `Pick<TSingular, K>[]`.
   * - Pass `expand` to inline associations and get `PickAssociations<TSingular, Config>[]`.
   *
   * No default limit is applied — the query defers to CAP. Pass `limit` to cap
   * the number of rows returned.
   *
   * @example
   * await repo.get()
   * await repo.get({ columns: ['ID', 'title'] })
   * await repo.get({ expand: [{ ref: ['author'], expand: ['*'] }] })
   */
  async get<K extends DotPath<TSingular>>(options: SelectOptions<TSingular, K> & { columns: K[] }): Promise<FlattenDotPaths<TSingular, K>[]>;
  async get<const TExpand extends ExpandInput>(options: SelectOptions<TSingular> & { expand: TExpand & ValidateExpandInput<TSingular, MutableDeep<TExpand>> }): Promise<PickAssociations<TSingular, ExpandInputToPickConfig<TSingular, MutableDeep<TExpand>>>[]>;
  async get(options?: SelectOptions<TSingular>): Promise<TSingular[]>;
  async get(options: SelectOptions<TSingular> & { expand?: ExpandInput } = {}): Promise<unknown[]> {
    const { expand, ...rest } = options;
    return this._run(this._buildSelectQuery(rest, expand));
  }

  /**
   * Returns the first row matching the given options, or `undefined` if none found.
   *
   * - Omit `columns` and `expand` to get `TSingular | undefined`.
   * - Pass `columns` to narrow to `Pick<TSingular, K> | undefined`.
   * - Pass `expand` to inline associations and get `PickAssociations<…> | undefined`.
   *
   * @example
   * await repo.getOne({ where: { ID: 42 } })
   * await repo.getOne({ columns: ['ID', 'title'] })
   * await repo.getOne({ expand: [{ ref: ['author'], expand: ['*'] }] })
   */
  async getOne<K extends DotPath<TSingular>>(options: SelectOptions<TSingular, K> & { columns: K[] }): Promise<FlattenDotPaths<TSingular, K> | undefined>;
  async getOne<const TExpand extends ExpandInput>(options: SelectOptions<TSingular> & { expand: TExpand & ValidateExpandInput<TSingular, MutableDeep<TExpand>> }): Promise<PickAssociations<TSingular, ExpandInputToPickConfig<TSingular, MutableDeep<TExpand>>> | undefined>;
  async getOne(options?: SelectOptions<TSingular>): Promise<TSingular | undefined>;
  async getOne(options: SelectOptions<TSingular> & { expand?: ExpandInput } = {}): Promise<unknown> {
    const { expand, ...rest } = options;
    const rows = await this._run<unknown[]>(this._buildSelectQuery({ ...rest, limit: 1 }, expand));
    return rows[0];
  }

  /**
   * Returns the row with the given primary key, or `undefined` if not found.
   *
   * Pass `expand` to inline associations on the returned row.
   *
   * @example
   * await repo.getByPK(42)
   * await repo.getByPK(42, [{ ref: ['author'], expand: ['*'] }])
   */
  async getByPK<const TExpand extends ExpandInput>(pk: PK, expand: TExpand & ValidateExpandInput<TSingular, MutableDeep<TExpand>>): Promise<PickAssociations<TSingular, ExpandInputToPickConfig<TSingular, MutableDeep<TExpand>>> | undefined>;
  async getByPK(pk: PK): Promise<TSingular | undefined>;
  async getByPK(pk: PK, expand?: ExpandInput): Promise<unknown> {
    const { SELECT } = cds.ql;
    const query = expand
      ? SELECT.from(this.entityName, pk).columns('*', ...((Array.isArray(expand) ? expand : [expand]) as column_expr[]))
      : SELECT.from(this.entityName, pk);
    return this._run(query);
  }

  /**
   * Returns the total number of rows matching the optional where clause.
   *
   * @example
   * const openCount = await repo.count({ status: 'open' });
   */
  async count(where: WhereClause<TSingular> = {}): Promise<number> {
    checkWhere(where, 'count', true);
    let query = cds.ql.SELECT.from(this.entityName).columns('count(*) as count');
    if (Object.keys(where).length) query = query.where(where);
    const [row] = await this._run<Array<{ count: number }>>(query);
    return row?.count ?? 0;
  }

  /**
   * Builds the `SELECT` that {@link get} runs, without running it, for what the options don't
   * cover (`groupBy`, `having`, aggregates, tagged templates).
   *
   * The result is CAP's own query with CAP's own types. Run it with `srv.run(query)` to use a
   * service; `await query` runs it on `cds.db`.
   *
   * @example
   * const query = repo.select({ where: { stock: { '>': 0 } } }).columns('author_ID', 'count(*) as books').groupBy('author_ID');
   * const rows = await srv.run(query);
   */
  select(options: SelectOptions<TSingular> = {}): ql.SELECT<TSingular[]> {
    return this._buildSelectQuery(options);
  }

  // ---------------------------------------------------------------------------
  // MARK: WRITE
  // ---------------------------------------------------------------------------

  /**
   * Inserts one or more rows; compositions can be nested, as in CAP's `INSERT.entries`.
   *
   * Returns CAP's `InsertResult` — iterable over the inserted rows' keys, with
   * `.affectedRows` and `.results`.
   *
   * An empty array short-circuits to an empty `InsertResult` (`affectedRows: 0`)
   * without a database round-trip: CAP's own empty insert returns a non-iterable
   * result that misreports `affectedRows: 1`, which would violate the iterable
   * contract of {@link InsertResult}.
   *
   * @example
   * const res = await repo.insert({ title: 'Moby Dick' });
   * res.affectedRows; // 1
   * [...res];         // [{ ID: … }]
   * await repo.insert([{ title: 'Dune' }, { title: 'Foundation' }]);
   */
  async insert(data: InsertEntry<TSingular> | InsertEntry<TSingular>[]): Promise<InsertResult<TSingular>> {
    // CAP's empty insert (`INSERT.entries([])`) writes nothing but returns a
    // non-iterable result misreporting `affectedRows: 1`. Short-circuit to a
    // clean, iterable empty InsertResult instead.
    if (Array.isArray(data) && data.length === 0) {
      return Object.assign([] as Partial<TSingular>[], { affectedRows: 0, results: [] as Partial<TSingular>[] });
    }
    const entries = Array.isArray(data) ? data : [data];
    return this._run<InsertResult<TSingular>>(cds.ql.INSERT.into(this.entityName).entries(entries));
  }

  /**
   * Upserts one or more rows (insert, or update by primary key).
   *
   * Returns the number of affected rows, as reported by CAP.
   *
   * @example
   * await repo.upsert([{ ID: 1, title: 'Updated' }]);
   */
  async upsert(data: InsertEntry<TSingular> | InsertEntry<TSingular>[]): Promise<number> {
    const entries = Array.isArray(data) ? data : [data];
    return this._run<number>(cds.ql.UPSERT.into(this.entityName).entries(entries));
  }

  /**
   * Updates rows matching `where` with the given `data`.
   * Values may be plain assignments or QBE operator expressions like `{ '-=': 1 }`.
   *
   * Returns the number of updated rows, as reported by CAP.
   *
   * `where` needs at least one column, and `update` throws on `{}`, because CAP would update
   * every row. To do that on purpose, run CAP's `UPDATE.entity(entity).set(data)` yourself.
   *
   * @example
   * await repo.update({ ID: 42 }, { stock: 0 });
   * await repo.update({ ID: 42 }, { stock: { '-=': 1 } });
   */
  async update(where: NonEmptyWhereClause<TSingular>, data: UpdateData<TSingular>): Promise<number> {
    checkWhere(where, 'update', false);
    return this._run<number>(cds.ql.UPDATE.entity(this.entityName).set(data).where(where));
  }

  /**
   * Deletes rows matching a where clause. Returns the number of deleted rows.
   *
   * To delete by primary key (CAP's keyed `DELETE`), use {@link deleteByPK}.
   *
   * `where` needs at least one column, and `delete` throws on `{}`, because CAP would delete
   * every row. To do that on purpose, run CAP's `DELETE.from(entity)` yourself.
   *
   * @example
   * await repo.delete({ author_ID: 3 });
   */
  async delete(where: NonEmptyWhereClause<TSingular>): Promise<number> {
    checkWhere(where, 'delete', false);
    return this._run<number>(cds.ql.DELETE.from(this.entityName).where(where));
  }

  /**
   * Deletes the row addressed by the given primary key via CAP's keyed
   * `DELETE.from(entity, pk)`. Accepts a scalar key or a composite-key object.
   * Returns the number of deleted rows.
   *
   * @example
   * await repo.deleteByPK(42);
   * await repo.deleteByPK({ book_ID: 1, locale: 'en' });
   */
  async deleteByPK(pk: PK): Promise<number> {
    return this._run<number>(cds.ql.DELETE.from(this.entityName, pk));
  }

  // ---------------------------------------------------------------------------
  // MARK: INTERNALS
  // ---------------------------------------------------------------------------

  /** Builds a SELECT query from a {@link SelectOptions} object and an optional expand list. */
  private _buildSelectQuery(options: SelectOptions<TSingular>, expand?: ExpandInput) {
    const { distinct, localized, forUpdate, where = {}, columns, search, orderBy, limit, skip } = options;
    checkWhere(where, 'get', true);
    if (skip !== undefined && limit === undefined) {
      // SQL has no OFFSET without LIMIT, and CAP drops a lone offset silently.
      throw new TypeError('TypedCQL: `skip` needs `limit`. Pass both, e.g. { limit: 20, skip: 40 }.');
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query: any = cds.ql.SELECT.from(this.entityName);
    if (distinct) query = query.distinct;
    if (localized) query = query.localized;
    if (forUpdate) query = query.forUpdate(typeof forUpdate === 'object' ? forUpdate : {});

    if (expand) {
      const expandColumns = Array.isArray(expand) ? expand : [expand];
      query = query.columns('*', ...expandColumns);
    } else if (columns?.length) {
      query = query.columns(...columns);
    }

    if (Object.keys(where).length) query = query.where(where);
    if (search) query = query.search(...(Array.isArray(search) ? search : [search]));
    if (orderBy) query = query.orderBy(...(Array.isArray(orderBy) ? orderBy : [orderBy]));
    if (limit !== undefined) query = query.limit(limit, skip);

    return query;
  }

  /**
   * Runs a CQL query through the configured {@link QueryAPI}, or `cds.db` when
   * none was provided.
   */
  private async _run<R = TSingular[]>(query: unknown): Promise<R> {
    const runner: QueryAPI = this.queryApi ?? cds.db;
    return runner.run(query as Query);
  }
}

/**
 * Rejects where objects that CAP would run differently than they read: `{}` on writes (CAP
 * changes every row), and a level with only `or`/`and` (CAP builds invalid SQL).
 */
function checkWhere(where: object, method: string, allowEmpty: boolean, nested = false): void {
  const keys = Object.keys(where);
  if (!keys.length && allowEmpty && !nested) return;
  const record = where as Record<string, unknown>;
  const hasColumn = keys.some(key => key !== 'and' && key !== 'or');
  if (!hasColumn) {
    throw new TypeError(keys.length || nested
      ? `TypedCQL: every level of a where object needs a column next to \`or\` and \`and\`, e.g. { status: 'open', or: { status: 'pending' } } (in \`${method}\`).`
      : `TypedCQL: \`${method}\` needs a where clause with at least one column, because CAP would change every row. Run CAP's own query for that.`);
  }
  for (const key of ['and', 'or']) {
    const branch = record[key];
    if (branch !== undefined) {
      if (typeof branch !== 'object' || branch === null) {
        throw new TypeError(`TypedCQL: \`${key}\` in a where object takes an object, e.g. { status: 'open', ${key}: { status: 'pending' } } (in \`${method}\`).`);
      }
      checkWhere(branch, method, false, true);
    }
  }
}
