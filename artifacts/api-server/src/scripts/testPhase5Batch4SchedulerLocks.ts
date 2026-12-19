import "../loadEnv";
import app from "../app";
import { Server } from "http";
import { withJobLock } from "../lib/jobLock";
import { clearIpoCache } from "../routes/ipos";

async function runTests() {
  console.log("=== PHASE 5 BATCH 4: SCHEDULER RELIABILITY & API PERFORMANCE TESTS ===\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, msg: string) {
    if (condition) {
      console.log(`  ✓ ${msg}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${msg}`);
      failed++;
    }
  }

  // 1. Test PostgreSQL Advisory Lock Concurrency
  console.log("1. Testing PostgreSQL Advisory Lock Distributed Concurrency");
  const lockKey = "test_scheduler_concurrency_lock";

  let job1Started = false;
  let job1Finished = false;
  let job2Ran = false;

  // Launch job 1 in background that holds lock for 1000ms
  const p1 = withJobLock(lockKey, async () => {
    job1Started = true;
    await new Promise((r) => setTimeout(r, 800));
    job1Finished = true;
    return "JOB_1_RESULT";
  });

  // Wait until job 1 has started
  while (!job1Started) {
    await new Promise((r) => setTimeout(r, 20));
  }

  // Try running job 2 with the same lock key immediately
  const p2 = await withJobLock(lockKey, async () => {
    job2Ran = true;
    return "JOB_2_RESULT";
  });

  assert(p2.ran === false, `Job 2 was properly skipped while Job 1 held lock (ran: ${p2.ran})`);
  assert(job2Ran === false, `Job 2 function was never executed concurrently`);

  // Await job 1 completion
  const res1 = await p1;
  assert(res1.ran === true, `Job 1 completed successfully (ran: ${res1.ran})`);
  assert(job1Finished === true, `Job 1 execution completed`);

  // After job 1 finished, job 3 should be able to acquire lock
  const p3 = await withJobLock(lockKey, async () => {
    return "JOB_3_RESULT";
  });
  assert(p3.ran === true && p3.result === "JOB_3_RESULT", `Job 3 acquired lock after Job 1 released it`);

  // 2. Measure API Response Times
  console.log("\n2. Measuring Endpoint Response Times (Cold vs Warm)");
  const server: Server = app.listen(0);
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}`;

  try {
    // Clear cache to simulate Cold Request
    clearIpoCache();
    const t0 = Date.now();
    const resCold = await fetch(`${baseUrl}/api/ipos`);
    const coldDuration = Date.now() - t0;
    const bodyCold = (await resCold.json()) as any[];

    assert(resCold.status === 200, `Cold request returned 200`);
    assert(bodyCold.length === 282, `Returned all 282 IPOs`);
    console.log(`  ⚡ Cold Request Latency: ${coldDuration}ms`);

    // Warm Cached Request
    const t1 = Date.now();
    const resWarm = await fetch(`${baseUrl}/api/ipos`);
    const warmDuration = Date.now() - t1;
    const bodyWarm = (await resWarm.json()) as any[];

    assert(resWarm.status === 200, `Warm request returned 200`);
    assert(bodyWarm.length === 282, `Returned all 282 IPOs`);
    console.log(`  ⚡ Warm Request Latency: ${warmDuration}ms`);
    assert(warmDuration < 100, `Warm cached latency is fast sub-100ms (got ${warmDuration}ms)`);

    // Single IPO Detail Latency
    const sampleId = bodyWarm[0].id;
    const t2 = Date.now();
    const resDetail = await fetch(`${baseUrl}/api/ipos/${sampleId}`);
    const detailDuration = Date.now() - t2;
    assert(resDetail.status === 200, `Single IPO detail returned 200`);
    console.log(`  ⚡ Single IPO Detail Latency: ${detailDuration}ms`);

  } finally {
    server.close();
  }

  console.log(`\n==========================================`);
  console.log(`RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log(`==========================================\n`);

  if (failed > 0) process.exit(1);
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
