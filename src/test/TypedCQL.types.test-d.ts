/**
 * Type-level tests for TypedCQL.
 *
 * Verified by `vitest --typecheck` (the `types` project in vitest.config.ts).
 * No code runs at runtime — every assertion is a compile-time check.
 */

import { describe, it } from 'vitest';
import { expectTypeOf } from 'expect-type';
import { Author, Authors, Book, Books, Cover, Covers } from './@cds-models/bookshop';
import { TypedCQL } from '../TypedCQL';
import type { PK, WhereClause, SelectOptions, OrWhereOptions, InsertResult, PickAssociations, WithoutAssociations, DotPath, FlattenDotPaths, ResolveDotPath, ForUpdateOptions, InlineStatement, UpdateData, ScalarValue } from '../types';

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

  it('get with groupBy returns Book[]', () => {
    expectTypeOf(repo.get({ groupBy: 'author_ID' })).resolves.toEqualTypeOf<Book[]>();
  });

  it('get with having returns Book[]', () => {
    expectTypeOf(repo.get({ having: { author_ID: 1 } })).resolves.toEqualTypeOf<Book[]>();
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

  it('getOr returns Book[]', () => {
    expectTypeOf(repo.getOr({ branches: [] })).resolves.toEqualTypeOf<Book[]>();
  });

  it('insert with entries returns InsertResult<Book>', () => {
    expectTypeOf(repo.insert({ title: 'Dune' })).resolves.toEqualTypeOf<InsertResult<Book>>();
  });

  it('insert with columns+values returns InsertResult<Book>', () => {
    expectTypeOf(repo.insert(['ID', 'title'], [1, 'Dune'])).resolves.toEqualTypeOf<InsertResult<Book>>();
  });

  it('insert with columns+rows returns InsertResult<Book>', () => {
    expectTypeOf(repo.insert(['ID', 'title'], [[1, 'Dune'], [2, 'Foundation']])).resolves.toEqualTypeOf<InsertResult<Book>>();
  });

  it('insert and upsert reject column names the entity does not have', () => {
    // @ts-expect-error 'nope' is not a column of Book
    void repo.insert(['ID', 'nope'], [1, 'x']);
    // @ts-expect-error 'nope' is not a column of Book
    void repo.upsert(['nope'], [[1]]);
  });

  it('upsert with entries returns number', () => {
    expectTypeOf(repo.upsert({ title: 'Dune' })).resolves.toEqualTypeOf<number>();
  });

  it('upsert with columns+values returns number', () => {
    expectTypeOf(repo.upsert(['ID', 'title'], [1, 'Dune'])).resolves.toEqualTypeOf<number>();
  });

  it('upsert with columns+rows returns number', () => {
    expectTypeOf(repo.upsert(['ID', 'title'], [[1, 'Dune'], [2, 'Foundation']])).resolves.toEqualTypeOf<number>();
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

  it('is a partial record over Book keys', () => {
    expectTypeOf<WhereClause<Book>>().toEqualTypeOf<Partial<Record<Extract<keyof Book, string>, unknown>>>();
  });
});

// ---------------------------------------------------------------------------
// SelectOptions shape
// ---------------------------------------------------------------------------

describe('SelectOptions<Book>', () => {
  it('columns admits scalar keys and dot-path strings', () => {
    expectTypeOf<SelectOptions<Book>['columns']>().toEqualTypeOf<DotPath<Book>[] | undefined>();
  });

  it('distinct is an optional boolean', () => {
    expectTypeOf<SelectOptions<Book>['distinct']>().toEqualTypeOf<boolean | undefined>();
  });

  it('localized is an optional boolean', () => {
    expectTypeOf<SelectOptions<Book>['localized']>().toEqualTypeOf<boolean | undefined>();
  });

  it('groupBy is an optional string or string array', () => {
    expectTypeOf<SelectOptions<Book>['groupBy']>().toEqualTypeOf<string | string[] | undefined>();
  });

  it('having is an optional WhereClause', () => {
    expectTypeOf<SelectOptions<Book>['having']>().toEqualTypeOf<WhereClause<Book> | undefined>();
  });

  it('inline is an optional InlineStatement or InlineStatement array', () => {
    expectTypeOf<SelectOptions<Book>['inline']>().toEqualTypeOf<InlineStatement | InlineStatement[] | undefined>();
  });

  it('InlineStatement ref is a single-element string tuple', () => {
    expectTypeOf<InlineStatement['ref']>().toEqualTypeOf<[string]>();
  });

  it('InlineStatement inline is an array of * or ref objects', () => {
    expectTypeOf<InlineStatement['inline']>().toEqualTypeOf<Array<'*' | { ref: [string] }>>();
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

  it('orderBy is an optional string or string array', () => {
    expectTypeOf<SelectOptions<Book>['orderBy']>().toEqualTypeOf<string | string[] | undefined>();
  });
});

// ---------------------------------------------------------------------------
// search — return type unchanged
// ---------------------------------------------------------------------------

describe('search', () => {
  it('get with search returns full entity array', () => {
    expectTypeOf(repo.get({ search: 'Dune' })).resolves.toEqualTypeOf<Book[]>();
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
// ScalarValue
// ---------------------------------------------------------------------------

describe('ScalarValue', () => {
  it('accepts number', () => { expectTypeOf<number>().toExtend<ScalarValue>(); });
  it('accepts string', () => { expectTypeOf<string>().toExtend<ScalarValue>(); });
  it('accepts boolean', () => { expectTypeOf<boolean>().toExtend<ScalarValue>(); });
  it('accepts null', () => { expectTypeOf<null>().toExtend<ScalarValue>(); });
});

// ---------------------------------------------------------------------------
// OrWhereOptions shape
// ---------------------------------------------------------------------------

describe('OrWhereOptions<Book>', () => {
  it('branches is an array of WhereClause<Book>', () => {
    expectTypeOf<OrWhereOptions<Book>['branches']>().toEqualTypeOf<WhereClause<Book>[]>();
  });

  it('baseWhere is an optional WhereClause<Book>', () => {
    expectTypeOf<OrWhereOptions<Book>['baseWhere']>().toEqualTypeOf<WhereClause<Book> | undefined>();
  });
});
