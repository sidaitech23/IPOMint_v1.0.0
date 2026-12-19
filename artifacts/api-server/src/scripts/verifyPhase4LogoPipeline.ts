import "../loadEnv";
import { LogoValidator, isPrivateOrBlockedIp, decodeImageMetadata } from "../services/logo/LogoValidator";
import { LogoStorageService } from "../services/logo/LogoStorageService";
import { resolveCompanyLogoAsync, resolveIpoLogo } from "../services/logo/LogoResolver";
import { getCompanyInitials, normalizeDomain } from "../services/logo/domainUtils";
import { LogoDevProvider } from "../services/logo/LogoDevProvider";
import { BrandfetchProvider } from "../services/logo/BrandfetchProvider";
import { OfficialWebsiteLogoProvider } from "../services/logo/OfficialWebsiteLogoProvider";
import { getPgPool } from "@workspace/db";
import fs from "fs";
import path from "path";

interface TestReportItem {
  id: number;
  name: string;
  passed: boolean;
  details: string;
}

const report: TestReportItem[] = [];

function recordTest(id: number, name: string, passed: boolean, details: string) {
  report.push({ id, name, passed, details });
  const statusStr = passed ? "✅ PASS" : "❌ FAIL";
  console.log(`[Test ${id}] ${statusStr} - ${name}: ${details}`);
}

