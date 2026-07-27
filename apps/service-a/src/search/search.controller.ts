import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiPaginatedResponse } from '@task/common';
import type { Book, PaginatedResponse } from '@task/contracts';
import { BookDto } from './dto/book.dto';
import { SearchQueryDto } from './dto/search-query.dto';
import { SearchService } from './search.service';

@ApiTags('search')
@Controller('search')
@UseGuards(ThrottlerGuard)
@Throttle({ default: { ttl: 60_000, limit: 300 } })
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  @ApiOperation({
    summary: 'Search books with keyset pagination',
    description:
      'Filters on any combination of free text (`q`), language and year range, and returns a ' +
      'cursor-paginated page. Results are ordered `{ year: -1, _id: 1 }` — a stable, unique-tailed ' +
      'order, never text relevance (MongoDB cannot range on `$meta: "textScore"`, so a keyset over ' +
      'score is impossible).\n\n' +
      '`q` matches **word prefixes** over an indexed term array built from title and authors, not ' +
      'a text index: `q=tolkie` already finds Tolkien, which is what a typeahead needs. Words are ' +
      'ANDed, and the last word of the query is the one treated as a prefix.\n\n' +
      'To page: send the request with no `cursor` for the first page, then pass the `nextCursor` ' +
      'from each response back as `cursor`. The cursor encodes the `[year, _id]` of the last row, ' +
      'so pages are indexed range scans and inserting rows between requests never shifts or ' +
      'duplicates results. A `null` `nextCursor` means the list is exhausted.',
  })
  @ApiPaginatedResponse(
    BookDto,
    'One page of matching books, newest publication year first',
  )
  @ApiBadRequestResponse({
    description: 'Malformed cursor or invalid query parameters',
  })
  @ApiTooManyRequestsResponse({ description: 'Rate limit exceeded' })
  find(@Query() query: SearchQueryDto): Promise<PaginatedResponse<Book>> {
    return this.search.search(query);
  }
}
