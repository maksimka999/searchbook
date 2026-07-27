import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonArrayParser } from './json-array.parser';
import { NdjsonParser } from './ndjson.parser';
import { ParserRegistry } from './parser.registry';
import { XlsxParser } from './xlsx.parser';

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ingest-parsers-'));
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function fixture(name: string, contents: string): Promise<string> {
  const path = join(dir, name);
  await writeFile(path, contents, 'utf8');
  return path;
}

async function collect(iterable: AsyncIterable<unknown>): Promise<unknown[]> {
  const out: unknown[] = [];
  for await (const item of iterable) out.push(item);
  return out;
}

describe('NdjsonParser', () => {
  const parser = new NdjsonParser();

  it('yields one parsed record per line', async () => {
    const path = await fixture('good.ndjson', '{"key":"a"}\n{"key":"b"}\n');

    await expect(collect(parser.parse(path))).resolves.toEqual([
      { key: 'a' },
      { key: 'b' },
    ]);
  });

  it('skips blank lines and tolerates a missing trailing newline', async () => {
    const path = await fixture(
      'gaps.ndjson',
      '{"key":"a"}\n\n   \n{"key":"b"}',
    );

    await expect(collect(parser.parse(path))).resolves.toHaveLength(2);
  });

  it('yields a malformed line as raw text instead of swallowing it', async () => {
    const path = await fixture(
      'broken.ndjson',
      '{"key":"a"}\n{not json}\n{"key":"b"}\n',
    );

    await expect(collect(parser.parse(path))).resolves.toEqual([
      { key: 'a' },
      '{not json}',
      { key: 'b' },
    ]);
  });

  it('handles CRLF line endings', async () => {
    const path = await fixture('crlf.ndjson', '{"key":"a"}\r\n{"key":"b"}\r\n');

    await expect(collect(parser.parse(path))).resolves.toEqual([
      { key: 'a' },
      { key: 'b' },
    ]);
  });

  it('yields nothing for an empty file', async () => {
    const path = await fixture('empty.ndjson', '');

    await expect(collect(parser.parse(path))).resolves.toEqual([]);
  });
});

describe('JsonArrayParser', () => {
  const parser = new JsonArrayParser();

  it('streams the elements of a top-level array', async () => {
    const path = await fixture('array.json', '[{"key":"a"},{"key":"b"}]');

    await expect(collect(parser.parse(path))).resolves.toEqual([
      { key: 'a' },
      { key: 'b' },
    ]);
  });

  it('yields nothing for an empty array', async () => {
    const path = await fixture('empty-array.json', '[]');

    await expect(collect(parser.parse(path))).resolves.toEqual([]);
  });
});

describe('ParserRegistry', () => {
  const registry = new ParserRegistry(
    new NdjsonParser(),
    new JsonArrayParser(),
    new XlsxParser(),
  );

  it.each([
    ['data.ndjson', NdjsonParser],
    ['data.jsonl', NdjsonParser],
    ['data.json', JsonArrayParser],
    ['data.xlsx', XlsxParser],
  ])('picks the right strategy for %s', (file, expected) => {
    expect(registry.forFile(file)).toBeInstanceOf(expected);
  });

  it('matches the extension case-insensitively', () => {
    expect(registry.forFile('/data/DATA.NDJSON')).toBeInstanceOf(NdjsonParser);
  });

  it('rejects an unsupported extension as a 400 that names what is accepted', () => {
    expect(() => registry.forFile('notes.txt')).toThrow(
      /Unsupported file type/,
    );

    expect(() => registry.forFile('notes.txt')).toThrow(
      expect.objectContaining({ status: 400 }) as unknown as Error,
    );
  });

  it('reports support without throwing', () => {
    expect(registry.isSupported('data.ndjson')).toBe(true);
    expect(registry.isSupported('data.txt')).toBe(false);
  });

  it('lists every supported extension', () => {
    expect(registry.supportedExtensions).toEqual(
      expect.arrayContaining(['.ndjson', '.jsonl', '.json', '.xlsx']),
    );
  });
});
