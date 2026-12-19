import "../loadEnv";
import { getPgPool } from "@workspace/db";

async function reconcile() {
  const pool = getPgPool();
  console.log("================================================================================");
  console.log("             PHASE 4.1 BATCH 1: FULL LOGO & COVERAGE RECONCILIATION             ");
  console.log("================================================================================\n");

  // 1. Mark stale in company_logos any unverified / unchecksummed legacy rows
  const staleLogosRes = await pool.query(`
    UPDATE company_logos
    SET verification_status = 'stale', updated_at = NOW()
    WHERE verification_status = 'verified' AND checksum IS NULL;
  `);
  console.log(`- Marked ${staleLogosRes.rowCount} legacy unchecksummed company_logos records as stale.`);

  // 2. Mark stale in ipos table any logos where linked company is not domain_verified and not manual
  const staleIposRes = await pool.query(`
    UPDATE ipos
    SET logo_verified = false, logo_url = NULL, logo_source = 'initials', logo_last_checked = NOW()
    WHERE logo_verified = true
      AND (logo_source IS NULL OR logo_source != 'manual')
      AND company_id NOT IN (
        SELECT id FROM companies WHERE domain_verified = true
      );
  `);
  console.log(`- Cleared unverified automated logos from ${staleIposRes.rowCount} IPO records lacking verified canonical domains.`);

  // 3. Sync verified logo URLs to IPOs that ARE linked to the 8 verified companies
  const syncVerifiedIposRes = await pool.query(`
    UPDATE ipos i
    SET logo_verified = true, 
        logo_url = c.logo_url, 
        logo_source = c.logo_source, 
        logo_last_checked = NOW()
    FROM companies c
    WHERE i.company_id = c.id
      AND c.domain_verified = true
      AND c.logo_url IS NOT NULL;
  `);
  console.log(`- Synchronized verified stored logos to ${syncVerifiedIposRes.rowCount} IPOs linked to verified companies.`);

  // 4. Query IPOs linked to verified companies
  const verifiedIposList = await pool.query(`
    SELECT i.id as ipo_id, i.name as ipo_name, i.company_id, i.logo_url, i.logo_source, i.logo_verified,
           c.display_name as company_name, c.company_domain
    FROM ipos i
    JOIN companies c ON i.company_id = c.id
    WHERE c.domain_verified = true
    ORDER BY c.id;
  `);
  console.log(`\nIPOs Linked to Verified Companies (${verifiedIposList.rows.length}):`);
  console.table(verifiedIposList.rows);

  // 5. Generate Reconciled Task H Report
  const metrics = await pool.query(`
    WITH 
      comp_stats AS (
        SELECT 
          count(*) as total_companies,
          count(CASE WHEN domain_verified = true THEN 1 END) as companies_with_verified_domains
        FROM companies
      ),
      stored_logo_stats AS (
        SELECT 
          count(DISTINCT company_id) as companies_with_verified_stored_logos
        FROM company_logos
        WHERE verification_status = 'verified' AND checksum IS NOT NULL
      ),
      ipo_stats AS (
        SELECT 
          count(*) as total_ipos,
          count(DISTINCT CASE WHEN c.domain_verified = true THEN i.company_id END) as ipos_linked_to_verified_companies,
          count(CASE WHEN i.logo_verified = true AND i.logo_url IS NOT NULL AND i.logo_url NOT LIKE '%initials%' THEN 1 END) as ipos_displaying_valid_stored_logos,
          count(CASE WHEN i.logo_verified = false OR i.logo_url IS NULL OR i.logo_url LIKE '%initials%' THEN 1 END) as ipos_displaying_fallback_initials
        FROM ipos i
        LEFT JOIN companies c ON i.company_id = c.id
      ),
      logo_record_stats AS (
        SELECT 
          count(CASE WHEN verification_status = 'stale' THEN 1 END) as stale_logo_records,
          count(CASE WHEN verification_status = 'failed' THEN 1 END) as failed_logo_assets,
          count(CASE WHEN verification_status = 'pending' THEN 1 END) as manual_review_candidates
        FROM company_logos
      )
    SELECT 
      comp_stats.total_companies,
      ipo_stats.total_ipos,
      ipo_stats.ipos_linked_to_verified_companies,
      comp_stats.companies_with_verified_domains,
      stored_logo_stats.companies_with_verified_stored_logos,
      ipo_stats.ipos_displaying_valid_stored_logos,
      ipo_stats.ipos_displaying_fallback_initials,
      logo_record_stats.stale_logo_records,
      logo_record_stats.failed_logo_assets,
      logo_record_stats.manual_review_candidates
    FROM comp_stats, stored_logo_stats, ipo_stats, logo_record_stats;
  `);

  console.log("\n================================================================================");
  console.log("            RECONCILED TASK H METRICS TABLE                                     ");
  console.log("================================================================================\n");
  console.table(metrics.rows);

  const row = metrics.rows[0];
  console.log("Arithmetic Reconciliations:");
  console.log(`- Total IPOs (${row.total_ipos}) = Displaying Stored Logos (${row.ipos_displaying_valid_stored_logos}) + Fallback Initials (${row.ipos_displaying_fallback_initials})`);
  console.log(`- Verified Companies (${row.companies_with_verified_domains}) = Verified Stored Logos (${row.companies_with_verified_stored_logos})`);
  console.log(`- Reconciles accurately: ${Number(row.total_ipos) === Number(row.ipos_displaying_valid_stored_logos) + Number(row.ipos_displaying_fallback_initials) ? "YES" : "NO"}`);

  await pool.end();
}

reconcile().catch(console.error);
