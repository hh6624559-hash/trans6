-- Thêm nhà cung cấp xai (Grok) và deepseek: SQLite cần dựng lại bảng để đổi CHECK.
CREATE TABLE ai_keys_new (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES organizations(id),
  provider TEXT NOT NULL CHECK (provider IN ('openai','anthropic','gemini','xai','deepseek')),
  key_enc TEXT NOT NULL, key_hint TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, revoked_at TEXT
);
INSERT INTO ai_keys_new SELECT id,tenant_id,provider,key_enc,key_hint,created_by,created_at,revoked_at FROM ai_keys;
DROP TABLE ai_keys;
ALTER TABLE ai_keys_new RENAME TO ai_keys;
CREATE UNIQUE INDEX uq_ai_key_active ON ai_keys(tenant_id, provider) WHERE revoked_at IS NULL;
