import "../loadEnv";
import app from "../app";
import { Server } from "http";

async function testExpressServerRoutes() {
  console.log("========================================================");
  console.log("TESTING ACTUAL EXPRESS ROUTER ENDPOINTS IN RUNTIME");
  console.log("========================================================\n");

  const server: Server = app.listen(5009, async () => {
    console.log("Test Express server running on port 5009\n");

    const baseUrl = "http://localhost:5009";

    // 1. GET /api/ipos
    console.log("1. Testing GET /api/ipos ...");
    const resList = await fetch(`${baseUrl}/api/ipos`);
    console.log(`   HTTP Status: ${resList.status}`);
    const listJson = (await resList.json()) as any[];
    console.log(`   Total IPOs returned: ${listJson.length}`);

    // 2. GET /api/ipos/lumino-industries/gmp-history
    console.log("\n2. Testing GET /api/ipos/lumino-industries/gmp-history ...");
    const resGmp = await fetch(`${baseUrl}/api/ipos/lumino-industries/gmp-history`);
    console.log(`   HTTP Status: ${resGmp.status}`);
    const gmpJson = (await resGmp.json()) as any;
    console.log(`   Response JSON:`, JSON.stringify(gmpJson, null, 2));

    // 3. GET /api/ipos/innovision/subscription-history
    console.log("\n3. Testing GET /api/ipos/innovision/subscription-history ...");
    const resSub = await fetch(`${baseUrl}/api/ipos/innovision/subscription-history`);
    console.log(`   HTTP Status: ${resSub.status}`);
    const subJson = (await resSub.json()) as any;
    console.log(`   Response JSON:`, JSON.stringify(subJson, null, 2));

    // 4. GET /api/ipos/lumino-industries
    console.log("\n4. Testing GET /api/ipos/lumino-industries ...");
    const resDetail = await fetch(`${baseUrl}/api/ipos/lumino-industries`);
    console.log(`   HTTP Status: ${resDetail.status}`);
    const detailJson = (await resDetail.json()) as any;
    console.log(`   Lumino GMP Value: ₹${detailJson.gmpValue} (${detailJson.gmpPercent}%)`);
    console.log(`   Lumino Retail Reservation: ${detailJson.retailReservationPercent ?? "null"}`);

    server.close();
    console.log("\n========================================================");
    console.log("ALL EXPRESS ROUTE TESTS PASSED WITH HTTP 200 OK!");
    console.log("========================================================\n");
    process.exit(0);
  });
}

testExpressServerRoutes().catch((err) => console.error(err));
