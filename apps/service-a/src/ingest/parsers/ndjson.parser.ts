import { Injectable } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import type { FileParser } from './file-parser.interface';

@Injectable()
export class NdjsonParser implements FileParser {
  readonly extensions = ['.ndjson', '.jsonl'] as const;

  async *parse(filePath: string): AsyncIterable<unknown> {
    const lines = createInterface({
      input: createReadStream(filePath, { encoding: 'utf8' }),
      crlfDelay: Infinity,
    });

    for await (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.length === 0) continue;

      try {
        yield JSON.parse(trimmed);
      } catch {
        yield trimmed;
      }
    }
  }
}
