import "../loadEnv";
import { getPgPool } from "@workspace/db";
import { OfficialCompanyWebsiteResolver } from "../services/OfficialCompanyWebsiteResolver";
import { OfficialIpoDocumentResolver } from "../services/OfficialIpoDocumentResolver";

async function main() {
  const pool = getPgPool();

  console.log("=== BATCH 4 TASK E/F: AUDIT & DRY-RUN DOMAIN DISCOVERY FOR UPCOMING/LIVE IPOS ===");

  // Query unverified upcoming/live IPO companies
  const unverifiedRes = await pool.query(`
    SELECT
      i.id AS ipo_id,
      i.name AS ipo_name,
      i.symbol,
      i.status,
      c.id AS company_id,
      c.legal_name,
      c.display_name,
      c.cin,
      c.company_domain,
      c.domain_verified,
      c.domain_confidence,
      c.official_website
    FROM ipos i
    JOIN companies c ON i.company_id = c.id
    WHERE LOWER(i.status) IN ('upcoming', 'live')
      AND (c.domain_verified IS NOT TRUE OR c.domain_confidence < 80)
    ORDER BY i.status, i.name
    LIMIT 25;
  `);

  console.log(`Examining batch of ${unverifiedRes.rows.length} unverified upcoming/live IPOs:\n`);

  let examined = 0;
  let docsDiscovered = 0;
  let docsParsed = 0;
  let issuerMatched = 0;
  let websiteCandidatesDiscovered = 0;
  let verifiedCount = 0;
  let rejectedCount = 0;
  let docsUnavailable = 0;
  let awaitingReview = 0;

  const resultsTable: any[] = [];

  for (const row of unverifiedRes.rows) {
    examined++;
    console.log(`--------------------------------------------------------------------------------`);
    console.log(`[${examined}/${unverifiedRes.rows.length}] IPO: ${row.ipo_name} (ID: ${row.ipo_id}, Status: ${row.status})`);
    console.log(`Company: ${row.legal_name} (${row.company_id}) | CIN: ${row.cin || 'N/A'} | Symbol: ${row.symbol || 'N/A'}`);

    // 1. Discover official documents
    const docs = await OfficialIpoDocumentResolver.resolveOfficialIpoDocuments(row.ipo_id, null, null);
    if (docs.length > 0) {
      docsDiscovered += docs.length;
      console.log(`  Found ${docs.length} official document(s):`);
      docs.forEach(d => console.log(`    - [${d.documentType}] ${d.documentName}: ${d.documentUrl}`));
    } else {
      docsUnavailable++;
      console.log(`  No official filing document available in authorized sources.`);
    }

    // 2. Dry run resolution through OfficialCompanyWebsiteResolver
    const primaryDoc = docs[0];
    const resolution = await OfficialCompanyWebsiteResolver.resolveCompanyWebsite({
      ipoId: row.ipo_id,
      companyId: row.company_id,
      legalName: row.legal_name,
      cin: row.cin,
      symbol: row.symbol,
      rhpUrl: primaryDoc?.documentType === 'RHP' ? primaryDoc.documentUrl : null,
      drhpUrl: (primaryDoc?.documentType === 'DRHP' || primaryDoc?.documentType === 'UDRHP') ? primaryDoc.documentUrl : null,
      dryRun: true, // STRICT DRY-RUN FIRST AS MANDATED
    });

    if (resolution.evidence && resolution.evidence.candidatesFound > 0) {
      websiteCandidatesDiscovered += resolution.evidence.candidatesFound;
    }
    if (resolution.status.startsWith('RESOLVED_')) {
      issuerMatched++;
    }

    if (resolution.verified && resolution.domain) {
      verifiedCount++;
      console.log(`  ✅ DRY-RUN VERIFIED: Domain=${resolution.domain}, Source=${resolution.source}, Conf=${resolution.confidence}%`);
    } else {
      if (resolution.candidateDomain) {
        rejectedCount++;
        console.log(`  ❌ REJECTED CANDIDATE: Candidate=${resolution.candidateDomain}, Reason=${resolution.failureReason}`);
      } else {
        awaitingReview++;
        console.log(`  ⏳ NO CANDIDATE: Status=${resolution.status}, Reason=${resolution.failureReason}`);
      }
    }

    resultsTable.push({
      company: row.legal_name.substring(0, 28),
      ipoId: row.ipo_id.substring(0, 20),
      docs: docs.length,
      primaryDocType: primaryDoc?.documentType || 'NONE',
      candidate: resolution.candidateDomain || 'NONE',
      verified: resolution.verified ? 'YES' : 'NO',
      domain: resolution.domain || 'NONE',
      status: resolution.status,
      reason: resolution.failureReason || 'OK',
    });
  }

  console.log("\n================================================================================");
  console.log("TASK F: DRY-RUN REPORT FOR UPCOMING/LIVE IPO ISSUERS BATCH (1-25)");
  console.log("================================================================================");
  console.log(`Companies examined:              ${examined}`);
  console.log(`Official documents discovered:   ${docsDiscovered}`);
  console.log(`Documents parsed:                ${docsParsed}`);
  console.log(`Issuer identities matched:       ${issuerMatched}`);
  console.log(`Website candidates discovered:   ${websiteCandidatesDiscovered}`);
  console.log(`Domains successfully verified:   ${verifiedCount}`);
  console.log(`Domains rejected:                ${rejectedCount}`);
  console.log(`Documents unavailable:           ${docsUnavailable}`);
  console.log(`Companies awaiting review:       ${awaitingReview}`);
  console.log("================================================================================");
  console.table(resultsTable);

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
