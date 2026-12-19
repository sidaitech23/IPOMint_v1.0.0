import "../loadEnv";
import fs from "fs";
import path from "path";
import { getPgPool } from "@workspace/db";
import { decodeImageMetadata } from "../services/logo/LogoValidator";

async function auditLogos() {
  const pool = getPgPool();
  const storageDir = path.resolve(process.cwd(), "storage/logos");

  console.log("================================================================================");
  console.log("           PHASE 4.1 BATCH 1: AUDIT OF THE 8 STORED LOGO ASSETS                 ");
  console.log("================================================================================\n");

  const compRes = await pool.query(`
    SELECT c.id, c.display_name, c.legal_name, c.company_domain, c.domain_verified, c.domain_confidence,
           c.logo_url, c.logo_source, c.logo_confidence,
           cl.checksum, cl.cached_logo_url, cl.source_url, cl.mime_type, cl.width, cl.height, cl.verification_status
    FROM companies c
    LEFT JOIN company_logos cl ON cl.company_id = c.id AND cl.verification_status = 'verified'
    WHERE c.domain_verified = true
    ORDER BY c.id;
  `);

  console.log(`Found ${compRes.rows.length} verified companies in Neon DB:\n`);

  for (const row of compRes.rows) {
    console.log(`--- Company: [${row.id}] ${row.display_name} (${row.legal_name || "N/A"}) ---`);
    console.log(`Canonical Domain: ${row.company_domain} (Verified: ${row.domain_verified}, Conf: ${row.domain_confidence})`);
    console.log(`DB Logo URL: ${row.logo_url}`);
    console.log(`DB Logo Source: ${row.logo_source} (Conf: ${row.logo_confidence})`);
    console.log(`Checksum in DB: ${row.checksum}`);

    // Check disk storage
    const files = fs.readdirSync(storageDir);
    const pngMatch = files.find(f => f.startsWith(`${row.id}_`) && f.endsWith(".png"));
    const metaMatch = files.find(f => f.startsWith(`${row.id}_`) && f.endsWith(".meta.json"));

    if (pngMatch && metaMatch) {
      const pngPath = path.join(storageDir, pngMatch);
      const metaPath = path.join(storageDir, metaMatch);
      const pngBuf = fs.readFileSync(pngPath);
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
      const decoded = decodeImageMetadata(pngBuf);

      console.log(`Stored PNG File: ${pngMatch} (${pngBuf.length} bytes)`);
      console.log(`Decoded Dimensions: ${decoded?.width}x${decoded?.height}, format: ${decoded?.format}`);
      console.log(`Metadata Checksum: ${meta.checksum}`);
      console.log(`Metadata Source: ${meta.source}`);
      console.log(`File exists: YES`);
    } else {
      console.log(`Stored PNG File: NOT FOUND on disk!`);
    }
    console.log("");
  }

  // Also query Task H initial reconciliation counts
  const reconcRes = await pool.query(`
    SELECT
      (SELECT count(*) FROM companies) as total_companies,
      (SELECT count(*) FROM ipos) as total_ipos,
      (SELECT count(DISTINCT ipos.company_id) FROM ipos JOIN companies ON ipos.company_id = companies.id WHERE companies.domain_verified = true) as ipos_linked_to_verified_companies,
      (SELECT count(*) FROM companies WHERE domain_verified = true) as companies_with_verified_domains,
      (SELECT count(DISTINCT company_id) FROM company_logos WHERE verification_status = 'verified' AND checksum IS NOT NULL) as companies_with_verified_stored_logos,
      (SELECT count(*) FROM ipos WHERE logo_verified = true AND logo_url IS NOT NULL AND NOT logo_url LIKE '%initials%') as ipos_with_valid_logos,
      (SELECT count(*) FROM ipos WHERE logo_verified = false OR logo_url IS NULL OR logo_url LIKE '%initials%') as ipos_with_fallback_initials,
      (SELECT count(*) FROM company_logos WHERE verification_status = 'stale') as stale_logo_records,
      (SELECT count(*) FROM company_logos WHERE verification_status = 'failed') as failed_logo_assets
  `);

  console.log("================================================================================");
  console.log("            INITIAL TASK H DATABASE RECONCILIATION COUNTS                       ");
  console.log("================================================================================\n");
  console.table(reconcRes.rows);

  await pool.end();
}

auditLogos().catch(console.error);
