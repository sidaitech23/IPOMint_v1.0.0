import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable, companyLogosTable, companyDomainCandidatesTable } from "@workspace/db";
import { sql } from "drizzle-orm";

async function main() {
  const targetIds = ["bharat-coking-coal", "amagi-media-labs", "shadowfax"];
  for (const id of targetIds) {
    const ipoRes = await db.execute(sql`SELECT id, name, company_id, company_domain, logo_url FROM ipos WHERE id = ${id}`);
    const ipo = ipoRes.rows[0];
    const compRes = ipo?.company_id ? await db.execute(sql`SELECT id, legal_name, company_domain, official_website, domain_verified, domain_confidence, domain_source, domain_source_url, logo_url, manual_domain_locked FROM companies WHERE id = ${ipo.company_id}`) : { rows: [] };
    const comp = compRes.rows[0];
    const docs = (await db.execute(sql`SELECT id, document_type, document_name, document_url, parse_status, document_hash FROM ipo_documents WHERE ipo_id = ${id}`)).rows;
    const candidates = ipo?.company_id ? (await db.execute(sql`SELECT candidate_domain, candidate_website, source, confidence, verification_status, failure_reason FROM company_domain_candidates WHERE company_id = ${ipo.company_id}`)).rows : [];
    const logos = (await db.execute(sql`SELECT id, cached_logo_url, source, verification_status, confidence_score FROM company_logos WHERE ipo_id = ${id} OR company_id = ${ipo?.company_id}`)).rows;
    console.log("--------------------------------------------------");
    console.log(`IPO ID: ${id}`);
    console.log("IPO:", ipo);
    console.log("Company:", comp);
    console.log(`Documents (${docs.length}):`, docs);
    console.log(`Candidates (${candidates.length}):`, candidates);
    console.log(`Logos (${logos.length}):`, logos);
  }
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
