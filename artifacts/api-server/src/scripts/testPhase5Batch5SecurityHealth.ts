import "../loadEnv";
import app from "../app";
import { Server } from "http";

async function runTests() {
  console.log("=== PHASE 5 BATCH 5: API SECURITY & STRUCTURED HEALTH TESTS ===\n");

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

  const server: Server = app.listen(0);
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}`;

  try {
    // 1. Healthz Liveness Endpoint
    console.log("1. Testing GET /api/healthz");
    const resHealthz = await fetch(`${baseUrl}/api/healthz`);
    const bodyHealthz = (await resHealthz.json()) as any;

    assert(resHealthz.status === 200, `GET /api/healthz returns 200 OK`);
    assert(bodyHealthz.status === "ok", `Status is "ok"`);
    assert(bodyHealthz.database?.status === "connected", `Database status is "connected"`);
    assert(typeof bodyHealthz.database?.latencyMs === "number", `Database latency is reported as number (${bodyHealthz.database?.latencyMs}ms)`);
    assert(typeof bodyHealthz.uptimeSeconds === "number", `Process uptime is reported (${bodyHealthz.uptimeSeconds}s)`);

    // 2. Structured IPO Health Endpoint
    console.log("\n2. Testing GET /api/ipos/health");
    const resIpoHealth = await fetch(`${baseUrl}/api/ipos/health`);
    const bodyIpoHealth = (await resIpoHealth.json()) as any;

    assert(resIpoHealth.status === 200, `GET /api/ipos/health returns 200 OK`);
    assert(typeof bodyIpoHealth.status === "string", `Status reported: "${bodyIpoHealth.status}"`);
    assert(typeof bodyIpoHealth.dbIpoCount === "number", `dbIpoCount reported: ${bodyIpoHealth.dbIpoCount}`);
    assert(bodyIpoHealth.database?.connected === true, `Database connected: true (${bodyIpoHealth.database?.latencyMs}ms)`);
    
    // Check pipeline freshness fields
    assert(bodyIpoHealth.pipelines !== undefined, `Pipelines section present`);
    assert(typeof bodyIpoHealth.pipelines?.gmpCollector?.recordsCount === "number", `GMP records: ${bodyIpoHealth.pipelines?.gmpCollector?.recordsCount}`);
    assert(typeof bodyIpoHealth.pipelines?.subscriptionCollector?.recordsCount === "number", `Subscription records: ${bodyIpoHealth.pipelines?.subscriptionCollector?.recordsCount}`);
    assert(typeof bodyIpoHealth.pipelines?.regulatoryDocuments?.totalDocuments === "number", `Regulatory documents: ${bodyIpoHealth.pipelines?.regulatoryDocuments?.totalDocuments}`);
    assert(typeof bodyIpoHealth.pipelines?.logoPipeline?.verifiedDomains === "number", `Verified domains: ${bodyIpoHealth.pipelines?.logoPipeline?.verifiedDomains}`);
    assert(bodyIpoHealth.pipelines?.scheduler?.concurrencyProtection === "PostgreSQL_Advisory_Lease", `Scheduler concurrency protection reported`);

    // Ensure NO secrets or database passwords are leaked
    const healthJsonStr = JSON.stringify(bodyIpoHealth);
    assert(!healthJsonStr.includes("postgres://") && !healthJsonStr.includes("neon.tech/neondb?"), `No database credentials leaked in health payload`);
    assert(!healthJsonStr.includes("secret") && !healthJsonStr.includes("token"), `No private tokens leaked in health payload`);

    // 3. Security: Path Traversal Tests
    console.log("\n3. Testing Security Path Traversal Protection");
    const traversalPayloads = [
      "../../.env",
      "..%2f..%2f.env",
      "..%5c..%5c.env",
      "....//....//etc/passwd",
      "test.png/../../secret.key",
    ];

    for (const payload of traversalPayloads) {
      const resTrav = await fetch(`${baseUrl}/api/logo/files/${payload}`);
      assert(
        resTrav.status === 400 || resTrav.status === 404,
        `Traversal "${payload}" rejected with status ${resTrav.status}`
      );
    }

    // 4. Security: Input Validation
    console.log("\n4. Testing Query Parameter Whitelist Validation");
    const resBadStatus = await fetch(`${baseUrl}/api/ipos?status=INVALID_STATUS_PAYLOAD'OR'1'='1`);
    assert(resBadStatus.status === 400, `Malicious/invalid status query rejected with 400`);

    const resBadCategory = await fetch(`${baseUrl}/api/ipos?category=DROP_TABLE_IPOS`);
    assert(resBadCategory.status === 400, `Malicious/invalid category query rejected with 400`);

    // 5. Security: Security Headers
    console.log("\n5. Testing Security Headers");
    const resHeaders = await fetch(`${baseUrl}/api/healthz`);
    assert(resHeaders.headers.get("x-content-type-options") === "nosniff", `X-Content-Type-Options: nosniff present`);
    assert(resHeaders.headers.get("x-frame-options") === "DENY", `X-Frame-Options: DENY present`);
    assert(resHeaders.headers.get("strict-transport-security") !== null, `Strict-Transport-Security present`);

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
