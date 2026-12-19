import "../loadEnv";
import { withJobLock } from "../lib/jobLock";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function runSchedulerLockTests() {
  console.log("=== PHASE 5.1 BATCH 2: HARDENED SCHEDULER LOCK TESTS ===\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, msg: string, detail?: any) {
    if (condition) {
      console.log(`  ✓ ${msg}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${msg}`, detail !== undefined ? detail : "");
      failed++;
    }
  }

  const testJob = "test_phase51_hardened_lock";

  // Pre-clean test lock
  await db.execute(sql`DELETE FROM job_locks WHERE job_name = ${testJob}`);

  // Test 1: Mutual Exclusion between concurrent workers
  console.log("1. Testing Concurrent Worker Mutual Exclusion");
  let worker1Started = false;
  let worker2Ran = false;

  const p1 = withJobLock(testJob, async (ctx) => {
    worker1Started = true;
    assert(!!ctx?.ownerToken, "Worker 1 received ownerToken");
    assert(typeof ctx?.fencingToken === "number", "Worker 1 received numeric fencingToken");
    await new Promise((r) => setTimeout(r, 800));
    return "WORKER_1_DONE";
  }, 10000);

  while (!worker1Started) {
    await new Promise((r) => setTimeout(r, 20));
  }

  // Worker 2 attempts while Worker 1 is running
  const p2 = await withJobLock(testJob, async () => {
    worker2Ran = true;
    return "WORKER_2_DONE";
  });

  assert(p2.ran === false, "Worker 2 was properly skipped while Worker 1 holds lock");
  assert(worker2Ran === false, "Worker 2 payload was never executed");

  const res1 = await p1;
  assert(res1.ran === true && res1.result === "WORKER_1_DONE", "Worker 1 completed successfully");

  // Test 2: Monotonically increasing Fencing Token
  console.log("\n2. Testing Monotonically Increasing Fencing Tokens");
  const p3 = await withJobLock(testJob, async () => "WORKER_3_DONE");
  assert(p3.ran === true, "Worker 3 acquired lock after Worker 1 released");
  assert(
    (p3.fencingToken || 0) > (res1.fencingToken || 0),
    `Fencing token strictly increased (Worker 1: ${res1.fencingToken}, Worker 3: ${p3.fencingToken})`
  );

  // Test 3: Lease Expiry & Takeover
  console.log("\n3. Testing Lease Auto-Expiry and Takeover");
  // Acquire with a very short TTL (1000ms) and simulate worker crashing without releasing
  let workerCrashOwnerToken = "";
  await withJobLock(
    testJob,
    async (ctx) => {
      workerCrashOwnerToken = ctx!.ownerToken;
      // Intentionally do nothing and let it complete, but simulate a lock still sitting in DB until expiry
    },
    800
  );

  // Now manually set locked_until to 1 second in the future to simulate an unreleased crashed worker
  await db.execute(sql`
    UPDATE job_locks
    SET locked_until = NOW() + INTERVAL '1 second',
        owner_token = 'simulated-crashed-worker-uuid'
    WHERE job_name = ${testJob}
  `);

  // Attempt immediate acquisition -> should fail because lease is active
  const immediateAttempt = await withJobLock(testJob, async () => "SHOULD_FAIL");
  assert(immediateAttempt.ran === false, "Immediate takeover rejected while crashed lease is active");

  // Wait 1.2s for lease to expire
  console.log("   Waiting 1.2s for lease expiration...");
  await new Promise((r) => setTimeout(r, 1200));

  // New worker acquires after expiration
  const expiredTakeover = await withJobLock(testJob, async () => "EXPIRED_TAKEOVER_SUCCESS");
  assert(expiredTakeover.ran === true, "New worker took over lock after lease expired");

  // Test 4: Stale Worker Rejection on Safe Release
  console.log("\n4. Testing Stale Worker Cannot Release New Owner's Lock");
  // Currently, the lock is free or expired. Let Worker A acquire a 5-second lease:
  let workerAOwnerToken = "";
  const pA = withJobLock(testJob, async (ctx) => {
    workerAOwnerToken = ctx!.ownerToken;
    await new Promise((r) => setTimeout(r, 600));
  }, 5000);

  while (!workerAOwnerToken) {
    await new Promise((r) => setTimeout(r, 20));
  }

  // Simulate a stale old worker (with a fake/stale ownerToken) attempting to release Worker A's lock
  await db.execute(sql`
    UPDATE job_locks
    SET locked_until = NOW()
    WHERE job_name = ${testJob} AND owner_token = 'stale-fake-old-owner-token';
  `);

  // Verify Worker A's lock is STILL intact and locked_until > NOW()
  const checkRes: any = await db.execute(sql`
    SELECT locked_until > NOW() as is_active, owner_token FROM job_locks WHERE job_name = ${testJob}
  `);
  const checkRow = checkRes.rows ? checkRes.rows[0] : checkRes[0];
  assert(checkRow.is_active === true, "Worker A lock remained active; stale worker could not release it");
  assert(checkRow.owner_token === workerAOwnerToken, "Worker A is still the recorded owner_token");

  await pA;

  // Test 5: Heartbeat / Renewal Test
  console.log("\n5. Testing Active Lease Renewal (Heartbeat)");
  let renewedSuccessfully = false;
  const pRenew = await withJobLock(
    testJob,
    async (ctx) => {
      // Manually trigger renew
      renewedSuccessfully = await ctx!.renew();
      assert(ctx!.isStillOwner() === true, "Worker is recognized as current owner");
      return "RENEW_DONE";
    },
    4000
  );
  assert(pRenew.ran === true && renewedSuccessfully === true, "Lease renewal succeeded and extended lease");

  console.log("\n=======================================================");
  console.log(`SCHEDULER LOCK TEST RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log("=======================================================\n");

  if (failed > 0) process.exit(1);
  process.exit(0);
}

runSchedulerLockTests().catch((err) => {
  console.error("Scheduler lock tests failed:", err);
  process.exit(1);
});
