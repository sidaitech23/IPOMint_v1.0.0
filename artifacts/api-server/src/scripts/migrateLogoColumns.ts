import "../loadEnv";
import { getPgPool } from "@workspace/db";

async function runMigration() {
  const pool = getPgPool();
  console.log("Starting safe schema migration for company_logos...");

  await pool.query(`
    ALTER TABLE company_logos 
    ADD COLUMN IF NOT EXISTS checksum text;
  `);
  console.log("- Added column 'checksum' if not exists");

  await pool.query(`
    ALTER TABLE company_logos 
    ADD COLUMN IF NOT EXISTS error_reason text;
  `);
  console.log("- Added column 'error_reason' if not exists");

  // Create an index on checksum for rapid deduplication lookup
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_company_logos_checksum 
    ON company_logos(checksum);
  `);
  console.log("- Created index on checksum");

  // Create an index on company_id for rapid company-centric lookup
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_company_logos_company_id 
    ON company_logos(company_id);
  `);
  console.log("- Created index on company_id");

  // Confirm columns in database
  const res = await pool.query(`
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'company_logos' 
      AND column_name IN ('checksum', 'error_reason', 'company_id');
  `);
  console.log("Verified Migration Columns in Neon DB:");
  console.table(res.rows);

  await pool.end();
}

runMigration().catch(err => {
  console.error("Migration failed:", err);
  process.exit(1);
});
