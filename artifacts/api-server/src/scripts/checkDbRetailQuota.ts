import "../loadEnv";
import { db, iposTable, ipoReservationsTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";

async function checkRetailQuota() {
  const rows = await db.select().from(iposTable).where(inArray(iposTable.id, ["lumino-industries", "esds-software", "priority-jewels"]));
  console.log("=== IPOS TABLE RETAIL QUOTA ===");
  for (const r of rows) {
    console.log(`ID: ${r.id} | Name: ${r.name} | retailQuota: ${(r as any).retailQuota}`);
  }

  console.log("\n=== IPO_RESERVATIONS TABLE ===");
  const resvRows = await db.select().from(ipoReservationsTable).where(inArray(ipoReservationsTable.ipoId, ["lumino-industries", "esds-software", "priority-jewels"]));
  for (const r of resvRows) {
    console.log(`IPO ID: ${r.ipoId} | Category: ${r.category} | reservationPercent: ${r.reservationPercent}`);
  }

  process.exit(0);
}

checkRetailQuota().catch(err => console.error(err));
