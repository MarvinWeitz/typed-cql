/**
 * Integration tests for TypedCQL against a real in-memory SQLite CAP database.
 *
 * cds.test() bootstraps the CAP project at src/test/cap-project with an in-memory
 * SQLite database, deploys the schema, and seeds data from the CSV files under
 * src/test/cap-project/db/data/. Each test suite resets the database to the
 * seeded state so tests remain independent.
 *
 * These tests verify that the queries produced by TypedCQL actually return
 * the correct data — something the unit tests cannot do.
 */

import path from 'node:path';
import cds from '@sap/cds';
import { describe, it, expect, beforeEach, beforeAll } from 'vitest';
import { Author, Authors, Book, Books, BookTranslation, BookTranslations, Chapter, Chapters, Genre, Genres } from './@cds-models/bookshop';
import { Books as ServiceBooks } from './@cds-models/BookshopService';
import { TypedCQL } from '../TypedCQL';

const project = path.resolve(import.meta.dirname, 'cap-project');

const test = cds.test(project);

beforeEach(async () => {
  await test.data.reset();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const books            = () => new TypedCQL(Books);
const authors          = () => new TypedCQL(Authors);
const genres           = () => new TypedCQL(Genres);
const chapters         = () => new TypedCQL(Chapters);
const bookTranslations = () => new TypedCQL(BookTranslations);

// ---------------------------------------------------------------------------
// get
// ---------------------------------------------------------------------------

describe('get', () => {
  it('returns all seeded books', async () => {
    expect(await books().get()).toHaveLength(4);
  });

  it('filters by a scalar field', async () => {
    const result = await books().get({ where: { stock: 3 } });
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('The Left Hand of Darkness');
  });

  it('filters by foreign key', async () => {
    const result = await books().get({ where: { author_ID: 1 } });
    expect(result).toHaveLength(2);
    expect(result.map(b => b.title)).toEqual(expect.arrayContaining(['Dune', 'Dune Messiah']));
  });

  it('returns only requested scalar columns', async () => {
    const result = await books().get({ columns: ['ID', 'title'] });
    expect(result[0]).toHaveProperty('ID');
    expect(result[0]).toHaveProperty('title');
    expect(result[0]).not.toHaveProperty('stock');
  });

  it('flattens a dot-path column into a joined key', async () => {
    const result = await books().get({ columns: ['ID', 'author.name'], where: { ID: 1 } });
    expect(result[0]).toHaveProperty('ID', 1);
    expect(result[0]).toHaveProperty('author_name', 'Frank Herbert');
    expect(result[0]).not.toHaveProperty('author');
    expect(result[0]).not.toHaveProperty('stock');
  });

  it('supports multiple dot-path columns from the same association', async () => {
    const result = await books().get({ columns: ['ID', 'author.name', 'author.ID'], where: { ID: 1 } });
    expect(result[0]).toHaveProperty('author_name', 'Frank Herbert');
    expect(result[0]).toHaveProperty('author_ID', 1);
  });

  it('mixes scalar and dot-path columns', async () => {
    const result = await books().get({ columns: ['title', 'author.name'], where: { ID: 1 } });
    expect(result[0]).toHaveProperty('title', 'Dune');
    expect(result[0]).toHaveProperty('author_name', 'Frank Herbert');
    expect(result[0]).not.toHaveProperty('ID');
  });

  it('getOne flattens a dot-path column', async () => {
    const result = await books().getOne({ columns: ['ID', 'author.name'], where: { ID: 1 } });
    expect(result).toHaveProperty('author_name', 'Frank Herbert');
    expect(result).not.toHaveProperty('author');
  });

  it('orders results by a single column', async () => {
    const result = await books().get({ orderBy: 'stock asc' });
    const stocks = result.map(b => b.stock);
    expect(stocks).toEqual([...stocks].sort((a, b) => (a ?? 0) - (b ?? 0)));
  });

  it('orders results by multiple columns', async () => {
    const result = await books().get({ orderBy: ['author_ID asc', 'stock desc'] });
    for (let i = 1; i < result.length; i++) {
      const prev = result[i - 1];
      const curr = result[i];
      if (prev.author_ID === curr.author_ID) {
        expect(curr.stock ?? 0).toBeLessThanOrEqual(prev.stock ?? 0);
      } else {
        expect(curr.author_ID ?? 0).toBeGreaterThanOrEqual(prev.author_ID ?? 0);
      }
    }
  });

  it('applies limit and skip for pagination', async () => {
    const all  = await books().get({ orderBy: 'ID asc' });
    const page = await books().get({ orderBy: 'ID asc', limit: 2, skip: 2 });
    expect(page).toHaveLength(2);
    expect(page[0].ID).toBe(all[2].ID);
  });

  it('rejects skip without limit instead of ignoring it', async () => {
    await expect(books().get({ skip: 2 })).rejects.toThrow(/`skip` needs `limit`/);
  });

  it('returns empty array when nothing matches', async () => {
    expect(await books().get({ where: { stock: 999 } })).toEqual([]);
  });

  it('filters self-referential entity by parent_ID', async () => {
    const result = await genres().get({ where: { parent_ID: 1 } });
    expect(result).toHaveLength(2);
    expect(result.map(g => g.name)).toEqual(expect.arrayContaining(['Science Fiction', 'Fantasy']));
  });

  it('filters composition children by FK', async () => {
    expect(await chapters().get({ where: { book_ID: 1 } })).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// getOne
// ---------------------------------------------------------------------------

describe('getOne', () => {
  it('returns the first matching row', async () => {
    const result = await books().getOne({ where: { title: 'Dune' } });
    expect(result?.ID).toBe(1);
    expect(result?.stock).toBe(10);
  });

  it('returns undefined when nothing matches', async () => {
    expect(await books().getOne({ where: { title: 'Non-existent' } })).toBeUndefined();
  });

  it('returns exactly one row even when multiple match', async () => {
    const result = await books().getOne({ where: { author_ID: 1 } });
    expect(result?.author_ID).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// getByPK
// ---------------------------------------------------------------------------

describe('getByPK', () => {
  it('returns the correct row by numeric key', async () => {
    expect((await books().getByPK(3))?.title).toBe('Foundation');
  });

  it('returns the correct author by numeric key', async () => {
    expect((await authors().getByPK(2))?.name).toBe('Isaac Asimov');
  });

  it('returns undefined for a key that does not exist', async () => {
    expect(await books().getByPK(999)).toBeUndefined();
  });

  it('returns the correct row by composite key object', async () => {
    const result = await bookTranslations().getByPK({ book_ID: 1, locale: 'en' });
    expect(result?.summary).toBe('Paul Atreides leads a desert people');
  });

  it('returns undefined for a composite key that does not exist', async () => {
    expect(await bookTranslations().getByPK({ book_ID: 999, locale: 'en' })).toBeUndefined();
  });

  it('inlines associations when expand is provided', async () => {
    const result = await books().getByPK(1, [{ ref: ['author'], expand: ['*'] }]);
    expect((result as any)?.author?.name).toBe('Frank Herbert');
  });
});

// ---------------------------------------------------------------------------
// expand (association navigation)
// ---------------------------------------------------------------------------

describe('expand', () => {
  it('get with expand inlines the association', async () => {
    const result = await books().get({ expand: [{ ref: ['author'], expand: ['*'] }] });
    expect(result).toHaveLength(4);
    expect((result[0] as any).author).toBeDefined();
    expect(typeof (result[0] as any).author.name).toBe('string');
  });

  it('get with expand and where filters correctly', async () => {
    const result = await books().get({
      where: { ID: 1 },
      expand: [{ ref: ['author'], expand: ['*'] }],
    });
    expect(result).toHaveLength(1);
    expect((result[0] as any).author.name).toBe('Frank Herbert');
  });

  it('get with expand on a to-many association inlines chapters', async () => {
    const result = await books().get({
      where: { ID: 1 },
      expand: [{ ref: ['chapters'], expand: ['*'] }],
    });
    expect(Array.isArray((result[0] as any).chapters)).toBe(true);
    expect((result[0] as any).chapters.length).toBeGreaterThan(0);
  });

  it('getOne with expand returns a single row with inlined association', async () => {
    const result = await books().getOne({
      where: { ID: 1 },
      expand: [{ ref: ['author'], expand: ['*'] }],
    });
    expect((result as any)?.author?.name).toBe('Frank Herbert');
  });

  it('getOne with expand returns undefined when nothing matches', async () => {
    const result = await books().getOne({
      where: { ID: 999 },
      expand: [{ ref: ['author'], expand: ['*'] }],
    });
    expect(result).toBeUndefined();
  });

  it('nested expand: book → author → author.books', async () => {
    const result = await books().getOne({
      where: { ID: 1 },
      expand: [{ ref: ['author'], expand: [{ ref: ['books'], expand: ['*'] }] }],
    });
    const authorBooks = (result as any)?.author?.books;
    expect(Array.isArray(authorBooks)).toBe(true);
    expect(authorBooks.length).toBe(2);
    expect(authorBooks.map((b: any) => b.title)).toEqual(
      expect.arrayContaining(['Dune', 'Dune Messiah'])
    );
  });

  it('nested expand: get all books with author.books', async () => {
    const result = await books().get({
      expand: [{ ref: ['author'], expand: [{ ref: ['books'], expand: ['*'] }] }],
    });
    expect(result).toHaveLength(4);
    // Every row must have author.books as an array
    for (const row of result as any[]) {
      expect(Array.isArray(row.author?.books)).toBe(true);
    }
  });

  it('nested expand with multiple top-level associations', async () => {
    const result = await books().getOne({
      where: { ID: 1 },
      expand: [
        { ref: ['author'], expand: ['*'] },
        { ref: ['chapters'], expand: ['*'] },
      ],
    });
    expect((result as any)?.author?.name).toBe('Frank Herbert');
    expect(Array.isArray((result as any)?.chapters)).toBe(true);
  });

  it('getByPK with nested expand inlines two levels', async () => {
    const result = await books().getByPK(1, [
      { ref: ['author'], expand: [{ ref: ['books'], expand: ['*'] }] },
    ]);
    expect(Array.isArray((result as any)?.author?.books)).toBe(true);
    expect((result as any)?.author?.books.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// search
// ---------------------------------------------------------------------------

const dbKind = (cds.requires as any)?.db?.kind ?? 'sqlite';
const itOnHana = dbKind === 'hana' ? it : it.skip;

describe('search', () => {
  it('matches rows containing the term in any searchable column', async () => {
    const result = await books().get({ search: 'Dune' });
    expect(result.map(b => b.title)).toEqual(
      expect.arrayContaining(['Dune', 'Dune Messiah'])
    );
  });

  it('is case-insensitive', async () => {
    const lower = await books().get({ search: 'dune' });
    const upper = await books().get({ search: 'Dune' });
    expect(lower.map(b => b.ID).sort()).toEqual(upper.map(b => b.ID).sort());
  });

  it('returns empty array when term does not match', async () => {
    expect(await books().get({ search: 'zzznomatch' })).toEqual([]);
  });

  it('combines with where (ANDed)', async () => {
    const result = await books().get({ search: 'Dune', where: { author_ID: 1 } });
    expect(result.every(b => b.author_ID === 1)).toBe(true);
    expect(result.map(b => b.title)).toEqual(
      expect.arrayContaining(['Dune', 'Dune Messiah'])
    );
  });

  it('combines with columns — result is projected', async () => {
    const result = await books().get({ search: 'Dune', columns: ['ID', 'title'] });
    expect(result.length).toBeGreaterThan(0);
    expect(result[0]).toHaveProperty('ID');
    expect(result[0]).toHaveProperty('title');
    expect(result[0]).not.toHaveProperty('stock');
  });

  it('combines with limit', async () => {
    const result = await books().get({ search: 'Dune', limit: 1 });
    expect(result).toHaveLength(1);
  });

  it('getOne with search returns the first matching row', async () => {
    const result = await books().getOne({ search: 'Foundation' });
    expect(result?.title).toBe('Foundation');
  });

  it('getOne with search returns undefined when nothing matches', async () => {
    expect(await books().getOne({ search: 'zzznomatch' })).toBeUndefined();
  });

  // Multi-term search ORs the terms — SQLite adapter only supports a single
  // $search value; this test runs only against HANA.
  itOnHana('multi-term search matches rows containing any of the terms', async () => {
    const result = await books().get({ search: ['Dune', 'Foundation'] });
    expect(result.map(b => b.title)).toEqual(
      expect.arrayContaining(['Dune', 'Dune Messiah', 'Foundation'])
    );
  });

  itOnHana('multi-term search combined with where filters correctly', async () => {
    const result = await books().get({ search: ['Dune', 'Foundation'], where: { author_ID: 1 } });
    expect(result.every(b => b.author_ID === 1)).toBe(true);
    expect(result.map(b => b.title)).toEqual(
      expect.arrayContaining(['Dune', 'Dune Messiah'])
    );
  });
});

// ---------------------------------------------------------------------------
// distinct
// ---------------------------------------------------------------------------

describe('distinct', () => {
  it('deduplicates rows with the same projected value', async () => {
    // All 4 books belong to genre_ID 2 — projecting only that column without
    // distinct would return 4 rows; with distinct it returns 1.
    const result = await books().get({ distinct: true, columns: ['genre_ID'] });
    expect(result).toHaveLength(1);
  });

  it('without distinct returns one row per book', async () => {
    const result = await books().get({ columns: ['genre_ID'] });
    expect(result).toHaveLength(4);
  });

  it('distinct with where still filters correctly', async () => {
    const result = await books().get({ distinct: true, columns: ['author_ID'], where: { author_ID: 1 } });
    expect(result).toHaveLength(1);
    expect((result[0] as any).author_ID).toBe(1);
  });

  it('getOne with distinct returns a single row', async () => {
    const result = await books().getOne({ distinct: true, columns: ['genre_ID'] });
    expect(result).not.toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// localized
// ---------------------------------------------------------------------------

describe('localized', () => {
  it('returns default-locale titles without localized flag', async () => {
    const result = await books().get({ where: { ID: 1 } });
    expect(result[0].title).toBe('Dune');
  });

  it('returns translated title when locale is set to de', async () => {
    const prev = cds.context;
    cds.context = { locale: 'de' } as any;
    try {
      const result = await books().get({ localized: true, where: { ID: 1 } });
      expect(result[0].title).toBe('Dune - Der Wüstenplanet');
    } finally {
      cds.context = prev;
    }
  });

  it('falls back to default locale when no translation exists for the locale', async () => {
    const prev = cds.context;
    cds.context = { locale: 'fr' } as any;
    try {
      const result = await books().get({ localized: true, where: { ID: 1 } });
      expect(result[0].title).toBe('Dune');
    } finally {
      cds.context = prev;
    }
  });

  it('getOne returns translated title', async () => {
    const prev = cds.context;
    cds.context = { locale: 'de' } as any;
    try {
      const result = await books().getOne({ localized: true, where: { ID: 1 } });
      expect(result?.title).toBe('Dune - Der Wüstenplanet');
    } finally {
      cds.context = prev;
    }
  });
});

// ---------------------------------------------------------------------------
// groupBy / having
// ---------------------------------------------------------------------------

describe('groupBy', () => {
  it('groups by a single column', async () => {
    const result = await books().get({ groupBy: 'author_ID', columns: ['author_ID'] });
    const authorIds = result.map((r: any) => r.author_ID).sort();
    expect(authorIds).toEqual([1, 2, 3]);
  });

  it('groups by multiple columns', async () => {
    const result = await books().get({ groupBy: ['author_ID', 'genre_ID'], columns: ['author_ID', 'genre_ID'] });
    expect(result.length).toBeGreaterThan(0);
    // Each author_ID+genre_ID combination is unique in the result
    const keys = result.map((r: any) => `${r.author_ID}:${r.genre_ID}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('having filters groups', async () => {
    // author_ID 1 has 2 books; filter to only groups with more than 1 book
    const result = await books().get({
      groupBy: 'author_ID',
      columns: ['author_ID'],
      having: { author_ID: 1 },
    });
    expect(result).toHaveLength(1);
    expect((result[0] as any).author_ID).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// inline
// ---------------------------------------------------------------------------

describe('inline', () => {
  it('merges association fields into the parent row', async () => {
    const result = await books().get({
      inline: [{ ref: ['author'], inline: ['*'] }],
      where: { ID: 1 },
    });
    expect(result[0]).toHaveProperty('author_name', 'Frank Herbert');
    expect(result[0]).not.toHaveProperty('author');
  });

  it('inlines multiple associations', async () => {
    const result = await books().get({
      inline: [
        { ref: ['author'], inline: ['*'] },
        { ref: ['genre'], inline: ['*'] },
      ],
      where: { ID: 1 },
    });
    expect(result[0]).toHaveProperty('author_name', 'Frank Herbert');
    expect(result[0]).toHaveProperty('genre_name');
  });

  it('getOne with inline returns merged fields', async () => {
    const result = await books().getOne({
      inline: [{ ref: ['author'], inline: ['*'] }],
      where: { ID: 1 },
    });
    expect(result).toHaveProperty('author_name', 'Frank Herbert');
  });
});

// ---------------------------------------------------------------------------
// forUpdate / forShareLock
// SQLite silently ignores locking clauses (returns empty SQL), so these tests
// only verify that the query executes without error and returns correct data.
// Lock contention behaviour is only enforced on HANA / PostgreSQL.
// ---------------------------------------------------------------------------

describe('forUpdate', () => {
  it('executes without error and returns all rows', async () => {
    const result = await books().get({ forUpdate: true });
    expect(result).toHaveLength(4);
  });

  it('accepts wait option', async () => {
    const result = await books().get({ forUpdate: { wait: 5 } });
    expect(result).toHaveLength(4);
  });

  it('accepts ignoreLocked option', async () => {
    const result = await books().get({ forUpdate: { ignoreLocked: true } });
    expect(result).toHaveLength(4);
  });

  it('combines with where', async () => {
    const result = await books().get({ forUpdate: true, where: { ID: 1 } });
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Dune');
  });

  it('getOne with forUpdate returns a single row', async () => {
    const result = await books().getOne({ forUpdate: true, where: { ID: 1 } });
    expect(result?.title).toBe('Dune');
  });
});

// ---------------------------------------------------------------------------
// count
// ---------------------------------------------------------------------------

describe('count', () => {
  it('returns the total row count', async () => {
    expect(await books().count()).toBe(4);
  });

  it('counts rows matching a where clause', async () => {
    expect(await books().count({ author_ID: 1 })).toBe(2);
  });

  it('returns 0 when nothing matches', async () => {
    expect(await books().count({ stock: 999 })).toBe(0);
  });

  it('counts composition children', async () => {
    expect(await chapters().count({ book_ID: 1 })).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// getOr
// ---------------------------------------------------------------------------

describe('getOr', () => {
  it('returns all rows when branches and baseWhere are empty', async () => {
    expect(await books().getOr({ branches: [] })).toHaveLength(4);
  });

  it('applies baseWhere alone when branches is empty', async () => {
    const result = await books().getOr({ branches: [], baseWhere: { author_ID: 1 } });
    expect(result).toHaveLength(2);
    expect(result.every(b => b.author_ID === 1)).toBe(true);
  });

  it('returns rows matching any branch', async () => {
    const result = await books().getOr({ branches: [{ author_ID: 1 }, { author_ID: 3 }] });
    expect(result).toHaveLength(3);
    expect(result.map(b => b.author_ID)).toEqual(expect.arrayContaining([1, 1, 3]));
  });

  it('applies baseWhere across all branches', async () => {
    const result = await books().getOr({
      branches: [{ author_ID: 1 }, { author_ID: 2 }],
      baseWhere: { genre_ID: 2 },
    });
    expect(result).toHaveLength(3);
  });

  it('keeps baseWhere when a branch filters on the same column', async () => {
    const result = await books().getOr({
      branches: [{ author_ID: 1 }, { author_ID: 2 }],
      baseWhere: { author_ID: 3 },
    });
    expect(result).toEqual([]);
  });

  it('ANDs every column of a branch and the baseWhere', async () => {
    const result = await books().getOr({
      branches: [{ author_ID: 1, stock: 10 }, { ID: 3 }],
      baseWhere: { genre_ID: 2 },
    });
    expect(result.map(b => b.ID).sort()).toEqual([1, 3]);
  });

  it('treats an empty branch as matching every row of baseWhere', async () => {
    expect(await books().getOr({ branches: [{}, { ID: 1 }] })).toHaveLength(4);
    const result = await books().getOr({ branches: [{ ID: 1 }, {}], baseWhere: { author_ID: 1 } });
    expect(result.map(b => b.ID).sort()).toEqual([1, 2]);
  });

  it('supports in-lists and operator objects in branches', async () => {
    const result = await books().getOr({ branches: [{ ID: [1, 2] }, { stock: { '<': 4 } }] });
    expect(result.map(b => b.ID).sort()).toEqual([1, 2, 4]);
  });
});

// ---------------------------------------------------------------------------
// insert
// ---------------------------------------------------------------------------

describe('insert', () => {
  it('inserts a single row and it is retrievable', async () => {
    await books().insert({ ID: 10, title: 'Children of Dune', stock: 7, author_ID: 1, genre_ID: 2 });
    const result = await books().getByPK(10);
    expect(result?.title).toBe('Children of Dune');
    expect(result?.stock).toBe(7);
  });

  it('inserts multiple rows at once', async () => {
    await books().insert([
      { ID: 11, title: 'God Emperor of Dune', stock: 4, author_ID: 1, genre_ID: 2 },
      { ID: 12, title: 'Heretics of Dune',    stock: 2, author_ID: 1, genre_ID: 2 },
    ]);
    expect(await books().count()).toBe(6);
  });

  it('inserts a new author', async () => {
    await authors().insert({ ID: 10, name: 'Arthur C. Clarke', dateOfBirth: '1917-12-16' });
    expect((await authors().getByPK(10))?.name).toBe('Arthur C. Clarke');
  });

  it('inserts using columns + single value row', async () => {
    await books().insert(['ID', 'title', 'stock', 'author_ID', 'genre_ID'], [10, 'Children of Dune', 7, 1, 2]);
    expect((await books().getByPK(10))?.title).toBe('Children of Dune');
  });

  it('inserts using columns + multiple value rows', async () => {
    await books().insert(
      ['ID', 'title', 'stock', 'author_ID', 'genre_ID'],
      [[11, 'God Emperor of Dune', 4, 1, 2], [12, 'Heretics of Dune', 2, 1, 2]],
    );
    expect(await books().count()).toBe(6);
  });

  it('returns CAP\'s InsertResult with affectedRows and inserted keys', async () => {
    const result = await books().insert([
      { ID: 11, title: 'God Emperor of Dune', stock: 4, author_ID: 1, genre_ID: 2 },
      { ID: 12, title: 'Heretics of Dune', stock: 2, author_ID: 1, genre_ID: 2 },
    ]);
    expect(result.affectedRows).toBe(2);
    expect([...result]).toEqual([{ ID: 11 }, { ID: 12 }]);
  });

  it('short-circuits an empty array to an empty InsertResult', async () => {
    const result = await books().insert([]);
    expect(result.affectedRows).toBe(0);
    expect([...result]).toEqual([]);
    expect(await books().count()).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// upsert
// ---------------------------------------------------------------------------

describe('upsert', () => {
  it('inserts when the key does not exist', async () => {
    await books().upsert({ ID: 20, title: 'Chapterhouse: Dune', stock: 6, author_ID: 1, genre_ID: 2 });
    expect((await books().getByPK(20))?.title).toBe('Chapterhouse: Dune');
  });

  it('updates when the key already exists', async () => {
    await books().upsert({ ID: 1, title: 'Dune', stock: 99, author_ID: 1, genre_ID: 2 });
    expect((await books().getByPK(1))?.stock).toBe(99);
  });

  it('upserts multiple records', async () => {
    await books().upsert([
      { ID: 1, title: 'Dune', stock: 50, author_ID: 1, genre_ID: 2 },
      { ID: 30, title: 'New Book', stock: 1, author_ID: 2, genre_ID: 2 },
    ]);
    expect((await books().getByPK(1))?.stock).toBe(50);
    expect((await books().getByPK(30))?.title).toBe('New Book');
  });

  it('upserts using columns + single value row', async () => {
    await books().upsert(['ID', 'title', 'stock', 'author_ID', 'genre_ID'], [20, 'Chapterhouse: Dune', 6, 1, 2]);
    expect((await books().getByPK(20))?.title).toBe('Chapterhouse: Dune');
  });

  it('upserts using columns + multiple value rows', async () => {
    await books().upsert(
      ['ID', 'title', 'stock', 'author_ID', 'genre_ID'],
      [[1, 'Dune', 50, 1, 2], [30, 'New Book', 1, 2, 2]],
    );
    expect((await books().getByPK(1))?.stock).toBe(50);
    expect((await books().getByPK(30))?.title).toBe('New Book');
  });

  it('returns the number of affected rows', async () => {
    const affected = await books().upsert([
      { ID: 1, title: 'Dune', stock: 50, author_ID: 1, genre_ID: 2 },
      { ID: 30, title: 'New Book', stock: 1, author_ID: 2, genre_ID: 2 },
    ]);
    expect(affected).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// update
// ---------------------------------------------------------------------------

describe('update', () => {
  it('updates matching rows', async () => {
    await books().update({ ID: 1 }, { stock: 0 });
    expect((await books().getByPK(1))?.stock).toBe(0);
  });

  it('does not affect non-matching rows', async () => {
    await books().update({ ID: 1 }, { stock: 0 });
    expect((await books().get({ where: { stock: 5 } })).some(b => b.ID === 2)).toBe(true);
  });

  it('supports QBE decrement operator', async () => {
    const before = (await books().getByPK(1))?.stock ?? 0;
    await books().update({ ID: 1 }, { stock: { '-=': 3 } });
    expect((await books().getByPK(1))?.stock).toBe(before - 3);
  });

  it('supports QBE increment operator', async () => {
    const before = (await books().getByPK(1))?.stock ?? 0;
    await books().update({ ID: 1 }, { stock: { '+=': 5 } });
    expect((await books().getByPK(1))?.stock).toBe(before + 5);
  });

  it('returns the number of updated rows', async () => {
    expect(await books().update({ author_ID: 1 }, { stock: 0 })).toBe(2);
    expect(await books().update({ ID: 999 }, { stock: 0 })).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// delete
// ---------------------------------------------------------------------------

describe('delete', () => {
  it('deletes matching rows by where clause', async () => {
    await books().delete({ ID: 1 });
    expect(await books().getByPK(1)).toBeUndefined();
    expect(await books().count()).toBe(3);
  });

  it('deletes by numeric primary key', async () => {
    await books().deleteByPK(1);
    expect(await books().getByPK(1)).toBeUndefined();
    expect(await books().count()).toBe(3);
  });

  it('deletes by string primary key', async () => {
    await authors().insert({ ID: 10, name: 'Test Author' });
    await authors().deleteByPK(10);
    expect(await authors().getByPK(10)).toBeUndefined();
  });

  it('deletes all rows matching a where clause', async () => {
    await books().delete({ author_ID: 1 });
    expect(await books().count({ author_ID: 1 })).toBe(0);
    expect(await books().count()).toBe(2);
  });

  it('deletes composition children by FK', async () => {
    await chapters().delete({ book_ID: 1 });
    expect(await chapters().count({ book_ID: 1 })).toBe(0);
    expect(await chapters().count({ book_ID: 2 })).toBe(1);
  });

  it('deletes by composite primary key object', async () => {
    await bookTranslations().deleteByPK({ book_ID: 1, locale: 'en' });
    expect(await bookTranslations().getByPK({ book_ID: 1, locale: 'en' })).toBeUndefined();
    expect(await bookTranslations().count({ book_ID: 1 })).toBe(1);
  });

  it('returns the number of deleted rows', async () => {
    expect(await books().delete({ author_ID: 1 })).toBe(2);
    expect(await books().deleteByPK(999)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// queryApi — routing through a connected service vs. direct cds.db
// ---------------------------------------------------------------------------

describe('queryApi (service routing)', () => {
  // The cds-typer class generated for the service projection carries the
  // service-qualified name `BookshopService.Books`.

  let srv: Awaited<ReturnType<typeof cds.connect.to>>;

  beforeAll(async () => {
    srv = await cds.connect.to('BookshopService');
  });

  const viaService = () => new TypedCQL(ServiceBooks, srv);

  it('fires the after-READ handler for queries routed through the service', async () => {
    const rows = await viaService().get({ where: { ID: 1 } });
    expect(rows).toHaveLength(1);
    expect((rows[0] as Record<string, unknown>).readByService).toBe(true);
  });

  it('does not fire service handlers for direct cds.db queries', async () => {
    const rows = await books().get({ where: { ID: 1 } });
    expect(rows).toHaveLength(1);
    expect((rows[0] as Record<string, unknown>).readByService).toBeUndefined();
  });

  it('fires the after-READ handler on getOne routed through the service', async () => {
    const row = await viaService().getOne({ where: { ID: 1 } });
    expect((row as Record<string, unknown>).readByService).toBe(true);
  });

  it('fires the before-CREATE handler for inserts routed through the service', async () => {
    await viaService().insert({ ID: 60, stock: 1, author_ID: 1, genre_ID: 2 });
    // Read back directly from the db (no handler) to observe the default the
    // service's before-CREATE handler applied.
    const row = await books().getByPK(60);
    expect(row?.title).toBe('Untitled (via service)');
  });

  it('writes routed through the service are visible via the shared db', async () => {
    await viaService().insert({ ID: 61, title: 'Service Write', stock: 2, author_ID: 1, genre_ID: 2 });
    expect((await books().getByPK(61))?.title).toBe('Service Write');
  });

  it('count routed through the service returns correct totals', async () => {
    expect(await viaService().count()).toBe(await books().count());
  });

  it('accepts a service transaction (srv.tx) as the queryApi', async () => {
    await srv.tx(async (tx) => {
      const repo = new TypedCQL(ServiceBooks, tx);
      const rows = await repo.get({ where: { ID: 1 } });
      expect((rows[0] as Record<string, unknown>).readByService).toBe(true);
    });
  });
});

