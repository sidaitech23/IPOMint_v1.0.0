import "../loadEnv";
import { getPgPool } from "@workspace/db";

async function main() {
  console.log("=== AUDITING UPCOMING AND LIVE IPO ISSUERS IN NEON POSTGRESQL ===");

  const pool = getPgPool();

  // 1. Get current upcoming & live IPOs
  const currentIposRes = await pool.query(`
    SELECT
      i.id,
      i.name,
      i.symbol,
      i.status,
      i.company_id,
      c.legal_name,
      c.official_website,
      c.company_domain,
      c.domain_verified,
      c.domain_confidence,
      c.domain_source,
      c.cin
    FROM ipos i
    LEFT JOIN companies c ON i.company_id = c.id
    WHERE LOWER(i.status) IN ('upcoming', 'live')
    ORDER BY i.status, i.name;
  `);

  console.log(`Found ${currentIposRes.rows.length} upcoming/live IPO records:\n`);

  for (const ipo of currentIposRes.rows) {
    const docsRes = await pool.query(
      `SELECT document_type, document_name, source, document_url, document_hash, page_number
       FROM ipo_documents
       WHERE ipo_id = $1`,
      [ipo.id]
    );

    console.log(`-----------------------------------------------------------------`);
    console.log(`IPO: ${ipo.name} [${ipo.id}] (Status: ${ipo.status}, Symbol: ${ipo.symbol || 'N/A'}, CIN: ${ipo.cin || 'N/A'})`);
    console.log(`Company ID: ${ipo.company_id || 'DETACHED'} | Legal: ${ipo.legal_name || 'N/A'}`);
    console.log(`Domain: ${ipo.company_domain || 'NULL'} | Verified: ${ipo.domain_verified || false} | Conf: ${ipo.domain_confidence || 0}% | Source: ${ipo.domain_source || 'N/A'}`);
    console.log(`Official Website: ${ipo.official_website || 'NULL'}`);
    console.log(`Stored Documents (${docsRes.rows.length}):`);
    docsRes.rows.forEach((d: any) => {
      console.log(`  - [${d.document_type}] ${d.document_name} | Source: ${d.source} | Page: ${d.page_number || 'N/A'} | Hash: ${d.document_hash ? d.document_hash.substring(0, 10) + '...' : 'N/A'} | URL: ${d.document_url}`);
    });
  }

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
