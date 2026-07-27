import { BadRequestException, Injectable } from '@nestjs/common';
import { extname } from 'node:path';
import type { FileParser } from './file-parser.interface';
import { JsonArrayParser } from './json-array.parser';
import { NdjsonParser } from './ndjson.parser';
import { XlsxParser } from './xlsx.parser';

@Injectable()
export class ParserRegistry {
  private readonly byExtension = new Map<string, FileParser>();

  constructor(
    ndjson: NdjsonParser,
    jsonArray: JsonArrayParser,
    xlsx: XlsxParser,
  ) {
    for (const parser of [ndjson, jsonArray, xlsx]) {
      for (const extension of parser.extensions) {
        this.byExtension.set(extension, parser);
      }
    }
  }

  get supportedExtensions(): string[] {
    return [...this.byExtension.keys()];
  }

  isSupported(filePath: string): boolean {
    return this.byExtension.has(extname(filePath).toLowerCase());
  }

  forFile(filePath: string): FileParser {
    const parser = this.byExtension.get(extname(filePath).toLowerCase());

    if (!parser) {
      throw new BadRequestException(
        `Unsupported file type. Expected one of: ${this.supportedExtensions.join(', ')}`,
      );
    }

    return parser;
  }
}
