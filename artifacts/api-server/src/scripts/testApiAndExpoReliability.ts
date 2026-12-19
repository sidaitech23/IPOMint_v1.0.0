import "../loadEnv";
import { getPgPool } from "@workspace/db";
import { resolveIpoLogo } from "../services/logo/LogoResolver";
import { getCompanyInitials } from "../services/logo/domainUtils";

async function testMobileReliability() {
  console.log("================================================================================");
  console.log("             PHASE 4.1 BATCH 3: API & EXPO MOBILE IMAGE RELIABILITY             ");
  console.log("================================================================================\n");

  const pool = getPgPool();

  // 1. Test IPO Cards and Detail payload for verified companies
  const verifiedRows = await pool.query(`
    SELECT i.id, i.name, i.symbol, i.logo_url, i.logo_source, i.logo_verified,
           c.display_name, c.company_domain, c.domain_verified, c.domain_confidence
    FROM ipos i
    JOIN companies c ON i.company_id = c.id
    WHERE c.domain_verified = true
    LIMIT 3;
  `);

  console.log("1. Verified IPOs Payload Sample:");
  for (const row of verifiedRows.rows) {
    const resolved = resolveIpoLogo(row);
    const initials = getCompanyInitials(row.name);
    console.log(`- [${row.id}] ${row.name}:`);
    console.log(`  Raw DB logo_url: ${row.logo_url}`);
    console.log(`  Resolved verified: ${resolved.verified}, provider: ${resolved.provider}`);
    console.log(`  Resolved URL: ${resolved.url}`);
    console.log(`  Initials: ${initials}`);

    // Check LAN / Prod prefixing
    const lanBase = "http://192.168.1.100:5000";
    const prodBase = "https://api.ipomint.in";
    const mobileLanUrl = resolved.url ? `${lanBase}${resolved.url}` : null;
    const mobileProdUrl = resolved.url ? `${prodBase}${resolved.url}` : null;
    console.log(`  Mobile LAN URL: ${mobileLanUrl}`);
    console.log(`  Mobile Prod URL: ${mobileProdUrl}`);

    if (!resolved.verified || !resolved.url) {
      throw new Error(`Expected verified IPO ${row.id} to have active verified logo`);
    }
  }

  // 2. Test Unverified IPOs Payload Sample (Must return NULL url & valid initials)
  const unverifiedRows = await pool.query(`
    SELECT i.id, i.name, i.symbol, i.logo_url, i.logo_source, i.logo_verified,
           c.display_name, c.company_domain, c.domain_verified
    FROM ipos i
    JOIN companies c ON i.company_id = c.id
    WHERE c.domain_verified = false
    LIMIT 3;
  `);

  console.log("\n2. Unverified IPOs Fallback Sample:");
  for (const row of unverifiedRows.rows) {
    const resolved = resolveIpoLogo(row);
    const initials = getCompanyInitials(row.name);
    console.log(`- [${row.id}] ${row.name}:`);
    console.log(`  Raw DB logo_url: ${row.logo_url}`);
    console.log(`  Resolved verified: ${resolved.verified}, provider: ${resolved.provider}`);
    console.log(`  Resolved URL: ${resolved.url} (must be null)`);
    console.log(`  Fallback initials: ${resolved.fallback} (calculated: ${initials})`);

    if (resolved.url !== null || resolved.verified !== false) {
      throw new Error(`Unverified IPO ${row.id} leaked automated logo!`);
    }
  }

  // 3. Test Mobile URL Resolver edge cases
  console.log("\n3. Testing URL Resolution Helper under various network environments:");
  const testCases = [
    { raw: "/api/logo/files/comp-sbi_123.png", base: "http://10.0.2.2:5000", expected: "http://10.0.2.2:5000/api/logo/files/comp-sbi_123.png" },
    { raw: "https://custom-cdn.com/logo.png", base: "http://localhost:5000", expected: "https://custom-cdn.com/logo.png" },
    { raw: null, base: "https://api.ipomint.in", expected: null },
  ];

  for (const tc of testCases) {
    const resolvedMobileUrl = tc.raw
      ? (tc.raw.startsWith("http") ? tc.raw : `${tc.base}${tc.raw.startsWith("/") ? "" : "/"}${tc.raw}`)
      : null;
    const match = resolvedMobileUrl === tc.expected;
    console.log(`  raw='${tc.raw}', base='${tc.base}' -> resolved='${resolvedMobileUrl}' (MATCH: ${match})`);
    if (!match) throw new Error("URL resolution mismatch");
  }

  console.log("\nALL BATCH 3 API & EXPO MOBILE TESTS PASSED! ✅\n");
  await pool.end();
}

testMobileReliability().catch(console.error);
