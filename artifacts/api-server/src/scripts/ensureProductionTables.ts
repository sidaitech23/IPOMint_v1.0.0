import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

export async function ensureProductionTables() {
  console.log("Ensuring all production DB tables exist...");

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ipo_source_snapshots (
      id TEXT PRIMARY KEY,
      ipo_id TEXT,
      data_type TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_ipo_identifier TEXT,
      request_url TEXT,
      http_status INTEGER,
      content_type TEXT,
      raw_payload TEXT,
      parsed_payload TEXT,
      match_method TEXT,
      match_confidence INTEGER,
      validation_status TEXT,
      failure_reason TEXT,
      captured_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS provider_health (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      data_type TEXT NOT NULL,
      enabled BOOLEAN DEFAULT TRUE,
      last_success_at TIMESTAMP,
      last_failure_at TIMESTAMP,
      success_count INTEGER DEFAULT 0,
      failure_count INTEGER DEFAULT 0,
      last_http_status INTEGER,
      last_error TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ipo_lead_managers (
      id TEXT PRIMARY KEY,
      ipo_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sebi_registration_no TEXT,
      website TEXT,
      source TEXT
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ipo_promoters (
      id TEXT PRIMARY KEY,
      ipo_id TEXT NOT NULL,
      name TEXT NOT NULL,
      promoter_type TEXT,
      pre_issue_holding_percent REAL,
      post_issue_holding_percent REAL,
      source TEXT
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ipo_issue_objects (
      id TEXT PRIMARY KEY,
      ipo_id TEXT NOT NULL,
      title TEXT NOT NULL,
      amount_crore REAL,
      description TEXT,
      source TEXT
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ipo_subscription_categories (
      id TEXT PRIMARY KEY,
      ipo_id TEXT NOT NULL,
      category TEXT NOT NULL,
      offered_shares REAL,
      applied_shares REAL,
      subscription_multiple REAL,
      applications_reserved REAL,
      applications_received REAL,
      application_multiple REAL,
      source TEXT,
      captured_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      legal_name TEXT NOT NULL,
      display_name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      cin TEXT,
      isin TEXT,
      symbol TEXT,
      official_website TEXT,
      company_domain TEXT,
      domain_verified BOOLEAN DEFAULT FALSE,
      domain_confidence INTEGER DEFAULT 0,
      domain_source TEXT,
      domain_last_checked_at TIMESTAMP,
      manual_domain_locked BOOLEAN DEFAULT FALSE,
      manual_official_website TEXT,
      manual_company_domain TEXT,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS company_domain_history (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      old_domain TEXT,
      new_domain TEXT,
      source TEXT,
      confidence INTEGER,
      changed_at TIMESTAMP DEFAULT NOW(),
      changed_by TEXT DEFAULT 'system',
      reason TEXT
    );
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS company_domain_candidates (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      candidate_domain TEXT NOT NULL,
      candidate_website TEXT,
      source TEXT NOT NULL,
      source_url TEXT,
      confidence INTEGER DEFAULT 0,
      verification_status TEXT DEFAULT 'pending',
      evidence_json TEXT,
      failure_reason TEXT,
      checked_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS company_aliases (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      alias TEXT NOT NULL,
      alias_type TEXT NOT NULL,
      source TEXT DEFAULT 'AUTOMATED',
      verified BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await db.execute(sql`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS b_nii REAL;`);
  await db.execute(sql`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS s_nii REAL;`);
  await db.execute(sql`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS shareholder REAL;`);
  await db.execute(sql`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS market_maker REAL;`);
  await db.execute(sql`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS source TEXT;`);
  await db.execute(sql`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS is_final BOOLEAN DEFAULT FALSE;`);
  await db.execute(sql`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS last_successful_at TIMESTAMP;`);

  await db.execute(sql`ALTER TABLE companies ALTER COLUMN domain DROP NOT NULL;`);
  await db.execute(sql`ALTER TABLE ipos ADD COLUMN IF NOT EXISTS company_id TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS isin TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS symbol TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS official_website TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS company_domain TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS domain_verified BOOLEAN DEFAULT FALSE;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS domain_confidence INTEGER DEFAULT 0;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS brand_name TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS manual_domain_reason TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS domain_source_url TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS domain_verification_method TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS candidate_domain TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS candidate_source TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS candidate_confidence INTEGER DEFAULT 0;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS candidate_status TEXT;`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS published_at TIMESTAMP;`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS document_hash TEXT;`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS last_checked_at TIMESTAMP DEFAULT NOW();`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS parse_status TEXT DEFAULT 'pending';`);
  await db.execute(sql`ALTER TABLE company_logos ADD COLUMN IF NOT EXISTS company_id TEXT;`);
  await db.execute(sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS entity_type TEXT DEFAULT 'IPO_ISSUER';`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS download_status TEXT DEFAULT 'pending';`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS parser_version TEXT DEFAULT 'v1.0';`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS original_url TEXT;`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS final_url TEXT;`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS file_size INTEGER;`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS downloaded_at TIMESTAMP;`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS parsed_at TIMESTAMP;`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS error_code TEXT;`);
  await db.execute(sql`ALTER TABLE ipo_documents ADD COLUMN IF NOT EXISTS error_message TEXT;`);

  console.log("Production DB tables ensured successfully!");
}

ensureProductionTables()
  .catch((err) => {
    console.error(err);
  });
