import { ApiProperty } from '@nestjs/swagger';
import type { Book } from '@task/contracts';

export class BookDto implements Book {
  @ApiProperty({
    example: '/works/OL45804W',
    description: 'Open Library work key — the natural id.',
  })
  key!: string;

  @ApiProperty({ example: 'The Hobbit' })
  title!: string;

  @ApiProperty({ type: [String], example: ['J.R.R. Tolkien'] })
  authors!: string[];

  @ApiProperty({
    example: 1937,
    description:
      'First publication year; `0` when unknown — `null` is never stored.',
  })
  year!: number;

  @ApiProperty({ type: [String], example: ['eng'] })
  languages!: string[];

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 6979861,
    description: 'Cover image id, or null.',
  })
  coverId!: number | null;

  @ApiProperty({ example: 120 })
  editionCount!: number;

  @ApiProperty({ example: '2026-07-24T09:19:42.000Z' })
  ingestedAt!: Date;
}
