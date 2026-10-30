/**
 * Resilient JSON fetch: timeout + bounded exponential-backoff retries.
 *
 * Every call into an external source goes through here so the failure
 * behaviour is uniform and the rest of the code never hangs on a dead
 * endpoint.
 */

export class ExternalRequestError extends Error {
  constructor(
    message: string,
    public readonly url: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ExternalRequestError";
  }
}

export interface FetchOptions {
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
}

export async function fetchJson<T>(url: string, options: FetchOptions = {}): Promise<T> {
  const { timeoutMs = 6000, retries = 2, headers = {} } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { accept: "application/json", ...headers },
      });
      if (!res.ok) {
        // Retry on transient server/rate-limit errors; fail fast otherwise.
        if (res.status >= 500 || res.status === 429) {
          throw new ExternalRequestError(`HTTP ${res.status}`, url, res.status);
        }
        throw new ExternalRequestError(`HTTP ${res.status}`, url, res.status);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      const status = err instanceof ExternalRequestError ? err.status : undefined;
      const retriable = status === undefined || status >= 500 || status === 429;
      if (attempt < retries && retriable) {
        await delay(200 * 2 ** attempt);
        continue;
      }
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  if (lastError instanceof ExternalRequestError) throw lastError;
  throw new ExternalRequestError(
    `request failed: ${(lastError as Error)?.message ?? "unknown"}`,
    url,
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
