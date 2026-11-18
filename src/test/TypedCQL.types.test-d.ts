/**
 * Type-level tests for TypedCQL.
 *
 * Verified by `vitest --typecheck` (the `types` project in vitest.config.ts).
 * No code runs at runtime — every assertion is a compile-time check.
 */

import { describe, it } from 'vitest';
import { expectTypeOf } from 'expect-type';
import { Author, Authors, Book, BookTranslations, Books, Cover, Covers } from './@cds-models/bookshop';
import { TypedCQL } from '../TypedCQL';
import cds from '@sap/cds';
import type { PK, WhereClause, NonEmptyWhereClause, SelectOptions, InsertEntry, InsertResult, PickAssociations, WithoutAssociations, DotPath, FlattenDotPaths, ResolveDotPath, ForUpdateOptions, OrderBy, UpdateData } from '../types';

// Constructed exactly as the README shows: the entity type is inferred from the cds-typer class.
const repo = new TypedCQL(Books);

// ---------------------------------------------------------------------------
// Return types
// ---------------------------------------------------------------------------

describe('constructor', () => {
  it('accepts a cds-typer plural class without a cast and infers the entity type', () => {
    expectTypeOf(repo).toEqualTypeOf<TypedCQL<Book>>();
    expectTypeOf(new TypedCQL(Authors)).toEqualTypeOf<TypedCQL<Author>>();
  });

  it('rejects a class that is not a cds-typer plural entity class', () => {
    // @ts-expect-error a plain object has no constructor
    void new TypedCQL({ name: 'bookshop.Books' });
  });

  it('accepts an explicit type argument', () => {
    expectTypeOf(new TypedCQL<Book>(Books)).toEqualTypeOf<TypedCQL<Book>>();
  });
});

describe('binary, stream and array columns', () => {
  const covers = new TypedCQL(Covers);

  it('are selectable columns, not associations', () => {
    expectTypeOf<'image' | 'thumbnail' | 'tags' | 'book_ID'>().toExtend<DotPath<Cover>>();
    expectTypeOf(covers.get({ columns: ['ID', 'image', 'tags'] })).resolves.toEqualTypeOf<FlattenDotPaths<Cover, 'ID' | 'image' | 'tags'>[]>();
    // @ts-expect-error a Buffer has no columns to navigate into
    void covers.get({ columns: ['thumbnail.byteLength'] });
  });

  it('stay in the row when an association is expanded', () => {
    expectTypeOf<keyof WithoutAssociations<Cover>>().toEqualTypeOf<'ID' | 'image' | 'thumbnail' | 'tags' | 'book_ID'>();
  });
});

