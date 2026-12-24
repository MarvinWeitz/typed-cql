/**
 * Unit tests: which query TypedCQL builds, where it sends it and what it makes of the result.
 *
 * The queries come from CAP's own builders, so they can be compared with CQN. Only the service that
 * runs them is a stand-in: it records each query and returns what the test wants.
 */

import path from 'node:path';
import cds, { type QueryAPI } from '@sap/cds';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Authors, Book, Books, BookTranslations, Covers, Currencies, Reviews } from './@cds-models/bookshop';
import { Drafts } from './@cds-models/BookshopService';
import { TypedCQL } from '../TypedCQL';
import type { WhereClause } from '../types';

beforeAll(async () => {
  const csn = await cds.load(path.resolve(import.meta.dirname, 'cap-project', 'srv', 'service.cds'));
  // The model as a running CAP server has it, with generated foreign keys.
  cds.model = cds.linked(cds.compile.for.nodejs(csn) as never);
});

/** A service that records the queries it gets and answers each with `result`. */
function recorder(result: unknown = []) {
  const queries: Record<string, any>[] = [];
  const api = { run: async (query: Record<string, any>) => { queries.push(query); return result; } };
  return { queries, api: api as unknown as QueryAPI };
}

/** The CQN of the query that `call` sends to the service. */
async function queryOf(call: (books: TypedCQL<Book>) => Promise<unknown>): Promise<Record<string, any>> {
  const { queries, api } = recorder();
  await call(new TypedCQL(Books, api));
  expect(queries).toHaveLength(1);
  return JSON.parse(JSON.stringify(queries[0]));
}

const from = { ref: ['bookshop.Books'] };

describe('entityName', () => {
  it('is the namespace-qualified name of the class', () => {
    const nameOf = (repo: unknown) => (repo as { entityName: string }).entityName;
    expect(nameOf(new TypedCQL(Authors))).toBe('bookshop.Authors');
    expect(nameOf(new TypedCQL(Drafts))).toBe('BookshopService.Drafts');
  });
});

// ---------------------------------------------------------------------------
// Where queries run
// ---------------------------------------------------------------------------

