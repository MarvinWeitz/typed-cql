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
import { Authors, Books, BookTranslations, Chapters, Covers, Currencies, Genres, Reviews, Settings } from './@cds-models/bookshop';
import { Books as AdminBooks } from './@cds-models/AdminService';
import { Books as ServiceBooks, Currencies as ServiceCurrencies, Drafts } from './@cds-models/BookshopService';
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
const currencies       = () => new TypedCQL(Currencies);
const reviews          = () => new TypedCQL(Reviews);
const covers           = () => new TypedCQL(Covers);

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

  it('orders results by a dot-path through an association', async () => {
    const result = await books().get({ columns: ['ID', 'author.name'], orderBy: 'author.name desc' });
    const names = result.map(b => b.author_name);
    expect(names).toEqual([...names].sort().reverse());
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

  it('returns null for a path through an empty association', async () => {
    await books().insert({ ID: 10, title: 'Beowulf' });
    expect(await books().get({ columns: ['author.ID', 'author.name'], where: { ID: 10 } })).toEqual([{ author_ID: null, author_name: null }]);
  });

  it('returns no associations unless they are expanded', async () => {
    expect(await books().getByPK(1)).not.toHaveProperty('author');
  });

  it('reads every column for an empty columns list, as CAP does', async () => {
    expect(await books().get({ columns: [], where: { ID: 1 } })).toEqual(await books().get({ where: { ID: 1 } }));
  });

  it('reads Map and many columns', async () => {
    const cover = { ID: 1, meta: { artist: 'Schoenherr' }, sizes: [{ width: 2, height: 3 }], tags: ['desert'] };
    await covers().insert(cover);
    expect(await covers().get({ columns: ['ID', 'meta', 'sizes', 'tags'] })).toEqual([cover]);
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

  it('finds a row by a plain key that is not named ID', async () => {
    expect((await currencies().getByPK('EUR'))?.name).toBe('Euro');
    expect((await currencies().getByPK({ code: 'USD' }))?.name).toBe('US Dollar');
  });

  it('finds a row whose key contains an association', async () => {
    expect((await reviews().getByPK({ book_ID: 1, reviewer: 'ben' }))?.stars).toBe(4);
  });

  it('rejects an incomplete key instead of returning some row', async () => {
    // @ts-expect-error the types reject it as well
    await expect(bookTranslations().getByPK({ book_ID: 1 })).rejects.toThrow('{ book_ID, locale }');
    // @ts-expect-error the types reject it as well
    await expect(books().getByPK(undefined)).rejects.toThrow('{ ID }');
  });

  it('inlines associations when expand is provided', async () => {
    const result = await books().getByPK(1, [{ ref: ['author'], expand: ['*'] }]);
    expect(result?.author?.name).toBe('Frank Herbert');
  });
});

// ---------------------------------------------------------------------------
// expand (association navigation)
// ---------------------------------------------------------------------------

describe('expand', () => {
  it('get with expand inlines the association', async () => {
    const result = await books().get({ expand: [{ ref: ['author'], expand: ['*'] }] });
    expect(result).toHaveLength(4);
    for (const row of result) expect(typeof row.author?.name).toBe('string');
  });

  it('get with expand and where filters correctly', async () => {
    const result = await books().get({
      where: { ID: 1 },
      expand: [{ ref: ['author'], expand: ['*'] }],
    });
    expect(result).toHaveLength(1);
    expect(result[0].author?.name).toBe('Frank Herbert');
  });

  it('is null for a book without the association', async () => {
    await books().insert({ ID: 10, title: 'Beowulf' });
    const result = await books().getByPK(10, { ref: ['author'], expand: ['*'] });
    expect(result?.author).toBeNull();
  });

  it('get with expand on a to-many association inlines chapters', async () => {
    const [book] = await books().get({
      where: { ID: 1 },
      expand: [{ ref: ['chapters'], expand: ['*'] }],
    });
    expect(book.chapters).toHaveLength(3);
    expect(book.chapters.map(chapter => chapter.title)).toContain('Book One: Dune');
  });

  it('getOne with expand returns a single row with inlined association', async () => {
    const result = await books().getOne({
      where: { ID: 1 },
      expand: [{ ref: ['author'], expand: ['*'] }],
    });
    expect(result?.author?.name).toBe('Frank Herbert');
  });

  it('getOne with expand returns undefined when nothing matches', async () => {
    const result = await books().getOne({
      where: { ID: 999 },
      expand: [{ ref: ['author'], expand: ['*'] }],
    });
    expect(result).toBeUndefined();
  });

  it('a nested level with \'*\' has the columns of its target and the nested association', async () => {
    const result = await books().getOne({
      where: { ID: 1 },
      expand: [{ ref: ['author'], expand: ['*', { ref: ['books'], expand: ['*'] }] }],
    });
    expect(result?.author?.name).toBe('Frank Herbert');
    expect(result?.author?.books.map(book => book.title)).toEqual(expect.arrayContaining(['Dune', 'Dune Messiah']));
    expect(result?.author?.books).toHaveLength(2);
  });

  it('a nested level without \'*\' has only the nested association, as its type says', async () => {
    const result = await books().get({
      expand: [{ ref: ['author'], expand: [{ ref: ['books'], expand: ['*'] }] }],
    });
    expect(result).toHaveLength(4);
    for (const row of result) expect(Object.keys(row.author ?? {})).toEqual(['books']);
  });

  it('nested expand with multiple top-level associations', async () => {
    const result = await books().getOne({
      where: { ID: 1 },
      expand: [
        { ref: ['author'], expand: ['*'] },
        { ref: ['chapters'], expand: ['*'] },
      ],
    });
    expect(result?.author?.name).toBe('Frank Herbert');
    expect(result?.chapters).toHaveLength(3);
  });

  it('takes a list kept in a variable, more than once', async () => {
    const withAuthor = [{ ref: ['author'], expand: ['*', { ref: ['books'], expand: ['*'] }] }] as const;
    const first = await books().getByPK(1, withAuthor);
    const second = await books().getByPK(1, withAuthor);
    expect(first?.author?.books).toHaveLength(2);
    expect(second).toEqual(first);
  });
});

// ---------------------------------------------------------------------------
// search
// ---------------------------------------------------------------------------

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
    expect(result[0].author_ID).toBe(1);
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
// select — CAP's own query, for what the options leave out
// ---------------------------------------------------------------------------

describe('select', () => {
  it('builds the same query get runs', async () => {
    const query = books().select({ where: { author_ID: 1 }, orderBy: 'ID', columns: ['ID'] });
    expect(await cds.db.run(query)).toEqual(await books().get({ where: { author_ID: 1 }, orderBy: 'ID', columns: ['ID'] }));
  });

  it('takes groupBy and having from CAP', async () => {
    const query = books().select({ where: { stock: { '>': 0 } } })
      .columns('author_ID', 'count(*) as books')
      .groupBy('author_ID')
      .having('count(*) >', 1);
    expect(await cds.db.run(query)).toEqual([{ author_ID: 1, books: 2 }]);
  });

  it('takes inline from CAP', async () => {
    const query = books().select({ where: { ID: 1 } }).columns`ID, author.{ name }`;
    const [row] = await cds.db.run(query);
    expect(row).toHaveProperty('author_name', 'Frank Herbert');
  });

  it('runs on cds.db when awaited', async () => {
    expect(await books().select({ where: { ID: 1 }, columns: ['title'] })).toEqual([{ title: 'Dune' }]);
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
// where with or / and — CAP's own connectives
// ---------------------------------------------------------------------------

describe('where with or and and', () => {
  it('returns rows matching either side of or', async () => {
    const result = await books().get({ where: { author_ID: 1, or: { author_ID: 3 } } });
    expect(result.map(b => b.author_ID).sort()).toEqual([1, 1, 3]);
  });

  it('reads { a, b, or: { c } } as (a AND b) OR c, like CAP', async () => {
    const result = await books().get({ where: { author_ID: 1, stock: 10, or: { ID: 3 } } });
    expect(result.map(b => b.ID).sort()).toEqual([1, 3]);
  });

  it('groups an and branch, so a base filter applies to every or branch', async () => {
    const result = await books().get({ where: { genre_ID: 2, and: { author_ID: 1, or: { author_ID: 2 } } } });
    expect(result).toHaveLength(3);
  });

  it('keeps the base filter when a branch uses the same column', async () => {
    const result = await books().get({ where: { author_ID: 3, and: { author_ID: 1, or: { author_ID: 2 } } } });
    expect(result).toEqual([]);
  });

  it('supports in-lists and operator objects in branches', async () => {
    const result = await books().get({ where: { ID: [1, 2], or: { stock: { '<': 4 } } } });
    expect(result.map(b => b.ID).sort()).toEqual([1, 2, 4]);
  });

  it('works in count, update and delete', async () => {
    expect(await books().count({ ID: 1, or: { ID: 2 } })).toBe(2);
    expect(await books().update({ ID: 1, or: { ID: 2 } }, { stock: 0 })).toBe(2);
    expect(await books().delete({ ID: 1, or: { ID: 2 } })).toBe(2);
    expect(await books().count()).toBe(2);
  });

  it('rejects a level with only or, which CAP turns into invalid SQL', async () => {
    // @ts-expect-error the types reject a bare `or` as well
    await expect(books().count({ or: { ID: 1 } })).rejects.toThrow(/needs a column before `or`/);
    // @ts-expect-error the types reject an empty branch as well
    await expect(books().delete({ ID: 1, or: {} })).rejects.toThrow(/needs a column before `or`/);
    expect(await books().count()).toBe(4);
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

  it('throws on an empty where instead of updating every row', async () => {
    // @ts-expect-error the types reject {} as well
    await expect(books().update({}, { stock: 0 })).rejects.toThrow(/`update` needs a where clause/);
    expect(await books().count({ stock: 0 })).toBe(0);
  });

  it('updates nothing for an undefined key value, as CAP does', async () => {
    expect(await books().update({ ID: undefined }, { stock: 0 })).toBe(0);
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

  it('deletes by a string key that is not named ID, although an ID column matches other rows', async () => {
    // USD and GBP have the ID 'EUR'.
    expect(await currencies().deleteByPK('EUR')).toBe(1);
    expect((await currencies().get({ orderBy: 'code' })).map(currency => currency.code)).toEqual(['GBP', 'USD']);
  });

  it('rejects an incomplete key instead of deleting every match', async () => {
    // @ts-expect-error the types reject it as well
    await expect(bookTranslations().deleteByPK({ book_ID: 1 })).rejects.toThrow('{ book_ID, locale }');
    // @ts-expect-error the types reject it as well
    await expect(bookTranslations().deleteByPK(1)).rejects.toThrow('{ book_ID, locale }');
    // @ts-expect-error the types reject it as well
    await expect(books().deleteByPK({})).rejects.toThrow('{ ID }');
    // @ts-expect-error the types reject it as well
    await expect(books().deleteByPK({ author_ID: 1 })).rejects.toThrow('{ ID }');
    expect(await bookTranslations().count({ book_ID: 1 })).toBe(2);
    expect(await books().count()).toBe(4);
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

  it('throws on an empty where instead of deleting every row', async () => {
    // @ts-expect-error the types reject {} as well
    await expect(books().delete({})).rejects.toThrow(/`delete` needs a where clause/);
    expect(await books().count()).toBe(4);
  });

  it('deletes nothing for an undefined key value, as CAP does', async () => {
    expect(await books().delete({ ID: undefined })).toBe(0);
    expect(await books().count()).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// queryApi — routing through a connected service vs. direct cds.db
// ---------------------------------------------------------------------------

describe('filters that CAP would run on every row', () => {
  // Each condition is one that CAP and SQLite read as true for all four books.
  it.each([
    ['no operator', {}],
    ['an undefined operand', { '!=': undefined }],
    ['two operators', { '>=': 100, '<=': 200 }],
  ])('a condition with %s changes and deletes nothing', async (_, stock) => {
    await expect(books().delete({ stock })).rejects.toThrow(/the condition on `stock`/);
    await expect(books().update({ stock }, { title: 'Overwritten' })).rejects.toThrow(/the condition on `stock`/);
    expect(await books().count()).toBe(4);
    expect(await books().count({ title: 'Overwritten' })).toBe(0);
  });

  it('a range with between and and works', async () => {
    expect(await books().delete({ stock: { between: 4, and: 6 } })).toBe(1);
  });

  it('a column named val is compared, not read as a constant', async () => {
    const settings = new TypedCQL(Settings);
    await settings.insert([{ name: 'a', val: 1 }, { name: 'b', val: 2 }]);
    expect(await settings.delete({ val: 99 })).toBe(0);
    expect(await settings.delete({ val: 1 })).toBe(1);
    expect(await settings.get()).toEqual([{ name: 'b', val: 2 }]);
  });
});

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

  it('runs a select() query through the service, awaited or passed to run', async () => {
    const [awaited] = await viaService().select({ where: { ID: 1 } });
    const [passed] = await srv.run(viaService().select({ where: { ID: 1 } }));
    expect(awaited).toHaveProperty('readByService', true);
    expect(passed).toHaveProperty('readByService', true);
  });

  it('applies the authorization of the service to every query, also to an awaited select()', async () => {
    const admin = await cds.connect.to('AdminService');
    const repo = new TypedCQL(AdminBooks, admin);
    await expect(repo.get()).rejects.toMatchObject({ code: 401 });
    await expect((async () => { await repo.select(); })()).rejects.toMatchObject({ code: 401 });
    await admin.tx({ user: new cds.User({ id: 'ada', attr: {}, roles: ['admin'] }) }, async (tx) => {
      expect(await new TypedCQL(AdminBooks, tx).select()).toHaveLength(4);
    });
  });

  it('finds and deletes by a key that is not named ID', async () => {
    const repo = new TypedCQL(ServiceCurrencies, srv);
    expect((await repo.getByPK('EUR'))?.name).toBe('Euro');
    await repo.deleteByPK('EUR');
    expect((await currencies().get({ orderBy: 'code' })).map(currency => currency.code)).toEqual(['GBP', 'USD']);
  });

  it('finds a row of a draft-enabled entity by its key', async () => {
    await covers().insert({ ID: 1, tags: ['desert'] });
    const repo = new TypedCQL(Drafts, srv);
    expect((await repo.getByPK(1))?.tags).toEqual(['desert']);
    expect((await repo.getByPK({ ID: 1, IsActiveEntity: true }))?.tags).toEqual(['desert']);
  });

  // @sap/cds 9 returns the data for an update and an upsert, so the count is not known.
  const unknownOnCds9 = (count: number) => (cds.version.startsWith('9.') ? undefined : count);

  it('returns the number of rows a write changed, where the service reports it', async () => {
    expect(await viaService().update({ author_ID: 1 }, { stock: 0 })).toBe(unknownOnCds9(2));
    expect(await viaService().update({ stock: 999 }, { stock: 0 })).toBe(unknownOnCds9(0));
    expect(await viaService().upsert([{ ID: 1, title: 'Dune' }, { ID: 70, title: 'New' }])).toBe(unknownOnCds9(2));
    expect(await viaService().delete({ author_ID: 1 })).toBe(2);
    expect(await viaService().deleteByPK(3)).toBe(1);
  });

  it('rejects with the 404 of the service when there is no row to delete', async () => {
    await expect(viaService().deleteByPK(999)).rejects.toMatchObject({ code: 404 });
    const noMatch = viaService().delete({ stock: 999 });
    if (cds.version.startsWith('9.')) await expect(noMatch).rejects.toMatchObject({ code: 404 });
    else expect(await noMatch).toBe(0);
    expect(await books().count()).toBe(4);
  });

  it('returns the same InsertResult as the database', async () => {
    const one = await viaService().insert({ ID: 62, title: 'One' });
    expect(one.affectedRows).toBe(1);
    expect([...one]).toEqual([{ ID: 62 }]);
    const two = await viaService().insert([{ ID: 63, title: 'Two' }, { ID: 64, title: 'Three' }]);
    expect(two.affectedRows).toBe(2);
    expect([...two]).toEqual([{ ID: 63 }, { ID: 64 }]);
  });
});
