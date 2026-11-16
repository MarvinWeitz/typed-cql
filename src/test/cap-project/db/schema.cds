using { managed } from '@sap/cds/common';

namespace bookshop;

entity Authors : managed {
  key ID          : Integer;
      name        : String;
      dateOfBirth : Date;
      books       : Association to many Books on books.author = $self;
}

entity Genres {
  key ID     : Integer;
      name   : String;
      parent : Association to Genres;
}

@cds.query.limit.max: 1000
entity Books : managed {
  key ID       : Integer;
      title    : localized String;
      descr    : localized String;
      stock    : Integer;
      price    : Decimal(9,2);
      author   : Association to Authors;
      genre    : Association to Genres;
      chapters : Composition of many Chapters on chapters.book = $self;
}

entity Chapters {
  key ID      : Integer;
      title   : String;
      content : LargeString;
      book    : Association to Books;
}

entity BookTranslations {
  key book_ID  : Integer;
  key locale   : String(5);
      summary  : String;
}

// Columns whose TypeScript types are objects or arrays, but which are not associations.
entity Covers {
  key ID        : Integer;
      image     : LargeBinary @Core.MediaType: 'image/png';
      thumbnail : Binary;
      tags      : many String;
      book      : Association to Books;
}
