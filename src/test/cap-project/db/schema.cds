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
      meta      : Map;
      sizes     : many { width : Integer; height : Integer; };
      book      : Association to Books;
      credits   : Composition of many { key pos : Integer; name : String; };
}

// The key is not named ID, and an ordinary column is.
entity Currencies {
  key code : String(3);
      ID   : String;
      name : String;
}

// A key that is an association: CAP keeps it as the foreign key book_ID.
entity Reviews {
  key book     : Association to Books;
  key reviewer : String;
      stars    : Integer;
}

// CAP reads { val: … } in a where object as a constant, not as this column.
entity Settings {
  key name : String;
      val  : Integer;
}
