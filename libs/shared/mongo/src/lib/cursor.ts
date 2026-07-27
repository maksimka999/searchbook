import { BadRequestException } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import type { Document, Filter } from 'mongodb';

export type SortDirection = 1 | -1;

export type SortSpec = ReadonlyArray<
  readonly [field: string, direction: SortDirection]
>;

type WireValue =
  { $oid: string } | { $date: number } | string | number | boolean | null;

function toWire(value: unknown): WireValue {
  if (value instanceof ObjectId) return { $oid: value.toHexString() };
  if (value instanceof Date) return { $date: value.getTime() };
  if (value === null) return null;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  throw new Error(
    `Value of type ${typeof value} cannot be used as a cursor component`,
  );
}

function fromWire(wire: unknown): unknown {
  if (wire !== null && typeof wire === 'object') {
    const tagged = wire as Record<string, unknown>;

    if ('$oid' in tagged) {
      const value = tagged['$oid'];
      if (typeof value !== 'string' || !ObjectId.isValid(value)) {
        throw new Error('malformed ObjectId in cursor');
      }
      return new ObjectId(value);
    }

    if ('$date' in tagged) {
      const value = tagged['$date'];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error('malformed timestamp in cursor');
      }
      return new Date(value);
    }

    throw new Error('unknown tagged value in cursor');
  }
  return wire;
}

export function encodeCursor(values: readonly unknown[]): string {
  return Buffer.from(JSON.stringify(values.map(toWire)), 'utf8').toString(
    'base64url',
  );
}

export function decodeCursor(cursor: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (!Array.isArray(parsed))
      throw new Error('cursor payload is not an array');
    return parsed.map(fromWire);
  } catch {
    throw new BadRequestException('Malformed pagination cursor');
  }
}

export function buildKeysetFilter<T extends Document>(
  sort: SortSpec,
  values: readonly unknown[],
): Filter<T> {
  if (sort.length === 0) {
    throw new Error('buildKeysetFilter requires at least one sort field');
  }
  if (sort.length !== values.length) {
    throw new BadRequestException(
      'Pagination cursor does not match the requested sort order',
    );
  }

  const clauses: Document[] = sort.map(([, direction], index) => {
    const clause: Document = {};

    for (let prior = 0; prior < index; prior += 1) {
      clause[sort[prior][0]] = values[prior];
    }

    clause[sort[index][0]] = {
      [direction === 1 ? '$gt' : '$lt']: values[index],
    };
    return clause;
  });

  return (clauses.length === 1 ? clauses[0] : { $or: clauses }) as Filter<T>;
}

export function toMongoSort(sort: SortSpec): Record<string, SortDirection> {
  return Object.fromEntries(sort) as Record<string, SortDirection>;
}

export function cursorValuesOf(document: Document, sort: SortSpec): unknown[] {
  return sort.map(([field]) => document[field]);
}