describe('return types', () => {
  it('get returns Book[]', () => {
    expectTypeOf(repo.get()).resolves.toEqualTypeOf<Book[]>();
  });

  it('get with scalar columns returns FlattenDotPaths[]', () => {
    expectTypeOf(repo.get({ columns: ['ID', 'title'] })).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'ID' | 'title'>[]>();
  });

  it('get with dot-path column returns flattened key in result', () => {
    expectTypeOf(repo.get({ columns: ['ID', 'author.name'] })).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'ID' | 'author.name'>[]>();
  });

  it('getOne returns Book | undefined', () => {
    expectTypeOf(repo.getOne()).resolves.toEqualTypeOf<Book | undefined>();
  });

  it('getOne with scalar columns returns FlattenDotPaths | undefined', () => {
    expectTypeOf(repo.getOne({ columns: ['ID', 'stock'] })).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'ID' | 'stock'> | undefined>();
  });

  it('getOne with dot-path column returns flattened key in result', () => {
    expectTypeOf(repo.getOne({ columns: ['author.name'] })).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'author.name'> | undefined>();
  });

  it('getByPK returns Book | undefined', () => {
    expectTypeOf(repo.getByPK(1)).resolves.toEqualTypeOf<Book | undefined>();
  });

  it('getByPK with expand returns PickAssociations | undefined', () => {
    expectTypeOf(
      repo.getByPK(1, [{ ref: ['author'], expand: ['*'] }])
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: true }> | undefined>();
  });

  it('get with expand returns PickAssociations[]', () => {
    expectTypeOf(
      repo.get({ expand: [{ ref: ['author'], expand: ['*'] }] })
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: true }>[]>();
  });

  it('getOne with expand returns PickAssociations | undefined', () => {
    expectTypeOf(
      repo.getOne({ expand: [{ ref: ['author'], expand: ['*'] }] })
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: true }> | undefined>();
  });

  it('PickAssociations keeps scalars and replaces association with WithoutAssociations<Author>', () => {
    expectTypeOf<PickAssociations<Book, { author: true }>['author']>()
      .toEqualTypeOf<WithoutAssociations<Author> | null>();
  });

  it('nested expand: get with book→author→books returns correct shape', () => {
    expectTypeOf(
      repo.get({ expand: [{ ref: ['author'], expand: [{ ref: ['books'], expand: ['*'] }] }] })
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: { books: true } }>[]>();
  });

  it('nested expand: getOne with book→author→books returns correct shape', () => {
    expectTypeOf(
      repo.getOne({ expand: [{ ref: ['author'], expand: [{ ref: ['books'], expand: ['*'] }] }] })
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: { books: true } }> | undefined>();
  });

  it('nested expand: getByPK with book→author→books returns correct shape', () => {
    expectTypeOf(
      repo.getByPK(1, [{ ref: ['author'], expand: [{ ref: ['books'], expand: ['*'] }] }])
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: { books: true } }> | undefined>();
  });

  it('nested expand: author.books is an array of WithoutAssociations<Book>', () => {
    type Result = PickAssociations<Book, { author: { books: true } }>;
    type AuthorBooks = NonNullable<Result['author']>['books'];
    expectTypeOf<AuthorBooks>().toEqualTypeOf<WithoutAssociations<Book>[]>();
  });

  it('nested expand: multiple top-level associations', () => {
    expectTypeOf(
      repo.get({ expand: [{ ref: ['author'], expand: ['*'] }, { ref: ['chapters'], expand: ['*'] }] })
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: true; chapters: true }>[]>();
  });

  it('get with distinct returns Book[]', () => {
    expectTypeOf(repo.get({ distinct: true })).resolves.toEqualTypeOf<Book[]>();
  });

  it('get with localized returns Book[]', () => {
    expectTypeOf(repo.get({ localized: true })).resolves.toEqualTypeOf<Book[]>();
  });

  it('get with forUpdate returns Book[]', () => {
    expectTypeOf(repo.get({ forUpdate: true })).resolves.toEqualTypeOf<Book[]>();
  });

  it('getOne with distinct returns Book | undefined', () => {
    expectTypeOf(repo.getOne({ distinct: true })).resolves.toEqualTypeOf<Book | undefined>();
  });

  it('getOne with localized returns Book | undefined', () => {
    expectTypeOf(repo.getOne({ localized: true })).resolves.toEqualTypeOf<Book | undefined>();
  });

  it('getOne with forUpdate returns Book | undefined', () => {
    expectTypeOf(repo.getOne({ forUpdate: { wait: 5 } })).resolves.toEqualTypeOf<Book | undefined>();
  });

  it('getByPK with string PK returns Book | undefined', () => {
    expectTypeOf(repo.getByPK('key')).resolves.toEqualTypeOf<Book | undefined>();
  });

  it('getByPK with composite key object returns Book | undefined', () => {
    expectTypeOf(repo.getByPK({ ID: 1, locale: 'en' })).resolves.toEqualTypeOf<Book | undefined>();
  });

  it('count returns number', () => {
    expectTypeOf(repo.count()).resolves.toEqualTypeOf<number>();
  });

  it('count with where returns number', () => {
    expectTypeOf(repo.count({ author_ID: 1 })).resolves.toEqualTypeOf<number>();
  });

  it('insert with entries returns InsertResult<Book>', () => {
    expectTypeOf(repo.insert({ title: 'Dune' })).resolves.toEqualTypeOf<InsertResult<Book>>();
  });

  it('upsert with entries returns number', () => {
    expectTypeOf(repo.upsert({ title: 'Dune' })).resolves.toEqualTypeOf<number>();
  });

  it('update with plain data returns number', () => {
    expectTypeOf(repo.update({ ID: 1 }, { stock: 5 })).resolves.toEqualTypeOf<number>();
  });

  it('update with QBE expression returns number', () => {
    expectTypeOf(repo.update({ ID: 1 }, { stock: { '-=': 1 } })).resolves.toEqualTypeOf<number>();
  });

  it('delete with where clause returns number', () => {
    expectTypeOf(repo.delete({ ID: 1 })).resolves.toEqualTypeOf<number>();
  });

  it('deleteByPK with number returns number', () => {
    expectTypeOf(repo.deleteByPK(1)).resolves.toEqualTypeOf<number>();
  });

  it('deleteByPK with string returns number', () => {
    expectTypeOf(repo.deleteByPK('key')).resolves.toEqualTypeOf<number>();
  });

  it('deleteByPK with composite key object returns number', () => {
    expectTypeOf(repo.deleteByPK({ ID: 1, locale: 'en' })).resolves.toEqualTypeOf<number>();
  });
});