describe('dispatch', () => {
  const db = Object.getOwnPropertyDescriptor(cds, 'db');
  afterEach(() => {
    if (db) Object.defineProperty(cds, 'db', db);
    else delete (cds as { db?: unknown }).db;
  });
  const setDb = (value: unknown) => Object.defineProperty(cds, 'db', { value, configurable: true, writable: true });

  it('runs every method on the service from the constructor, not on cds.db', async () => {
    const database = recorder();
    setDb(database.api);
    const { queries, api } = recorder([{ count: 0 }]);
    const books = new TypedCQL(Books, api);
    await books.get();
    await books.getOne();
    await books.getByPK(1);
    await books.count();
    await books.insert({ ID: 1 });
    await books.upsert({ ID: 1 });
    await books.update({ ID: 1 }, { stock: 0 });
    await books.delete({ ID: 1 });
    await books.deleteByPK(1);
    expect(queries).toHaveLength(9);
    expect(database.queries).toEqual([]);
  });

  it('runs on cds.db by default', async () => {
    const database = recorder([{ ID: 1 }]);
    setDb(database.api);
    expect(await new TypedCQL(Books).get()).toEqual([{ ID: 1 }]);
    expect(database.queries).toHaveLength(1);
  });

  it('says so when no database is connected yet', async () => {
    setDb(undefined);
    await expect(new TypedCQL(Books).get()).rejects.toThrow(/no database is connected yet/);
    await expect(new TypedCQL(Books).getByPK(1)).rejects.toThrow(/no database is connected yet/);
  });

  it('runs an awaited select() on the service as well', async () => {
    const database = recorder();
    setDb(database.api);
    const { queries, api } = recorder([{ ID: 1 }]);
    expect(await new TypedCQL(Books, api).select()).toEqual([{ ID: 1 }]);
    expect(queries).toHaveLength(1);
    expect(database.queries).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// The queries that the options build
// ---------------------------------------------------------------------------

describe('SELECT', () => {
  it('has no limit and no columns by default', async () => {
    expect(await queryOf(books => books.get())).toEqual({ SELECT: { from } });
  });

  it('carries every option of get', async () => {
    const query = await queryOf(books => books.get({
      distinct: true, localized: true, forUpdate: { wait: 5, of: ['stock'] },
      columns: ['ID', 'author.name'], where: { stock: 0 }, search: 'Dune',
      orderBy: ['author.name', 'title desc'], limit: 10, skip: 5,
    }));
    expect(query).toEqual({ SELECT: {
      from, distinct: true, localized: true, forUpdate: { wait: 5, of: [{ ref: ['stock'] }] },
      columns: [{ ref: ['ID'] }, { ref: ['author', 'name'] }],
      where: [{ ref: ['stock'] }, '=', { val: 0 }],
      search: [{ val: 'Dune' }],
      orderBy: [{ ref: ['author', 'name'] }, { ref: ['title'], sort: 'desc' }],
      limit: { rows: { val: 10 }, offset: { val: 5 } },
    } });
  });

  it('locks rows with forUpdate: true, and can skip locked ones', async () => {
    expect((await queryOf(books => books.get({ forUpdate: true }))).SELECT.forUpdate).toBeDefined();
    expect((await queryOf(books => books.get({ forUpdate: { ignoreLocked: true } }))).SELECT.forUpdate).toEqual({ ignoreLocked: true });
    expect((await queryOf(books => books.get({ forUpdate: false }))).SELECT.forUpdate).toBeUndefined();
  });

  it('reads one row in getOne, whatever the options say', async () => {
    expect((await queryOf(books => books.getOne())).SELECT.limit).toEqual({ rows: { val: 1 } });
    expect((await queryOf(books => books.getOne({ limit: 20, skip: 3 }))).SELECT.limit).toEqual({ rows: { val: 1 }, offset: { val: 3 } });
  });

  it('adds the expands to all columns', async () => {
    const expand = [{ ref: ['author'], expand: ['*', { ref: ['books'], expand: ['*'] }] }] as const;
    const columns = ['*', ...expand];
    expect((await queryOf(books => books.get({ expand }))).SELECT.columns).toEqual(columns);
    expect((await queryOf(books => books.getOne({ expand: expand[0] }))).SELECT.columns).toEqual(columns);
    expect((await queryOf(books => books.getByPK(1, expand))).SELECT.columns).toEqual(columns);
  });

  it('rejects an expand that says nothing about what to read', async () => {
    // @ts-expect-error `expand` is missing
    await expect(queryOf(books => books.get({ expand: [{ ref: ['author'] }] }))).rejects.toThrow(/the expand of `author` needs to say what to read.*in `get`/);
    // @ts-expect-error the nested `expand` is empty
    await expect(queryOf(books => books.getByPK(1, [{ ref: ['author'], expand: [{ ref: ['books'], expand: [] }] }]))).rejects.toThrow(/`books`.*in `getByPK`/);
  });

  it('rejects columns together with expand', async () => {
    // @ts-expect-error the types reject it as well
    await expect(queryOf(books => books.get({ columns: ['ID'], expand: [{ ref: ['author'], expand: ['*'] }] }))).rejects.toThrow(/can't be combined with `columns`/);
  });

  it('names the method in its errors', async () => {
    await expect(queryOf(books => books.getOne({ skip: 1 }))).resolves.toBeDefined();
    await expect(queryOf(books => books.get({ skip: 1 }))).rejects.toThrow(/`skip` needs `limit`.*in `get`/);
    await expect(queryOf(books => books.getOne({ where: { ID: {} } }))).rejects.toThrow(/in `getOne`/);
    expect(() => new TypedCQL(Books).select({ where: { ID: {} } })).toThrow(/in `select`/);
  });
});

// ---------------------------------------------------------------------------
// Where objects
// ---------------------------------------------------------------------------

describe('where', () => {
  const whereOf = async (where: WhereClause<Book>) => (await queryOf(books => books.get({ where }))).SELECT.where;

  it('passes values, lists, null and operators on to CAP', async () => {
    expect(await whereOf({ stock: 1, ID: [1, 2], author_ID: null, price: { '>': 3 } })).toEqual([
      { ref: ['stock'] }, '=', { val: 1 }, 'and', { ref: ['ID'] }, 'in', { list: [{ val: 1 }, { val: 2 }] },
      'and', { ref: ['author_ID'] }, '=', { val: null }, 'and', { ref: ['price'] }, '>', { val: 3 },
    ]);
    expect(await whereOf({ stock: { between: 1, and: 5 } })).toEqual([{ ref: ['stock'] }, 'between', { val: 1 }, 'and', { val: 5 }]);
    expect(await whereOf({ title: { 'not like': '%x%' } })).toEqual([{ ref: ['title'] }, 'not', 'like', { val: '%x%' }]);
  });

  it('passes regular expressions, CQN expressions and subqueries on to CAP', async () => {
    const lower = { func: 'lower', args: [{ val: 'DUNE' }] };
    expect(await whereOf({ title: lower })).toEqual([{ ref: ['title'] }, '=', lower]);
    expect(await whereOf({ stock: { ref: ['price'] } })).toEqual([{ ref: ['stock'] }, '=', { ref: ['price'] }]);
    expect(await whereOf({ title: /Dune/ })).toHaveLength(3);
    const authors = cds.ql.SELECT.from('bookshop.Authors').columns('ID');
    expect(await whereOf({ author_ID: { in: authors } })).toEqual([{ ref: ['author_ID'] }, 'in', JSON.parse(JSON.stringify(authors))]);
    expect(await whereOf({ author_ID: authors })).toHaveLength(3);
  });

  it('leaves out an undefined or and and on reads', async () => {
    expect(await whereOf({ ID: 1, or: undefined, and: undefined })).toEqual([{ ref: ['ID'] }, '=', { val: 1 }]);
    expect(await whereOf({ and: undefined })).toBeUndefined();
  });

  it('rejects an undefined or and and on writes, where it may be a missing restriction', async () => {
    await expect(queryOf(books => books.delete({ ID: 1, and: undefined }))).rejects.toThrow(/`and` in a where object takes an object.*in `delete`/);
    await expect(queryOf(books => books.update({ ID: 1, or: undefined }, { stock: 0 }))).rejects.toThrow(/`or` in a where object takes an object.*in `update`/);
  });

  it('rejects or and and in front of the columns, which CAP turns into invalid SQL', async () => {
    await expect(whereOf({ or: { ID: 2 }, ID: 1 })).rejects.toThrow(/needs a column before `or`/);
    await expect(whereOf({ ID: 1, or: { and: { ID: 3 }, ID: 2 } })).rejects.toThrow(/needs a column before `or`/);
  });

  // CAP and SQLite read each of these as true for every row.
  it.each([
    ['no operator', {}],
    ['an undefined operand', { '!=': undefined }],
    ['an undefined operand of `is not`', { 'is not': undefined }],
    ['two operators', { '>=': 100, '<=': 200 }],
    ['a promise that was not awaited', Promise.resolve(1)],
    ['a nested object without an operator', { not: {} }],
    ['a range without its end', { between: 1 }],
  ])('rejects a condition with %s', async (_, condition) => {
    const expected = /the condition on `stock` needs one operator with a value/;
    await expect(queryOf(books => books.get({ where: { stock: condition } }))).rejects.toThrow(expected);
    await expect(queryOf(books => books.count({ ID: 1, or: { stock: condition } }))).rejects.toThrow(expected);
    await expect(queryOf(books => books.update({ stock: condition }, { stock: 0 }))).rejects.toThrow(expected);
    await expect(queryOf(books => books.delete({ stock: condition }))).rejects.toThrow(expected);
  });

  it('quotes columns whose names mean something else to CAP', async () => {
    // CAP reads { val: 5 } as the constant 5, which is true for every row.
    expect(await whereOf({ val: 5, or: { func: 'x', list: 'y' } } as unknown as WhereClause<Book>)).toEqual([
      { ref: ['val'] }, '=', { val: 5 }, 'or', { ref: ['func'] }, '=', { val: 'x' }, 'and', { ref: ['list'] }, '=', { val: 'y' },
    ]);
  });

  it('does not change the object it is given', async () => {
    const where = Object.freeze({ ID: 1, or: Object.freeze({ ID: 2 }) });
    await whereOf(where);
    expect(where).toEqual({ ID: 1, or: { ID: 2 } });
  });
});

// ---------------------------------------------------------------------------
// Primary keys
// ---------------------------------------------------------------------------

describe('primary keys', () => {
  /** The filter that both key methods put on the entity. */
  async function keyOf(call: (api: QueryAPI) => { getByPK: Promise<unknown>; deleteByPK: Promise<unknown> }) {
    const { queries, api } = recorder();
    const calls = call(api);
    await Promise.all([calls.getByPK, calls.deleteByPK]);
    const [read, write] = [queries[0].SELECT.from, queries[1].DELETE.from];
    expect(read).toEqual(write);
    return read.ref[0].where;
  }
  const both = <T>(repo: TypedCQL<T>, pk: any) => ({ getByPK: repo.getByPK(pk), deleteByPK: repo.deleteByPK(pk) });

  it('uses the key column of the entity for a plain value', async () => {
    expect(await keyOf(api => both(new TypedCQL(Books, api), 1))).toEqual([{ ref: ['ID'] }, '=', { val: 1 }]);
    expect(await keyOf(api => both(new TypedCQL(Currencies, api), 'EUR'))).toEqual([{ ref: ['code'] }, '=', { val: 'EUR' }]);
  });

  it('takes every column of a composite key', async () => {
    expect(await keyOf(api => both(new TypedCQL(BookTranslations, api), { book_ID: 1, locale: 'en' })))
      .toEqual([{ ref: ['book_ID'] }, '=', { val: 1 }, 'and', { ref: ['locale'] }, '=', { val: 'en' }]);
  });

  it('takes the foreign key for an association in the key', async () => {
    expect(await keyOf(api => both(new TypedCQL(Reviews, api), { book_ID: 1, reviewer: 'ada' })))
      .toEqual([{ ref: ['book_ID'] }, '=', { val: 1 }, 'and', { ref: ['reviewer'] }, '=', { val: 'ada' }]);
    expect(await keyOf(api => both(new TypedCQL(Covers.credits, api), { up__ID: 1, pos: 1 }))).toHaveLength(7);
  });

  it('takes IsActiveEntity for a draft-enabled entity, without needing it', async () => {
    expect(await keyOf(api => both(new TypedCQL(Drafts, api), 1))).toHaveLength(3);
    expect(await keyOf(api => both(new TypedCQL(Drafts, api), { ID: 1, IsActiveEntity: false }))).toHaveLength(7);
  });

  it('reads the key columns from the model of the service, which may know an entity that cds.model lacks', async () => {
    const keyIn = async (keys: { name: string }[] | undefined) => {
      const { queries, api } = recorder();
      const model = { definitions: { 'other.Books': { keys } } };
      const OtherBooks = Object.defineProperty(class extends Array<Book> {}, 'name', { value: 'other.Books' });
      await new TypedCQL(OtherBooks, Object.assign(api, { model })).getByPK(1);
      return queries[0].SELECT.from.ref[0].where;
    };
    expect(await keyIn([{ name: 'code' }])).toEqual([{ ref: ['code'] }, '=', { val: 1 }]);
    // CAP reads { val: 1 } as the constant 1, which is true for every row.
    expect(await keyIn([{ name: 'val' }])).toEqual([{ ref: ['val'] }, '=', { val: 1 }]);
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['an empty object', {}],
    ['a column that is no key', { title: 'Dune' }],
    ['a further column', { ID: 1, title: 'Dune' }],
    ['an undefined value', { ID: undefined }],
    ['an operator', { ID: { '>': 0 } }],
    ['a list', { ID: [1, 2] }],
    ['a list instead of an object', [1]],
  ])('rejects %s', async (_, pk) => {
    const { queries, api } = recorder();
    const books = new TypedCQL(Books, api);
    await expect(books.getByPK(pk as any)).rejects.toThrow('`getByPK` needs a value for every key column of bookshop.Books and nothing else: { ID }');
    await expect(books.deleteByPK(pk as any)).rejects.toThrow('`deleteByPK` needs a value for every key column');
    expect(queries).toEqual([]);
  });

  it('rejects an incomplete composite key', async () => {
    const { queries, api } = recorder();
    const translations = new TypedCQL(BookTranslations, api);
    await expect(translations.deleteByPK({ book_ID: 1 } as any)).rejects.toThrow('{ book_ID, locale }');
    await expect(translations.deleteByPK(1 as any)).rejects.toThrow('{ book_ID, locale }');
    expect(queries).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// What services return
// ---------------------------------------------------------------------------

describe('results', () => {
  const booksWith = (result: unknown) => new TypedCQL(Books, recorder(result).api);

  it('getOne and getByPK return undefined when there is no row', async () => {
    for (const nothing of [[], null, undefined]) {
      expect(await booksWith(nothing).getOne()).toBeUndefined();
      expect(await booksWith(nothing).getByPK(1)).toBeUndefined();
    }
  });

  it('reads accept a READ handler that returns one row or nothing', async () => {
    expect(await booksWith(undefined).get()).toEqual([]);
    expect(await booksWith({ ID: 1 }).get()).toEqual([{ ID: 1 }]);
    expect(await booksWith({ ID: 1 }).getOne()).toEqual({ ID: 1 });
    expect(await booksWith([{ ID: 1 }]).getByPK(1)).toEqual({ ID: 1 });
  });

  it('count rejects rows that a READ handler returned instead of the count', async () => {
    expect(await booksWith([{ count: 3 }]).count()).toBe(3);
    expect(await booksWith([{ count: '3' }]).count()).toBe(3);
    expect(await booksWith(undefined).count()).toBe(0);
    await expect(booksWith([{ ID: 1 }, { ID: 2 }]).count()).rejects.toThrow(/returned rows of bookshop.Books instead of their count/);
  });

  it.each([
    ['a number, from a database', 2, 2],
    ['an array with affected, from a service on @sap/cds 10', Object.assign([], { affected: 2 }), 2],
    ['the data, from a service on @sap/cds 9', { ID: 1, stock: 0 }, undefined],
    ['nothing', undefined, undefined],
  ])('writes return the count for %s', async (_, result, expected) => {
    const books = booksWith(result);
    expect(await books.update({ ID: 1 }, { stock: 0 })).toBe(expected);
    expect(await books.upsert({ ID: 1 })).toBe(expected);
    expect(await books.delete({ ID: 1 })).toBe(expected);
    expect(await books.deleteByPK(1)).toBe(expected);
  });

  it('insert returns CAP\'s own InsertResult unchanged', async () => {
    const result = Object.assign([{ ID: 1 }], { affectedRows: 1, results: [{ changes: 1 }] });
    expect(await booksWith(result).insert({ ID: 1 })).toBe(result);
  });

  it('insert builds an InsertResult from the data that a service on @sap/cds 9 returns', async () => {
    const one = await booksWith({ ID: 1, title: 'Dune' }).insert({ ID: 1, title: 'Dune' });
    expect([...one]).toEqual([{ ID: 1 }]);
    expect(one.affectedRows).toBe(1);
    const two = await booksWith([{ ID: 1, title: 'Dune' }, { ID: 2 }]).insert([{ ID: 1, title: 'Dune' }, { ID: 2 }]);
    expect([...two]).toEqual([{ ID: 1 }, { ID: 2 }]);
    expect(two.affectedRows).toBe(2);
  });

  it('insert returns an empty result for an empty array, without a query', async () => {
    const { queries, api } = recorder();
    const result = await new TypedCQL(Books, api).insert([]);
    expect(result.affectedRows).toBe(0);
    expect([...result]).toEqual([]);
    expect(queries).toEqual([]);
  });
});
