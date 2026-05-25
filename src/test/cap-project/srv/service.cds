using { bookshop } from '../db/schema';

service BookshopService {
  entity Books    as projection on bookshop.Books;
  entity Authors  as projection on bookshop.Authors;
  entity Genres   as projection on bookshop.Genres;
  entity Chapters as projection on bookshop.Chapters;
}
