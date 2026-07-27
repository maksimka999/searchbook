import { BadRequestException } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import {
  buildKeysetFilter,
  cursorValuesOf,
  decodeCursor,
  encodeCursor,
  toMongoSort,
  type SortSpec,
} from './cursor';

describe('cursor codec', () => {
  describe('encode/decode round trip', () => {
    it('preserves primitives', () => {
      expect(decodeCursor(encodeCursor([2019, 'abc', true, null]))).toEqual([
        2019,
        'abc',
        true,
        null,
      ]);
    });

    it('preserves ObjectId identity, not just its hex string', () => {
      const id = new ObjectId();
      const [decoded] = decodeCursor(encodeCursor([id]));

      expect(decoded).toBeInstanceOf(ObjectId);
      expect((decoded as ObjectId).equals(id)).toBe(true);
    });

    it('preserves Date', () => {
      const date = new Date('2026-07-24T10:11:12.000Z');
      const [decoded] = decodeCursor(encodeCursor([date]));

      expect(decoded).toBeInstanceOf(Date);
      expect((decoded as Date).toISOString()).toBe(date.toISOString());
    });

    it('produces a URL-safe token', () => {
      const cursor = encodeCursor([new ObjectId(), 'война и мир', -1]);
      expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(encodeURIComponent(cursor)).toBe(cursor);
    });

    it('rejects values it cannot represent', () => {
      expect(() => encodeCursor([{ nested: true }])).toThrow(/cannot be used as a cursor/);
    });
  });

  describe('decodeCursor rejects bad input as 400', () => {
    it.each([
      ['not base64 at all', '!!!not-base64!!!'],
      ['base64 of non-JSON', Buffer.from('hello', 'utf8').toString('base64url')],
      ['base64 of a JSON object', Buffer.from('{"a":1}', 'utf8').toString('base64url')],
      ['base64 of a malformed ObjectId', Buffer.from('[{"$oid":"nope"}]', 'utf8').toString('base64url')],
      ['base64 of a non-string $oid', Buffer.from('[{"$oid":123}]', 'utf8').toString('base64url')],
      ['base64 of a non-numeric $date', Buffer.from('[{"$date":"2020"}]', 'utf8').toString('base64url')],
      ['base64 of an unknown tagged object', Buffer.from('[{"$weird":1}]', 'utf8').toString('base64url')],
      ['empty string', ''],
    ])('%s', (_label, cursor) => {
      expect(() => decodeCursor(cursor)).toThrow(BadRequestException);
    });
  });

  describe('buildKeysetFilter', () => {
    it('emits a bare range predicate for a single-field sort', () => {
      const sort: SortSpec = [['ts', -1]];

      expect(buildKeysetFilter(sort, [1700000000000])).toEqual({
        ts: { $lt: 1700000000000 },
      });
    });

    it('emits an $or chain for a two-field sort', () => {
      const id = new ObjectId();
      const sort: SortSpec = [
        ['year', -1],
        ['_id', 1],
      ];

      expect(buildKeysetFilter(sort, [2019, id])).toEqual({
        $or: [{ year: { $lt: 2019 } }, { year: 2019, _id: { $gt: id } }],
      });
    });

    it('keeps every prior field as an equality prefix for a three-field sort', () => {
      const sort: SortSpec = [
        ['service', 1],
        ['ts', -1],
        ['_id', -1],
      ];

      expect(buildKeysetFilter(sort, ['service-a', 100, 7])).toEqual({
        $or: [
          { service: { $gt: 'service-a' } },
          { service: 'service-a', ts: { $lt: 100 } },
          { service: 'service-a', ts: 100, _id: { $lt: 7 } },
        ],
      });
    });

    it('maps direction to the matching comparison operator', () => {
      expect(buildKeysetFilter([['n', 1]], [5])).toEqual({ n: { $gt: 5 } });
      expect(buildKeysetFilter([['n', -1]], [5])).toEqual({ n: { $lt: 5 } });
    });

    it('rejects a cursor whose arity does not match the sort', () => {
      const sort: SortSpec = [
        ['year', -1],
        ['_id', 1],
      ];

      expect(() => buildKeysetFilter(sort, [2019])).toThrow(BadRequestException);
    });

    it('rejects an empty sort', () => {
      expect(() => buildKeysetFilter([], [])).toThrow(/at least one sort field/);
    });
  });

  describe('helpers', () => {
    it('converts a sort spec to the driver shape', () => {
      expect(
        toMongoSort([
          ['year', -1],
          ['_id', 1],
        ]),
      ).toEqual({ year: -1, _id: 1 });
    });

    it('reads cursor components in sort order', () => {
      const id = new ObjectId();

      expect(
        cursorValuesOf({ _id: id, year: 1999, title: 'x' }, [
          ['year', -1],
          ['_id', 1],
        ]),
      ).toEqual([1999, id]);
    });
  });
});