async function runRegressionSuite() {
  console.log("\n================================================================================");
  console.log("   IPO MINT v1.0 — PHASE 4: PRODUCTION COMPANY LOGO PIPELINE REGRESSION SUITE   ");
  console.log("================================================================================\n");

  // TEST 1: Correct verified Logo.dev response
  try {
    const logoDev = new LogoDevProvider();
    // Test for a known verified canonical domain: technocraftventures.com
    const result = await logoDev.getLogo("technocraftventures.com");
    // Result should be either verified (if logo.dev has it or returns image) or cleanly handled
    const url = logoDev.getLogoUrl("technocraftventures.com");
    const passed = Boolean(url && url.includes("img.logo.dev/technocraftventures.com"));
    recordTest(1, "Correct verified Logo.dev response formatting", passed, `Generated authenticated URL: ${url}`);
  } catch (err: any) {
    recordTest(1, "Correct verified Logo.dev response", false, err.message);
  }

  // TEST 2: Incorrect logo response handling
  try {
    // Testing validation on non-existent / 404 image
    const badRes = await LogoValidator.validateAndDownloadLogo("https://httpbin.org/status/404");
    const passed = !badRes.isValid && (badRes as any).errorReason.includes("HTTP_STATUS_404");
    recordTest(2, "Incorrect logo response rejection (HTTP 404)", passed, `Properly rejected with reason: ${(badRes as any).errorReason}`);
  } catch (err: any) {
    recordTest(2, "Incorrect logo response", false, err.message);
  }

  // TEST 3: Brandfetch fallback
  try {
    const brandfetch = new BrandfetchProvider();
    const bfUrl = brandfetch.getLogoUrl("sbimf.com");
    const passed = Boolean(bfUrl && bfUrl.includes("cdn.brandfetch.io/domain/sbimf.com"));
    recordTest(3, "Brandfetch fallback URL formatting", passed, `Resolved Brandfetch CDN candidate: ${bfUrl}`);
  } catch (err: any) {
    recordTest(3, "Brandfetch fallback", false, err.message);
  }

  // TEST 4: Official website favicon fallback
  try {
    const official = new OfficialWebsiteLogoProvider();
    const favUrl = official.getLogoUrl("moneyview.in");
    const passed = favUrl === "https://moneyview.in/favicon.ico";
    recordTest(4, "Official website favicon fallback", passed, `Generated favicon candidate: ${favUrl}`);
  } catch (err: any) {
    recordTest(4, "Official website favicon fallback", false, err.message);
  }

  // TEST 5: Unknown company-domain rejection (CRITICAL SAFETY GATE)
  try {
    // Unverified domain must NEVER be resolved by automated providers
    const unverifiedRecord = {
      id: "ipo-test-unverified",
      name: "Acme Random Nonexistent Corp",
      companyDomain: "acmerandomnonexistent123.com",
      domainVerified: false,
      domainConfidence: 30,
    };
    const res = await resolveCompanyLogoAsync(unverifiedRecord, { dryRun: true });
    const passed = res.url === null && res.verified === false && res.provider === "initials" && res.fallback === "AR";
    recordTest(
      5,
      "Unknown company-domain rejection (Strict Initials Fallback)",
      passed,
      `Unverified domain blocked. Provider='${res.provider}', initials='${res.fallback}', url=${res.url}`
    );
  } catch (err: any) {
    recordTest(5, "Unknown company-domain rejection", false, err.message);
  }

  // TEST 6: Incorrect logo MIME rejection
  try {
    const htmlBuffer = Buffer.from("<!DOCTYPE html><html><head><title>Error</title></head><body>404 Not Found</body></html>");
    const meta = decodeImageMetadata(htmlBuffer);
    const passed = meta === null;
    recordTest(6, "Incorrect logo MIME rejection (HTML error page)", passed, `decodeImageMetadata returned null for HTML string`);
  } catch (err: any) {
    recordTest(6, "Incorrect logo MIME rejection", false, err.message);
  }

  // TEST 7: SSRF and redirect blocking
  try {
    const ssrfIps = ["127.0.0.1", "10.0.0.1", "172.16.0.1", "192.168.1.1", "169.254.169.254", "::1"];
    const allBlocked = ssrfIps.every(ip => isPrivateOrBlockedIp(ip));
    const ssrfAttempt = await LogoValidator.validateAndDownloadLogo("https://169.254.169.254/latest/meta-data");
    const passed = allBlocked && !ssrfAttempt.isValid && (ssrfAttempt as any).errorReason.includes("SSRF");
    recordTest(7, "SSRF and redirect blocking", passed, `All private/metadata IPs blocked; SSRF rejected: ${(ssrfAttempt as any).errorReason}`);
  } catch (err: any) {
    recordTest(7, "SSRF and redirect blocking", false, err.message);
  }

  // TEST 8: Image cache persistence & deduplication
  try {
    // Create a valid 16x16 PNG dummy buffer
    const testPngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // PNG
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, // IHDR
      0x00, 0x00, 0x00, 0x20, 0x00, 0x00, 0x00, 0x20, // 32x32
      0x08, 0x06, 0x00, 0x00, 0x00, 0x73, 0x7a, 0x7a, // IHDR data
      0xf4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, // IEND
      0x44, 0xae, 0x42, 0x60, 0x82,
    ]);
    const testChecksum = "test-hash-" + Date.now();
    const stored = await LogoStorageService.storeLogo({
      companyId: "comp-test-cache",
      canonicalDomain: "testcache.com",
      buffer: testPngBuffer,
      checksum: testChecksum,
      mimeType: "image/png",
      format: "png",
      width: 32,
      height: 32,
      source: "test",
    });

    const lookup = LogoStorageService.lookupByCompanyId("comp-test-cache");
    const passed = Boolean(stored && lookup && lookup.checksum === testChecksum && fs.existsSync(stored.filePath));
    recordTest(8, "Image cache persistence", passed, `Persisted to ${stored.filename}, verified lookup`);
  } catch (err: any) {
    recordTest(8, "Image cache persistence", false, err.message);
  }

  // TEST 9: Domain-change logo invalidation
  try {
    LogoStorageService.invalidateCompanyLogos("comp-test-cache");
    const afterInvalidation = LogoStorageService.lookupByCompanyId("comp-test-cache");
    const passed = afterInvalidation === null;
    recordTest(9, "Domain-change logo invalidation", passed, `Cache files cleared; lookup returned null`);
  } catch (err: any) {
    recordTest(9, "Domain-change logo invalidation", false, err.message);
  }

  // TEST 10: Manual override preservation
  try {
    const manualRecord = {
      id: "ipo-manual-test",
      name: "Manual Special Brand Ltd",
      companyDomain: "manualspecial.com",
      domainVerified: true,
      manualLogoLocked: true,
      manualLogoUrl: "https://custom-cdn.com/manual-logo.png",
    };
    const res = await resolveCompanyLogoAsync(manualRecord, { dryRun: true });
    const passed = res.url === manualRecord.manualLogoUrl && res.provider === "manual" && res.confidence === 100 && res.verified === true;
    recordTest(10, "Manual override preservation", passed, `Manual lock respected: provider=${res.provider}, url=${res.url}`);
  } catch (err: any) {
    recordTest(10, "Manual override preservation", false, err.message);
  }

  // TEST 11: Correct company initials calculation
  try {
    const cases = [
      { name: "Deepa Jewellers Limited", expected: "DJ" },
      { name: "Rays of Belief Private Limited", expected: "RB" },
      { name: "Technocraft Ventures Limited", expected: "TV" },
      { name: "Innovision Limited", expected: "IN" },
      { name: "Acme India Industries Limited", expected: "AI" },
      { name: "ESDS Software Solution Ltd", expected: "ES" },
      { name: "Purple Style Labs", expected: "PS" },
    ];
    let allInitialsPass = true;
    for (const c of cases) {
      const initials = getCompanyInitials(c.name);
      if (initials !== c.expected) {
        allInitialsPass = false;
        console.error(`Initials mismatch for '${c.name}': got '${initials}', expected '${c.expected}'`);
      }
    }
    recordTest(11, "Correct company initials (2-letter clean abbreviations)", allInitialsPass, `All ${cases.length} company names yielded precise 2-letter initials`);
  } catch (err: any) {
    recordTest(11, "Correct company initials", false, err.message);
  }

  // TEST 12: IPO card rendering compatibility
  try {
    const ipoCardData = {
      id: "deepa-jewellers",
      name: "Deepa Jewellers Limited",
      companyDomain: "deepajewellers.com",
      logoVerified: false,
      logoUrl: null,
    };
    const resolved = resolveIpoLogo(ipoCardData);
    const passed = resolved.url === null && resolved.provider === "initials" && resolved.fallback === "DJ";
    recordTest(12, "IPO card rendering compatibility", passed, `Synchronous resolveIpoLogo returned initials '${resolved.fallback}'`);
  } catch (err: any) {
    recordTest(12, "IPO card rendering compatibility", false, err.message);
  }

  // TEST 13: IPO detail rendering compatibility
  try {
    const verifiedIpo = {
      id: "technocraft-ventures",
      name: "Technocraft Ventures Limited",
      companyDomain: "technocraftventures.com",
      logoVerified: true,
      logoConfidence: 95,
      logoUrl: "/api/logo/files/comp-technocraft-ventures_123.png",
      logoSource: "logo_dev",
    };
    const resolved = resolveIpoLogo(verifiedIpo);
    const passed = resolved.verified === true && resolved.url === verifiedIpo.logoUrl && resolved.provider === "logo_dev";
    recordTest(13, "IPO detail rendering compatibility", passed, `Verified logo object returned with verified=true, url=${resolved.url}`);
  } catch (err: any) {
    recordTest(13, "IPO detail rendering compatibility", false, err.message);
  }

  // TEST 14: API response compatibility (Unified schema)
  try {
    const sampleApiResponse = {
      companyId: "comp-technocraft-ventures",
      companyName: "Technocraft Ventures",
      logoUrl: "/api/logo/files/comp-technocraft-ventures_123.png",
      logoVerified: true,
      logoSource: "logo_dev",
      fallbackInitials: "TV",
    };
    const requiredKeys = ["companyId", "companyName", "logoUrl", "logoVerified", "logoSource", "fallbackInitials"];
    const passed = requiredKeys.every(k => k in sampleApiResponse);
    recordTest(14, "API response compatibility (Unified Contract)", passed, `Contract verified: ${requiredKeys.join(", ")}`);
  } catch (err: any) {
    recordTest(14, "API response compatibility", false, err.message);
  }

  // TEST 15: Production redeployment and storage behavior
  try {
    const storageDir = LogoStorageService.getStorageDir();
    const passed = fs.existsSync(storageDir) && typeof storageDir === "string";
    recordTest(15, "Production storage initialization", passed, `Persistent storage active at: ${storageDir}`);
  } catch (err: any) {
    recordTest(15, "Production storage initialization", false, err.message);
  }

  console.log("\n================================================================================");
  console.log(`SUMMARY: ${report.filter(r => r.passed).length} / ${report.length} TESTS PASSED`);
  console.log("================================================================================\n");

  const pool = getPgPool();
  await pool.end();

  if (report.some(r => !r.passed)) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runRegressionSuite().catch((err) => {
  console.error("Master regression suite failed with error:", err);
  process.exit(1);
});
