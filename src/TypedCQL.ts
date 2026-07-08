/**
 * TypedCQL — a typed wrapper around CAP CQL for a single entity.
 *
 * Usage:
 * ```ts
 * // Direct DB access (default) — queries run through `cds.db`:
 * const repo = new TypedCQL<Book>(Books);
 *
 * // Route through a service so its handlers (before/on/after) and auth apply —
 * // pass any QueryAPI (a Service, Transaction, or cds.db) as the second argument:
 * const srv  = await cds.connect.to('BookshopService');
 * const repo = new TypedCQL<Book>(Books, srv);
 *
 * const all   = await repo.get();
 * const one   = await repo.getOne({ where: { ID: 42 } });
 * const byPK  = await repo.getByPK(42);
 * const count = await repo.count({ status: 'open' });
 * await repo.insert({ title: 'Moby Dick', stock: 10 });
 * await repo.update({ ID: 42 }, { stock: 5 });
 * await repo.delete({ ID: 42 });
 * ```
 *
 * CAP global statements (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `UPSERT`) are used as ambient
 * globals — they are always available in a CAP Node.js runtime without any explicit import.
 *
 * @template TSingular - The singular entity type (e.g. `Book`), as emitted by cds-typer.
 *   TypeScript infers this from the plural class passed to the constructor.
 */

import cds, { type QueryAPI } from '@sap/cds';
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
  WriteResult,
} from './types';

