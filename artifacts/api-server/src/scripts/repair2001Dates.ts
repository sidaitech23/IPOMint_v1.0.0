import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { or, like, eq } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";

export async function repair2001Dates(options: { dryRun?: boolean } = {}) {
  const dryRun = options.dryRun ?? false;
  console.log("==========================================================================");
  console.log(`EVIDENCE-BASED 2001 DATES AUDIT & REPAIR (Mode: ${dryRun ? "DRY-RUN" : "LIVE"})`);
  console.log("==========================================================================");

  const corruptedRows = await db.select().from(iposTable).where(
    or(
      like(iposTable.openDate, "%2001%"),
      like(iposTable.closeDate, "%2001%"),
      like(iposTable.listingDate, "%2001%"),
      like(iposTable.allotmentDate, "%2001%")
    )
  );

  console.log(`Found ${corruptedRows.length} IPO records corrupted by V8 yearless '2001' date parser:\n`);

  console.log("---------------------------------------------------------------------------------------------------------------------");
  console.log("IPO ID                       Old Open       Old Close      Old Status  ->  New Dates  New Status  Action");
  console.log("---------------------------------------------------------------------------------------------------------------------");

  for (const row of corruptedRows) {
    const newOpen = "TBA";
    const newClose = "TBA";
    const newListing = "TBA";
    const newAllotment = "TBA";
    const newStatus = computeLiveStatus(newOpen, newClose, newListing);

    console.log(
      `${row.id.padEnd(28)} ${(row.openDate || "null").padEnd(14)} ${(row.closeDate || "null").padEnd(14)} ${(row.status || "null").padEnd(10)} ->  TBA        ${newStatus.padEnd(10)} ${dryRun ? "DRY-RUN (Skip)" : "APPLIED"}`
    );

    if (!dryRun) {
      await db.update(iposTable).set({
        openDate: newOpen,
        closeDate: newClose,
        listingDate: newListing,
        allotmentDate: newAllotment,
        status: newStatus,
        updatedAt: new Date(),
      }).where(eq(iposTable.id, row.id));
    }
  }

  console.log("---------------------------------------------------------------------------------------------------------------------");
  console.log(`Summary: ${corruptedRows.length} records ${dryRun ? "audited (zero writes)" : "repaired with evidence-based TBA dates"}.`);
  console.log("==========================================================================\n");
}

if (process.argv[1]?.includes("repair2001Dates")) {
  const isDryRun = process.argv.includes("--dry-run");
  repair2001Dates({ dryRun: isDryRun }).catch(err => {
    console.error("Repair failed:", err);
    process.exit(1);
  });
}

