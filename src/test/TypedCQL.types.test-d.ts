/**
 * Type-level tests for TypedCQL.
 *
 * Verified by `vitest --typecheck` (the `types` project in vitest.config.ts).
 * No code runs at runtime — every assertion is a compile-time check.
 */

import { describe, it } from 'vitest';
import { expectTypeOf } from 'expect-type';
import { Author, Authors, Book, BookTranslation, BookTranslations, Books, Chapter, Cover, Covers, Currencies, Review, Reviews } from './@cds-models/bookshop';
import { Drafts } from './@cds-models/BookshopService';
import { TypedCQL } from '../TypedCQL';
import cds from '@sap/cds';
import type { PK, WhereClause, NonEmptyWhereClause, SelectOptions, InsertEntry, InsertResult, Expanded, ExpandInput, ExpandStatement, Row, WithoutAssociations, DotPath, FlattenDotPaths, ResolveDotPath, ForUpdateOptions, OrderBy, UpdateData } from '../types';

// Constructed exactly as the README shows: the entity type is inferred from the cds-typer class.
const repo = new TypedCQL(Books);

/** What reads return when nothing is selected or expanded. */
type BookRow = WithoutAssociations<Book>;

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

describe('columns whose types are objects or arrays', () => {
  const covers = new TypedCQL(Covers);

  it('are selectable columns, not associations', () => {
    expectTypeOf<'image' | 'thumbnail' | 'tags' | 'meta' | 'sizes' | 'book_ID'>().toExtend<DotPath<Cover>>();
    expectTypeOf(covers.get({ columns: ['ID', 'image', 'tags'] })).resolves.toEqualTypeOf<FlattenDotPaths<Cover, 'ID' | 'image' | 'tags'>[]>();
    expectTypeOf(covers.get({ columns: ['meta', 'sizes'] })).resolves.toEqualTypeOf<{ meta: Cover['meta']; sizes: Cover['sizes'] }[]>();
    // @ts-expect-error a Buffer has no columns to navigate into
    void covers.get({ columns: ['thumbnail.byteLength'] });
    // @ts-expect-error a Map has no columns to navigate into
    void covers.get({ columns: ['meta.artist'] });
    // @ts-expect-error `many { … }` is a column, so it can't be expanded
    void covers.get({ expand: [{ ref: ['sizes'], expand: ['*'] }] });
  });

  it('are told apart from a composition of an inline aspect', () => {
    // @ts-expect-error credits is a composition
    void covers.get({ columns: ['credits'] });
    void covers.get({ expand: [{ ref: ['credits'], expand: ['*'] }] });
  });

  it('stay in the row when an association is expanded', () => {
    expectTypeOf<keyof WithoutAssociations<Cover>>().toEqualTypeOf<'ID' | 'image' | 'thumbnail' | 'tags' | 'meta' | 'sizes' | 'book_ID'>();
  });
});

