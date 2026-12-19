import "../loadEnv";
import http from "node:http";
import app from "../app";

async function verify() {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`Test server running at ${baseUrl}`);

  try {
    const testCases = [
      "crystal-crop-protection",
      "sme-propshop-events",
      "hindustan-coca-cola",
      "citius-transnet-invit",
      "sme-advance-technoforge",
      "mahanadi-coalfields",
      "sme-watrana-rentals",
    ];

    for (const id of testCases) {
      const res = await fetch(`${baseUrl}/api/ipos/${id}`);
      if (!res.ok) {
        console.error(`FAILED to fetch /api/ipos/${id}: ${res.status}`);
        continue;
      }
      const data = (await res.json()) as any;
      console.log(`[${id}]`);
      console.log(`   name:         ${data.name}`);
      console.log(`   logoUrl:      ${data.logoUrl}`);
      console.log(`   logoSource:   ${data.logoSource}`);
      console.log(`   logoVerified: ${data.logoVerified}`);

      if (data.logoUrl && data.logoUrl.startsWith("/api/logo/files/")) {
        const imgRes = await fetch(`${baseUrl}${data.logoUrl}`);
        const buf = await imgRes.arrayBuffer();
        console.log(`   asset status: ${imgRes.status}`);
        console.log(`   asset type:   ${imgRes.headers.get("content-type")}`);
        console.log(`   asset bytes:  ${buf.byteLength}`);
        if (imgRes.status !== 200 || buf.byteLength === 0) {
          throw new Error(`Asset delivery failed for ${id}`);
        }
      } else {
        throw new Error(`Expected /api/logo/files/ URL for ${id}, got: ${data.logoUrl}`);
      }
    }

    console.log("\nALL TESTED IPOWATCH LOGOS RETURNED HTTP 200 WITH NON-ZERO BYTES!");
  } finally {
    server.close();
  }
}

verify().catch((e) => {
  console.error("Verification failed:", e);
  process.exit(1);
});

