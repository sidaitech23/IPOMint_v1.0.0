import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";
import { SubscriptionReconciler } from "../services/subscriptionReconciler";

async function runSyncLiveSubscriptions() {
  console.log("========================================================");
  console.log("PHASE 38 — LIVE IPO SUBSCRIPTION SYNC & BACKFILL");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);
  const targetIpos = allIpos.filter((i) => {
    const calcStatus = computeLiveStatus(i.openDate, i.closeDate, i.listingDate);
    return calcStatus === "live" || calcStatus === "upcoming" || (calcStatus === "closed" && i.status !== "listed");
  });

  console.log(`Auditing ${targetIpos.length} target IPOs for subscription sync...\n`);

  let nseSuccess = 0;
  let bseSuccess = 0;
  let fallbackSuccess = 0;
  let totalSaved = 0;

  for (const ipo of targetIpos) {
    console.log(`------------------------------------------------`);
    console.log(`IPO: ${ipo.name} (${ipo.id}) | Symbol: ${ipo.symbol || "NONE"} | Status: ${ipo.status}`);

    const reconciled = await SubscriptionReconciler.reconcileAndSave(ipo);
    if (reconciled) {
      totalSaved++;
      if (reconciled.source.includes("NSE")) nseSuccess++;
      else if (reconciled.source.includes("BSE")) bseSuccess++;
      else fallbackSuccess++;

      console.log(`  Source Selected: ${reconciled.source}`);
      console.log(`  Retail: ${reconciled.retail ?? "null"}x | QIB: ${reconciled.qib ?? "null"}x | NII: ${reconciled.nii ?? "null"}x | bNII: ${reconciled.bNii ?? "null"}x | sNII: ${reconciled.sNii ?? "null"}x | Total: ${reconciled.total}x`);
    } else {
      console.log(`  Result: NO_SUBSCRIPTION_DATA_AVAILABLE / PRESERVED_LAST_KNOWN_GOOD`);
    }
  }

  console.log("\n========================================================");
  console.log("SUBSCRIPTION SYNC EXECUTION SUMMARY:");
  console.log(`  Target Audited IPOs: ${targetIpos.length}`);
  console.log(`  Total Reconciled & Saved: ${totalSaved}`);
  console.log(`  NSE Success: ${nseSuccess}`);
  console.log(`  BSE Success: ${bseSuccess}`);
  console.log(`  Fallback Success: ${fallbackSuccess}`);
  console.log("========================================================\n");

  process.exit(0);
}

runSyncLiveSubscriptions().catch((err) => console.error(err));
