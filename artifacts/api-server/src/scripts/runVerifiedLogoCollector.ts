import "../loadEnv";
import { runLogoCollector } from "../collectors/logoCollector";
import { getPgPool } from "@workspace/db";

async function main() {
  const isDryRun = process.argv.includes("--dry-run");
  console.log(`\nStarting Logo Collector (DryRun=${isDryRun})...\n`);

  const result = await runLogoCollector({
    dryRun: isDryRun,
    forceRefresh: false,
  });

  console.log("\n================================================================================");
  console.log("                      LOGO COLLECTOR EXECUTION REPORT                           ");
  console.log("================================================================================");
  console.log(`Job ID: ${result.jobId}`);
  console.log(`Started: ${result.startedAt}`);
  console.log(`Completed: ${result.completedAt}`);
  console.log(`Dry Run: ${result.dryRun}`);
  console.log(`Total Candidates: ${result.totalVerifiedCandidates}`);
  console.log(`Processed: ${result.processedCount}`);
  console.log(`Success: ${result.successCount}`);
  console.log(`Failed: ${result.failedCount}`);
  console.log(`Manual Review / Locked: ${result.manualReviewCount}`);
  console.log("\nDetails by Company:");
  console.table(result.results);
  console.log("================================================================================\n");

  const pool = getPgPool();
  await pool.end();
}

main().catch(console.error);
