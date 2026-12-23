-- Do not index Apple IDs by email. Sign in with Apple subjects are team-scoped.
CREATE TABLE apple_identities (
  subject_hash TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL UNIQUE REFERENCES members(id) ON DELETE CASCADE
);
CREATE TABLE apple_challenges (
  nonce TEXT PRIMARY KEY NOT NULL,
  deletion_session TEXT REFERENCES member_sessions(token_hash) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX apple_challenge_expiry ON apple_challenges(expires_at);
-- Matching an existing address requires that member's email proof as well.
CREATE TABLE apple_pending_links (
  proof_hash TEXT PRIMARY KEY NOT NULL,
  subject_hash TEXT NOT NULL,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX apple_link_expiry ON apple_pending_links(expires_at);
