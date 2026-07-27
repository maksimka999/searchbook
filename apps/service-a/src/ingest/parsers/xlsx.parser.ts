import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { DATASET_COLUMNS } from '../domain/dataset-record';
import type { FileParser } from './file-parser.interface';

@Injectable()
export class XlsxParser implements FileParser {
  readonly extensions = ['.xlsx'] as const;

  async *parse(filePath: string): AsyncIterable<unknown> {
    const workbook = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
      entries: 'emit',
      sharedStrings: 'cache',
      worksheets: 'emit',
    });

    for await (const worksheet of workbook) {
      let header: string[] | null = null;

      for await (const row of worksheet) {
        const cells = readCells(row);

        if (header === null) {
          header = cells.map((cell) => String(cell ?? '').trim());
          continue;
        }

        yield Object.fromEntries(
          header.map((column, index) => [
            column || DATASET_COLUMNS[index] || `col${index}`,
            cells[index] ?? null,
          ]),
        );
      }

      break;
    }
  }
}

function readCells(row: ExcelJS.Row): unknown[] {
  const values = row.values;
  const cells = Array.isArray(values) ? values.slice(1) : [];

  return cells.map((cell) => {
    if (cell === null || cell === undefined) return null;
    if (typeof cell === 'object' && 'text' in cell)
      return (cell as { text: string }).text;
    if (typeof cell === 'object' && 'result' in cell)
      return (cell as { result: unknown }).result;
    return cell;
  });
}