// ---------------------------------------------------------------------------
// PK accepts all legal key shapes
// ---------------------------------------------------------------------------

describe('PK type', () => {
  it('accepts a number', () => {
    expectTypeOf(1).toExtend<PK>();
  });

  it('accepts a string', () => {
    expectTypeOf('abc').toExtend<PK>();
  });

  it('accepts a composite key object', () => {
    expectTypeOf({ ID: 1, locale: 'en' }).toExtend<PK>();
  });
});

// ---------------------------------------------------------------------------
// WhereClause only admits keys of the entity
// ---------------------------------------------------------------------------

describe('WhereClause<Book>', () => {
  it('accepts valid Book fields', () => {
    expectTypeOf<{ ID: number }>().toExtend<WhereClause<Book>>();
    expectTypeOf<{ title: string; stock: number }>().toExtend<WhereClause<Book>>();
  });

  it('accepts {} for reads, meaning every row', () => {
    void repo.get({ where: {} });
    void repo.count({});
  });

  it('rejects keys that are not columns, also inside or/and', () => {
    // @ts-expect-error 'stok' is not a column of Book
    void repo.get({ where: { stok: 0 } });
    // @ts-expect-error 'stok' is not a column of Book
    void repo.get({ where: { stock: 0, or: { stok: 1 } } });
    // @ts-expect-error 'stok' is not a column of Book
    void repo.count({ stock: 0, and: { stok: 1 } });
  });

  it('accepts or/and with a column on each level, as CAP reads them', () => {
    void repo.get({ where: { stock: 0, or: { stock: 1 } } });
    void repo.get({ where: { stock: 0, and: { title: 'Dune', or: { title: 'Emma' } } } });
    void repo.delete({ stock: 0, or: { ID: 1 } });
  });

  it('rejects a level with only or/and, which CAP turns into invalid SQL', () => {
    // @ts-expect-error `or` needs a column next to it
    void repo.get({ where: { or: { stock: 1 } } });
    // @ts-expect-error an empty `or` branch
    void repo.get({ where: { stock: 0, or: {} } });
    // @ts-expect-error `and` needs a column next to it
    void repo.count({ and: { stock: 1 } });
  });
});

describe('NonEmptyWhereClause<Book> on update and delete', () => {
  it('rejects {}, which CAP would run on every row', () => {
    // @ts-expect-error update needs at least one column
    void repo.update({}, { stock: 0 });
    // @ts-expect-error delete needs at least one column
    void repo.delete({});
  });

  it('rejects a where object whose type may be empty', () => {
    const maybeEmpty: WhereClause<Book> = {};
    // @ts-expect-error the type allows {}
    void repo.delete(maybeEmpty);
  });

  it('is what update and delete take', () => {
    expectTypeOf(repo.delete).parameter(0).toEqualTypeOf<NonEmptyWhereClause<Book>>();
    expectTypeOf(repo.update).parameter(0).toEqualTypeOf<NonEmptyWhereClause<Book>>();
  });
});

// ---------------------------------------------------------------------------
// SelectOptions shape
// ---------------------------------------------------------------------------

