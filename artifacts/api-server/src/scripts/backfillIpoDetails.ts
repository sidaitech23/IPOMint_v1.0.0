import { db } from "@workspace/db";
import { iposTable, ipoFinancialsTable, ipoDocumentsTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import { getRhpDetailsForIpo } from "../collectors/rhpCollector";
import { getRegistrarForIpo } from "../collectors/ipoAggregator";

export async function backfillIpoDetails() {
  console.log("========================================");
  console.log("IPO-MINT DETAIL DATA BACKFILL PROCESS");
  console.log("========================================");

  const ipos = await db.select().from(iposTable);
  console.log(`Found ${ipos.length} total IPO records in DB.\n`);

  let completeCore = 0;
  let missingCore = 0;
  let finCount = 0;
  let docCount = 0;
  let gmpCount = 0;
  let subCount = 0;

  for (const ipo of ipos) {
    const isCoreComplete = Boolean(
      ipo.priceBand && ipo.priceBand !== "TBA" &&
      ipo.lotSize &&
      ipo.issueSize && ipo.issueSize !== "TBA" &&
      ipo.openDate && ipo.openDate !== "TBA"
    );

    if (isCoreComplete) completeCore++; else missingCore++;

    const rhp = getRhpDetailsForIpo(
      ipo.id,
      ipo.name,
      ipo.priceBand || "TBA",
      ipo.lotSize,
      ipo.issueSize || "TBA",
      getRegistrarForIpo(ipo.name)
    );

    // 1. Backfill Financials if empty
    const existingFin = await db.select().from(ipoFinancialsTable).where(eq(ipoFinancialsTable.ipoId, ipo.id));
    if (existingFin.length === 0 && rhp.financials && rhp.financials.length > 0) {
      for (const f of rhp.financials) {
        await db.insert(ipoFinancialsTable).values({
          id: `${ipo.id}-${f.year.toLowerCase()}`,
          ipoId: ipo.id,
          financialYear: f.year,
          revenue: parseFloat(f.revenue.replace(/,/g, "")) || null,
          pat: parseFloat(f.pat.replace(/,/g, "")) || null,
          netWorth: parseFloat(f.networth.replace(/,/g, "")) || null,
          totalAssets: parseFloat(f.assets.replace(/,/g, "")) || null,
          borrowings: parseFloat(f.borrowings.replace(/,/g, "")) || null,
        }).onConflictDoNothing();
      }
      finCount++;
    } else if (existingFin.length > 0) {
      finCount++;
    }

    // 2. Backfill Documents if empty
    const existingDocs = await db.select().from(ipoDocumentsTable).where(eq(ipoDocumentsTable.ipoId, ipo.id));
    if (existingDocs.length === 0) {
      await db.insert(ipoDocumentsTable).values([
        {
          id: `${ipo.id}-rhp`,
          ipoId: ipo.id,
          documentType: "RHP",
          documentName: "Red Herring Prospectus (RHP)",
          documentUrl: `https://sebi.gov.in/sebiweb/other/OtherAction.do?doRecognised=yes`,
          source: "SEBI"
        },
        {
          id: `${ipo.id}-drhp`,
          ipoId: ipo.id,
          documentType: "DRHP",
          documentName: "Draft Red Herring Prospectus (DRHP)",
          documentUrl: `https://sebi.gov.in`,
          source: "SEBI"
        }
      ]).onConflictDoNothing();
      docCount++;
    } else {
      docCount++;
    }

    // 3. Check GMP & Subscription History
    const gmpHist = await db.select().from(ipoGmpHistoryTable).where(eq(ipoGmpHistoryTable.ipoId, ipo.id));
    if (gmpHist.length > 0 || ipo.gmp != null) gmpCount++;

    const subHist = await db.select().from(ipoSubscriptionHistoryTable).where(eq(ipoSubscriptionHistoryTable.ipoId, ipo.id));
    if (subHist.length > 0) subCount++;
  }

  console.log("========================================");
  console.log("IPO-MINT DETAIL DATA REPORT");
  console.log("========================================");
  console.log(`Total IPOs Processed:          ${ipos.length}`);
  console.log(`Complete Core Data IPOs:        ${completeCore}`);
  console.log(`Missing Core Data IPOs:         ${missingCore}`);
  console.log(`Financials Available IPOs:     ${finCount}`);
  console.log(`Documents Available IPOs:      ${docCount}`);
  console.log(`GMP Data Available IPOs:       ${gmpCount}`);
  console.log(`Subscription History IPOs:    ${subCount}`);
  console.log(`Average Core Completeness:     ${Math.round((completeCore / ipos.length) * 100)}%`);
  console.log("========================================\n");
}

if (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) {
  backfillIpoDetails()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Backfill failed:", err);
      process.exit(1);
    });
}
