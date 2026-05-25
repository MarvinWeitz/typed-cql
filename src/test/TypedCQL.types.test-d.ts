/**
 * Type-level tests for TypedCQL.
 *
 * Verified by `vitest --typecheck` (the `types` project in vitest.config.ts).
 * No code runs at runtime — every assertion is a compile-time check.
 */

import { describe, it } from 'vitest';
import { expectTypeOf } from 'expect-type';
import { Author, Book, Books } from './@cds-models/bookshop';
import { TypedCQL } from '../TypedCQL';
import type { PK, WhereClause, SelectOptions, OrWhereOptions, WriteResult, PickAssociations, WithoutAssociations, DotPath, FlattenDotPaths, ResolveDotPath, ForUpdateOptions, InlineStatement, UpdateData, ScalarValue } from '../types';

type PluralClass<T> = new (...args: unknown[]) => T[];

const repo = new TypedCQL<Book>(Books as unknown as PluralClass<Book>);

// ---------------------------------------------------------------------------
// Return types
// ---------------------------------------------------------------------------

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

  it('getOne returns Book | null', () => {
    expectTypeOf(repo.getOne()).resolves.toEqualTypeOf<Book | null>();
  });

  it('getOne with scalar columns returns FlattenDotPaths | null', () => {
    expectTypeOf(repo.getOne({ columns: ['ID', 'stock'] })).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'ID' | 'stock'> | null>();
  });

  it('getOne with dot-path column returns flattened key in result', () => {
    expectTypeOf(repo.getOne({ columns: ['author.name'] })).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'author.name'> | null>();
  });

  it('getByPK returns Book | null', () => {
    expectTypeOf(repo.getByPK(1)).resolves.toEqualTypeOf<Book | null>();
  });

  it('getByPK with expand returns PickAssociations | null', () => {
    expectTypeOf(
      repo.getByPK(1, [{ ref: ['author'], expand: ['*'] }])
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: true }> | null>();
  });

  it('get with expand returns PickAssociations[]', () => {
    expectTypeOf(
      repo.get({ expand: [{ ref: ['author'], expand: ['*'] }] })
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: true }>[]>();
  });

  it('getOne with expand returns PickAssociations | null', () => {
    expectTypeOf(
      repo.getOne({ expand: [{ ref: ['author'], expand: ['*'] }] })
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: true }> | null>();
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
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: { books: true } }> | null>();
  });

  it('nested expand: getByPK with book→author→books returns correct shape', () => {
    expectTypeOf(
      repo.getByPK(1, [{ ref: ['author'], expand: [{ ref: ['books'], expand: ['*'] }] }])
    ).resolves.toEqualTypeOf<PickAssociations<Book, { author: { books: true } }> | null>();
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

  it('getOne with distinct returns Book | null', () => {
    expectTypeOf(repo.getOne({ distinct: true })).resolves.toEqualTypeOf<Book | null>();
  });

  it('getOne with localized returns Book | null', () => {
    expectTypeOf(repo.getOne({ localized: true })).resolves.toEqualTypeOf<Book | null>();
  });

  it('getOne with forUpdate returns Book | null', () => {
    expectTypeOf(repo.getOne({ forUpdate: { wait: 5 } })).resolves.toEqualTypeOf<Book | null>();
  });

  it('getByPK with string PK returns Book | null', () => {
    expectTypeOf(repo.getByPK('key')).resolves.toEqualTypeOf<Book | null>();
  });

  it('getByPK with composite key object returns Book | null', () => {
    expectTypeOf(repo.getByPK({ ID: 1, locale: 'en' })).resolves.toEqualTypeOf<Book | null>();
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

  it('insert with entries returns Partial<Book>[]', () => {
    expectTypeOf(repo.insert({ title: 'Dune' })).resolves.toEqualTypeOf<Partial<Book>[]>();
  });

  it('insert with columns+values returns Partial<Book>[]', () => {
    expectTypeOf(repo.insert(['ID', 'title'], [1, 'Dune'])).resolves.toEqualTypeOf<Partial<Book>[]>();
  });

  it('insert with columns+rows returns Partial<Book>[]', () => {
    expectTypeOf(repo.insert(['ID', 'title'], [[1, 'Dune'], [2, 'Foundation']])).resolves.toEqualTypeOf<Partial<Book>[]>();
  });

  it('upsert with entries returns void', () => {
    expectTypeOf(repo.upsert({ title: 'Dune' })).resolves.toEqualTypeOf<void>();
  });

  it('upsert with columns+values returns void', () => {
    expectTypeOf(repo.upsert(['ID', 'title'], [1, 'Dune'])).resolves.toEqualTypeOf<void>();
  });

  it('upsert with columns+rows returns void', () => {
    expectTypeOf(repo.upsert(['ID', 'title'], [[1, 'Dune'], [2, 'Foundation']])).resolves.toEqualTypeOf<void>();
  });

  it('update with plain data returns void', () => {
    expectTypeOf(repo.update({ ID: 1 }, { stock: 5 })).resolves.toEqualTypeOf<void>();
  });

  it('update with QBE expression returns void', () => {
    expectTypeOf(repo.update({ ID: 1 }, { stock: { '-=': 1 } })).resolves.toEqualTypeOf<void>();
  });

  it('delete with where clause returns void', () => {
    expectTypeOf(repo.delete({ ID: 1 })).resolves.toEqualTypeOf<void>();
  });

  it('delete with PK returns void', () => {
    expectTypeOf(repo.delete(1)).resolves.toEqualTypeOf<void>();
  });

  it('delete with string PK returns void', () => {
    expectTypeOf(repo.delete('key')).resolves.toEqualTypeOf<void>();
  });

  it('delete with composite key object returns void', () => {
    expectTypeOf(repo.delete({ ID: 1, locale: 'en' })).resolves.toEqualTypeOf<void>();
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

  it('getOne with search returns entity or null', () => {
    expectTypeOf(repo.getOne({ search: 'Dune' })).resolves.toEqualTypeOf<Book | null>();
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
// WriteResult shape
// ---------------------------------------------------------------------------

describe('WriteResult<Book>', () => {
  it('is an array of Partial<Book>', () => {
    expectTypeOf<WriteResult<Book>>().toEqualTypeOf<Partial<Book>[]>();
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