describe('SelectOptions<Book>', () => {
  it('columns admits scalar keys and dot-path strings', () => {
    expectTypeOf<SelectOptions<Book>['columns']>().toEqualTypeOf<DotPath<Book>[] | undefined>();
  });

  it('leaves out the options that change the shape of a row', () => {
    // @ts-expect-error groupBy is built on select(), not passed to get()
    void repo.get({ groupBy: 'author_ID' });
    // @ts-expect-error having is built on select()
    void repo.get({ having: { author_ID: 1 } });
    // @ts-expect-error inline is built on select(); expand is the typed alternative
    void repo.get({ inline: [{ ref: ['author'], inline: ['*'] }] });
  });

  it('orderBy takes columns and dot-paths, optionally with a direction', () => {
    expectTypeOf<SelectOptions<Book>['orderBy']>().toEqualTypeOf<OrderBy<Book> | OrderBy<Book>[] | undefined>();
    void repo.get({ orderBy: ['author.name', 'title desc', 'stock asc'] });
    // @ts-expect-error 'titel' is not a column of Book
    void repo.get({ orderBy: 'titel' });
    // @ts-expect-error the direction is 'asc' or 'desc'
    void repo.get({ orderBy: 'title down' });
  });

  it('distinct is an optional boolean', () => {
    expectTypeOf<SelectOptions<Book>['distinct']>().toEqualTypeOf<boolean | undefined>();
  });

  it('localized is an optional boolean', () => {
    expectTypeOf<SelectOptions<Book>['localized']>().toEqualTypeOf<boolean | undefined>();
  });

  it('forUpdate is an optional boolean or ForUpdateOptions', () => {
    expectTypeOf<SelectOptions<Book>['forUpdate']>().toEqualTypeOf<boolean | ForUpdateOptions | undefined>();
  });

  it('forUpdate wait is an optional number', () => {
    expectTypeOf<ForUpdateOptions['wait']>().toEqualTypeOf<number | undefined>();
  });

  it('forUpdate of is an optional string array', () => {
    expectTypeOf<ForUpdateOptions['of']>().toEqualTypeOf<string[] | undefined>();
  });

  it('forUpdate ignoreLocked is an optional boolean', () => {
    expectTypeOf<ForUpdateOptions['ignoreLocked']>().toEqualTypeOf<boolean | undefined>();
  });


  it('search is an optional string or string array', () => {
    expectTypeOf<SelectOptions<Book>['search']>().toEqualTypeOf<string | string[] | undefined>();
  });

  it('limit and skip are optional numbers', () => {
    expectTypeOf<SelectOptions<Book>['limit']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<SelectOptions<Book>['skip']>().toEqualTypeOf<number | undefined>();
  });

  it('get with search and columns returns narrowed array', () => {
    expectTypeOf(
      repo.get({ search: 'Dune', columns: ['ID', 'title'] })
    ).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'ID' | 'title'>[]>();
  });

  it('getOne with search returns entity or undefined', () => {
    expectTypeOf(repo.getOne({ search: 'Dune' })).resolves.toEqualTypeOf<Book | undefined>();
  });
});

// ---------------------------------------------------------------------------
// DotPath — valid column path strings
// ---------------------------------------------------------------------------

describe('DotPath<Book>', () => {
  it('includes scalar keys', () => {
    expectTypeOf<'ID'>().toExtend<DotPath<Book>>();
    expectTypeOf<'title'>().toExtend<DotPath<Book>>();
    expectTypeOf<'stock'>().toExtend<DotPath<Book>>();
  });

  it('includes dot-paths through associations', () => {
    expectTypeOf<'author.name'>().toExtend<DotPath<Book>>();
    expectTypeOf<'author.ID'>().toExtend<DotPath<Book>>();
    expectTypeOf<'genre.name'>().toExtend<DotPath<Book>>();
  });

  it('does not include bare association keys', () => {
    expectTypeOf<'author'>().not.toExtend<DotPath<Book>>();
    expectTypeOf<'genre'>().not.toExtend<DotPath<Book>>();
  });
});

// ---------------------------------------------------------------------------
// ResolveDotPath — leaf value types
// ---------------------------------------------------------------------------

describe('ResolveDotPath<Book>', () => {
  it('resolves a scalar key to its value type', () => {
    expectTypeOf<ResolveDotPath<Book, 'title'>>().toEqualTypeOf<Book['title']>();
  });

  it('resolves a dot-path to the nested scalar type', () => {
    expectTypeOf<ResolveDotPath<Book, 'author.name'>>().toEqualTypeOf<Author['name']>();
  });
});

// ---------------------------------------------------------------------------
// FlattenDotPaths — runtime result shape
// ---------------------------------------------------------------------------

describe('FlattenDotPaths<Book>', () => {
  it('maps plain keys unchanged', () => {
    expectTypeOf<FlattenDotPaths<Book, 'ID' | 'title'>>().toEqualTypeOf<{ ID: Book['ID']; title: Book['title'] }>();
  });

  it('maps dot-path to underscore-joined key', () => {
    expectTypeOf<FlattenDotPaths<Book, 'author.name'>>().toEqualTypeOf<{ author_name: Author['name'] }>();
  });

  it('mixes plain and dot-path keys', () => {
    expectTypeOf<FlattenDotPaths<Book, 'ID' | 'author.name'>>().toEqualTypeOf<{
      ID: Book['ID'];
      author_name: Author['name'];
    }>();
  });
});