/** Minimal shape required for the plural entity class argument. */
type ArrayConstructable<T> = { new(...args: unknown[]): T[]; name: string };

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
   * Mirrors the CAP runtime default: no more than 1000 rows are returned unless
   * `limit` is set explicitly. Pass `limit: Infinity` to remove the cap.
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
    const defaultLimit: number = (cds.env as Record<string, unknown> & {
      query?: { limit?: { max?: number } }
    }).query?.limit?.max ?? 1000;
    const { expand, ...rest } = options;
    const resolved: SelectOptions<TSingular> = { limit: defaultLimit, ...rest };
    if (resolved.limit === Infinity) delete resolved.limit;
    return this._run(this._buildSelectQuery(resolved, expand));
  }

  /**
   * Returns the first row matching the given options, or `null` if none found.
   *
   * - Omit `columns` and `expand` to get `TSingular | null`.
   * - Pass `columns` to narrow to `Pick<TSingular, K> | null`.
   * - Pass `expand` to inline associations and get `PickAssociations<…> | null`.
   *
   * @example
   * await repo.getOne({ where: { ID: 42 } })
   * await repo.getOne({ columns: ['ID', 'title'] })
   * await repo.getOne({ expand: [{ ref: ['author'], expand: ['*'] }] })
   */
  async getOne<K extends DotPath<TSingular>>(options: SelectOptions<TSingular, K> & { columns: K[] }): Promise<FlattenDotPaths<TSingular, K> | null>;
  async getOne<const TExpand extends ExpandInput>(options: SelectOptions<TSingular> & { expand: TExpand & ValidateExpandInput<TSingular, MutableDeep<TExpand>> }): Promise<PickAssociations<TSingular, ExpandInputToPickConfig<TSingular, MutableDeep<TExpand>>> | null>;
  async getOne(options?: SelectOptions<TSingular>): Promise<TSingular | null>;
  async getOne(options: SelectOptions<TSingular> & { expand?: ExpandInput } = {}): Promise<unknown> {
    const { expand, ...rest } = options;
    const rows = await this._run<unknown[]>(this._buildSelectQuery({ ...rest, limit: 1 }, expand));
    return rows[0] ?? null;
  }

  /**
   * Returns the row with the given primary key, or `null` if not found.
   *
   * Pass `expand` to inline associations on the returned row.
   *
   * @example
   * await repo.getByPK(42)
   * await repo.getByPK(42, [{ ref: ['author'], expand: ['*'] }])
   */
  async getByPK<const TExpand extends ExpandInput>(pk: PK, expand: TExpand & ValidateExpandInput<TSingular, MutableDeep<TExpand>>): Promise<PickAssociations<TSingular, ExpandInputToPickConfig<TSingular, MutableDeep<TExpand>>> | null>;
  async getByPK(pk: PK): Promise<TSingular | null>;
  async getByPK(pk: PK, expand?: ExpandInput): Promise<unknown> {
    if (!expand) return this._run(SELECT.from(this.entityName, pk));
    const expandColumns = Array.isArray(expand) ? expand : [expand];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return this._run(SELECT.from(this.entityName, pk).columns('*', ...(expandColumns as any)));
  }

  /**
   * Returns the total number of rows matching the optional where clause.
   *
   * @example
   * const openCount = await repo.count({ status: 'open' });
   */
  async count(where?: WhereClause<TSingular>): Promise<number> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query: any = SELECT.from(this.entityName).columns('count(*) as count');
    if (where && Object.keys(where).length) query = query.where(where);
    const [row] = await this._run<Array<{ count: number }>>(query);
    return row?.count ?? 0;
  }

  /**
   * Returns rows matching any of the given `where` branches (OR logic).
   * An optional `baseWhere` is ANDed into every branch.
   *
   * Returns an empty array when `branches` is empty.
   *
   * @example
   * const rows = await repo.getOr({
   *   branches: [{ status: 'open' }, { status: 'pending' }],
   *   baseWhere: { assignee: 'alice' },
   * });
   */
  async getOr(options: OrWhereOptions<TSingular>): Promise<TSingular[]> {
    const { branches, baseWhere = {} } = options;
    if (branches.length === 0) return [];

    const predicate = this._buildOrPredicate(branches, baseWhere);
    if (!predicate) return [];

    return this._run(SELECT.from(this.entityName).where(predicate));
  }

  // ---------------------------------------------------------------------------
  // MARK: WRITE
  // ---------------------------------------------------------------------------

  /**
   * Inserts one or more rows by entries (deeply nested records).
   *
   * Returns the inserted rows when the runtime provides them; otherwise an empty array.
   *
   * @example
   * await repo.insert({ title: 'Moby Dick' });
   * await repo.insert([{ title: 'Dune' }, { title: 'Foundation' }]);
   */
  async insert(data: Partial<TSingular> | Partial<TSingular>[]): Promise<WriteResult<TSingular>>;
  /**
   * Inserts rows using explicit columns and a single value row.
   *
   * @example
   * await repo.insert(['ID', 'title'], [1, 'Dune']);
   */
  async insert(columns: string[], values: ScalarValue[]): Promise<WriteResult<TSingular>>;
  /**
   * Inserts rows using explicit columns and multiple value rows.
   *
   * @example
   * await repo.insert(['ID', 'title'], [[1, 'Dune'], [2, 'Foundation']]);
   */
  async insert(columns: string[], rows: ScalarValue[][]): Promise<WriteResult<TSingular>>;
  async insert(
    dataOrColumns: Partial<TSingular> | Partial<TSingular>[] | string[],
    valuesOrRows?: ScalarValue[] | ScalarValue[][],
  ): Promise<WriteResult<TSingular>> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query: any;
    if (valuesOrRows !== undefined) {
      const q = INSERT.into(this.entityName).columns(...(dataOrColumns as string[]));
      query = Array.isArray(valuesOrRows[0])
        ? q.rows(...(valuesOrRows as ScalarValue[][]))
        : q.values(...(valuesOrRows as ScalarValue[]));
    } else {
      if (Array.isArray(dataOrColumns) && dataOrColumns.length === 0) return [];
      query = INSERT.into(this.entityName).entries(dataOrColumns as Partial<TSingular> | Partial<TSingular>[]);
    }
    const result = await this._run(query);
    try {
      return [...(result as Iterable<Partial<TSingular>>)];
    } catch {
      return [];
    }
  }

  /**
   * Upserts one or more rows by entries (insert or update based on primary key).
   *
   * @example
   * await repo.upsert([{ ID: 1, title: 'Updated' }]);
   */
  async upsert(data: Partial<TSingular> | Partial<TSingular>[]): Promise<void>;
  /**
   * Upserts rows using explicit columns and a single value row.
   *
   * @example
   * await repo.upsert(['ID', 'title'], [1, 'Dune']);
   */
  async upsert(columns: string[], values: ScalarValue[]): Promise<void>;
  /**
   * Upserts rows using explicit columns and multiple value rows.
   *
   * @example
   * await repo.upsert(['ID', 'title'], [[1, 'Dune'], [2, 'Foundation']]);
   */
  async upsert(columns: string[], rows: ScalarValue[][]): Promise<void>;
  async upsert(
    dataOrColumns: Partial<TSingular> | Partial<TSingular>[] | string[],
    valuesOrRows?: ScalarValue[] | ScalarValue[][],
  ): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query: any;
    if (valuesOrRows !== undefined) {
      const q = UPSERT.into(this.entityName).columns(...(dataOrColumns as string[]));
      const rows = Array.isArray(valuesOrRows[0]) ? valuesOrRows as ScalarValue[][] : [valuesOrRows as ScalarValue[]];
      query = q.rows(...rows);
    } else {
      const entries = Array.isArray(dataOrColumns) ? dataOrColumns : [dataOrColumns];
      query = UPSERT.into(this.entityName).entries(entries as Partial<TSingular>[]);
    }
    await this._run(query);
  }

  /**
   * Updates rows matching `where` with the given `data`.
   * Values may be plain assignments or QBE operator expressions like `{ '-=': 1 }`.
   *
   * @example
   * await repo.update({ ID: 42 }, { stock: 0 });
   * await repo.update({ ID: 42 }, { stock: { '-=': 1 } });
   */
  async update(where: WhereClause<TSingular>, data: UpdateData<TSingular>): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await this._run(UPDATE(this.entityName).set(data as any).where(where));
  }

  /**
   * Deletes rows matching a where clause or a primary key.
   *
   * @example
   * await repo.delete({ ID: 42 });
   * await repo.delete(42);
   */
  async delete(where: WhereClause<TSingular> | PK): Promise<void> {
    if (typeof where === 'object' && !Array.isArray(where)) {
      await this._run(DELETE.from(this.entityName).where(where));
    } else {
      await this._run(DELETE.from(this.entityName, where));
    }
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
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      query = query.columns('*', ...(expandColumns as any));
    } else if (inline) {
      const inlineColumns = Array.isArray(inline) ? inline : [inline];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      query = query.columns('*', ...(inlineColumns as any));
    } else if (columns?.length) {
      query = query.columns(...columns);
    }

    if (where && Object.keys(where).length) query = query.where(where);
    if (groupBy) query = query.groupBy(...(Array.isArray(groupBy) ? groupBy : [groupBy]));
    if (having && Object.keys(having).length) query = query.having(having);
    if (search) query = query.search(...(Array.isArray(search) ? search : [search]));
    if (orderBy) query = query.orderBy(...(Array.isArray(orderBy) ? orderBy : [orderBy]));
    if (limit !== undefined) query = query.limit(limit, skip);

    return query;
  }

  /**
   * Folds an array of where-clause objects into a nested OR predicate:
   * `{ ...baseWhere, ...branch[n], or: { ...baseWhere, ...branch[n-1], or: ... } }`
   */
  private _buildOrPredicate(
    branches: WhereClause<TSingular>[],
    baseWhere: WhereClause<TSingular>,
  ): Record<string, unknown> | undefined {
    return branches.reduceRight<Record<string, unknown> | undefined>(
      (or, branch) => ({
        ...baseWhere,
        ...branch,
        ...(or ? { or } : {}),
      }),
      undefined,
    );
  }

  /**
   * Runs a CQL query through the configured {@link QueryAPI}, or `cds.db` when
   * none was provided.
   */
  private async _run<R = TSingular[]>(query: unknown): Promise<R> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const runner: QueryAPI = this.queryApi ?? (cds as any).db;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return runner.run(query as any) as Promise<R>;
  }
}
