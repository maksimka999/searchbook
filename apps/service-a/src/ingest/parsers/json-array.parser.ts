import { Injectable } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { parser as jsonParser } from 'stream-json';
import { streamArray } from 'stream-json/streamers/StreamArray';
import type { FileParser } from './file-parser.interface';

@Injectable()
export class JsonArrayParser implements FileParser {
  readonly extensions = ['.json'] as const;

  async *parse(filePath: string): AsyncIterable<unknown> {
    const pipeline = createReadStream(filePath)
      .pipe(jsonParser())
      .pipe(streamArray());

    for await (const chunk of pipeline) {
      yield (chunk as { value: unknown }).value;
    }
  }
}
