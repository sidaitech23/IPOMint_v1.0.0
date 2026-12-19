import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable, companyLogosTable } from "@workspace/db";
import { inArray, eq, and } from "drizzle-orm";

async function printCurrentTargetDbState() {
  console.log("========================================================");
  console.log("PHASE 1 — CURRENT RUNTIME DATABASE STATE AUDIT");
  console.log("========================================================\n");

  const targetIds = ["lumino-industries", "esds-software", "priority-jewels"];
  const rows = await db.select().from(iposTable).where(inArray(iposTable.id, targetIds));

  for (const r of rows) {
    const [sub] = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, r.id));
    const [resv] = await db.select().from(ipoReservationsTable).where(and(eq(ipoReservationsTable.ipoId, r.id), eq(ipoReservationsTable.category, "retail")));
    const [logo] = await db.select().from(companyLogosTable).where(eq(companyLogosTable.ipoId, r.id));

    console.log(`------------------------------------------------`);
    console.log(`IPO ID: ${r.id}`);
    console.log(`Name: ${r.name}`);
    console.log(`Symbol: ${r.symbol ?? "null"}`);
    console.log(`Status: ${r.status}`);
    console.log(`Type: ${r.type}`);
    console.log(`Exchange: ${r.exchange}`);
    console.log(`Open Date: ${r.openDate ?? "null"}`);
    console.log(`Close Date: ${r.closeDate ?? "null"}`);
    console.log(`Listing Date: ${r.listingDate ?? "null"}`);
    console.log(`DB GMP: ${r.gmp != null ? `₹${r.gmp}` : "null"}`);
    console.log(`DB GMP Percent: ${r.gmpPercent != null ? `${r.gmpPercent}%` : "null"}`);
    console.log(`DB Retail Reservation: ${resv?.reservationPercent != null ? `${resv.reservationPercent}%` : "null"}`);
    console.log(`DB Subscription (Retail/QIB/NII/Total): ${sub ? `${sub.retail}/${sub.qib}/${sub.nii}/${sub.total}` : "null"}`);
    console.log(`DB Logo URL: ${logo?.logoUrl ?? r.logoUrl ?? "null"}`);
    console.log(`DB Logo Source: ${logo?.source ?? r.logoSource ?? "null"}`);
    console.log(`Logo Verification Status: ${logo?.verificationStatus ?? (r.logoVerified ? "verified" : "unverified")}`);
    console.log(`Logo Confidence: ${logo?.confidenceScore ?? r.logoConfidence ?? 0}`);
  }

  process.exit(0);
}

printCurrentTargetDbState().catch(err => console.error(err));
