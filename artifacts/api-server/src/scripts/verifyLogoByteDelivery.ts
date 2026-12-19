import "../loadEnv";
import app from "../app";
import http from "http";

const TARGET_LOGOS = [
  { id: "amagi-media-labs", url: "/api/logo/files/comp-amagi-media-labs_0b7431c52f.png", expectedType: "image/png" },
  { id: "acevector", url: "/api/logo/files/comp-acevector_88963ba473.webp", expectedType: "image/webp" },
  { id: "bls-polymers", url: "/api/logo/files/comp-bls-polymers_6be36baa61.webp", expectedType: "image/webp" },
  { id: "bombay-coated-and-specia", url: "/api/logo/files/comp-bombay-coated-and-specia_22c1b9dd17.webp", expectedType: "image/webp" },
  { id: "sme-star-imaging-path-lab", url: "/api/logo/files/comp-star-imaging-path-lab_4ade31ca79.webp", expectedType: "image/webp" },
  { id: "m-k-sons-fine-jewels", url: "/api/logo/files/comp-m-k-sons-fine-jewels_327cd698b6.webp", expectedType: "image/webp" },
  { id: "sme-3b-films", url: "/api/logo/files/comp-3b-films_d8b94d224e.webp", expectedType: "image/webp" },
  { id: "sme-arunaya-organics", url: "/api/logo/files/comp-arunaya-organics_0c149ae1fa.webp", expectedType: "image/webp" },
];

async function main() {
  console.log("================================================================================");
  console.log("   VERIFYING EXACT API LOGO HTTP ENDPOINTS RETURN REAL IMAGE BYTES             ");
  console.log("================================================================================");

  // Start ephemeral server
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`Ephemeral API test server listening at: ${baseUrl}\n`);

  let allPassed = true;

  for (const item of TARGET_LOGOS) {
    const fullUrl = `${baseUrl}${item.url}`;
    try {
      const res = await fetch(fullUrl);
      const contentType = res.headers.get("content-type");
      const buffer = Buffer.from(await res.arrayBuffer());

      const statusOk = res.status === 200;
      const typeOk = contentType?.includes("image/");
      const bytesOk = buffer.length > 0;

      // Validate magic bytes
      let magicOk = false;
      if (item.expectedType === "image/png") {
        magicOk = buffer.slice(0, 4).toString("hex") === "89504e47";
      } else if (item.expectedType === "image/webp") {
        magicOk = buffer.slice(0, 4).toString("ascii") === "RIFF" && buffer.slice(8, 12).toString("ascii") === "WEBP";
      }

      const passed = statusOk && typeOk && bytesOk && magicOk;
      if (!passed) allPassed = false;

      console.log(`[${item.id}]`);
      console.log(`  URL:          ${item.url}`);
      console.log(`  HTTP Status:  ${res.status} ${res.statusText} (${statusOk ? "PASS" : "FAIL"})`);
      console.log(`  Content-Type: ${contentType} (${typeOk ? "PASS" : "FAIL"})`);
      console.log(`  Image Bytes:  ${buffer.length} bytes (Magic Bytes: ${magicOk ? "VALID" : "INVALID"})`);
      console.log(`  Result:       ${passed ? "VERIFIED (HTTP 200 OK + IMAGE BYTES)" : "FAILED"}\n`);
    } catch (err: any) {
      allPassed = false;
      console.error(`[${item.id}] Fetch failed:`, err.message);
    }
  }

  server.close();

  if (!allPassed) {
    console.error("FAILED: One or more logo endpoints failed verification.");
    process.exit(1);
  } else {
    console.log("ALL 8 STORED LOGO ENDPOINTS RETURN VERIFIED 200 OK IMAGE BYTES!");
    process.exit(0);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

