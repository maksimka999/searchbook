export interface FileParser {
  readonly extensions: readonly string[];

  parse(filePath: string): AsyncIterable<unknown>;
}
