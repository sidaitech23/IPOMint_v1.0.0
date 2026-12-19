import "../loadEnv";
import { db } from "@workspace/db";
import { subscriptionsTable, ipoSubscriptionHistoryTable } from "@workspace/db";
import { eq } from "drizzle-orm";

async function fixShellzAttribution() {
  console.log("Fixing sme-shellz-india source attribution to prevent false NSE attribution...");

  // Update subscriptionsTable
  await db
    .update(subscriptionsTable)
    .set({
      retail: null,
      qib: null,
      nii: null,
      employee: null,
      total: null,
      source: "BSE (Official coverage restricted by WAF)",
      updatedAt: new Date(),
    })
    .where(eq(subscriptionsTable.ipoId, "sme-shellz-india"));

  // Update ipoSubscriptionHistoryTable
  await db
    .update(ipoSubscriptionHistoryTable)
    .set({
      retail: null,
      qib: null,
      nii: null,
      employee: null,
      total: null,
      source: "BSE (Official coverage restricted by WAF)",
    })
    .where(eq(ipoSubscriptionHistoryTable.ipoId, "sme-shellz-india"));

  console.log("Successfully corrected sme-shellz-india attribution!");
}

fixShellzAttribution().catch(console.error);
