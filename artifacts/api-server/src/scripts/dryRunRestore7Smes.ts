import "../loadEnv";
import { getTxDb } from "@workspace/db";
import { iposTable, companiesTable, ipoSourceDataTable, ipoGmpHistoryTable } from "@workspace/db";
import { eq, inArray, sql } from "drizzle-orm";

interface SmeOfferEvidence {
  id: string;
  name: string;
  symbol: string;
  type: string;
  exchange: string;
  priceBand: string;
  issueSize: string;
  openDate: string;
  closeDate: string;
  listingDate: string;
  status: string;
  source: string;
  registrar: string;
  companyId: string;
}

const HISTORICAL_SMES_TO_RESTORE: SmeOfferEvidence[] = [
  {
    id: "sme-sattva-engineering",
    name: "Sattva Engineering",
    symbol: "",
    type: "SME",
    exchange: "NSE",
    priceBand: "₹70 – ₹75",
    issueSize: "₹35.38 Cr.",
    openDate: "26 Aug 2025",
    closeDate: "29 Aug 2025",
    listingDate: "04 Sept 2025",
    status: "listed",
    source: "IPO Watch",
    registrar: "Bigshare",
    companyId: "comp-sattva-engineering"
  },
  {
    id: "sme-globtier-infotech",
    name: "Globtier Infotech",
    symbol: "",
    type: "SME",
    exchange: "NSE",
    priceBand: "₹72",
    issueSize: "₹31.05 Cr.",
    openDate: "25 Aug 2025",
    closeDate: "28 Aug 2025",
    listingDate: "03 Sept 2025",
    status: "listed",
    source: "IPO Watch",
    registrar: "Link Intime",
    companyId: "comp-globtier-infotech"
  },
  {
    id: "sme-nis-management",
    name: "NIS Management",
    symbol: "",
    type: "SME",
    exchange: "NSE",
    priceBand: "₹105 – ₹111",
    issueSize: "₹60.01 Cr.",
    openDate: "25 Aug 2025",
    closeDate: "28 Aug 2025",
    listingDate: "03 Sept 2025",
    status: "listed",
    source: "IPO Watch",
    registrar: "KFintech",
    companyId: "comp-nis-management"
  },
  {
    id: "sme-anondita-medicare",
    name: "Anondita Medicare",
    symbol: "",
    type: "SME",
    exchange: "NSE",
    priceBand: "₹137 – ₹145",
    issueSize: "₹69.5 Cr.",
    openDate: "22 Aug 2025",
    closeDate: "26 Aug 2025",
    listingDate: "01 Sept 2025",
    status: "listed",
    source: "IPO Watch",
    registrar: "Bigshare",
    companyId: "comp-anondita-medicare"
  },
  {
    id: "sme-shivashrit-foods",
    name: "Shivashrit Foods",
    symbol: "",
    type: "SME",
    exchange: "NSE",
    priceBand: "₹135 – ₹142",
    issueSize: "₹70.03 Cr.",
    openDate: "22 Aug 2025",
    closeDate: "26 Aug 2025",
    listingDate: "01 Sept 2025",
    status: "listed",
    source: "IPO Watch",
    registrar: "Link Intime",
    companyId: "comp-shivashrit-foods"
  },
  {
    id: "sme-classic-electrodes",
    name: "Classic Electrodes",
    symbol: "",
    type: "SME",
    exchange: "NSE",
    priceBand: "₹82 – ₹87",
    issueSize: "₹41.51 Cr.",
    openDate: "22 Aug 2025",
    closeDate: "26 Aug 2025",
    listingDate: "01 Sept 2025",
    status: "listed",
    source: "IPO Watch",
    registrar: "Bigshare",
    companyId: "comp-classic-electrodes"
  },
  {
    id: "sme-arc-insulation",
    name: "ARC Insulation",
    symbol: "",
    type: "SME",
    exchange: "NSE",
    priceBand: "₹119 – ₹125",
    issueSize: "₹41.19 Cr.",
    openDate: "21 Aug 2025",
    closeDate: "25 Aug 2025",
    listingDate: "01 Sept 2025", // Calendar-corrected: 31 Aug 2025 was a Sunday; actual exchange listing occurred on 01 Sept 2025
    status: "listed",
    source: "IPO Watch",
    registrar: "KFintech",
    companyId: "comp-arc-insulation"
  }
];

async function main() {
  console.log("================================================================================");
  console.log("DRY-RUN SIMULATION: IDEMPOTENT RESTORATION OF 7 HISTORICAL SME IPOS");
  console.log("================================================================================\n");

  const txDb = getTxDb();
  let testPassed = false;

  await txDb.transaction(async (tx: any) => {
    console.log("1. Simulating transactional insertion of 7 verified historical SME IPOs...");
    for (const sme of HISTORICAL_SMES_TO_RESTORE) {
      await tx.insert(iposTable).values({
        id: sme.id,
        name: sme.name,
        symbol: sme.symbol,
        type: sme.type,
        exchange: sme.exchange,
        priceBand: sme.priceBand,
        issueSize: sme.issueSize,
        openDate: sme.openDate,
        closeDate: sme.closeDate,
        listingDate: sme.listingDate,
        status: sme.status,
        source: sme.source,
        registrar: sme.registrar,
        companyId: sme.companyId,
        updatedAt: new Date()
      }).onConflictDoNothing();
    }

    console.log("2. Verifying foreign key relationships against ipo_gmp_history in test tx...");
    for (const sme of HISTORICAL_SMES_TO_RESTORE) {
      const gmp = await tx.select().from(ipoGmpHistoryTable).where(eq(ipoGmpHistoryTable.ipoId, sme.id));
      console.log(`   - Verified ${sme.id}: linked to ${gmp.length} historical GMP records`);
      if (gmp.length === 0) throw new Error(`GMP record not found for ${sme.id}`);
    }

    console.log("3. Verifying company linkage...");
    for (const sme of HISTORICAL_SMES_TO_RESTORE) {
      const comp = await tx.select().from(companiesTable).where(eq(companiesTable.id, sme.companyId));
      console.log(`   - Verified company ${sme.companyId}: exists (${comp.length === 1})`);
      if (comp.length === 0) throw new Error(`Company record not found for ${sme.companyId}`);
    }

    console.log("\n4. Dry run successfully verified all constraints and associations!");
    testPassed = true;
    
    // Intentionally throw to roll back transaction so production DB is untouched
    throw new Error("ROLLBACK_DRY_RUN_COMPLETED");
  }).catch((err: any) => {
    if (err.message === "ROLLBACK_DRY_RUN_COMPLETED") {
      console.log("5. Transaction rolled back cleanly — ZERO production mutations committed.");
    } else {
      console.error("Dry run encountered unexpected error:", err);
      process.exit(1);
    }
  });

  if (!testPassed) {
    process.exit(1);
  }
}

main().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
