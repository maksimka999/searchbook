export interface Book {
  key: string;
  title: string;
  authors: string[];

  year: number;

  languages: string[];

  coverId: number | null;
  editionCount: number;
  ingestedAt: Date;
}

export function coverUrl(coverId: number, size: 'S' | 'M' | 'L' = 'M'): string {
  return `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg`;
}
