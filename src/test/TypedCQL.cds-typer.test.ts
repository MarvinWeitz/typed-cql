import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Authors, Book, Books, Chapters, Genres } from './@cds-models/bookshop';
import { TypedCQL } from '../TypedCQL';
import { queries, mockCdsDb } from './setup';

type PluralClass<T> = new (...args: unknown[]) => T[];

function makeRepo<T>(Plural: new (...args: unknown[]) => T[]) {
  return new TypedCQL<T>(Plural as PluralClass<T>);
}

const makeBookRepo = () => makeRepo<Book>(Books as unknown as PluralClass<Book>);

// Importing @cds-models triggers real @sap/cds which overwrites globals with
// non-writable getters. Restore stubs before each test.
beforeEach(() => {
  vi.clearAllMocks();

  const define = (name: string, value: unknown) =>
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });

  define('SELECT', Object.assign((..._args: unknown[]) => queries.selectQuery, { from: () => queries.selectQuery }));
  define('INSERT', Object.assign((..._args: unknown[]) => queries.insertQuery, { into: () => queries.insertQuery }));
  define('UPSERT', Object.assign((..._args: unknown[]) => queries.upsertQuery, { into: () => queries.upsertQuery }));
  define('UPDATE', Object.assign((..._args: unknown[]) => queries.updateQuery, { entity: () => queries.updateQuery }));
  define('DELETE', Object.assign((..._args: unknown[]) => queries.deleteQuery, { from: () => queries.deleteQuery }));
});

// ---------------------------------------------------------------------------
// entityName — derived directly from the cds-typer class name.
// ---------------------------------------------------------------------------

describe('entityName', () => {
  it('is the namespace-qualified name for Books', () => {
    expect((makeRepo(Books as unknown as PluralClass<unknown>) as unknown as { entityName: string }).entityName).toBe('bookshop.Books');
  });

  it('is the namespace-qualified name for Authors', () => {
    expect((makeRepo(Authors as unknown as PluralClass<unknown>) as unknown as { entityName: string }).entityName).toBe('bookshop.Authors');
  });

  it('is the namespace-qualified name for Genres', () => {
    expect((makeRepo(Genres as unknown as PluralClass<unknown>) as unknown as { entityName: string }).entityName).toBe('bookshop.Genres');
  });

  it('is the namespace-qualified name for Chapters', () => {
    expect((makeRepo(Chapters as unknown as PluralClass<unknown>) as unknown as { entityName: string }).entityName).toBe('bookshop.Chapters');
  });

  it('uses the class name as-is when it is service-qualified', () => {
    const ServiceEntity = class extends Array {} as unknown as PluralClass<unknown>;
    Object.defineProperty(ServiceEntity, 'name', { value: 'BookshopService.Books' });
    expect((makeRepo(ServiceEntity) as unknown as { entityName: string }).entityName).toBe('BookshopService.Books');
  });
});

// ---------------------------------------------------------------------------
// queryApi — dispatch target selection (Service/Transaction/cds.db).
// ---------------------------------------------------------------------------

describe('queryApi dispatch', () => {
  it('routes reads through the provided queryApi, not cds.db', async () => {
    const fakeApi = { run: vi.fn().mockResolvedValue([{ ID: 1 }]) };
    const repo = new TypedCQL<Book>(Books as unknown as PluralClass<Book>, fakeApi as never);
    const result = await repo.get();
    expect(fakeApi.run).toHaveBeenCalledTimes(1);
    expect(mockCdsDb.run).not.toHaveBeenCalled();
    expect(result).toEqual([{ ID: 1 }]);
  });

  it('falls back to cds.db.run when no queryApi is provided', async () => {
    const fakeApi = { run: vi.fn() };
    mockCdsDb.run.mockResolvedValue([]);
    await new TypedCQL<Book>(Books as unknown as PluralClass<Book>).get();
    expect(mockCdsDb.run).toHaveBeenCalledTimes(1);
    expect(fakeApi.run).not.toHaveBeenCalled();
  });

  it('routes writes through the provided queryApi (insert)', async () => {
    const fakeApi = { run: vi.fn().mockResolvedValue([]) };
    const repo = new TypedCQL<Book>(Books as unknown as PluralClass<Book>, fakeApi as never);
    await repo.insert({ ID: 1, title: 'X' });
    expect(fakeApi.run).toHaveBeenCalledTimes(1);
    expect(mockCdsDb.run).not.toHaveBeenCalled();
  });

  it('routes deletes through the provided queryApi', async () => {
    const fakeApi = { run: vi.fn().mockResolvedValue(undefined) };
    const repo = new TypedCQL<Book>(Books as unknown as PluralClass<Book>, fakeApi as never);
    await repo.deleteByPK(1);
    expect(fakeApi.run).toHaveBeenCalledTimes(1);
    expect(mockCdsDb.run).not.toHaveBeenCalled();
  });

  it('returns the value produced by queryApi.run', async () => {
    const rows = [{ ID: 7, title: 'Seven' }];
    const fakeApi = { run: vi.fn().mockResolvedValue(rows) };
    const repo = new TypedCQL<Book>(Books as unknown as PluralClass<Book>, fakeApi as never);
    expect(await repo.getByPK(7)).toEqual(rows);
  });
});


// ---------------------------------------------------------------------------
// get — limit behaviour (defers to CAP; no default limit)
// ---------------------------------------------------------------------------

describe('get limit behaviour', () => {
  it('does not apply a limit when none is provided (defers to CAP)', async () => {
    mockCdsDb.run.mockResolvedValue([]);
    const limitSpy = vi.spyOn(queries.selectQuery, 'limit' as never);
    await makeBookRepo().get();
    expect(limitSpy).not.toHaveBeenCalled();
  });

  it('applies the caller-supplied limit', async () => {
    mockCdsDb.run.mockResolvedValue([]);
    const limitSpy = vi.spyOn(queries.selectQuery, 'limit' as never);
    await makeBookRepo().get({ limit: 10 });
    expect(limitSpy).toHaveBeenCalledWith(10, undefined);
  });

  it('applies the caller-supplied limit together with skip', async () => {
    mockCdsDb.run.mockResolvedValue([]);
    const limitSpy = vi.spyOn(queries.selectQuery, 'limit' as never);
    await makeBookRepo().get({ limit: 10, skip: 5 });
    expect(limitSpy).toHaveBeenCalledWith(10, 5);
  });
});

// ---------------------------------------------------------------------------
// getOne — pins the exact undefined return, not just falsy.
// ---------------------------------------------------------------------------

describe('getOne', () => {
  it('returns undefined when no row matches', async () => {
    mockCdsDb.run.mockResolvedValue([]);
    expect(await makeBookRepo().getOne({ where: { ID: 99 } })).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// insert edge cases
// ---------------------------------------------------------------------------

describe('insert', () => {
  it('short-circuits an empty array without hitting the db', async () => {
    const result = await makeBookRepo().insert([]);
    expect(result.affectedRows).toBe(0);
    expect([...result]).toEqual([]);
    expect(mockCdsDb.run).not.toHaveBeenCalled();
  });

  it('returns the runtime InsertResult unchanged', async () => {
    const fake = Object.assign([{ ID: 1 }], { affectedRows: 1, results: [{ ID: 1 }] });
    mockCdsDb.run.mockResolvedValue(fake);
    expect(await makeBookRepo().insert({ ID: 1 })).toBe(fake);
  });
});
