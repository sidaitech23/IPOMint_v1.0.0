import "../loadEnv";
import app from "../app";
import { Server } from "http";
import { db, iposTable, companiesTable } from "@workspace/db";

async function runTests() {
  console.log("=== PHASE 5 BATCH 1: ROUTE & API CONTRACT TESTS ===\n");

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

  // Pick a real IPO and company from the DB for testing
  const [realIpo] = await db.select().from(iposTable).limit(1);
  const [realCompany] = await db.select().from(companiesTable).limit(1);

  if (!realIpo || !realCompany) {
    console.error("No test fixtures found in database!");
    process.exit(1);
  }

  console.log(`Testing with real IPO: "${realIpo.id}" (${realIpo.name}, symbol: "${realIpo.symbol}")`);
  console.log(`Testing with real Company: "${realCompany.id}" (${realCompany.legalName})\n`);

  const server: Server = app.listen(0);
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}`;

  try {
    // 1. GET /api/ipos
    console.log("1. Testing GET /api/ipos");
    const res1 = await fetch(`${baseUrl}/api/ipos`);
    const body1 = (await res1.json()) as any;
    assert(res1.status === 200, `Status is 200 (got ${res1.status})`);
    assert(Array.isArray(body1), "Response is an array");
    assert(body1.length > 0, `Returned ${body1.length} IPOs`);
    const firstIpo = body1[0];
    assert(firstIpo && typeof firstIpo.id === "string", "IPO has id string");
    assert(firstIpo && typeof firstIpo.name === "string", "IPO has name string");
    assert(firstIpo && firstIpo.company !== undefined, "IPO includes structured company object");
    assert(firstIpo && firstIpo.logo !== undefined, "IPO includes structured logo object");

    // 2. GET /api/ipos/:id (Valid ID)
    console.log("\n2. Testing GET /api/ipos/:id (Valid ID)");
    const res2 = await fetch(`${baseUrl}/api/ipos/${realIpo.id}`);
    const body2 = (await res2.json()) as any;
    assert(res2.status === 200, `Status is 200 (got ${res2.status})`);
    assert(body2.id === realIpo.id, `Returned correct ID: ${body2.id}`);
    assert(body2.name === realIpo.name, `Returned correct Name: ${body2.name}`);

    // 3. GET /api/ipos/:id (Symbol lookup if present)
    if (realIpo.symbol) {
      console.log(`\n3. Testing GET /api/ipos/:id (By Symbol: ${realIpo.symbol})`);
      const res3 = await fetch(`${baseUrl}/api/ipos/${realIpo.symbol.toLowerCase()}`);
      const body3 = (await res3.json()) as any;
      assert(res3.status === 200, `Status is 200 by symbol (got ${res3.status})`);
      assert(body3.id === realIpo.id, `Resolved symbol to ID: ${body3.id}`);
    }

    // 4. GET /api/ipos/:id (Unknown ID -> 404)
    console.log("\n4. Testing GET /api/ipos/:id (Unknown ID -> 404)");
    const res4 = await fetch(`${baseUrl}/api/ipos/non-existent-ipo-99999`);
    const body4 = (await res4.json()) as any;
    assert(res4.status === 404, `Status is 404 (got ${res4.status})`);
    assert(body4.success === false, "Body has success: false");
    assert(body4.error === "IPO not found", `Body has error: "IPO not found" (got ${body4.error})`);

    // 5. GET /api/ipos/:id/gmp-history (Valid ID)
    console.log("\n5. Testing GET /api/ipos/:id/gmp-history (Valid ID)");
    const res5 = await fetch(`${baseUrl}/api/ipos/${realIpo.id}/gmp-history`);
    const body5 = (await res5.json()) as any;
    assert(res5.status === 200, `Status is 200 (got ${res5.status})`);
    assert(body5.success === true, "Body has success: true");
    assert(Array.isArray(body5.data), "Body data is an array");
    assert(typeof body5.count === "number", "Body count is a number");

    // 6. GET /api/ipos/:id/gmp-history (Unknown ID -> 404)
    console.log("\n6. Testing GET /api/ipos/:id/gmp-history (Unknown ID -> 404)");
    const res6 = await fetch(`${baseUrl}/api/ipos/non-existent-ipo-99999/gmp-history`);
    const body6 = (await res6.json()) as any;
    assert(res6.status === 404, `Status is 404 (got ${res6.status})`);
    assert(body6.success === false, "Body has success: false");
    assert(body6.error === "IPO not found", `Body has error: "IPO not found" (got ${body6.error})`);

    // 7. GET /api/ipos/:id/subscription-history (Valid ID)
    console.log("\n7. Testing GET /api/ipos/:id/subscription-history (Valid ID)");
    const res7 = await fetch(`${baseUrl}/api/ipos/${realIpo.id}/subscription-history`);
    const body7 = (await res7.json()) as any;
    assert(res7.status === 200, `Status is 200 (got ${res7.status})`);
    assert(body7.success === true, "Body has success: true");
    assert(Array.isArray(body7.data), "Body data is an array");

    // 8. GET /api/ipos/:id/subscription-history (Unknown ID -> 404)
    console.log("\n8. Testing GET /api/ipos/:id/subscription-history (Unknown ID -> 404)");
    const res8 = await fetch(`${baseUrl}/api/ipos/non-existent-ipo-99999/subscription-history`);
    const body8 = (await res8.json()) as any;
    assert(res8.status === 404, `Status is 404 (got ${res8.status})`);
    assert(body8.success === false, "Body has success: false");
    assert(body8.error === "IPO not found", `Body has error: "IPO not found" (got ${body8.error})`);

    // 9. GET /api/ipos/:id/financials (Valid ID)
    console.log("\n9. Testing GET /api/ipos/:id/financials (Valid ID)");
    const res9 = await fetch(`${baseUrl}/api/ipos/${realIpo.id}/financials`);
    const body9 = (await res9.json()) as any;
    assert(res9.status === 200, `Status is 200 (got ${res9.status})`);
    assert(Array.isArray(body9), "Body is an array");

    // 10. GET /api/ipos/:id/financials (Unknown ID -> 404)
    console.log("\n10. Testing GET /api/ipos/:id/financials (Unknown ID -> 404)");
    const res10 = await fetch(`${baseUrl}/api/ipos/non-existent-ipo-99999/financials`);
    const body10 = (await res10.json()) as any;
    assert(res10.status === 404, `Status is 404 (got ${res10.status})`);
    assert(body10.success === false, "Body has success: false");
    assert(body10.error === "IPO not found", `Body has error: "IPO not found" (got ${body10.error})`);

    // 11. GET /api/ipos/:id/documents (Valid ID)
    console.log("\n11. Testing GET /api/ipos/:id/documents (Valid ID)");
    const res11 = await fetch(`${baseUrl}/api/ipos/${realIpo.id}/documents`);
    const body11 = (await res11.json()) as any;
    assert(res11.status === 200, `Status is 200 (got ${res11.status})`);
    assert(Array.isArray(body11), "Body is an array");

    // 12. GET /api/ipos/:id/documents (Unknown ID -> 404)
    console.log("\n12. Testing GET /api/ipos/:id/documents (Unknown ID -> 404)");
    const res12 = await fetch(`${baseUrl}/api/ipos/non-existent-ipo-99999/documents`);
    const body12 = (await res12.json()) as any;
    assert(res12.status === 404, `Status is 404 (got ${res12.status})`);
    assert(body12.success === false, "Body has success: false");
    assert(body12.error === "IPO not found", `Body has error: "IPO not found" (got ${body12.error})`);

    // 13. GET /api/logo/company/:companyId (Valid ID)
    console.log("\n13. Testing GET /api/logo/company/:companyId (Valid ID)");
    const res13 = await fetch(`${baseUrl}/api/logo/company/${realCompany.id}`);
    const body13 = (await res13.json()) as any;
    assert(res13.status === 200, `Status is 200 (got ${res13.status})`);
    assert(body13.companyId === realCompany.id, "Returned correct companyId");
    assert(typeof body13.fallbackInitials === "string", "Returned fallback initials");

    // 14. GET /api/logo/company/:companyId (Unknown ID -> 404)
    console.log("\n14. Testing GET /api/logo/company/:companyId (Unknown ID -> 404)");
    const res14 = await fetch(`${baseUrl}/api/logo/company/comp-non-existent-9999`);
    const body14 = (await res14.json()) as any;
    assert(res14.status === 404, `Status is 404 (got ${res14.status})`);
    assert(body14.error === "Company not found", `Error is "Company not found"`);

    // 15. GET /api/logo/ipo/:ipoId (Valid ID)
    console.log("\n15. Testing GET /api/logo/ipo/:ipoId (Valid ID)");
    const res15 = await fetch(`${baseUrl}/api/logo/ipo/${realIpo.id}`);
    const body15 = (await res15.json()) as any;
    assert(res15.status === 200, `Status is 200 (got ${res15.status})`);
    assert(typeof body15.fallbackInitials === "string", "Returned fallback initials");

    // 16. GET /api/logo/ipo/:ipoId (Unknown ID -> 404)
    console.log("\n16. Testing GET /api/logo/ipo/:ipoId (Unknown ID -> 404)");
    const res16 = await fetch(`${baseUrl}/api/logo/ipo/non-existent-ipo-9999`);
    const body16 = (await res16.json()) as any;
    assert(res16.status === 404, `Status is 404 (got ${res16.status})`);
    assert(body16.error === "IPO not found", `Error is "IPO not found"`);

    // 17. GET /api/logo/files/:filename (Path traversal guard)
    console.log("\n17. Testing GET /api/logo/files/:filename (Security Path Traversal Guard)");
    const res17a = await fetch(`${baseUrl}/api/logo/files/..%2F..%2Fpackage.json`);
    assert(res17a.status === 400 || res17a.status === 404, `Path traversal blocked with status ${res17a.status}`);
    const res17b = await fetch(`${baseUrl}/api/logo/files/nonexistent_logo_12345.png`);
    assert(res17b.status === 404, `Missing file returns 404 (got ${res17b.status})`);

    // 18. Static vs Dynamic Route collision test
    console.log("\n18. Testing Static vs Dynamic Route Collisions");
    const res18a = await fetch(`${baseUrl}/api/ipos/debug`);
    assert(res18a.status === 200, `/api/ipos/debug returns 200 without being intercepted by :id (got ${res18a.status})`);
    const res18b = await fetch(`${baseUrl}/api/ipos/admin/company-domains/health`);
    assert(res18b.status === 200, `/api/ipos/admin/company-domains/health returns 200 (got ${res18b.status})`);

  } finally {
    server.close();
  }

  console.log(`\n==========================================`);
  console.log(`RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log(`==========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
