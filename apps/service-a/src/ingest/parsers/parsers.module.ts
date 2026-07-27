import { Module } from '@nestjs/common';
import { JsonArrayParser } from './json-array.parser';
import { NdjsonParser } from './ndjson.parser';
import { ParserRegistry } from './parser.registry';
import { XlsxParser } from './xlsx.parser';

@Module({
  providers: [NdjsonParser, JsonArrayParser, XlsxParser, ParserRegistry],
  exports: [ParserRegistry],
})
export class ParsersModule {}
