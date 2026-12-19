import "../loadEnv";
import { ipoAliasService } from "../services/ipoAliasService";
import { db } from "@workspace/db";
import { ipoAliasesTable } from "@workspace/db";
import { eq } from "drizzle-orm";

async function runAliasTests() {
  console.log("=== BATCH 5 - TASK 4: IPO ALIAS ARCHITECTURE TEST ===");

  // 1. Initialize from DB
  await ipoAliasService.initialize();

  // 2. Test default Zetwerk alias
  const resolved = ipoAliasService.resolveCanonicalIpoId("zetwerk-manufacturing");
  console.log(`Zetwerk resolution: zetwerk-manufacturing -> ${resolved}`);
  if (resolved !== "zetwerk") throw new Error(`Expected 'zetwerk', got '${resolved}'`);

  const related = ipoAliasService.getRelatedIpoIds("zetwerk");
  console.log(`Related IDs for zetwerk:`, related);
  if (!related.includes("zetwerk") || !related.includes("zetwerk-manufacturing")) {
    throw new Error(`Expected related IDs to include both canonical and alias`);
  }

  // 3. Test multiple aliases for same canonical
  const res2 = await ipoAliasService.registerAlias(
    "zetwerk",
    "zetwerk-technologies",
    "NSE_CIRCULAR",
    { legalName: "Zetwerk Manufacturing Businesses Private Limited", note: "Alternate trade symbol" }
  );
  console.log(`Register second alias (zetwerk-technologies):`, res2);
  const resolved2 = ipoAliasService.resolveCanonicalIpoId("zetwerk-technologies");
  console.log(`Resolved zetwerk-technologies -> ${resolved2}`);
  if (resolved2 !== "zetwerk") throw new Error(`Expected 'zetwerk', got '${resolved2}'`);

  // 4. Test cycle prevention: try to set canonical 'zetwerk' -> alias 'zetwerk-technologies'
  const cycleAttempt = await ipoAliasService.registerAlias("zetwerk-technologies", "zetwerk");
  console.log(`Cycle attempt (zetwerk-technologies -> zetwerk):`, cycleAttempt);
  if (cycleAttempt.success !== false) {
    throw new Error(`Cycle attempt should have been rejected!`);
  }
  console.log(`Cycle prevented successfully: ${cycleAttempt.reason}`);

  // 5. Test identical identity prevention
  const selfAttempt = await ipoAliasService.registerAlias("zetwerk", "zetwerk");
  console.log(`Self-alias attempt (zetwerk -> zetwerk):`, selfAttempt);
  if (selfAttempt.success !== false) {
    throw new Error(`Self-alias should have been rejected!`);
  }

  // Clean up temporary test alias to prevent DB contamination
  await db.delete(ipoAliasesTable).where(eq(ipoAliasesTable.aliasIpoId, "zetwerk-technologies"));
  console.log("Cleaned up temporary test alias from DB.");

  console.log("\nALL ALIAS ARCHITECTURE CHECKS PASSED!");
}

runAliasTests().catch(err => {
  console.error(err);
  process.exit(1);
});
