-- =============================================================
--  حساب‌یار ساده | ساختار دیتابیس Cloudflare D1
--  اجرا:  npx wrangler d1 execute hesabyar_simple --file=./schema.sql --remote
-- =============================================================

CREATE TABLE IF NOT EXISTS records (
  id          TEXT    PRIMARY KEY,
  type        TEXT    NOT NULL,             -- product | txn | order | settings
  data        TEXT    NOT NULL,             -- محتوای JSON رکورد
  updated_at  INTEGER NOT NULL,             -- epoch ms — مبنای حل تعارض LWW
  synced_at   INTEGER NOT NULL DEFAULT 0,   -- epoch ms سرور — مبنای کرسر همگام‌سازی
  deleted     INTEGER NOT NULL DEFAULT 0,   -- حذف نرم (tombstone)
  rev         INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_records_updated ON records (updated_at);
CREATE INDEX IF NOT EXISTS idx_records_synced  ON records (synced_at);
CREATE INDEX IF NOT EXISTS idx_records_type    ON records (type, updated_at);

CREATE TABLE IF NOT EXISTS meta (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key      TEXT    PRIMARY KEY,
  count    INTEGER NOT NULL DEFAULT 0,
  reset_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         INTEGER NOT NULL,
  action     TEXT    NOT NULL,
  entity     TEXT,
  entity_id  TEXT,
  device     TEXT,
  ip         TEXT
);

CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log (at);

INSERT OR IGNORE INTO meta (key, value, updated_at)
VALUES ('schema_version', '2', 0);
