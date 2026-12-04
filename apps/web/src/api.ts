
import { demoApi, isShowcase } from './demo';

export async function api<T>(path: string, options: Omit<RequestInit, 'body'> & { body?: BodyInit | object | null } = {}): Promise<T> {
  if (isShowcase()) return demoApi<T>(path, { method: options.method });
  const headers = new Headers(options.headers);
  let body = options.body;
  if (body && typeof body === 'object' && !(body instanceof FormData) &&
      !(body instanceof Blob) && !(body instanceof URLSearchParams)) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(body);
  }
  const response = await fetch('/api' + path, {
    ...options, headers, body: body as BodyInit | undefined, credentials: 'include'
  });
  const value = await response.json().catch(() => ({})) as T & { error?: string; issues?: unknown[] };
  if (!response.ok) {
    throw new Error(value.error || 'Request failed (' + response.status + ')');
  }
  return value;
}
export const prettyDate = (date: string | null | undefined) =>
  date ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date)) : 'Never';
export const shortDate = (date: string | null | undefined) =>
  date ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(date)) : '—';
