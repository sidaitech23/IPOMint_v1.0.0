import "../loadEnv";
import path from "path";

async function debugStep8() {
  console.log("========================================================");
  console.log("STEP 8 — CHECK ENVIRONMENT VARIABLES");
  console.log("========================================================");
  console.log("process.cwd():", process.cwd());
  console.log("Config loader: artifacts/api-server/src/loadEnv.ts");
  console.log("Loaded paths:");
  console.log("  -", path.resolve(process.cwd(), ".env"));
  console.log("  -", path.resolve(process.cwd(), "../../.env"));

  console.log("\nENVIRONMENT VARIABLE CONFIGURATION STATUS:");
  console.log("IPOGURU_API_KEY configured?", process.env.IPOGURU_API_KEY ? "YES" : "NO");
  console.log("FINNHUB_TOKEN configured?", process.env.FINNHUB_TOKEN ? "YES" : "NO");
  console.log("DATABASE_URL configured?", process.env.DATABASE_URL ? "YES" : "NO");
  console.log("FIREBASE_SERVICE_ACCOUNT configured?", (process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON) ? "YES" : "NO");

  if (!process.env.IPOGURU_API_KEY) {
    console.log("\n[WARNING] IPOGURU_API_KEY is NOT configured in .env!");
  }

  process.exit(0);
}

debugStep8().catch(err => console.error(err));
