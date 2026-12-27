/**
 * Debounced, atomic save queue with exponential-backoff retry.
 * Pure enough to be unit-tested without Tauri or localStorage.
 */
export interface SaveQueueOptions<T extends Record<string, unknown>> {
  send: (full: T) => Promise<void>;
  onSaved?: (ts: number) => void;
  onError?: (message: string) => void;
  maxRetries?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  initialCache?: T | null;
}

const defaultSleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export class SaveQueue<T extends Record<string, unknown>> {
  private cache: T | null;
  private pending: Partial<T> | null = null;
  private scheduled = false;
  private flushing = false;
  private readonly opts: Required<Pick<SaveQueueOptions<T>, 'maxRetries' | 'baseDelayMs' | 'sleep'>> &
    SaveQueueOptions<T>;

  constructor(options: SaveQueueOptions<T>) {
    this.opts = {
      maxRetries: 4,
      baseDelayMs: 300,
      sleep: defaultSleep,
      ...options
    };
    this.cache = options.initialCache ?? null;
  }

  getCache(): T | null {
    return this.cache;
  }

  /** Seed the cache from data loaded at startup so merges keep every key. */
  seed(full: T): void {
    this.cache = { ...full };
  }

  /** Queue a single key change; flushed on the next microtask. */
  enqueue(key: string, data: unknown): void {
    if (!this.pending) this.pending = {};
    this.pending[key as keyof T] = data as T[keyof T];
    if (!this.scheduled && !this.flushing) {
      this.scheduled = true;
      Promise.resolve().then(() => this.flush());
    }
  }

  /** Atomically replace the entire persisted state (used on restore/reset). */
  async replaceAll(full: T): Promise<void> {
    if (this.flushing) {
      // Let the in-flight flush finish first
      await this.flush();
    }
    this.pending = null;
    await this.sendWithRetry(full);
    this.cache = { ...full };
  }

  /** Flush queued changes with retry. Returns true if all data was persisted. */
  async flush(): Promise<boolean> {
    if (this.flushing) return false;
    this.scheduled = false;
    this.flushing = true;
    let allSaved = true;
    try {
      while (this.pending) {
        const batch = this.pending;
        this.pending = null;
        const full = (this.cache ? { ...this.cache, ...batch } : batch) as T;
        const saved = await this.sendWithRetry(full);
        if (saved) {
          this.cache = full;
        } else {
          // Keep the failed batch; newer edits take precedence
          this.pending = { ...batch, ...(this.pending || {}) };
          allSaved = false;
          break;
        }
      }
    } finally {
      this.flushing = false;
    }
    return allSaved;
  }

  private async sendWithRetry(full: T): Promise<boolean> {
    for (let attempt = 0; attempt <= this.opts.maxRetries; attempt++) {
      try {
        await this.opts.send(full);
        this.opts.onSaved?.(Date.now());
        return true;
      } catch (e) {
        if ((e as any)?.nonRetryable) {
          console.error('Save rejected by server (non-retryable)', e);
          this.opts.onError?.((e as Error).message || 'Save rejected by server.');
          break;
        }
        if (attempt < this.opts.maxRetries) {
          await this.opts.sleep(this.opts.baseDelayMs * Math.pow(2, attempt));
        } else {
          console.error('Failed to save state after retries', e);
          this.opts.onError?.(
            'Could not write to the SQLite database. Your changes are still pending — check disk space and retry.'
          );
        }
      }
    }
    return false;
  }
}
