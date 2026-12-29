
-- Used to limit repeated failed website logins. The IP is hashed by the Worker.
CREATE TABLE IF NOT EXISTS web_login_attempts (
  ip_hash TEXT PRIMARY KEY NOT NULL,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
