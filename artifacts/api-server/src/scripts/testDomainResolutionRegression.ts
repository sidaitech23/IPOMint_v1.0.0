import "../loadEnv";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { deriveDomainFromCompanyName } from "../services/logo/domainUtils";
import { LogoResolver } from "../services/logo/LogoResolver";

export async function runRegressionTests() {
  console.log("=============================================================");
  console.log("RUNNING AUTOMATED DOMAIN RESOLUTION REGRESSION TEST SUITE");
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

  // Test 1: Deepa Jewellers regression test (Official domain: deepajewel.com, REJECT deepajewellers.com)
  console.log("Test 1: Deepa Jewellers domain verification");
  const deepaVer = await CompanyDomainVerifier.verifyDomain(
    "Deepa Jewellers Limited",
    "deepajewel.com",
    "RHP"
  );
  assert(deepaVer.verified && deepaVer.confidence >= 85, "Deepa Jewellers accepts deepajewel.com as verified official domain");

  const deepaWrongVer = await CompanyDomainVerifier.verifyDomain(
    "Deepa Jewellers Limited",
    "deepajewellers.com",
    "AUTOMATED"
  );
  assert(!deepaWrongVer.verified || deepaWrongVer.confidence < 85, "Deepa Jewellers rejects guessed fallback deepajewellers.com");

  // Test 2: Rays of Belief brand-aware regression test (Brand: Mom's Belief -> momsbelief.com, REJECT raysofbelief.com)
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
  assert(raysVer.verified && raysVer.confidence >= 85, "Rays of Belief accepts momsbelief.com via brand name Mom's Belief");

  const raysWrongVer = await CompanyDomainVerifier.verifyDomain(
    "Rays of Belief Limited",
    "raysofbelief.com",
    "AUTOMATED",
    null,
    null,
    null,
    "Mom's Belief"
  );
  assert(!raysWrongVer.verified || raysWrongVer.confidence < 85, "Rays of Belief rejects guessed fallback raysofbelief.com");

  // Test 3: ESDS Software (esds.co.in)
  console.log("\nTest 3: ESDS Software official domain verification");
  const esdsVer = await CompanyDomainVerifier.verifyDomain("ESDS Software", "esds.co.in", "RHP");
  assert(esdsVer.verified && esdsVer.confidence >= 85, "ESDS Software verifies esds.co.in from RHP filing");

  // Test 4: Innovision (innovision.co.in)
  console.log("\nTest 4: Innovision official domain verification");
  const innoVer = await CompanyDomainVerifier.verifyDomain("Innovision", "innovision.co.in", "RHP");
  assert(innoVer.verified && innoVer.confidence >= 85, "Innovision verifies innovision.co.in from RHP filing");

  // Test 5: Purple Style Labs brand alias (Pernia's Pop-Up Shop)
  console.log("\nTest 5: Purple Style Labs brand alias verification");
  const purpleVer = await CompanyDomainVerifier.verifyDomain(
    "Purple Style Labs",
    "perniaspopup-shop.com",
    "RHP",
    null,
    null,
    null,
    "Pernia's Pop-Up Shop"
  );
  assert(purpleVer.verified && purpleVer.confidence >= 85, "Purple Style Labs verifies perniaspopup-shop.com via brand alias");

  // Test 6: Domain guesswork derivation disabled
  console.log("\nTest 6: Canonical domain guesswork disabled");
  const guessedDomain = deriveDomainFromCompanyName("Rays of Belief Limited");
  assert(guessedDomain === null, "deriveDomainFromCompanyName returns null to prevent domain guesswork contamination");

  // Test 7: Logo.dev gating assertion
  console.log("\nTest 7: Logo.dev invocation gated behind verified high-confidence domain");
  const unverifiedLogoRes = await LogoResolver.resolveAndSaveLogo({
    id: "test_unverified_ipo",
    name: "Unverified Company Limited",
    companyDomain: null,
  });
assert(unverifiedLogoRes.provider === "initials", "LogoResolver falls back to initials when domain is null or unverified");

console.log("\n=============================================================");
console.log("REGRESSION TEST RESULTS");
console.log("=============================================================");
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);
console.log("=============================================================\n");

if (failed > 0) {
  process.exit(1);
}
}

if (process.env.IS_SCRIPT === "true" || process.argv[1]?.includes("testDomainResolutionRegression")) {
  runRegressionTests()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Regression test suite failed:", err);
      process.exit(1);
    });
}
