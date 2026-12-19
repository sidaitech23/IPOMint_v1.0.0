import "../loadEnv";
import app from "../app";
import { Server } from "http";
import { db, iposTable, ipoDocumentsTable, ipoFinancialsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";

async function runTests() {
  console.log("=== PHASE 5 BATCH 3: FINANCIALS & REGULATORY DOCUMENTS TESTS ===\n");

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
    // 1. Regulatory Documents Verification
    console.log("1. Testing Regulatory Documents Database Verification");
    const [docCount] = await db.select({ count: sql<number>`count(*)::int` }).from(ipoDocumentsTable);
    assert(docCount.count > 0, `Database contains real regulatory documents (count: ${docCount.count})`);

    // Find an IPO that has documents
    const docSample = await db.select().from(ipoDocumentsTable).limit(1);
    assert(docSample.length > 0, `Sample document found for IPO: "${docSample[0]?.ipoId}"`);

    if (docSample.length > 0) {
      const testIpoId = docSample[0].ipoId;
      console.log(`\n2. Testing GET /api/ipos/:id/documents for "${testIpoId}"`);
      const resDocs = await fetch(`${baseUrl}/api/ipos/${testIpoId}/documents`);
      const bodyDocs = (await resDocs.json()) as any[];

      assert(resDocs.status === 200, `Status is 200`);
      assert(Array.isArray(bodyDocs), `Response is an array`);
      assert(bodyDocs.length > 0, `Returned document records for "${testIpoId}"`);

      // Verify authentic document fields
      const firstDoc = bodyDocs[0];
      assert(typeof firstDoc.documentUrl === "string", `Document has valid URL: ${firstDoc.documentUrl.substring(0, 50)}...`);
      assert(typeof firstDoc.documentType === "string", `Document has valid documentType: ${firstDoc.documentType}`);
    }

    // 3. Verify Anchor Allocation is NOT classified as RHP
    console.log("\n3. Testing Anchor Notice Classification Separation");
    const anchorDocs = await db
      .select()
      .from(ipoDocumentsTable)
      .where(eq(ipoDocumentsTable.documentType, "ANCHOR_NOTICE"));

    if (anchorDocs.length > 0) {
      const anchorIpoId = anchorDocs[0].ipoId;
      const resAnchor = await fetch(`${baseUrl}/api/ipos/${anchorIpoId}/documents`);
      const bodyAnchor = (await resAnchor.json()) as any[];
      const anchorEntry = bodyAnchor.find((d: any) => d.documentType === "ANCHOR_NOTICE");
      assert(anchorEntry !== undefined, `Anchor document preserved with documentType "ANCHOR_NOTICE"`);
      assert(anchorEntry.documentType !== "RHP", `Anchor document is NEVER misrepresented as RHP`);
    } else {
      console.log("  ℹ No anchor notices in DB, skipping check");
    }

    // 4. Financials Contract Verification
    console.log("\n4. Testing Financials API (Authentic & Non-fabricated)");
    const [firstIpo] = await db.select().from(iposTable).limit(1);
    const resFin = await fetch(`${baseUrl}/api/ipos/${firstIpo.id}/financials`);
    const bodyFin = (await resFin.json()) as any;

    assert(resFin.status === 200, `Status is 200`);
    assert(Array.isArray(bodyFin), `Body is an array`);
    // When no filings exist in DB, array must be empty (NOT populated with mock 1,290.30)
    const [finDbCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(ipoFinancialsTable)
      .where(eq(ipoFinancialsTable.ipoId, firstIpo.id));

    assert(
      bodyFin.length === finDbCount.count,
      `API returned exactly ${finDbCount.count} records matching database (no fabricated arrays)`
    );

    // 5. Unknown IPO returns 404 for documents and financials
    console.log("\n5. Testing 404 for Non-existent IPO on Documents and Financials");
    const resUnknownFin = await fetch(`${baseUrl}/api/ipos/non-existent-ipo-9999/financials`);
    assert(resUnknownFin.status === 404, `GET /api/ipos/unknown/financials returns 404`);

    const resUnknownDoc = await fetch(`${baseUrl}/api/ipos/non-existent-ipo-9999/documents`);
    assert(resUnknownDoc.status === 404, `GET /api/ipos/unknown/documents returns 404`);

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
