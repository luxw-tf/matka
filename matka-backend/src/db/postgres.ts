import { Pool } from 'pg';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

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

function mapRow(row: any): RoundRow {
  return {
    id: row.id,
    userId: row.user_id,
    serverSeed: row.server_seed,
    commitmentHash: row.commitment_hash,
    clientSeed: row.client_seed,
    nonce: row.nonce,
    selectedCard: row.selected_card,
    winningCard: row.winning_card,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    revealedAt: row.revealed_at ? row.revealed_at.toISOString() : null,
  };
}

export const db = {
  async query<T = any>(text: string, params?: any[]): Promise<T[]> {
    const res = await pool.query(text, params);
    return res.rows;
  },

  async getRound(id: string): Promise<RoundRow | null> {
    const rows = await this.query('SELECT * FROM rounds WHERE id = $1', [id]);
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async getRoundForUser(id: string, userId: string): Promise<RoundRow | null> {
    const rows = await this.query('SELECT * FROM rounds WHERE id = $1 AND user_id = $2', [id, userId]);
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async insertRound(row: RoundRow): Promise<void> {
    const query = `
      INSERT INTO rounds (id, user_id, server_seed, commitment_hash, client_seed, nonce, status, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `;
    await this.query(query, [
      row.id,
      row.userId,
      row.serverSeed,
      row.commitmentHash,
      row.clientSeed,
      row.nonce,
      row.status,
      row.createdAt,
    ]);
  },

  async updateRound(id: string, updates: Partial<RoundRow>): Promise<void> {
    const keys = Object.keys(updates);
    if (keys.length === 0) return;

    const mapping: Record<string, string> = {
      userId: 'user_id',
      serverSeed: 'server_seed',
      commitmentHash: 'commitment_hash',
      clientSeed: 'client_seed',
      selectedCard: 'selected_card',
      winningCard: 'winning_card',
      revealedAt: 'revealed_at',
    };

    const setClause = keys.map((key, i) => `${mapping[key] || key} = $${i + 2}`).join(', ');
    const values = Object.values(updates);

    await this.query(`UPDATE rounds SET ${setClause} WHERE id = $1`, [id, ...values]);
  },
};

export default pool;
