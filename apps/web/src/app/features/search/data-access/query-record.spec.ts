import { tokenize } from './query-record';

describe('tokenize', () => {
  it('lowercases and splits on non-alphanumerics', () => {
    expect(tokenize('The Lord of the Rings')).toEqual(['the', 'lord', 'of', 'rings']);
  });

  it('drops tokens shorter than two characters', () => {
    expect(tokenize('a i am ok')).toEqual(['am', 'ok']);
  });

  it('de-duplicates repeated words', () => {
    expect(tokenize('war and war')).toEqual(['war', 'and']);
  });

  it('handles punctuation and digits', () => {
    expect(tokenize('1984, dystopia!')).toEqual(['1984', 'dystopia']);
  });

  it('is empty for a query with no usable tokens', () => {
    expect(tokenize('a . !')).toEqual([]);
  });
});
