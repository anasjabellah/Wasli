export interface RateLimitStore {
  increment(key: string, ttlMs: number): Promise<number>;
  put(key: string, ttlMs: number): Promise<void>;
  has(key: string): Promise<boolean>;
  delete(key: string): Promise<void>;
}

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly entries = new Map<string, { count: number; expiresAt: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  async increment(key: string, ttlMs: number): Promise<number> {
    const current = this.now();
    const existing = this.entries.get(key);
    if (!existing || existing.expiresAt <= current) {
      this.entries.set(key, { count: 1, expiresAt: current + ttlMs });
      return 1;
    }
    existing.count += 1;
    return existing.count;
  }

  async put(key: string, ttlMs: number): Promise<void> {
    this.entries.set(key, { count: 1, expiresAt: this.now() + ttlMs });
  }

  async has(key: string): Promise<boolean> {
    const existing = this.entries.get(key);
    if (!existing || existing.expiresAt <= this.now()) {
      this.entries.delete(key);
      return false;
    }
    return true;
  }

  async delete(key: string): Promise<void> {
    this.entries.delete(key);
  }

  keys(): string[] {
    return [...this.entries.keys()];
  }
}

export class FailingRateLimitStore implements RateLimitStore {
  async increment(): Promise<number> {
    throw new Error('RATE_LIMIT_STORE');
  }

  async put(): Promise<void> {
    throw new Error('RATE_LIMIT_STORE');
  }

  async has(): Promise<boolean> {
    throw new Error('RATE_LIMIT_STORE');
  }

  async delete(): Promise<void> {
    throw new Error('RATE_LIMIT_STORE');
  }
}
