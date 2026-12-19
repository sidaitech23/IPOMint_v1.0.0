import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function runAudit() {
  try {
    const totalCompaniesRes = await db.execute(sql`SELECT count(*) as count FROM companies`);
    const verifiedCompaniesRes = await db.execute(sql`SELECT count(*) as count FROM companies WHERE domain_verified = true`);
    const companiesWithDomainRes = await db.execute(sql`SELECT count(*) as count FROM companies WHERE company_domain IS NOT NULL AND company_domain != ''`);
    
    const totalIposRes = await db.execute(sql`SELECT count(*) as count FROM ipos`);
    const iposByStatusRes = await db.execute(sql`SELECT status, count(*) as count FROM ipos GROUP BY status`);
    const iposWithDomainRes = await db.execute(sql`SELECT count(*) as count FROM ipos WHERE company_domain IS NOT NULL AND company_domain != ''`);
    const iposWithVerifiedLogoRes = await db.execute(sql`SELECT count(*) as count FROM ipos WHERE logo_verified = true`);
    const iposWithLogoUrlRes = await db.execute(sql`SELECT count(*) as count FROM ipos WHERE logo_url IS NOT NULL AND logo_url != ''`);

    const sampleVerifiedCompanies = await db.execute(sql`SELECT id, legal_name, company_domain, domain_source, domain_confidence, domain_verified FROM companies WHERE domain_verified = true LIMIT 10`);
    const sampleUnverifiedCompanies = await db.execute(sql`SELECT id, legal_name, company_domain, domain_source, domain_confidence, domain_verified FROM companies WHERE domain_verified = false OR domain_verified IS NULL LIMIT 10`);

    console.log("=== DB AUDIT METRICS ===");
    console.log("Total companies:", (totalCompaniesRes as any).rows?.[0]?.count);
    console.log("Companies with domain:", (companiesWithDomainRes as any).rows?.[0]?.count);
    console.log("Companies with domain_verified = true:", (verifiedCompaniesRes as any).rows?.[0]?.count);
    console.log("Total IPOs:", (totalIposRes as any).rows?.[0]?.count);
    console.log("IPOs by status:", (iposByStatusRes as any).rows);
    console.log("IPOs with company_domain:", (iposWithDomainRes as any).rows?.[0]?.count);
    console.log("IPOs with logo_verified = true:", (iposWithVerifiedLogoRes as any).rows?.[0]?.count);
    console.log("IPOs with logo_url:", (iposWithLogoUrlRes as any).rows?.[0]?.count);
    console.log("Sample verified companies (rows):", (sampleVerifiedCompanies as any).rows);
    console.log("Sample unverified companies:", sampleUnverifiedCompanies);
  } catch (err) {
    console.error("Audit query error:", err);
  }
  process.exit(0);
}

runAudit();
