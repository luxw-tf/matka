import pool from './postgres';

export async function migrate(): Promise<void> {
  const client = await pool.connect();
  try {
    console.log('🔄 Running database migrations…');
    await client.query(`
      CREATE TABLE IF NOT EXISTS rounds (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        server_seed TEXT NOT NULL,
        commitment_hash TEXT NOT NULL,
        client_seed TEXT,
        nonce INTEGER NOT NULL,
        selected_card INTEGER,
        winning_card INTEGER,
        status TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        revealed_at TIMESTAMP WITH TIME ZONE
      );
      CREATE INDEX IF NOT EXISTS idx_rounds_user ON rounds(user_id);
    `);
    console.log('✅ Database schema ready');
  } catch (err) {
    console.error('❌ Migration failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  migrate().then(() => process.exit(0)).catch(() => process.exit(1));
}
