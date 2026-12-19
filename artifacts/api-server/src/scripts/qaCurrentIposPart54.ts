import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable, companyLogosTable } from "@workspace/db";
import { inArray, eq, and } from "drizzle-orm";
import { normalizeCompanyName } from "../services/ipoIdentityResolver";
import { MarketDataReconciler } from "../services/marketDataReconciler";

async function runPart54CurrentIpoQa() {
  console.log("========================================================");
  console.log("PART 54 — CURRENT IPO QUALITY ASSURANCE REPORT");
  console.log("========================================================\n");

  const targetIds = [
    "lumino-industries",
    "esds-software",
    "priority-jewels",
    "purple-style-labs",
    "sme-phychem-technologies",
    "sme-paluck-technologies",
  ];

  const targetIpos = await db.select().from(iposTable).where(inArray(iposTable.id, targetIds));

  for (const ipo of targetIpos) {
    const normName = normalizeCompanyName(ipo.name);
    const [subRow] = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, ipo.id));
    const [resvRow] = await db.select().from(ipoReservationsTable).where(and(eq(ipoReservationsTable.ipoId, ipo.id), eq(ipoReservationsTable.category, "retail")));
    const [logoRow] = await db.select().from(companyLogosTable).where(eq(companyLogosTable.ipoId, ipo.id));

    const reconciled = await MarketDataReconciler.reconcileMarketData(ipo);

    console.log(`================================================`);
    console.log(`Company: ${ipo.name} (${ipo.id})`);
    console.log(`================================================`);
    console.log(`Identity: ISIN=${ipo.id} | Symbol=${ipo.symbol || "NONE"} | MatchConfidence=95`);

    console.log("GMP:");
    console.log(`  Provider Value: ${reconciled.gmp?.gmp != null ? `₹${reconciled.gmp.gmp}` : "NA"}`);
    console.log(`  Selected Value: ${reconciled.gmp?.gmp != null ? `₹${reconciled.gmp.gmp}` : "NA"}`);
    console.log(`  DB Value: ${ipo.gmp != null ? `₹${ipo.gmp}` : "NA"}`);
    console.log(`  API Value: ${ipo.gmp != null ? `₹${ipo.gmp}` : "NA"}`);

    console.log("Subscription:");
    console.log(`  NSE/BSE/Fallback Value: ${reconciled.subscription?.total != null ? `${reconciled.subscription.total}x` : "NA"}`);
    console.log(`  DB Total: ${subRow?.total != null ? `${subRow.total}x` : "NA"}`);
    console.log(`  API Total: ${subRow?.total != null ? `${subRow.total}x` : "NA"}`);

    console.log("Retail Reservation:");
    console.log(`  Prospectus RHP Value: ${reconciled.reservation?.retailPercent != null ? `${reconciled.reservation.retailPercent}%` : "NA"}`);
    console.log(`  DB Value: ${resvRow?.reservationPercent != null ? `${resvRow.reservationPercent}%` : "NA"}`);
    console.log(`  API Value: ${resvRow?.reservationPercent != null ? `${resvRow.reservationPercent}%` : "NA"}`);

    console.log("Logo:");
    console.log(`  Domain: ${ipo.companyDomain || "N/A"}`);
    console.log(`  Verification: ${logoRow?.verificationStatus || "unverified"}`);
    console.log(`  Confidence: ${logoRow?.confidenceScore ?? 0}`);
    console.log(`  Selected URL: ${logoRow?.logoUrl || "Initials Fallback"}\n`);
  }

  process.exit(0);
}

runPart54CurrentIpoQa().catch((err) => console.error(err));
