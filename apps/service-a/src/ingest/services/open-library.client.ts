import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { retryWithBackoff } from '@task/common';
import type { Env } from '../../config/env.schema';

const SEARCH_FIELDS = [
  'key',
  'title',
  'author_name',
  'first_publish_year',
  'language',
  'cover_i',
  'edition_count',
] as const;

const REQUEST_TIMEOUT_MS = 20_000;

export interface OpenLibraryDoc {
  key: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  language?: string[];
  cover_i?: number;
  edition_count?: number;
}

export interface SearchPage {
  numFound: number;
  docs: OpenLibraryDoc[];
}

export class OpenLibraryError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'OpenLibraryError';
  }
}

@Injectable()
export class OpenLibraryClient {
  private readonly logger = new Logger(OpenLibraryClient.name);
  private readonly baseUrl: string;
  private readonly userAgent: string;

  constructor(config: ConfigService<Env, true>) {
    this.baseUrl = config.get('OPENLIBRARY_BASE_URL', { infer: true });
    this.userAgent = config.get('OPENLIBRARY_USER_AGENT', { infer: true });
  }

  async searchPage(
    query: string,
    page: number,
    limit: number,
  ): Promise<SearchPage> {
    const params = new URLSearchParams({
      q: query,
      fields: SEARCH_FIELDS.join(','),
      limit: String(limit),
      page: String(page),
    });

    const url = `${this.baseUrl}/search.json?${params.toString()}`;

    return retryWithBackoff(() => this.getJson(url), {
      attempts: 4,
      baseDelayMs: 500,
      maxDelayMs: 8_000,
      isRetryable,
      onRetry: (attempt, error, delayMs) =>
        this.logger.warn(
          `retry ${attempt} for "${query}" page ${page} in ${delayMs}ms: ${describe(error)}`,
        ),
    });
  }

  private async getJson(url: string): Promise<SearchPage> {
    const response = await fetch(url, {
      headers: {
        'User-Agent': this.userAgent,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new OpenLibraryError(
        `Open Library responded ${response.status}`,
        response.status,
      );
    }

    const payload = (await response.json()) as Partial<SearchPage>;

    return {
      numFound: payload.numFound ?? 0,
      docs: Array.isArray(payload.docs) ? payload.docs : [],
    };
  }
}

function isRetryable(error: unknown): boolean {
  if (error instanceof OpenLibraryError) {
    return error.status === 429 || error.status >= 500;
  }

  if (error instanceof TypeError) return true;
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  );
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
