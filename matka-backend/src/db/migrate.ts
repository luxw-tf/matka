import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// ─── In-Memory Database ──────────────────────────────────────────────────────
// Replaces better-sqlite3 with a simple in-memory store for development.
// Data is lost on server restart — acceptable for a dev/demo game backend.

export interface RoundRow {
  id: string;
  userId: string;
  serverSeed: string;
  commitmentHash: string;
  clientSeed: string | null;
  nonce: number;
  selectedCard: number | null;
  winningCard: number | null;
  status: string;
  createdAt: string;
  revealedAt: string | null;
}

class InMemoryDb {
  private rounds: Map<string, RoundRow> = new Map();

  insert(row: RoundRow): void {
    this.rounds.set(row.id, { ...row });
  }

  getById(id: string): RoundRow | undefined {
    const row = this.rounds.get(id);
    return row ? { ...row } : undefined;
  }

  getByIdAndUser(id: string, userId: string): RoundRow | undefined {
    const row = this.rounds.get(id);
    if (row && row.userId === userId) return { ...row };
    return undefined;
  }

  update(id: string, updates: Partial<RoundRow>): void {
    const existing = this.rounds.get(id);
    if (existing) {
      this.rounds.set(id, { ...existing, ...updates });
    }
  }
}

let _db: InMemoryDb | null = null;

export function openDb(): InMemoryDb {
  if (!_db) {
    _db = new InMemoryDb();
  }
  return _db;
}

export function migrate(): void {
  // Ensure the in-memory DB is initialized
  openDb();
  console.log('✅ In-memory database ready (dev mode)');
}

// Run directly: ts-node src/db/migrate.ts
if (require.main === module) {
  migrate();
}