// ---------------------------------------------------------------------------
// InsertResult shape
// ---------------------------------------------------------------------------

describe('InsertResult<Book>', () => {
  it('is iterable over Partial<Book> with affectedRows and results', () => {
    expectTypeOf<InsertResult<Book>['affectedRows']>().toEqualTypeOf<number>();
    expectTypeOf<InsertResult<Book>['results']>().toEqualTypeOf<Partial<Book>[]>();
  });
});

// ---------------------------------------------------------------------------
// UpdateData — QBE operator support
// ---------------------------------------------------------------------------

describe('UpdateData<Book>', () => {
  it('accepts plain field values', () => {
    expectTypeOf<{ stock: number }>().toExtend<UpdateData<Book>>();
  });

  it('accepts QBE -= expression', () => {
    expectTypeOf<{ stock: { '-=': number } }>().toExtend<UpdateData<Book>>();
  });

  it('accepts QBE += expression', () => {
    expectTypeOf<{ stock: { '+=': number } }>().toExtend<UpdateData<Book>>();
  });

  it('accepts QBE *= expression', () => {
    expectTypeOf<{ stock: { '*=': number } }>().toExtend<UpdateData<Book>>();
  });

  it('accepts QBE /= expression', () => {
    expectTypeOf<{ stock: { '/=': number } }>().toExtend<UpdateData<Book>>();
  });

  it('accepts QBE %= expression', () => {
    expectTypeOf<{ stock: { '%=': number } }>().toExtend<UpdateData<Book>>();
  });
});

// ---------------------------------------------------------------------------
// insert and upsert reuse CAP's entry type
// ---------------------------------------------------------------------------

describe('InsertEntry<Book>', () => {
  it('rejects keys that are not columns', () => {
    // @ts-expect-error 'titel' is not a column of Book
    void repo.insert({ titel: 'Dune' });
    // @ts-expect-error 'titel' is not a column of Book
    void repo.upsert([{ ID: 1, titel: 'Dune' }]);
  });

  it('accepts nested compositions, as CAP does', () => {
    void repo.insert({ ID: 1, title: 'Dune', chapters: [{ ID: 1, title: 'One' }] });
  });

  it('no longer has the column/value forms', () => {
    // @ts-expect-error use CAP's INSERT.columns().rows() for that
    void repo.insert(['ID', 'title'], [1, 'Dune']);
    // @ts-expect-error use CAP's UPSERT.columns().rows() for that
    void repo.upsert(['ID', 'title'], [[1, 'Dune']]);
  });

  it('is the element type of CAP\'s INSERT.entries', () => {
    expectTypeOf<InsertEntry<Book>>().toEqualTypeOf<Parameters<cds.ql.INSERT<Book>['entries']>[0][number]>();
  });
});

// ---------------------------------------------------------------------------
// select() hands out CAP's own query
// ---------------------------------------------------------------------------

describe('select', () => {
  it('returns CAP\'s SELECT, so its builder methods are available', () => {
    expectTypeOf(repo.select()).toEqualTypeOf<cds.ql.SELECT<Book[]>>();
    void repo.select({ where: { stock: 0 } }).columns('author_ID', 'count(*) as books').groupBy('author_ID');
  });

  it('runs to Book[] through a QueryAPI, as CAP types a many-row SELECT', () => {
    expectTypeOf(cds.db.run(repo.select())).resolves.toEqualTypeOf<Book[]>();
  });

  it('checks its options like get', () => {
    // @ts-expect-error 'stok' is not a column of Book
    void repo.select({ where: { stok: 0 } });
  });
});

// ---------------------------------------------------------------------------
// The baseline: what @cap-js/cds-types checks on its own. If one of the gaps closes in a new
// cds-types version, a line here fails to compile, and the matching TypedCQL feature can go.
// ---------------------------------------------------------------------------

