import "../loadEnv";
import { getPgPool } from "@workspace/db";
import { CompanyRepository } from "../services/companyRepository";
import { LogoResolver } from "../services/logo/LogoResolver";
import { clearIpoCache } from "../routes/ipos";

const APPROVED_COMPANIES = [
  {
    companyId: "comp-a-one-steels",
    ipoId: "a-one-steels",
    name: "A-One Steels",
    domain: "aonesteelgroup.com",
    officialWebsite: "https://www.aonesteelgroup.com",
    source: "RHP",
    confidence: 90,
  },
  {
    companyId: "comp-aastha-spintex",
    ipoId: "aastha-spintex",
    name: "Aastha Spintex",
    domain: "aasthaspintex.com",
    officialWebsite: "https://aasthaspintex.com",
    source: "RHP",
    confidence: 90,
  },
  {
    companyId: "comp-alpine-texworld",
    ipoId: "alpine-texworld",
    name: "Alpine Texworld",
    domain: "alpinetexworld.com",
    officialWebsite: "https://alpinetexworld.com",
    source: "RHP",
    confidence: 100,
  },
  {
    companyId: "comp-asset-reconstruction",
    ipoId: "asset-reconstruction",
    name: "Asset Reconstruction",
    domain: "arcil.co.in",
    officialWebsite: "https://www.arcil.co.in",
    source: "RHP",
    confidence: 95,
  },
];

async function main() {
  console.log("================================================================================");
  console.log("BATCH 5 / TASK G: COMMITTING VERIFIED DOMAIN WRITES & AUTOMATIC LOGO COLLECTION");
  console.log("================================================================================\n");

  const pool = getPgPool();

  for (const item of APPROVED_COMPANIES) {
    console.log(`>>> Processing ${item.name} (${item.companyId}) -> ${item.domain}`);

    // 1. Commit verified domain transaction (includes domain history & stale logo invalidation)
    await CompanyRepository.saveCompanyDomain(
      item.companyId,
      item.domain,
      item.officialWebsite,
      item.source,
      item.confidence,
      true,
      `Verified official website from regulatory ${item.source} filing`
    );
    console.log(`  [1/4] Committed ACID domain transaction & recorded history`);

    // 2. Trigger automatic logo collection
    const logoResult = await LogoResolver.resolveCompanyLogoAsync({
      id: item.ipoId,
      companyId: item.companyId,
      name: item.name,
      companyDomain: item.domain,
      domainVerified: true,
      domainConfidence: item.confidence,
      officialWebsite: item.officialWebsite,
    });
    console.log(`  [2/4] Logo collection result: verified=${logoResult.verified}, provider=${logoResult.provider}, url=${logoResult.url}`);

    // 3. Verify database state
    const compCheck = await pool.query(
      `SELECT id, legal_name, company_domain, domain_verified, domain_confidence, logo_url, logo_source
       FROM companies WHERE id = $1`,
      [item.companyId]
    );
    console.log(`  [3/4] Database verified:`, compCheck.rows[0]);

    const ipoCheck = await pool.query(
      `SELECT id, name, company_domain, logo_url, logo_source, logo_verified
       FROM ipos WHERE id = $1`,
      [item.ipoId]
    );
    console.log(`  [4/4] Linked IPO state:`, ipoCheck.rows[0]);
    console.log("");
  }

  // 4. Invalidate API cache
  clearIpoCache();
  console.log("Cleared API IPO cache successfully.");

  console.log("\nALL 4 COMPANIES COMMITTED AND PROCESSED SUCCESSFULLY! ✅");
  process.exit(0);
}

main().catch(err => {
  console.error("FATAL ERROR:", err);
  process.exit(1);
});
