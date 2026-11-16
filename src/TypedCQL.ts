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
 * CAP global statements (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `UPSERT`) are used as ambient
 * globals — they are always available in a CAP Node.js runtime without any explicit import.
 *
 * @template TSingular - The singular entity type (e.g. `Book`), as emitted by cds-typer.
 *   TypeScript infers this from the plural class passed to the constructor.
 */

import cds, { type column_expr, type Query, type QueryAPI } from '@sap/cds';
import type {
  DotPath,
  ExpandInput,
  ExpandInputToPickConfig,
  FlattenDotPaths,
  MutableDeep,
  OrWhereOptions,
  PickAssociations,
  PK,
  ScalarValue,
  SelectOptions,
  UpdateData,
  ValidateExpandInput,
  WhereClause,
  InsertResult,
} from './types';

/**
 * Minimal shape required for the plural entity class argument. The constructor takes
 * `never[]` so that cds-typer's classes (`class Books extends Array<Book>`) match without a cast.
 */
type ArrayConstructable<T> = { new (...args: never[]): T[]; readonly name: string };

/** A column name of the entity, for the column/value forms of `insert` and `upsert`. */
type Column<T> = Extract<keyof T, string>;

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
  async count(where?: WhereClause<TSingular>): Promise<number> {
    let query = SELECT.from(this.entityName).columns('count(*) as count');
    if (where && Object.keys(where).length) query = query.where(where);
    const [row] = await this._run<Array<{ count: number }>>(query);
    return row?.count ?? 0;
  }

  /**
   * Returns rows matching any of the given `where` branches (OR logic).
   * An optional `baseWhere` is ANDed into every branch.
   *
   * With no branches, falls back to `baseWhere` alone (or all rows when
   * `baseWhere` is omitted too).
   *
   * @example
   * const rows = await repo.getOr({
   *   branches: [{ status: 'open' }, { status: 'pending' }],
   *   baseWhere: { assignee: 'alice' },
   * });
   */
  async getOr(options: OrWhereOptions<TSingular>): Promise<TSingular[]> {
    const { branches, baseWhere = {} } = options;
    const predicate = this._buildOrPredicate(branches, baseWhere);

    let query = SELECT.from(this.entityName);
    if (predicate) query = query.where(predicate);
    return this._run(query);
  }

  // ---------------------------------------------------------------------------
  // MARK: WRITE
  // ---------------------------------------------------------------------------

  /**
   * Inserts one or more rows by entries (deeply nested records).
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
  async insert(data: Partial<TSingular> | Partial<TSingular>[]): Promise<InsertResult<TSingular>>;
  /**
   * Inserts rows using explicit columns and a single value row.
   *
   * @example
   * await repo.insert(['ID', 'title'], [1, 'Dune']);
   */
  async insert(columns: Column<TSingular>[], values: ScalarValue[]): Promise<InsertResult<TSingular>>;
  /**
   * Inserts rows using explicit columns and multiple value rows.
   *
   * @example
   * await repo.insert(['ID', 'title'], [[1, 'Dune'], [2, 'Foundation']]);
   */
  async insert(columns: Column<TSingular>[], rows: ScalarValue[][]): Promise<InsertResult<TSingular>>;
  async insert(
    dataOrColumns: Partial<TSingular> | Partial<TSingular>[] | Column<TSingular>[],
    valuesOrRows?: ScalarValue[] | ScalarValue[][],
  ): Promise<InsertResult<TSingular>> {
    let query: INSERT<Partial<TSingular>>;
    if (valuesOrRows !== undefined) {
      const q = INSERT.into(this.entityName).columns(...(dataOrColumns as string[]));
      query = Array.isArray(valuesOrRows[0])
        ? q.rows(...(valuesOrRows as ScalarValue[][]))
        : q.values(...(valuesOrRows as ScalarValue[]));
    } else {
      // CAP's empty insert (`INSERT.entries([])`) writes nothing but returns a
      // non-iterable result misreporting `affectedRows: 1`. Short-circuit to a
      // clean, iterable empty InsertResult instead.
      if (Array.isArray(dataOrColumns) && dataOrColumns.length === 0) {
        return Object.assign([] as Partial<TSingular>[], { affectedRows: 0, results: [] as Partial<TSingular>[] });
      }
      query = INSERT.into(this.entityName).entries(dataOrColumns as Partial<TSingular> | Partial<TSingular>[]);
    }
    return this._run<InsertResult<TSingular>>(query);
  }

  /**
   * Upserts one or more rows by entries (insert or update based on primary key).
   *
   * Returns the number of affected rows, as reported by CAP.
   *
   * @example
   * await repo.upsert([{ ID: 1, title: 'Updated' }]);
   */
  async upsert(data: Partial<TSingular> | Partial<TSingular>[]): Promise<number>;
  /**
   * Upserts rows using explicit columns and a single value row.
   *
   * @example
   * await repo.upsert(['ID', 'title'], [1, 'Dune']);
   */
  async upsert(columns: Column<TSingular>[], values: ScalarValue[]): Promise<number>;
  /**
   * Upserts rows using explicit columns and multiple value rows.
   *
   * @example
   * await repo.upsert(['ID', 'title'], [[1, 'Dune'], [2, 'Foundation']]);
   */
  async upsert(columns: Column<TSingular>[], rows: ScalarValue[][]): Promise<number>;
  async upsert(
    dataOrColumns: Partial<TSingular> | Partial<TSingular>[] | Column<TSingular>[],
    valuesOrRows?: ScalarValue[] | ScalarValue[][],
  ): Promise<number> {
    let query: UPSERT<Partial<TSingular>>;
    if (valuesOrRows !== undefined) {
      const q = UPSERT.into(this.entityName).columns(...(dataOrColumns as string[]));
      const rows = Array.isArray(valuesOrRows[0]) ? valuesOrRows as ScalarValue[][] : [valuesOrRows as ScalarValue[]];
      query = q.rows(...rows);
    } else {
      const entries = Array.isArray(dataOrColumns) ? dataOrColumns : [dataOrColumns];
      query = UPSERT.into(this.entityName).entries(entries as Partial<TSingular>[]);
    }
    return this._run<number>(query);
  }

  /**
   * Updates rows matching `where` with the given `data`.
   * Values may be plain assignments or QBE operator expressions like `{ '-=': 1 }`.
   *
   * Returns the number of updated rows, as reported by CAP.
   *
   * @example
   * await repo.update({ ID: 42 }, { stock: 0 });
   * await repo.update({ ID: 42 }, { stock: { '-=': 1 } });
   */
  async update(where: WhereClause<TSingular>, data: UpdateData<TSingular>): Promise<number> {
    return this._run<number>(UPDATE(this.entityName).set(data).where(where));
  }

  /**
   * Deletes rows matching a where clause. Returns the number of deleted rows.
   *
   * To delete by primary key (CAP's keyed `DELETE`), use {@link deleteByPK}.
   *
   * @example
   * await repo.delete({ author_ID: 3 });
   */
  async delete(where: WhereClause<TSingular>): Promise<number> {
    return this._run<number>(DELETE.from(this.entityName).where(where));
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
    return this._run<number>(DELETE.from(this.entityName, pk));
  }

  // ---------------------------------------------------------------------------
  // MARK: INTERNALS
  // ---------------------------------------------------------------------------

  /** Builds a SELECT query from a {@link SelectOptions} object and an optional expand list. */
  private _buildSelectQuery(options: SelectOptions<TSingular>, expand?: ExpandInput) {
    const { distinct, localized, forUpdate, groupBy, having, inline, where, columns, search, orderBy, limit, skip } = options;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query: any = SELECT.from(this.entityName);
    if (distinct) query = query.distinct;
    if (localized) query = query.localized;
    if (forUpdate) query = query.forUpdate(typeof forUpdate === 'object' ? forUpdate : {});

    if (expand) {
      const expandColumns = Array.isArray(expand) ? expand : [expand];
      query = query.columns('*', ...expandColumns);
    } else if (inline) {
      const inlineColumns = Array.isArray(inline) ? inline : [inline];
      query = query.columns('*', ...inlineColumns);
    } else if (columns?.length) {
      query = query.columns(...columns);
    }

    if (where && Object.keys(where).length) query = query.where(where);
    if (groupBy) query = query.groupBy(...(Array.isArray(groupBy) ? groupBy : [groupBy]));
    if (having && Object.keys(having).length) query = query.having(having);
    if (search) query = query.search(...(Array.isArray(search) ? search : [search]));
    if (orderBy) query = query.orderBy(...(Array.isArray(orderBy) ? orderBy : [orderBy]));
    if (skip !== undefined && limit === undefined) {
      // SQL has no OFFSET without LIMIT, and CAP drops a lone offset silently.
      throw new TypeError('TypedCQL: `skip` needs `limit`. Pass both, e.g. { limit: 20, skip: 40 }.');
    }
    if (limit !== undefined) query = query.limit(limit, skip);

    return query;
  }

  /**
   * Builds `(baseWhere AND branch[0]) OR (baseWhere AND branch[1]) OR …` as a CXN expression.
   *
   * Each object is translated by CAP itself, so arrays (`in`), `null` and operator objects
   * behave exactly as in `where`. `baseWhere` is ANDed as its own group, so a branch that uses
   * the same column narrows the result instead of replacing the base condition. An empty
   * branch matches every row the base matches, so the predicate collapses to `baseWhere`.
   * Returns `undefined` when there is nothing to filter on.
   */
  private _buildOrPredicate(
    branches: WhereClause<TSingular>[],
    baseWhere: WhereClause<TSingular>,
  ): unknown[] | undefined {
    const base = this._toXpr(baseWhere);
    const conditions = branches.map(branch => this._toXpr(branch));
    if (conditions.length === 0 || conditions.some(condition => !condition)) return base;

    return (conditions as unknown[][]).flatMap((condition, i) => {
      const group = base ? [{ xpr: base }, 'and', { xpr: condition }] : condition;
      return i === 0 ? [{ xpr: group }] : ['or', { xpr: group }];
    });
  }

  /** Translates a where object into CAP's expression tokens, or `undefined` when it is empty. */
  private _toXpr(where: WhereClause<TSingular>): unknown[] | undefined {
    if (!Object.keys(where).length) return undefined;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (SELECT.from(this.entityName).where(where) as any).SELECT.where;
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
