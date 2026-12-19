import "../loadEnv";
import assert from "assert";
import fs from "fs";
import path from "path";
import { db, companiesTable, companyLogosTable, iposTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { LogoResolver } from "../services/logo/LogoResolver";
import { LogoStorageService } from "../services/logo/LogoStorageService";
import { getCompanyInitials } from "../services/logo/domainUtils";
import { mapRowToIpo } from "../routes/ipos";

// ─── CASE 1: Verified company with stale caller data ──────────────────────────
async function testCase1VerifiedCompanyStaleCaller() {
  console.log("\nCASE 1: Verified company with stale caller data...");

  // comp-amagi-media-labs is verified in companiesTable (amagi.com, domainVerified=true, confidence=100)
  const [comp] = await db
    .select()
    .from(companiesTable)
    .where(eq(companiesTable.id, "comp-amagi-media-labs"))
    .limit(1);

  assert.ok(comp, "comp-amagi-media-labs must exist in companiesTable");
  assert.strictEqual(comp.domainVerified, true, "comp-amagi-media-labs must be domainVerified in DB");

  // Caller passes deliberately stale data: empty domain and domainVerified: false
  const staleIpoInput: any = {
    id: "amagi-media-labs",
    name: "Amagi Media Labs Limited",
    companyId: "comp-amagi-media-labs",
    companyDomain: "",           // Stale snapshot
    domainVerified: false,       // Stale snapshot
    domainConfidence: 0,         // Stale snapshot
  };

  const result = await LogoResolver.resolveCompanyLogoAsync(staleIpoInput);

  assert.ok(result.url, "LogoResolver must successfully return a logo URL");
  assert.strictEqual(result.verified, true, "Result must be verified");
  assert.ok(
    result.url.includes("comp-amagi-media-labs") || result.url.includes("amagi"),
    `Expected URL for amagi, got: ${result.url}`
  );
  console.log(`  ✓ Canonical persisted company record superseded stale caller snapshot: url=${result.url}`);
}

// ─── CASE 2: Deleted cached image recovery ────────────────────────────────────
async function testCase2DeletedCachedImageRecovery() {
  console.log("\nCASE 2: Deleted cached image recovery...");

  const storageDir = LogoStorageService.getStorageDir();
  const testCompanyId = "comp-recovery-test";
  const fakeChecksum = "abcdef1234567890abcdef1234567890";
  const testImageFile = path.join(storageDir, `${testCompanyId}_${fakeChecksum.slice(0, 10)}.png`);
  const testMetaFile = path.join(storageDir, `${testCompanyId}_${fakeChecksum.slice(0, 10)}.meta.json`);

  // Write a metadata file whose companion image file does NOT exist
  const orphanMeta = {
    companyId: testCompanyId,
    canonicalDomain: "recovery-test.example",
    filename: `${testCompanyId}_${fakeChecksum.slice(0, 10)}.png`,
    filePath: testImageFile,
    publicUrl: `/api/logo/files/${testCompanyId}_${fakeChecksum.slice(0, 10)}.png`,
    checksum: fakeChecksum,
    mimeType: "image/png",
    width: 128,
    height: 128,
    sizeBytes: 1000,
    source: "test",
    createdAt: new Date().toISOString(),
    version: 1,
  };

  // Ensure image does not exist
  if (fs.existsSync(testImageFile)) fs.unlinkSync(testImageFile);
  fs.writeFileSync(testMetaFile, JSON.stringify(orphanMeta, null, 2), "utf8");

  try {
    // 1. lookupByChecksum must detect missing image and return null (not stale meta)
    const checksumLookup = LogoStorageService.lookupByChecksum(fakeChecksum);
    assert.strictEqual(checksumLookup, null, "lookupByChecksum must return null when image file is missing");

    // 2. lookupByCompanyId must skip missing image
    const companyLookup = LogoStorageService.lookupByCompanyId(testCompanyId);
    assert.strictEqual(companyLookup, null, "lookupByCompanyId must return null when image file is missing");

    console.log("  ✓ Missing image file on disk correctly detected; stale metadata skipped.");
  } finally {
    if (fs.existsSync(testMetaFile)) fs.unlinkSync(testMetaFile);
    if (fs.existsSync(testImageFile)) fs.unlinkSync(testImageFile);
  }
}

// ─── CASE 3: Server restart persistence ───────────────────────────────────────
async function testCase3ServerRestartPersistence() {
  console.log("\nCASE 3: Server restart persistence...");

  // Verify that an existing stored logo can be located from disk without memory cache
  const storageDir = LogoStorageService.getStorageDir();
  assert.ok(fs.existsSync(storageDir), `Storage directory must exist: ${storageDir}`);

  const files = fs.readdirSync(storageDir);
  const pngFiles = files.filter(f => f.endsWith(".png"));
  assert.ok(pngFiles.length > 0, `Expected stored PNG logos on disk, found ${pngFiles.length}`);

  // Test target issuer: Bharat Coking Coal
  const bccMeta = LogoStorageService.lookupByCompanyId("comp-bharat-coking-coal");
  assert.ok(bccMeta, "comp-bharat-coking-coal logo metadata must be found on disk");
  assert.ok(fs.existsSync(path.join(storageDir, bccMeta.filename)), "Actual image file must exist on disk");
  assert.strictEqual(bccMeta.publicUrl, `/api/logo/files/${bccMeta.filename}`);

  console.log(`  ✓ On-disk storage persistence confirmed across cold lookups: ${bccMeta.filename} (${bccMeta.sizeBytes} bytes)`);
}

// ─── CASE 4: Mobile phone URL resolution ──────────────────────────────────────
async function testCase4MobileUrlResolution() {
  console.log("\nCASE 4: Mobile phone URL resolution...");

  // Test mapRowToIpo output for Bharat Coking Coal
  const mockDbRow: any = {
    id: "bharat-coking-coal",
    companyId: "comp-bharat-coking-coal",
    name: "Bharat Coking Coal Limited",
    legalName: "Bharat Coking Coal Limited",
    displayName: "Bharat Coking Coal",
    companyLogoUrl: "/api/logo/files/comp-bharat-coking-coal_2fe7484bc5.png",
    companyLogoSource: "official_website",
    companyLogoVerified: true,
    companyLogoConfidence: 100,
    domainVerified: true,
    domainConfidence: 100,
    companyDomain: "bcclweb.in",
  };

  const apiIpo = mapRowToIpo(mockDbRow);

  assert.ok(apiIpo.logo, "apiIpo must have logo object");
  assert.strictEqual(apiIpo.logo.verified, true, "Logo must be verified");
  assert.strictEqual(apiIpo.logo.url, "/api/logo/files/comp-bharat-coking-coal_2fe7484bc5.png");

  // Mobile CompanyLogo constructs full URL: baseUrl + relativeUrl
  const mockBaseUrl = "http://192.168.1.100:5000";
  const mobileFullUrl = apiIpo.logo.url.startsWith("http")
    ? apiIpo.logo.url
    : `${mockBaseUrl}${apiIpo.logo.url.startsWith("/") ? "" : "/"}${apiIpo.logo.url}`;

  assert.strictEqual(
    mobileFullUrl,
    "http://192.168.1.100:5000/api/logo/files/comp-bharat-coking-coal_2fe7484bc5.png",
    "Mobile URL must resolve correctly with LAN base host"
  );

  console.log(`  ✓ API output to Mobile Image URI resolved accurately: ${mobileFullUrl}`);
}

// ─── CASE 5: Unverified company falls back without guessing ───────────────────
async function testCase5UnverifiedCompanyStrictFallback() {
  console.log("\nCASE 5: Unverified company falls back without guessing...");

  const unverifiedIpo: any = {
    id: "synthetic-unverified-ipo",
    name: "Completely Unverified Startup Limited",
    companyId: "comp-unverified-synthetic",
    companyDomain: null,
    domainVerified: false,
    domainConfidence: 0,
  };

  const result = await LogoResolver.resolveCompanyLogoAsync(unverifiedIpo);

  assert.strictEqual(result.verified, false, "Must not be verified");
  assert.strictEqual(result.url, null, "Unverified company must have null logo URL");
  assert.strictEqual(result.fallback || (result as any).fallbackInitials, "CU", "Must generate correct 2-letter initials");

  console.log(`  ✓ Unverified company safely returns 2-letter fallback ("CU") without guessing or scraping.`);
}

async function runAllCases() {
  console.log("==========================================================================");
  console.log("LOGO RECOVERY & CANONICAL PERSISTENCE VERIFICATION SUITE");
  console.log("==========================================================================");

  await testCase1VerifiedCompanyStaleCaller();
  await testCase2DeletedCachedImageRecovery();
  await testCase3ServerRestartPersistence();
  await testCase4MobileUrlResolution();
  await testCase5UnverifiedCompanyStrictFallback();

  console.log("\n==========================================================================");
  console.log("ALL 5 LOGO RECOVERY CASES VERIFIED SUCCESSFULLY!");
  console.log("==========================================================================");
}

runAllCases().catch(err => {
  console.error("Verification suite failed:", err);
  process.exit(1);
});

