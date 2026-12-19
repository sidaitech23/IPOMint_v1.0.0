import "../loadEnv";
import { db, iposTable, subscriptionsTable, listingsTable, companiesTable, companyLogosTable, ipoReservationsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { computeLiveStatus } from "../services/../lib/ipoDateUtils";

export async function testQuery() {
  console.log("Testing full fetchIposFromDb query and status mapping...");
  try {
    const rows = await db
      .select({
        id: iposTable.id,
        name: iposTable.name,
        openDate: iposTable.openDate,
        closeDate: iposTable.closeDate,
        listingDate: iposTable.listingDate,
        status: iposTable.status,
      })
      .from(iposTable);

    console.log("Total rows in iposTable:", rows.length);

    const counts: Record<string, number> = {};
    for (const r of rows) {
      const computedStatus = computeLiveStatus(r.openDate, r.closeDate, r.listingDate);
      counts[computedStatus] = (counts[computedStatus] || 0) + 1;
    }

    console.log("Status distribution calculated via computeLiveStatus:");
    console.table(counts);

    const dbCounts: Record<string, number> = {};
    for (const r of rows) {
      dbCounts[r.status] = (dbCounts[r.status] || 0) + 1;
    }
    console.log("DB status column distribution:");
    console.table(dbCounts);
  } catch (err) {
    console.error("Query FAILED:", err);
  }
}

if (process.env.IS_SCRIPT === "true") {
  testQuery()
    .then(() => process.exit(0))
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
