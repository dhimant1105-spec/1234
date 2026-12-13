CREATE TABLE IF NOT EXISTS companies (
 id BIGSERIAL PRIMARY KEY,
 name TEXT NOT NULL,
 code TEXT NOT NULL UNIQUE,
 legal_name TEXT,
 establishment_id TEXT,
 address TEXT,
 email TEXT,
 phone TEXT,
 logo_path TEXT,
 is_active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 workspace JSONB NOT NULL DEFAULT '{"employees":[],"wages":{},"settings":{"mpfRate":12,"epsRate":8.33,"cpfRate":3.67,"adminRate":0.5,"edliRate":0.5,"epsCeiling":15000,"edliCeiling":15000},"filing":{},"rejected":{}}'::jsonb
);
CREATE TABLE IF NOT EXISTS app_users (
 id BIGSERIAL PRIMARY KEY,
 username TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL,
 full_name TEXT NOT NULL,
 role TEXT NOT NULL CHECK (role IN ('superadmin','admin','viewer')),
 company_id BIGINT REFERENCES companies(id) ON DELETE CASCADE,
 can_edit BOOLEAN NOT NULL DEFAULT FALSE,
 must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
 is_active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS audit_logs (
 id BIGSERIAL PRIMARY KEY,
 user_id BIGINT REFERENCES app_users(id) ON DELETE SET NULL,
 username TEXT NOT NULL,
 company_id BIGINT REFERENCES companies(id) ON DELETE SET NULL,
 action TEXT NOT NULL,
 details JSONB NOT NULL DEFAULT '{}'::jsonb,
 ip_address TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS user_financial_years (
 user_id BIGINT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
 financial_year TEXT NOT NULL,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_company_created_idx ON audit_logs(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS users_company_idx ON app_users(company_id);

ALTER TABLE companies ADD COLUMN IF NOT EXISTS legal_name TEXT;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS establishment_id TEXT;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS phone TEXT;
