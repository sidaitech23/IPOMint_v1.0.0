import "../loadEnv";
import { getPgPool } from "@workspace/db";

async function printFinalStats() {
  const pool = getPgPool();

  console.log("================================================================================");
  console.log("                      PHASE 4: LOGO PIPELINE DATABASE AUDIT                    ");
  console.log("================================================================================");

  // 1. Check verified companies and their logo URLs in companies table
  const compRes = await pool.query(`
    SELECT id, display_name, company_domain, domain_verified, logo_url, logo_source, logo_confidence
    FROM companies
    WHERE domain_verified = true
    ORDER BY id;
  `);
  console.log("\n1. Verified Companies in Neon DB (domain_verified = true):");
  console.table(compRes.rows);

  // 2. Check company_logos table entries with checksums
  const logosRes = await pool.query(`
    SELECT company_id, company_domain, cached_logo_url, source, verification_status, checksum, mime_type, width, height
    FROM company_logos
    WHERE checksum IS NOT NULL
    ORDER BY company_id;
  `);
  console.log("\n2. Stored Verified Logos in Neon DB (with SHA-256 checksums):");
  console.table(logosRes.rows);

  // 3. Check IPO logo states
  const ipoStats = await pool.query(`
    SELECT 
      count(*) as total_ipos,
      count(CASE WHEN logo_verified = true THEN 1 END) as verified_ipos,
      count(CASE WHEN logo_source = 'logo_dev' THEN 1 END) as logodev_ipos,
      count(CASE WHEN logo_source = 'initials' OR logo_source IS NULL THEN 1 END) as fallback_initials_ipos
    FROM ipos;
  `);
  console.log("\n3. IPO Table Logo Distribution:");
  console.table(ipoStats.rows);

  console.log("================================================================================\n");

  await pool.end();
}

printFinalStats().catch(console.error);
