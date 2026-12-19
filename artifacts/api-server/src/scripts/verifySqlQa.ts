import "../loadEnv";
import { db, companiesTable, companyLogosTable } from "@workspace/db";
import { sql } from "drizzle-orm";

async function verifySqlQa() {
  console.log("========================================================");
  console.log("EXECUTING FINAL MANDATORY SQL QA MISMATCH QUERY");
  console.log("========================================================\n");

  const query = sql`
    SELECT 
      c.legal_name, 
      c.company_domain AS canonical_domain, 
      cl.company_domain AS logo_domain, 
      c.domain_verified, 
      cl.verification_status
    FROM companies c
    LEFT JOIN company_logos cl ON cl.company_id = c.id
    WHERE cl.company_domain IS DISTINCT FROM c.company_domain;
  `;

  const mismatches = await db.execute(query);
  console.log(`Active Domain Mismatches Count: ${mismatches.rows.length}\n`);

  if (mismatches.rows.length > 0) {
    console.log("| Company Name | Canonical Domain | Logo Domain | Domain Verified | Logo Status |");
    console.log("| :--- | :--- | :--- | :---: | :--- |");
    for (const r of mismatches.rows as any[]) {
      console.log(`| ${r.legal_name} | ${r.canonical_domain || "N/A"} | ${r.logo_domain || "N/A"} | ${r.domain_verified} | ${r.verification_status || "N/A"} |`);
    }
  } else {
    console.log("PASSED: 0 Active Mismatches found between companies and company_logos!");
  }

  process.exit(0);
}

verifySqlQa().catch((err) => console.error(err));
