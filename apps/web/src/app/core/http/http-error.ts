import { HttpErrorResponse } from '@angular/common/http';

export function toMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0)
      return 'Network error — check your connection and try again.';
    const detail = detailOf(error.error);
    return detail
      ? `${detail} (${error.status})`
      : `Request failed (${error.status})`;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
}

function detailOf(body: unknown): string | null {
  if (typeof body === 'string') return body.trim() || null;
  if (!body || typeof body !== 'object') return null;

  const { message } = body as { message?: unknown };
  if (Array.isArray(message)) {
    const parts = message.filter(
      (part): part is string => typeof part === 'string',
    );
    return parts.length ? parts.join('; ') : null;
  }
  return typeof message === 'string' && message.trim() ? message.trim() : null;
}
