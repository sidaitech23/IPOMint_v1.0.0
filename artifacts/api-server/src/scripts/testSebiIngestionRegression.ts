import "../loadEnv";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { deriveDomainFromCompanyName } from "../services/logo/domainUtils";
import { SebiDocumentCacheService } from "../services/SebiDocumentCacheService";
import { LogoResolver } from "../services/logo/LogoResolver";

export async function runSebiRegressionTests() {
  console.log("=============================================================");
  console.log("RUNNING AUTOMATED SEBI INGESTION & DOMAIN REGRESSION TESTS");
  console.log("=============================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}`);
      failed++;
    }
  }

  // Test 1: Deepa Jewellers regression test
  console.log("Test 1: Deepa Jewellers official RHP domain verification");
  const deepaVer = await CompanyDomainVerifier.verifyDomain(
    "Deepa Jewellers Limited",
    "deepajewel.com",
    "RHP"
  );
  assert(deepaVer.verified && deepaVer.confidence >= 85, "Deepa Jewellers verifies deepajewel.com as official domain");

  const deepaWrongVer = await CompanyDomainVerifier.verifyDomain(
    "Deepa Jewellers Limited",
    "deepajewellers.com",
    "AUTOMATED"
  );
  assert(!deepaWrongVer.verified || deepaWrongVer.confidence < 85, "Deepa Jewellers rejects guessed domain deepajewellers.com");

  // Test 2: Rays of Belief brand-aware verification (Mom's Belief -> momsbelief.com)
  console.log("\nTest 2: Rays of Belief (Mom's Belief) brand-aware verification");
  const raysVer = await CompanyDomainVerifier.verifyDomain(
    "Rays of Belief Limited",
    "momsbelief.com",
    "RHP",
    null,
    null,
    null,
    "Mom's Belief"
  );
  assert(raysVer.verified && raysVer.confidence >= 85, "Rays of Belief verifies momsbelief.com via brand alias Mom's Belief");

  const raysWrongVer = await CompanyDomainVerifier.verifyDomain(
    "Rays of Belief Limited",
    "raysofbelief.com",
    "AUTOMATED",
    null,
    null,
    null,
    "Mom's Belief"
  );
  assert(!raysWrongVer.verified || raysWrongVer.confidence < 85, "Rays of Belief rejects guessed domain raysofbelief.com");

  // Test 3: Domain guesswork derivation disabled
  console.log("\nTest 3: Canonical domain guesswork disabled");
  const guessedDomain = deriveDomainFromCompanyName("Rays of Belief Limited");
  assert(guessedDomain === null, "deriveDomainFromCompanyName returns null unconditionally");

  // Test 4: Logo.dev gating assertion
  console.log("\nTest 4: Logo.dev invocation gated behind verified domain (>=85%)");
  const unverifiedLogoRes = await LogoResolver.resolveAndSaveLogo({
    id: "test_unverified_ipo",
    name: "Unverified Company Limited",
    companyDomain: null,
  });
  assert(unverifiedLogoRes.provider === "initials", "LogoResolver falls back to initials when domain is unverified");

  console.log("\n=============================================================");
  console.log("SEBI REGRESSION TEST RESULTS");
  console.log("=============================================================");
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log("=============================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

if (process.env.IS_SCRIPT === "true" || process.argv[1]?.includes("testSebiIngestionRegression")) {
  runSebiRegressionTests()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("SEBI Regression test suite failed:", err);
      process.exit(1);
    });
}