describe('return types', () => {
  it('get returns rows without associations, which CAP doesn\'t load', async () => {
    expectTypeOf(repo.get()).resolves.toEqualTypeOf<BookRow[]>();
    const [row] = await repo.get();
    expectTypeOf(row.title).toEqualTypeOf<Book['title']>();
    // @ts-expect-error author was not expanded
    void row.author;
  });

  it('a row fits where the entity is expected', async () => {
    const all: Book[] = await repo.get();
    const one: Book | undefined = await repo.getByPK(1);
    void [all, one];
  });

  it('get with scalar columns returns FlattenDotPaths[]', () => {
    expectTypeOf(repo.get({ columns: ['ID', 'title'] })).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'ID' | 'title'>[]>();
  });

  it('get with dot-path column returns flattened key in result', () => {
    expectTypeOf(repo.get({ columns: ['ID', 'author.name'] })).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'ID' | 'author.name'>[]>();
  });

  it('getOne returns a row or undefined', () => {
    expectTypeOf(repo.getOne()).resolves.toEqualTypeOf<BookRow | undefined>();
  });

  it('getOne with scalar columns returns FlattenDotPaths | undefined', () => {
    expectTypeOf(repo.getOne({ columns: ['ID', 'stock'] })).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'ID' | 'stock'> | undefined>();
  });

  it('getOne with dot-path column returns flattened key in result', () => {
    expectTypeOf(repo.getOne({ columns: ['author.name'] })).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'author.name'> | undefined>();
  });

  it('getByPK returns a row or undefined', () => {
    expectTypeOf(repo.getByPK(1)).resolves.toEqualTypeOf<BookRow | undefined>();
  });

  it('columns: [] reads every column, as in CAP', () => {
    expectTypeOf(repo.get({ columns: [] })).resolves.toEqualTypeOf<BookRow[]>();
  });

  it('columns take a list kept in a variable', () => {
    const columns = ['ID', 'title'] as const;
    expectTypeOf(repo.get({ columns })).resolves.toEqualTypeOf<{ ID: Book['ID']; title: Book['title'] }[]>();
  });

  it('get with distinct returns every column', () => {
    expectTypeOf(repo.get({ distinct: true })).resolves.toEqualTypeOf<BookRow[]>();
  });

  it('get with localized returns every column', () => {
    expectTypeOf(repo.get({ localized: true })).resolves.toEqualTypeOf<BookRow[]>();
  });

  it('get with forUpdate returns every column', () => {
    expectTypeOf(repo.get({ forUpdate: true })).resolves.toEqualTypeOf<BookRow[]>();
  });

  it('getOne with distinct returns a row or undefined', () => {
    expectTypeOf(repo.getOne({ distinct: true })).resolves.toEqualTypeOf<BookRow | undefined>();
  });

  it('getOne with localized returns a row or undefined', () => {
    expectTypeOf(repo.getOne({ localized: true })).resolves.toEqualTypeOf<BookRow | undefined>();
  });

  it('getOne with forUpdate returns a row or undefined', () => {
    expectTypeOf(repo.getOne({ forUpdate: { wait: 5 } })).resolves.toEqualTypeOf<BookRow | undefined>();
  });

  it('getByPK with a key object returns a row or undefined', () => {
    expectTypeOf(repo.getByPK({ ID: 1 })).resolves.toEqualTypeOf<BookRow | undefined>();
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

  it('other writes return a count, or undefined if a service doesn\'t report it', () => {
    expectTypeOf(repo.upsert({ title: 'Dune' })).resolves.toEqualTypeOf<number | undefined>();
    expectTypeOf(repo.update({ ID: 1 }, { stock: 5 })).resolves.toEqualTypeOf<number | undefined>();
    expectTypeOf(repo.update({ ID: 1 }, { stock: { '-=': 1 } })).resolves.toEqualTypeOf<number | undefined>();
    expectTypeOf(repo.delete({ ID: 1 })).resolves.toEqualTypeOf<number | undefined>();
    expectTypeOf(repo.deleteByPK(1)).resolves.toEqualTypeOf<number | undefined>();
  });
});

// ---------------------------------------------------------------------------
// Expands: the type has exactly what CAP returns
// ---------------------------------------------------------------------------

describe('expand', () => {
  type AuthorRow = WithoutAssociations<Author>;

  it('adds the association to the columns of the entity', async () => {
    const [row] = await repo.get({ expand: [{ ref: ['author'], expand: ['*'] }] });
    expectTypeOf(row.title).toEqualTypeOf<Book['title']>();
    expectTypeOf(row.author).toEqualTypeOf<AuthorRow | null>();
    // @ts-expect-error genre was not expanded
    void row.genre;
    // @ts-expect-error the author's books were not expanded
    void row.author?.books;
  });

  it('returns the same row from get, getOne, getByPK and select', () => {
    type BookWithAuthor = Expanded<Book, { ref: ['author']; expand: ['*'] }>;
    const expand = [{ ref: ['author'], expand: ['*'] }] as const;
    expectTypeOf(repo.get({ expand })).resolves.toEqualTypeOf<BookWithAuthor[]>();
    expectTypeOf(repo.getOne({ expand })).resolves.toEqualTypeOf<BookWithAuthor | undefined>();
    expectTypeOf(repo.getByPK(1, expand)).resolves.toEqualTypeOf<BookWithAuthor | undefined>();
    expectTypeOf(cds.db.run(repo.select({ expand }))).resolves.toEqualTypeOf<BookWithAuthor[]>();
  });

  it('takes one statement as well as a list', () => {
    expectTypeOf(repo.get({ expand: { ref: ['author'], expand: ['*'] } })).resolves
      .toEqualTypeOf<Expanded<Book, { ref: ['author']; expand: ['*'] }>[]>();
  });

  it('expands to-many associations to arrays', async () => {
    const [row] = await repo.get({ expand: [{ ref: ['author'], expand: ['*'] }, { ref: ['chapters'], expand: ['*'] }] });
    expectTypeOf(row.chapters).toEqualTypeOf<WithoutAssociations<Chapter>[]>();
    expectTypeOf(row.author).toEqualTypeOf<AuthorRow | null>();
  });

  it('has the columns of a nested level only with \'*\'', async () => {
    const [full] = await repo.get({ expand: [{ ref: ['author'], expand: ['*', { ref: ['books'], expand: ['*'] }] }] });
    expectTypeOf(full.author?.name).toEqualTypeOf<Author['name']>();
    expectTypeOf(full.author?.books).toEqualTypeOf<BookRow[] | undefined>();
    const [bare] = await repo.get({ expand: [{ ref: ['author'], expand: [{ ref: ['books'], expand: ['*'] }] }] });
    expectTypeOf(bare.author).toEqualTypeOf<{ books: BookRow[] } | null>();
    // @ts-expect-error CAP returns only the books of the author
    void bare.author?.name;
  });

  it('rejects unknown associations on every level', () => {
    // @ts-expect-error 'autor' is not an association of Book
    void repo.get({ expand: [{ ref: ['autor'], expand: ['*'] }] });
    // @ts-expect-error title is a column
    void repo.get({ expand: [{ ref: ['title'], expand: ['*'] }] });
    // @ts-expect-error 'bookz' is not an association of Author
    void repo.getByPK(1, [{ ref: ['author'], expand: ['*', { ref: ['bookz'], expand: ['*'] }] }]);
  });

  it('rejects an expand that reads nothing', () => {
    // @ts-expect-error CAP leaves the author out without an inner expand
    void repo.get({ expand: [{ ref: ['author'] }] });
    // @ts-expect-error an empty inner expand is invalid SQL
    void repo.get({ expand: [{ ref: ['author'], expand: [] }] });
  });

  it('can\'t be combined with columns', () => {
    // @ts-expect-error expand reads every column
    void repo.get({ columns: ['ID'], expand: [{ ref: ['author'], expand: ['*'] }] });
    // @ts-expect-error expand reads every column
    void repo.getOne({ columns: ['ID'], expand: [{ ref: ['author'], expand: ['*'] }] });
  });

  it('may be missing at runtime if its type doesn\'t say which associations it names', async () => {
    const expand = [] as ExpandInput<Book>;
    expectTypeOf(repo.get({ expand })).resolves.toEqualTypeOf<Book[]>();
  });

  it('returns either row if it may be undefined', () => {
    const withAuthor = [{ ref: ['author'], expand: ['*'] }] as const;
    const expand = Math.random() > 0.5 ? withAuthor : undefined;
    type EitherRow = BookRow | Expanded<Book, typeof withAuthor>;
    expectTypeOf(repo.get({ expand })).resolves.toEqualTypeOf<EitherRow[]>();
    expectTypeOf(repo.getOne({ expand })).resolves.toEqualTypeOf<EitherRow | undefined>();
    expectTypeOf(repo.getByPK(1, expand)).resolves.toEqualTypeOf<EitherRow | undefined>();
    expectTypeOf(repo.get({ expand: undefined })).resolves.toEqualTypeOf<BookRow[]>();
  });
});

// ---------------------------------------------------------------------------
// PK: every key column, or the value of the only one
// ---------------------------------------------------------------------------

describe('PK', () => {
  it('takes the value of a single key, whatever its name', () => {
    void repo.getByPK(1);
    void repo.getByPK('1'); // values are not checked against the column type
    void new TypedCQL(Currencies).getByPK('EUR');
    void new TypedCQL(Currencies).deleteByPK({ code: 'EUR' });
  });

  it('takes an object with every column of a composite key', () => {
    expectTypeOf<{ book_ID: number; locale: string }>().toExtend<PK<BookTranslation>>();
    void new TypedCQL(BookTranslations).getByPK({ book_ID: 1, locale: 'en' });
  });

  it('takes the foreign key of an association in the key', () => {
    expectTypeOf<{ book_ID: number; reviewer: string }>().toExtend<PK<Review>>();
    // @ts-expect-error the association itself is not a value
    void new TypedCQL(Reviews).getByPK({ book: 1, reviewer: 'ada' });
  });

  it('takes IsActiveEntity for a draft-enabled entity, without needing it', () => {
    void new TypedCQL(Drafts).getByPK(1);
    void new TypedCQL(Drafts).getByPK({ ID: 1, IsActiveEntity: false });
    // @ts-expect-error Book has no drafts
    void repo.getByPK({ ID: 1, IsActiveEntity: false });
  });

  it('rejects keys that don\'t identify a row', () => {
    const translations = new TypedCQL(BookTranslations);
    // @ts-expect-error the locale is missing
    void translations.deleteByPK({ book_ID: 1 });
    // @ts-expect-error a composite key needs an object
    void translations.deleteByPK(1);
    // @ts-expect-error no key column
    void repo.deleteByPK({});
    // @ts-expect-error author_ID is no key column
    void repo.deleteByPK({ author_ID: 1 });
    // @ts-expect-error a further column
    void repo.deleteByPK({ ID: 1, stock: 0 });
    // @ts-expect-error undefined
    void repo.getByPK(undefined);
    // @ts-expect-error an operator would match several rows
    void repo.deleteByPK({ ID: { '>': 0 } });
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

  it('rejects associations, which CAP can\'t compare', () => {
    // @ts-expect-error chapters is a composition
    void repo.get({ where: { chapters: 1 } });
    // @ts-expect-error filter on author_ID instead
    void repo.delete({ author: 1 });
  });

  it('can be built step by step for reads', () => {
    const title = undefined as string | undefined;
    const where: WhereClause<Book> = {};
    where.stock = 0;
    if (title) where.title = title;
    void repo.get({ where });
    void repo.get({ where: { ...(title ? { title } : {}) } });
    void repo.count({ stock: 0, or: title ? { title } : undefined });
    const example: Partial<Book> = {};
    void repo.get({ where: example });
    // @ts-expect-error 'titel' is not a column of Book
    where.titel = 'Dune';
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
    const partial: Partial<Book> = {};
    // @ts-expect-error every column may be missing
    void repo.delete(partial);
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
  it('names its columns in the second parameter, so that the row can be narrowed', () => {
    const options: SelectOptions<Book, 'ID' | 'author.name'> = { columns: ['ID', 'author.name'], limit: 1 };
    expectTypeOf(repo.get(options)).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'ID' | 'author.name'>[]>();
  });

  it('has no columns without it, so that the row is complete', () => {
    const options: SelectOptions<Book> = { where: { stock: 0 }, limit: 1 };
    expectTypeOf(repo.get(options)).resolves.toEqualTypeOf<BookRow[]>();
    // @ts-expect-error SelectOptions<Book> would hide which columns are missing
    const narrowed: SelectOptions<Book> = { columns: ['ID'] };
    void narrowed;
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
    expectTypeOf<SelectOptions<Book>['orderBy']>().toEqualTypeOf<OrderBy<Book> | readonly OrderBy<Book>[] | undefined>();
    const orderBy = ['author.name', 'title desc'] as const;
    void repo.get({ orderBy });
    void repo.get({ orderBy: ['author.name', 'title desc', 'stock asc'] });
    // @ts-expect-error 'titel' is not a column of Book
    void repo.get({ orderBy: 'titel' });
    // @ts-expect-error a to-many path repeats the book for every chapter
    void repo.get({ orderBy: 'chapters.title' });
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

  it('search is one term, because CAP fails on several on SQLite', () => {
    expectTypeOf<SelectOptions<Book>['search']>().toEqualTypeOf<string | undefined>();
    // @ts-expect-error a list of terms
    void repo.get({ search: ['Dune', 'Emma'] });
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
    expectTypeOf(repo.getOne({ search: 'Dune' })).resolves.toEqualTypeOf<BookRow | undefined>();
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

  it('does not include paths that end in an association, which CAP drops', () => {
    expectTypeOf<'author.books'>().not.toExtend<DotPath<Book>>();
    expectTypeOf<'genre.parent'>().not.toExtend<DotPath<Book>>();
    expectTypeOf<'genre.parent_ID'>().toExtend<DotPath<Book>>();
  });

  it('does not include paths into to-many associations, which repeat the row', () => {
    expectTypeOf<'chapters.title'>().not.toExtend<DotPath<Book>>();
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

  it('is null for a row without the association, also for a key', () => {
    expectTypeOf<ResolveDotPath<Book, 'author.ID'>>().toEqualTypeOf<Author['ID'] | null>();
    // The association is part of the key, so it always has a target.
    expectTypeOf<ResolveDotPath<Review, 'book.ID'>>().toEqualTypeOf<Book['ID']>();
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
  it('is iterable over keys, with affectedRows and what the driver returned', () => {
    expectTypeOf<InsertResult<Book>>().toExtend<Iterable<Partial<BookRow>>>();
    expectTypeOf<InsertResult<Book>['affectedRows']>().toEqualTypeOf<number>();
    expectTypeOf<InsertResult<Book>['results']>().toEqualTypeOf<readonly unknown[]>();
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

  it('narrows its rows like get', () => {
    expectTypeOf(cds.db.run(repo.select({ columns: ['ID', 'author.name'] }))).resolves
      .toEqualTypeOf<FlattenDotPaths<Book, 'ID' | 'author.name'>[]>();
  });
});

// ---------------------------------------------------------------------------
// Wrappers around TypedCQL, with the exported types
// ---------------------------------------------------------------------------

describe('wrappers', () => {
  it('pass columns and expands on without losing the row type', () => {
    function pick<K extends DotPath<Book>>(...columns: K[]): Promise<Row<Book, K>[]> {
      return repo.get({ columns });
    }
    function page<K extends DotPath<Book> = never>(options: SelectOptions<Book, K>): Promise<Row<Book, K>[]> {
      return repo.get({ ...options, limit: 20 });
    }
    function load<const E extends ExpandInput<Book>>(expand: E): Promise<Expanded<Book, E>[]> {
      return repo.get({ expand });
    }
    expectTypeOf(pick('ID', 'title')).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'ID' | 'title'>[]>();
    expectTypeOf(page({ where: { stock: 0 } })).resolves.toEqualTypeOf<BookRow[]>();
    expectTypeOf(page({ columns: ['ID'] })).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'ID'>[]>();
    expectTypeOf(load([{ ref: ['author'], expand: ['*'] }])).resolves.toEqualTypeOf<Expanded<Book, { ref: ['author']; expand: ['*'] }>[]>();
    // @ts-expect-error 'autor' is not an association of Book
    void load([{ ref: ['autor'], expand: ['*'] }]);
  });

  it('can be a generic base class', () => {
    class Repository<T extends { ID?: number }> extends TypedCQL<T> {
      byId(ID: number) { return this.getOne({ where: { ID } }); }
      find(where: WhereClause<T>): Promise<WithoutAssociations<T>[]> { return this.get({ where }); }
      load(pk: PK<T>) { return this.getByPK(pk); }
      sorted(orderBy: OrderBy<T>, options?: SelectOptions<T>) { return this.get({ ...options, orderBy }); }
      only<K extends DotPath<T>>(columns: readonly K[]) { return this.get({ columns }); }
    }
    const books = new Repository(Books);
    expectTypeOf(books.byId(1)).resolves.toEqualTypeOf<BookRow | undefined>();
    expectTypeOf(books.find({ stock: 0 })).resolves.toEqualTypeOf<BookRow[]>();
    expectTypeOf(books.only(['title'])).resolves.toEqualTypeOf<FlattenDotPaths<Book, 'title'>[]>();
    void [books.load(1), books.sorted('title desc')];
    // @ts-expect-error 'stok' is not a column of Book
    void books.find({ stok: 0 });
  });
});

// The examples in the docstrings, so that they keep compiling.
describe('examples in docstrings', () => {
  it('expand statements', () => {
    expectTypeOf<{ ref: ['author']; expand: ['*'] }>().toExtend<ExpandStatement<Book>>();
    expectTypeOf<{ ref: ['author']; expand: ['*', { ref: ['books']; expand: ['*'] }] }>().toExtend<ExpandStatement<Book>>();
  });

  it('a grouped select', () => {
    void repo.select({ where: { stock: { '>': 0 } } }).columns('author_ID', 'count(*) as books').groupBy('author_ID');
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
    expectTypeOf(books.get({ where: { stock: 0 }, limit: 20 })).resolves.toEqualTypeOf<BookRow[]>();
    expectTypeOf(books.getOne({ where: { title: 'Dune' } })).resolves.toEqualTypeOf<BookRow | undefined>();
    void new TypedCQL(BookTranslations).getByPK({ book_ID: 1, locale: 'en' });
    expectTypeOf(books.count({ stock: 0 })).resolves.toBeNumber();
    void books.get({ orderBy: ['author.name', 'title desc'] });
    void books.get({ limit: 20, skip: 40 });
    void books.getByPK(1, [{ ref: ['author'], expand: ['*'] }]);
    const withAuthor = [{ ref: ['author'], expand: ['*'] }] as const;
    void books.get({ expand: withAuthor });
  });

  it('narrows columns and expands', async () => {
    const [row] = await books.get({ columns: ['ID', 'author.name'] });
    expectTypeOf(row.author_name).toEqualTypeOf<string | null | undefined>();
    const [expanded] = await books.get({ expand: [{ ref: ['author'], expand: ['*', { ref: ['books'], expand: ['*'] }] }] });
    expectTypeOf(expanded.author?.name).toEqualTypeOf<string | null | undefined>();
    expectTypeOf(expanded.author?.books).toEqualTypeOf<BookRow[] | undefined>();
    // @ts-expect-error two association hops
    void books.get({ columns: ['author.books.title'] });
    // @ts-expect-error a path into a to-many association
    void books.get({ columns: ['chapters.title'] });
    // @ts-expect-error `expand` with `columns`
    void books.get({ columns: ['ID'], expand: [{ ref: ['author'], expand: ['*'] }] });
    // @ts-expect-error a bare association is not a column
    void books.get({ columns: ['author'] });
  });

  it('filters', () => {
    void books.get({ where: { ID: [1, 2, 3] } });
    void books.get({ where: { author_ID: null } });
    void books.get({ where: { stock: { '>': 3 } } });
    void books.get({ where: { stock: { between: 1, and: 5 } } });
    void books.get({ where: { title: { like: '%Dune%' } } });
    void books.get({ where: { author_ID: 1, or: { author_ID: 3 } } });
    void books.get({ where: { genre_ID: 2, and: { author_ID: 1, or: { author_ID: 3 } } } });
    const where: WhereClause<Book> = {};
    where.stock = 0;
    void books.get({ where });
    // @ts-expect-error a level with only `or`
    void books.get({ where: { or: { author_ID: 3 } } });
  });

  it('writes', () => {
    void books.insert({ ID: 10, title: 'Children of Dune', stock: 7 });
    void books.insert([{ ID: 11, title: 'A' }, { ID: 12, title: 'B' }]);
    void books.insert({ ID: 13, title: 'Emma', chapters: [{ ID: 1, title: 'Volume I' }] });
    expectTypeOf(books.upsert({ ID: 10, title: 'Children of Dune', stock: 6 })).resolves.toEqualTypeOf<number | undefined>();
    expectTypeOf(books.update({ ID: 10 }, { stock: { '-=': 1 } })).resolves.toEqualTypeOf<number | undefined>();
    expectTypeOf(books.delete({ stock: 0 })).resolves.toEqualTypeOf<number | undefined>();
    expectTypeOf(books.deleteByPK(10)).resolves.toEqualTypeOf<number | undefined>();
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

  it('does not type what UPDATE and DELETE return (TypedCQL returns the count)', () => {
    expectTypeOf(UPDATE.entity(Books).set({ stock: 1 })).resolves.toBeAny();
    expectTypeOf(DELETE.from(Books).where({ ID: 1 })).resolves.toBeAny();
  });

  it('accepts an empty where on DELETE (TypedCQL does not)', () => {
    void DELETE.from(Books).where({});
  });
});
