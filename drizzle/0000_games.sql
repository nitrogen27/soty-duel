CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  host_hash TEXT NOT NULL,
  guest_hash TEXT,
  invitation_hash TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL
);
