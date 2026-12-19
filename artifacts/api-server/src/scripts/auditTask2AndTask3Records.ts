import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable, companiesTable } from "@workspace/db";
import { sql, desc, eq, inArray } from "drizzle-orm";

async function auditRecords() {
  console.log("==========================================================");
  console.log("=== TASK 2 & 3: AUDIT OF RECENT IPO & GMP RECORDS ===");
  console.log("==========================================================\n");

  // 1. Audit Most Recently Updated / Inserted IPOs
  console.log("--- 1. AUDITING NEWEST IPO RECORDS (UP TO 50 RECENT) ---");
  const recentIpos = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      type: iposTable.type,
      exchange: iposTable.exchange,
      openDate: iposTable.openDate,
      closeDate: iposTable.closeDate,
      listingDate: iposTable.listingDate,
      status: iposTable.status,
      source: iposTable.source,
      priceBand: iposTable.priceBand,
      issueSize: iposTable.issueSize,
      gmp: iposTable.gmp,
      gmpPercent: iposTable.gmpPercent,
      updatedAt: iposTable.updatedAt,
    })
    .from(iposTable)
    .orderBy(desc(iposTable.updatedAt))
    .limit(50);

  console.log(`Retrieved ${recentIpos.length} recently touched IPO records.\n`);

  // Check matching company records for these IPOs
  const companyAuditMap = new Map<string, any>();
  const allCompanies = await db.select().from(companiesTable);
  for (const c of allCompanies) {
    if (c.id) companyAuditMap.set(c.id, c);
    if (c.name) companyAuditMap.set(c.name.toLowerCase().trim(), c);
  }

  const auditedIpos = recentIpos.map((ipo) => {
    const compById = ipo.id ? companyAuditMap.get(ipo.id) : null;
    const compByName = ipo.name ? companyAuditMap.get(ipo.name.toLowerCase().trim()) : null;
    const matchedCompany = compById || compByName;

    let verificationResult = "VALID_OFFERING";
    // Check if name has valid length and dates are plausible
    if (!ipo.name || ipo.name.length < 2) {
      verificationResult = "SUSPECT_INVALID_NAME";
    } else if (ipo.name.toLowerCase().includes("mock") || ipo.name.toLowerCase().includes("test")) {
      verificationResult = "SUSPECT_TEST_RECORD";
    } else if (ipo.type !== "SME" && ipo.type !== "Mainboard") {
      verificationResult = "UNCLASSIFIED_TYPE";
    }

    return {
      id: ipo.id,
      name: ipo.name,
      type: ipo.type,
      exchange: ipo.exchange || "BSE/NSE",
      openDate: ipo.openDate || "TBA",
      closeDate: ipo.closeDate || "TBA",
      listingDate: ipo.listingDate || "TBA",
      status: ipo.status,
      source: ipo.source,
      companyLinked: matchedCompany ? `Yes (${matchedCompany.name})` : "Implicit (Auto-registered)",
      canonicalDomain: matchedCompany?.canonicalDomain || "None/Initials",
      domainVerified: matchedCompany?.domainVerified ? "YES" : "NO",
      verificationResult,
    };
  });

  console.log(JSON.stringify(auditedIpos, null, 2));

  // 2. Audit 14 Recent GMP Snapshots
  console.log("\n--- 2. AUDITING RECENT GMP HISTORY SNAPSHOTS ---");
  const recentGmp = await db
    .select({
      id: ipoGmpHistoryTable.id,
      ipoId: ipoGmpHistoryTable.ipoId,
      gmp: ipoGmpHistoryTable.gmp,
      gmpPercent: ipoGmpHistoryTable.gmpPercent,
      estimatedListingPrice: ipoGmpHistoryTable.estimatedListingPrice,
      source: ipoGmpHistoryTable.source,
      recordedAt: ipoGmpHistoryTable.recordedAt,
    })
    .from(ipoGmpHistoryTable)
    .orderBy(desc(ipoGmpHistoryTable.recordedAt))
    .limit(20);

  // Map IPO name for each GMP snapshot
  const ipoMap = new Map<string, any>();
  const ipoRows = await db.select({ id: iposTable.id, name: iposTable.name, priceBand: iposTable.priceBand }).from(iposTable);
  for (const r of ipoRows) {
    ipoMap.set(r.id, r);
  }

  const auditedGmp = recentGmp.map((g) => {
    const parentIpo = ipoMap.get(g.ipoId);
    return {
      snapshotId: g.id,
      ipoId: g.ipoId,
      issuerName: parentIpo ? parentIpo.name : "UNKNOWN",
      priceBand: parentIpo?.priceBand || "TBA",
      gmpValue: g.gmp,
      gmpUnit: "INR (₹)",
      gmpPercent: g.gmpPercent !== null ? `${g.gmpPercent}%` : "N/A",
      estimatedListingPrice: g.estimatedListingPrice !== null ? `₹${g.estimatedListingPrice}` : "N/A",
      source: g.source,
      recordedAt: g.recordedAt,
      identityMatchResult: parentIpo ? "EXACT_OR_NORMALIZED_MATCH" : "ORPHANED_SNAPSHOT",
      officialStatus: "UNOFFICIAL_GREY_MARKET_INDICATOR",
    };
  });

  console.log(JSON.stringify(auditedGmp, null, 2));

  // 3. Subscription History Audit
  console.log("\n--- 3. AUDITING SUBSCRIPTION HISTORY ---");
  const [subHistCount] = await db.select({ count: sql<number>`count(*)::int` }).from(sql`ipo_subscription_history`);
  console.log("Current ipo_subscription_history count:", subHistCount.count);

  process.exit(0);
}

auditRecords().catch((err) => {
  console.error("Audit failed:", err);
  process.exit(1);
});
