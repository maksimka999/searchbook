import { Injectable } from '@nestjs/common';
import type { Book, PaginatedResponse } from '@task/contracts';
import type { WithId } from 'mongodb';
import { BooksRepository } from '../ingest/repositories/books.repository';
import type { SearchQueryDto } from './dto/search-query.dto';

@Injectable()
export class SearchService {
  constructor(private readonly books: BooksRepository) {}

  async search(query: SearchQueryDto): Promise<PaginatedResponse<Book>> {
    const page = await this.books.search(query);
    return { items: page.items.map(toBook), nextCursor: page.nextCursor };
  }
}

function toBook({ _id, ...book }: WithId<Book>): Book {
  void _id;
  return book;
}
