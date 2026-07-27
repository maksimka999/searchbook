import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationQueryDto } from '@task/common';
import type { BookSearchParams } from '@task/contracts';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, MinLength } from 'class-validator';

export class SearchQueryDto
  extends PaginationQueryDto
  implements BookSearchParams
{
  @ApiPropertyOptional({
    description:
      'Free-text query matched against the word prefixes of title and authors. Every word is ' +
      'required; the last one is matched as a prefix, so a partially typed word still finds rows. ' +
      'A filter only — results are ordered by year, not by relevance (see the endpoint description).',
    minLength: 2,
    example: 'tolkie',
  })
  @IsOptional()
  @IsString()
  @MinLength(2)
  q?: string;

  @ApiPropertyOptional({
    description:
      'Exact ISO-639 language code as stored on the book (`eng`, `ger`, …).',
    example: 'eng',
  })
  @IsOptional()
  @IsString()
  language?: string;

  @ApiPropertyOptional({
    description: 'Earliest publication year, inclusive.',
    example: 1990,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  yearFrom?: number;

  @ApiPropertyOptional({
    description: 'Latest publication year, inclusive.',
    example: 2020,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  yearTo?: number;
}
