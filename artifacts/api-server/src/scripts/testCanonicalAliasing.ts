import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable } from "@workspace/db";
import { eq, inArray, desc } from "drizzle-orm";
import { CANONICAL_IPO_ALIASES, resolveCanonicalIpoId, getRelatedIpoIds } from "../routes/ipos";

async function main() {
  console.log("=== TESTING CANONICAL IPO ALIASING ===");

  // 1. Test resolveCanonicalIpoId
  const resolved = resolveCanonicalIpoId("zetwerk-manufacturing");
  console.log(`resolveCanonicalIpoId('zetwerk-manufacturing') -> '${resolved}'`);
  if (resolved !== "zetwerk") throw new Error("Failed to resolve alias");

  // 2. Test getRelatedIpoIds
  const related = getRelatedIpoIds("zetwerk");
  console.log(`getRelatedIpoIds('zetwerk') ->`, related);
  if (!related.includes("zetwerk") || !related.includes("zetwerk-manufacturing")) {
    throw new Error("Related IDs incomplete");
  }

  // 3. Test combined GMP history query
  const history = await db
    .select({
      id: ipoGmpHistoryTable.id,
      ipoId: ipoGmpHistoryTable.ipoId,
      gmp: ipoGmpHistoryTable.gmp,
      recordedAt: ipoGmpHistoryTable.recordedAt
    })
    .from(ipoGmpHistoryTable)
    .where(inArray(ipoGmpHistoryTable.ipoId, related))
    .orderBy(desc(ipoGmpHistoryTable.recordedAt));

  console.log(`Retrieved ${history.length} combined historical GMP snapshots for Zetwerk:`);
  for (const h of history) {
    console.log(`- Snapshot [${h.id}] from ${h.ipoId}: GMP=₹${h.gmp} at ${h.recordedAt?.toISOString()}`);
  }

  if (history.length !== 3) {
    throw new Error(`Expected 3 snapshots across both IDs, found ${history.length}`);
  }

  console.log("\nALL CANONICAL ALIASING VERIFICATIONS PASSED!");
}

main().then(() => process.exit(0)).catch(e => {
  console.error("Test failed:", e);
  process.exit(1);
});
