import "../loadEnv";
import { db, iposTable, companiesTable, companyDomainHistoryTable, companyLogosTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { CompanyRepository } from "../services/companyRepository";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { clearIpoCache } from "../routes/ipos";

async function testRaysOfBeliefRepair() {
  console.log("========================================================");
  console.log("MANDATORY TEST: RAYS OF BELIEF LIMITED (MOM'S BELIEF)");
  console.log("========================================================\n");

  const ipoId = "rays-of-belief";
  const legalName = "Rays of Belief Limited";
  const brandName = "Mom's Belief";
  const officialWebsite = "https://www.momsbelief.com/";

  const [ipoBefore] = await db.select().from(iposTable).where(eq(iposTable.id, ipoId)).limit(1);
  const company = await CompanyRepository.getOrCreateCompanyForIpo({
    id: ipoId,
    name: legalName,
    companyId: ipoBefore?.companyId,
  });

  const [compBefore] = await db.select().from(companiesTable).where(eq(companiesTable.id, company.id)).limit(1);
  const oldDomain = compBefore?.companyDomain || "raysofbelief.com";

  // Verify domain with Brand Name support ("Mom's Belief")
  const verResult = await CompanyDomainVerifier.verifyDomain(
    legalName,
    officialWebsite,
    "RHP",
    null,
    compBefore?.cin,
    compBefore?.symbol,
    brandName,
    null
  );

  // Log domain history if domain changed
  if (oldDomain !== verResult.domain) {
    await db.insert(companyDomainHistoryTable).values({
      id: `hist-rob-${company.id}-${Date.now()}`,
      companyId: company.id,
      oldDomain,
      newDomain: verResult.domain,
      oldSource: compBefore?.domainSource,
      newSource: "RHP",
      confidence: verResult.confidence,
      reason: `OFFICIAL_RHP_DOMAIN_CORRECTION (${oldDomain} -> ${verResult.domain}) [Brand: ${brandName}]`,
      changedAt: new Date(),
      changedBy: "testRaysOfBeliefRepair",
    });
  }

  // Update canonical companiesTable
  await db
    .update(companiesTable)
    .set({
      brandName,
      officialWebsite,
      companyDomain: verResult.domain,
      domainVerified: verResult.verified,
      domainConfidence: verResult.confidence,
      domainSource: "RHP",
      domainVerificationMethod: verResult.verificationMethod,
      domainLastCheckedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(companiesTable.id, company.id));

  const publishableKey = process.env.LOGO_DEV_PUBLISHABLE_KEY || process.env.LOGO_DEV_TOKEN || "pk_clCYFDHMSNOoGDqjU5Oamw";
  const logoDevUrl = `https://img.logo.dev/${verResult.domain}?token=${publishableKey}`;

  let logoHttpOk = false;
  try {
    const res = await fetch(logoDevUrl, { method: "GET", signal: AbortSignal.timeout(5000) });
    if (res.ok && (res.headers.get("content-type") || "").startsWith("image/")) {
      logoHttpOk = true;
    }
  } catch {}

  // Save company logo & ipos table
  await db
    .update(iposTable)
    .set({
      companyDomain: verResult.domain,
      logoUrl: logoDevUrl,
      logoSource: "logo_dev",
      logoVerified: verResult.verified,
      logoConfidence: verResult.confidence,
      updatedAt: new Date(),
    })
    .where(eq(iposTable.id, ipoId));

  await db
    .insert(companyLogosTable)
    .values({
      id: `logo-${ipoId}-${Date.now()}`,
      ipoId,
      companyDomain: verResult.domain,
      logoUrl: logoDevUrl,
      source: "logo_dev",
      verificationStatus: verResult.verified ? "verified" : "unverified",
      confidenceScore: verResult.confidence,
      lastCheckedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();

  clearIpoCache();

  console.log("--------------------------------------------------------");
  console.log(`Legal Company Name:      ${legalName}`);
  console.log(`Brand Name:              ${brandName}`);
  console.log(`Old Domain (Wrong):      ${oldDomain}`);
  console.log(`Verified Official Domain: ${verResult.domain}`);
  console.log(`Official Website:        ${verResult.officialWebsite}`);
  console.log(`Domain Source:           ${verResult.source}`);
  console.log(`Domain Verified:         ${verResult.verified}`);
  console.log(`Domain Confidence:       ${verResult.confidence}`);
  console.log(`Verification Method:     ${verResult.verificationMethod}`);
  console.log(`Logo.dev CDN URL:        ${logoDevUrl}`);
  console.log(`Logo HTTP Status 200:    ${logoHttpOk}`);
  console.log("--------------------------------------------------------\n");

  process.exit(0);
}

testRaysOfBeliefRepair().catch((err) => console.error(err));
