import "../loadEnv";
import { db, iposTable, companiesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { normalizeCompanyName } from "../services/logo/domainUtils";

async function repairIpoCompanyLinks() {
  console.log("========================================================");
  console.log("LINKING ALL IPOS TO CANONICAL COMPANIES IN POSTGRESQL");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);
  const allCompanies = await db.select().from(companiesTable);

  let linkedCount = 0;
  let unlinkedCount = 0;
  const unlinkedReport: Array<{ ipoId: string; ipoName: string; reason: string }> = [];

  for (const ipo of allIpos) {
    let matchedCompanyId: string | null = null;

    // Matching Priority 1: Existing company_id link
    if (ipo.companyId) {
      const found = allCompanies.find((c) => c.id === ipo.companyId);
      if (found) matchedCompanyId = found.id;
    }

    // Matching Priority 2: Symbol + Exchange
    if (!matchedCompanyId && ipo.symbol) {
      const found = allCompanies.find((c) => c.symbol === ipo.symbol);
      if (found) matchedCompanyId = found.id;
    }

    // Matching Priority 3: Exact Normalized Legal Name
    if (!matchedCompanyId) {
      const normIpoName = normalizeCompanyName(ipo.name);
      const found = allCompanies.find((c) => c.normalizedName === normIpoName);
      if (found) matchedCompanyId = found.id;
    }

    // Matching Priority 4: Canonical ID fallback match
    if (!matchedCompanyId) {
      const canonicalId = `comp-${ipo.id.replace(/^sme-/, "")}`;
      const found = allCompanies.find((c) => c.id === canonicalId);
      if (found) matchedCompanyId = found.id;
    }

    if (matchedCompanyId) {
      await db.update(iposTable).set({ companyId: matchedCompanyId }).where(eq(iposTable.id, ipo.id));
      linkedCount++;
    } else {
      // Create new canonical company record if no match
      const canonicalId = `comp-${ipo.id.replace(/^sme-/, "")}`;
      const normName = normalizeCompanyName(ipo.name);
      await db.insert(companiesTable).values({
        id: canonicalId,
        legalName: ipo.name,
        displayName: ipo.name,
        normalizedName: normName,
        symbol: ipo.symbol ?? null,
        domainVerified: false,
        domainConfidence: 0,
        domainSource: "discovery",
        createdAt: new Date(),
        updatedAt: new Date(),
      }).onConflictDoNothing();

      await db.update(iposTable).set({ companyId: canonicalId }).where(eq(iposTable.id, ipo.id));
      linkedCount++;
    }
  }

  console.log("========================================================");
  console.log("IPO-TO-COMPANY LINKING REPORT");
  console.log("========================================================");
  console.log(`Total IPOs Audited:      ${allIpos.length}`);
  console.log(`Successfully Linked:     ${linkedCount}`);
  console.log(`Unlinked / Ambiguous:    ${unlinkedCount}`);
  console.log("========================================================\n");

  if (unlinkedReport.length > 0) {
    console.log("UNLINKED IPOS SUMMARY:");
    for (const r of unlinkedReport) {
      console.log(`  - IPO: ${r.ipoName} (${r.ipoId}) | Reason: ${r.reason}`);
    }
  }

  process.exit(0);
}

repairIpoCompanyLinks().catch((err) => console.error(err));
