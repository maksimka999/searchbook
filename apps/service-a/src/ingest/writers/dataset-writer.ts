import ExcelJS from 'exceljs';
import { createWriteStream, type WriteStream } from 'node:fs';
import { once } from 'node:events';
import type { DatasetFormat } from '@task/contracts';
import {
  DATASET_COLUMNS,
  LIST_SEPARATOR,
  type DatasetRecord,
} from '../domain/dataset-record';

export interface DatasetWriter {
  write(record: DatasetRecord): Promise<void>;
  close(): Promise<void>;
}

class NdjsonWriter implements DatasetWriter {
  private readonly stream: WriteStream;

  private failure: Error | null = null;

  constructor(filePath: string) {
    this.stream = createWriteStream(filePath, { encoding: 'utf8' });
    this.stream.on('error', (error: Error) => {
      this.failure ??= error;
    });
  }

  async write(record: DatasetRecord): Promise<void> {
    if (this.failure) throw this.failure;

    if (!this.stream.write(`${JSON.stringify(record)}\n`)) {
      await once(this.stream, 'drain');
    }
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.stream.end((error?: Error | null) =>
        error ? reject(error) : resolve(),
      );
    });
    if (this.failure) throw this.failure;
  }
}

class XlsxWriter implements DatasetWriter {
  private readonly workbook: ExcelJS.stream.xlsx.WorkbookWriter;
  private readonly sheet: ExcelJS.Worksheet;

  constructor(filePath: string) {
    this.workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      filename: filePath,
      useStyles: false,
    });
    this.sheet = this.workbook.addWorksheet('books');
    this.sheet.columns = DATASET_COLUMNS.map((column) => ({
      header: column,
      key: column,
    }));
  }

  async write(record: DatasetRecord): Promise<void> {
    this.sheet
      .addRow({
        ...record,
        authors: record.authors.join(LIST_SEPARATOR),
        languages: record.languages.join(LIST_SEPARATOR),
      })
      .commit();
  }

  async close(): Promise<void> {
    this.sheet.commit();
    await this.workbook.commit();
  }
}

export function createDatasetWriter(
  format: DatasetFormat,
  filePath: string,
): DatasetWriter {
  return format === 'xlsx'
    ? new XlsxWriter(filePath)
    : new NdjsonWriter(filePath);
}