// The examples in the agent skill, so that the skill can't drift from the API.
describe('examples in skills/typed-cql/SKILL.md', () => {
  const books = new TypedCQL(Books);

  it('reads', () => {
    expectTypeOf(books.get({ where: { stock: 0 }, limit: 20 })).resolves.toEqualTypeOf<Book[]>();
    expectTypeOf(books.getOne({ where: { title: 'Dune' } })).resolves.toEqualTypeOf<Book | undefined>();
    void new TypedCQL(BookTranslations).getByPK({ book_ID: 1, locale: 'en' });
    expectTypeOf(books.count({ stock: 0 })).resolves.toBeNumber();
    void books.get({ orderBy: ['author.name', 'title desc'] });
    void books.get({ limit: 20, skip: 40 });
    void books.getByPK(1, [{ ref: ['author'], expand: ['*'] }]);
  });

  it('narrows columns and expands', async () => {
    const [row] = await books.get({ columns: ['ID', 'author.name'] });
    expectTypeOf(row.author_name).toEqualTypeOf<string | null | undefined>();
    const [expanded] = await books.get({ expand: [{ ref: ['author'], expand: [{ ref: ['books'], expand: ['*'] }] }] });
    expectTypeOf(expanded).toHaveProperty('author');
    // @ts-expect-error two association hops
    void books.get({ columns: ['author.books.title'] });
    // @ts-expect-error a bare association is not a column
    void books.get({ columns: ['author'] });
  });

  it('filters', () => {
    void books.get({ where: { ID: [1, 2, 3] } });
    void books.get({ where: { author_ID: null } });
    void books.get({ where: { stock: { '>': 3 } } });
    void books.get({ where: { title: { like: '%Dune%' } } });
    void books.get({ where: { author_ID: 1, or: { author_ID: 3 } } });
    void books.get({ where: { genre_ID: 2, and: { author_ID: 1, or: { author_ID: 3 } } } });
    // @ts-expect-error a level with only `or`
    void books.get({ where: { or: { author_ID: 3 } } });
  });

  it('writes', () => {
    void books.insert({ ID: 10, title: 'Children of Dune', stock: 7 });
    void books.insert([{ ID: 11, title: 'A' }, { ID: 12, title: 'B' }]);
    void books.insert({ ID: 13, title: 'Emma', chapters: [{ ID: 1, title: 'Volume I' }] });
    expectTypeOf(books.upsert({ ID: 10, title: 'Children of Dune', stock: 6 })).resolves.toBeNumber();
    expectTypeOf(books.update({ ID: 10 }, { stock: { '-=': 1 } })).resolves.toBeNumber();
    expectTypeOf(books.delete({ stock: 0 })).resolves.toBeNumber();
    expectTypeOf(books.deleteByPK(10)).resolves.toBeNumber();
    // @ts-expect-error an empty where would delete every row
    void books.delete({});
  });

  it('builds a grouped query with select', () => {
    void books.select({ where: { stock: { '>': 0 } } }).columns('author_ID', 'count(*) as books').groupBy('author_ID');
  });
});

describe('CAP without TypedCQL', () => {
  const { SELECT, INSERT, UPDATE, DELETE } = cds.ql;

  it('already checks INSERT entries and UPDATE data, so TypedCQL reuses those types', () => {
    // @ts-expect-error cds-types rejects 'titel'
    void INSERT.into(Books).entries({ titel: 'Dune' });
    // @ts-expect-error cds-types rejects 'stok'
    void UPDATE.entity(Books).set({ stok: 1 });
    void UPDATE.entity(Books).set({ stock: { '-=': 1 } });
  });

  it('already types plain and single-row reads', () => {
    expectTypeOf(SELECT.from(Books)).resolves.toEqualTypeOf<Books>();
    expectTypeOf(SELECT.one.from(Books)).resolves.toEqualTypeOf<Book | null | undefined>();
  });

  it('does not check where keys (TypedCQL does)', () => {
    void SELECT.from(Books).where({ stok: 0 });
    void DELETE.from(Books).where({ stok: 0 });
  });

  it('does not narrow projections (TypedCQL columns and expand do)', () => {
    expectTypeOf(SELECT.from(Books).columns('ID')).resolves.toEqualTypeOf<Books>();
  });

  it('does not check orderBy (TypedCQL does)', () => {
    void SELECT.from(Books).orderBy('titel');
  });

  it('does not type what UPDATE and DELETE return (TypedCQL returns number)', () => {
    expectTypeOf(UPDATE.entity(Books).set({ stock: 1 })).resolves.toBeAny();
    expectTypeOf(DELETE.from(Books).where({ ID: 1 })).resolves.toBeAny();
  });

  it('accepts an empty where on DELETE (TypedCQL does not)', () => {
    void DELETE.from(Books).where({});
  });
});
