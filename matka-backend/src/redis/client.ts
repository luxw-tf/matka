import dotenv from 'dotenv';

dotenv.config();

// ─── In-Memory Redis Fallback ─────────────────────────────────────────────────
// When Redis is not available (common in dev), this provides an in-memory
// implementation of the subset of Redis commands we use.

class InMemoryRedis {
  private store: Map<string, { value: string; expiresAt: number | null }> = new Map();

  private isExpired(key: string): boolean {
    const entry = this.store.get(key);
    if (!entry) return true;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return true;
    }
    return false;
  }

  async get(key: string): Promise<string | null> {
    if (this.isExpired(key)) return null;
    return this.store.get(key)?.value ?? null;
  }

  async set(key: string, value: string, ...args: (string | number)[]): Promise<string | null> {
    let expiresAt: number | null = null;
    let nx = false;

    for (let i = 0; i < args.length; i++) {
      const arg = String(args[i]).toUpperCase();
      if (arg === 'EX' && i + 1 < args.length) {
        expiresAt = Date.now() + Number(args[++i]) * 1000;
      } else if (arg === 'PX' && i + 1 < args.length) {
        expiresAt = Date.now() + Number(args[++i]);
      } else if (arg === 'NX') {
        nx = true;
      }
    }

    if (nx && !this.isExpired(key) && this.store.has(key)) {
      return null;
    }

    this.store.set(key, { value, expiresAt });
    return 'OK';
  }

  async incr(key: string): Promise<number> {
    if (this.isExpired(key)) {
      this.store.set(key, { value: '1', expiresAt: null });
      return 1;
    }
    const entry = this.store.get(key)!;
    const newVal = parseInt(entry.value, 10) + 1;
    entry.value = String(newVal);
    return newVal;
  }

  async expire(key: string, seconds: number): Promise<number> {
    const entry = this.store.get(key);
    if (!entry) return 0;
    entry.expiresAt = Date.now() + seconds * 1000;
    return 1;
  }

  async exists(key: string): Promise<number> {
    if (this.isExpired(key)) return 0;
    return this.store.has(key) ? 1 : 0;
  }

  async del(key: string): Promise<number> {
    return this.store.delete(key) ? 1 : 0;
  }

  async pttl(key: string): Promise<number> {
    const entry = this.store.get(key);
    if (!entry || !entry.expiresAt) return -1;
    const remaining = entry.expiresAt - Date.now();
    return remaining > 0 ? remaining : -2;
  }

  async quit(): Promise<void> {
    this.store.clear();
  }

  on(_event: string, _handler: (...args: unknown[]) => void): this {
    return this;
  }
}

// ─── Singleton ────────────────────────────────────────────────────────────────

let _client: InMemoryRedis | null = null;

export function getRedis(): InMemoryRedis {
  if (!_client) {
    _client = new InMemoryRedis();
    console.log('✅ In-memory Redis fallback initialized (no external Redis needed)');
  }
  return _client;
}

export async function closeRedis(): Promise<void> {
  if (_client) {
    await _client.quit();
    _client = null;
  }
}

export default getRedis;
