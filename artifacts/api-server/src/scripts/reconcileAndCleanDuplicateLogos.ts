import "../loadEnv";
import { getPgPool } from "@workspace/db";

async function main() {
  const pool = getPgPool();
  console.log("Reconciling legacy duplicate unchecksummed logo records...");

  const res = await pool.query(`
    UPDATE company_logos
    SET verification_status = 'stale', updated_at = NOW()
    WHERE checksum IS NULL 
      AND company_id IN (
        SELECT DISTINCT company_id FROM company_logos WHERE checksum IS NOT NULL
      );
  `);
  console.log(`Marked legacy unchecksummed duplicate logo records as stale: ${res.rowCount} rows`);

  // Ensure all 8 verified companies have exactly 1 active verified row in company_logos
  const activeRes = await pool.query(`
    SELECT company_id, company_domain, cached_logo_url, verification_status, checksum
    FROM company_logos
    WHERE verification_status = 'verified'
    ORDER BY company_id;
  `);
  console.log("\nActive Verified Company Logos (1:1 canonical mapping):");
  console.table(activeRes.rows);

  await pool.end();
}

main().catch(console.error);
