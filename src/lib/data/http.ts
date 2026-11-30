import "server-only";

export class DataSourceError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "not_found"
      | "rate_limited"
      | "unavailable"
      | "bad_request"
      | "unauthorized"
      | "network",
    public readonly service: string,
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "DataSourceError";
  }
}

interface FetchJsonOptions extends RequestInit {
  service: string;
  retries?: number;
  timeoutMs?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Small fetch wrapper with timeouts, retry with exponential backoff on 429/5xx/network
 * errors, and typed errors so the UI can explain what went wrong.
 */
export async function fetchJson<T>(url: string, opts: FetchJsonOptions): Promise<T> {
  const { service, retries = 2, timeoutMs = 20_000, ...init } = opts;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
      if (res.ok) return (await res.json()) as T;
      const retryAfter = Number(res.headers.get("retry-after")) || undefined;
      if (res.status === 404) throw new DataSourceError(`${service}: not found`, "not_found", service);
      if (res.status === 401 || res.status === 403)
        throw new DataSourceError(`${service}: unauthorized (${res.status})`, "unauthorized", service);
      if (res.status === 400) throw new DataSourceError(`${service}: bad request`, "bad_request", service);
      if (res.status === 429) {
        lastErr = new DataSourceError(`${service}: rate limited`, "rate_limited", service, retryAfter);
      } else {
        lastErr = new DataSourceError(`${service}: HTTP ${res.status}`, "unavailable", service);
      }
      if (attempt < retries) await sleep(retryAfter ? retryAfter * 1000 : 800 * 2 ** attempt);
    } catch (e) {
      if (e instanceof DataSourceError && !["rate_limited", "unavailable"].includes(e.code)) throw e;
      lastErr =
        e instanceof DataSourceError
          ? e
          : new DataSourceError(`${service}: network error (${(e as Error).message})`, "network", service);
      if (attempt < retries) await sleep(800 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

/** Serialises requests to a service so we stay under its per-minute quota. */
export class RateLimiter {
  private queue: Promise<void> = Promise.resolve();
  private last = 0;
  constructor(private readonly minIntervalMs: number) {}
  schedule<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const wait = this.last + this.minIntervalMs - Date.now();
      if (wait > 0) await sleep(wait);
      this.last = Date.now();
    });
    this.queue = run.catch(() => undefined);
    return run.then(fn);
  }
}
