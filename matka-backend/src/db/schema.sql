-- ─── Matka rounds table migration ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rounds (
  id              TEXT PRIMARY KEY,
  userId          TEXT NOT NULL,
  serverSeed      TEXT NOT NULL,
  commitmentHash  TEXT NOT NULL,
  clientSeed      TEXT,
  nonce           INTEGER NOT NULL DEFAULT 0,
  selectedCard    INTEGER,
  winningCard     INTEGER,
  status          TEXT NOT NULL DEFAULT 'created',
  createdAt       TEXT NOT NULL,
  revealedAt      TEXT
);

CREATE INDEX IF NOT EXISTS idx_rounds_userId ON rounds(userId);
CREATE INDEX IF NOT EXISTS idx_rounds_status ON rounds(status);
CREATE INDEX IF NOT EXISTS idx_rounds_createdAt ON rounds(createdAt);
