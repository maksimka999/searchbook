export interface BookVm {
  key: string;
  title: string;
  authors: string[];

  year: number | null;

  coverUrl: string | null;
}

export interface SearchPage {
  books: BookVm[];
  nextCursor: string | null;
}
