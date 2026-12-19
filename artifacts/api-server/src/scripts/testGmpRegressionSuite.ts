import "../loadEnv";
import assert from "node:assert/strict";
import { readGmp } from "../../../mobile/utils/gmpDisplay";
import { mapRowToIpo } from "../routes/ipos";

console.log("================================================================================");
console.log("   RUNNING GMP REGRESSION SUITE: 8 REGRESSION CASES + API ROUTE CONTRACT        ");
console.log("================================================================================");

// Case 1: Missing with compatibility zero (gmpValue explicitly null takes precedence)
{
  const res = readGmp({ gmp: 0, gmpValue: null, gmpPercent: 0 });
  assert.equal(res.value, null, "Case 1 failed: compatibility zero should resolve to null value");
  assert.equal(res.percent, null, "Case 1 failed: compatibility zero should resolve to null percent");
  console.log("✔ Case 1 Passed: Missing with compatibility zero -> { value: null, percent: null }");
}

// Case 2: Genuine zero GMP
{
  const res = readGmp({ gmp: 0, gmpValue: 0, gmpPercent: 0 });
  assert.equal(res.value, 0, "Case 2 failed: genuine zero value should be preserved");
  assert.equal(res.percent, 0, "Case 2 failed: genuine zero percent should be preserved");
  console.log("✔ Case 2 Passed: Genuine zero -> { value: 0, percent: 0 }");
}

// Case 3: Legacy negative object
{
  const res = readGmp({ gmp: { value: -25, percent: -4.5 } });
  assert.equal(res.value, -25, "Case 3 failed: negative value should be preserved");
  assert.equal(res.percent, -4.5, "Case 3 failed: negative percent should be preserved");
  console.log("✔ Case 3 Passed: Legacy negative object -> { value: -25, percent: -4.5 }");
}

// Case 4: Scalar positive GMP
{
  const res = readGmp({ gmp: 120, gmpPercent: 15.2 });
  assert.equal(res.value, 120, "Case 4 failed: scalar value should resolve");
  assert.equal(res.percent, 15.2, "Case 4 failed: scalar percent should resolve");
  console.log("✔ Case 4 Passed: Scalar positive -> { value: 120, percent: 15.2 }");
}

// Case 5: Malformed nested object
{
  const res = readGmp({ gmp: { foo: "bar" } });
  assert.equal(res.value, null, "Case 5 failed: malformed object should resolve to null value");
  assert.equal(res.percent, null, "Case 5 failed: malformed object should resolve to null percent");
  console.log("✔ Case 5 Passed: Malformed nested object -> { value: null, percent: null }");
}

// Case 6: Empty strings
{
  const res = readGmp({ gmp: "", gmpPercent: "" });
  assert.equal(res.value, null, "Case 6 failed: empty string should resolve to null value");
  assert.equal(res.percent, null, "Case 6 failed: empty string should resolve to null percent");
  console.log("✔ Case 6 Passed: Empty string -> { value: null, percent: null }");
}

// Case 7: Non-finite inputs (Infinity / NaN)
{
  const res = readGmp({ gmp: Infinity, gmpPercent: NaN });
  assert.equal(res.value, null, "Case 7 failed: Infinity should resolve to null");
  assert.equal(res.percent, null, "Case 7 failed: NaN should resolve to null");
  console.log("✔ Case 7 Passed: Non-finite (Infinity/NaN) -> { value: null, percent: null }");
}

// Case 8: Missing percentage
{
  const res = readGmp({ gmp: 50, gmpValue: 50, gmpPercent: null });
  assert.equal(res.value, 50, "Case 8 failed: value should be 50");
  assert.equal(res.percent, null, "Case 8 failed: missing percentage should resolve to null");
  console.log("✔ Case 8 Passed: Missing percentage -> { value: 50, percent: null }");
}

// Case 9: API mapRowToIpo contract: gmpData.updatedAt must be null (no fake row timestamp)
{
  const mockRow: any = {
    id: "test-ipo",
    name: "Test IPO Ltd",
    storedGmp: "45",
    storedGmpPercent: "12.5",
    subscriptionUpdatedAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
  };
  const mapped = mapRowToIpo(mockRow, null);
  assert.equal(mapped.gmp, 45, "mapped.gmp should be scalar number 45");
  assert.equal(mapped.gmpValue, 45, "mapped.gmpValue should be scalar number 45");
  assert.equal(mapped.gmpPercent, 12.5, "mapped.gmpPercent should be scalar number 12.5");
  assert.notEqual(mapped.gmpData, null, "mapped.gmpData should not be null");
  assert.equal(mapped.gmpData?.updatedAt, null, "mapped.gmpData.updatedAt MUST be null (subscription/row update is not GMP observation)");
  console.log("✔ Case 9 Passed: mapRowToIpo gmpData.updatedAt is strictly null");
}

console.log("================================================================================");
console.log("   ALL 9 STRICT REGRESSION CHECKS PASSED SUCCESSFULLY (EXIT 0)                  ");
console.log("================================================================================");
