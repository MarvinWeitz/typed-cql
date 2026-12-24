using { bookshop } from '../db/schema';

service BookshopService {
  entity Books    as projection on bookshop.Books;
  entity Authors  as projection on bookshop.Authors;
  entity Genres   as projection on bookshop.Genres;
  entity Chapters as projection on bookshop.Chapters;

  entity Currencies as projection on bookshop.Currencies;
  entity Reviews    as projection on bookshop.Reviews;

  @odata.draft.enabled
  entity Drafts   as projection on bookshop.Covers;
}

// Only reachable with a role, to test that queries don't bypass the service.
@requires: 'admin'
service AdminService {
  entity Books as projection on bookshop.Books;
}
