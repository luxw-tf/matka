import Redis from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

let _client: any = null;

export function getRedis() {
  if (!_client) {
    if (process.env.REDIS_URL) {
      console.log('✅ External Redis detected — connecting…');
      _client = new Redis(process.env.REDIS_URL, {
        maxRetriesPerRequest: null,
      });
    } else {
      console.warn('⚠️ No REDIS_URL found. Using in-memory fallback (NOT recommended for Vercel/Production).');
      _client = new InMemoryRedis();
    }
  }
  return _client;
}

export async function closeRedis(): Promise<void> {
  if (_client && typeof _client.quit === 'function') {
    await _client.quit();
    _client = null;
  }
}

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
    const entry = this.store.get(key);
    const val = (entry && !this.isExpired(key)) ? parseInt(entry.value, 10) : 0;
    const newVal = val + 1;
    this.store.set(key, { value: String(newVal), expiresAt: null });
    return newVal;
  }

  async expire(key: string, seconds: number): Promise<number> {
    const entry = this.store.get(key);
    if (!entry) return 0;
    entry.expiresAt = Date.now() + seconds * 1000;
    return 1;
  }

  async exists(key: string): Promise<number> {
    return this.isExpired(key) ? 0 : 1;
  }

  async del(key: string): Promise<number> {
    return this.store.delete(key) ? 1 : 0;
  }
}

export default getRedis;
