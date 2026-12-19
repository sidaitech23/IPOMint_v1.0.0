import assert from "node:assert/strict";
import {
  parsePriceNumber,
  calculateOneLotValue,
  calculateEstimatedListing,
  getTimelineStepStatuses,
  formatMintScoreDisplay,
  formatPriceBand,
} from "../../../mobile/utils/ipoCalculations";

console.log("================================================================================");
console.log("   RUNNING DETAIL ACCURACY & ARITHMETIC REGRESSION SUITE (IMPORTING PROD MODULE)");
console.log("================================================================================");

// 1. Decimal & Comma Price Parsing
{
  assert.equal(parsePriceNumber("₹272.00"), 272, "₹272.00 must parse to 272 (not 0)");
  assert.equal(parsePriceNumber("₹259.00 - ₹272.00"), 272, "Range ₹259.00 - ₹272.00 must take upper band 272 (not 0)");
  assert.equal(parsePriceNumber("₹1,450.50"), 1450.5, "₹1,450.50 with comma must parse to 1450.5");
  assert.equal(parsePriceNumber("₹1,200 - ₹1,450.50"), 1450.5, "Range with commas must take upper band 1450.5");
  assert.equal(parsePriceNumber(null), 0, "null must return 0");
  assert.equal(parsePriceNumber(""), 0, "empty string must return 0");
  assert.equal(parsePriceNumber("TBA"), 0, "'TBA' must return 0");
  assert.equal(parsePriceNumber("Not yet announced"), 0, "'Not yet announced' must return 0");
  console.log("✔ Price Parser Assertions PASSED on shared prod module");
}

// 1b. Price Band Display Formatting (.00 removal and NA fallback)
{
  assert.equal(formatPriceBand("₹259.00 - ₹272.00"), "₹259 - ₹272", "Must strip .00 from range");
  assert.equal(formatPriceBand("₹259.00 – ₹272.00"), "₹259 – ₹272", "Must strip .00 with en-dash");
  assert.equal(formatPriceBand("₹272.00"), "₹272", "Must strip .00 from single price");
  assert.equal(formatPriceBand("NA"), "NA", "NA must display 'NA'");
  assert.equal(formatPriceBand("N/A"), "NA", "N/A must display 'NA'");
  assert.equal(formatPriceBand("TBA"), "NA", "TBA must display 'NA'");
  assert.equal(formatPriceBand("TBA - TBA"), "NA", "TBA - TBA must display 'NA'");
  assert.equal(formatPriceBand("₹0.00"), "NA", "₹0.00 must display 'NA'");
  assert.equal(formatPriceBand("0"), "NA", "0 must display 'NA'");
  assert.equal(formatPriceBand(""), "NA", "Empty string must display 'NA'");
  assert.equal(formatPriceBand(null), "NA", "null must display 'NA'");
  assert.equal(formatPriceBand(undefined), "NA", "undefined must display 'NA'");
  assert.equal(formatPriceBand("Not yet announced"), "NA", "'Not yet announced' must display 'NA'");
  assert.equal(formatPriceBand("₹12.50"), "₹12.50", "Genuine decimals like .50 preserved");
  console.log("✔ Price Band Display Formatting (.00 stripping and NA fallback) PASSED");
}

// 2. Minimum Investment (One Lot Value)
{
  const maxPrice = parsePriceNumber("₹259.00 - ₹272.00");
  const lotSize = 55;
  const oneLotValue = calculateOneLotValue(maxPrice, lotSize);
  assert.equal(oneLotValue, 14960, "272 * 55 must equal 14960 (not hardcoded 14868)");
  console.log("✔ Lot Investment Calculation PASSED: ₹272 * 55 = ₹14,960");

  const zeroPriceInvestment = calculateOneLotValue(0, lotSize);
  assert.equal(zeroPriceInvestment, 0, "Missing price must yield 0 (displays '—')");
  console.log("✔ Missing Lot Investment displays '—' without fake fallback");
}

// 3. Estimated Listing Price
{
  const maxPrice = parsePriceNumber("₹259.00 - ₹272.00");
  const gmpVal = 45;
  const estListing = calculateEstimatedListing(maxPrice, gmpVal);
  assert.equal(estListing, 317, "272 + 45 must equal 317 (not 45)");
  console.log("✔ Estimated Listing PASSED: ₹272 + ₹45 = ₹317");

  // Critical: When maxPrice is 0 (unannounced price), estListing must be null, not 45
  const unannouncedPriceEst = calculateEstimatedListing(0, gmpVal);
  assert.equal(unannouncedPriceEst, null, "When price is unannounced, estListing must be null");
  console.log("✔ Unannounced Price Guard PASSED: estListing is null (displays '—')");
}

// 4. Timeline Step Accuracy
{
  // Upcoming issue: No steps should be marked completed!
  const upcomingTimeline = getTimelineStepStatuses("upcoming");
  assert.equal(upcomingTimeline.offerStart, "upcoming", "Upcoming: Offer Start must be upcoming");
  assert.equal(upcomingTimeline.offerEnd, "upcoming", "Upcoming: Offer End must be upcoming");
  assert.equal(upcomingTimeline.listing, "upcoming", "Upcoming: Listing must be upcoming");

  // Live issue: Offer start completed, Offer end current
  const liveTimeline = getTimelineStepStatuses("live");
  assert.equal(liveTimeline.offerStart, "completed", "Live: Offer Start must be completed");
  assert.equal(liveTimeline.offerEnd, "current", "Live: Offer End must be current");
  assert.equal(liveTimeline.listing, "upcoming", "Live: Listing must be upcoming");

  // Closed issue: Offer start completed, Offer end completed, Listing upcoming
  const closedTimeline = getTimelineStepStatuses("closed");
  assert.equal(closedTimeline.offerStart, "completed", "Closed: Offer Start must be completed");
  assert.equal(closedTimeline.offerEnd, "completed", "Closed: Offer End must be completed");
  assert.equal(closedTimeline.listing, "upcoming", "Closed: Listing must be upcoming");

  // Listed issue: Listing completed
  const listedTimeline = getTimelineStepStatuses("listed");
  assert.equal(listedTimeline.offerStart, "completed", "Listed: Offer Start must be completed");
  assert.equal(listedTimeline.offerEnd, "completed", "Listed: Offer End must be completed");
  assert.equal(listedTimeline.listing, "completed", "Listed: Listing must be completed");

  console.log("✔ Timeline Progression Logic PASSED on shared prod module");
}

// 5. Score & Fallback Verification
{
  const emptyInsightsScore = formatMintScoreDisplay(null, null);
  assert.equal(emptyInsightsScore.scoreText, "—", "Missing score must default to '—' (not 54)");
  assert.equal(emptyInsightsScore.verdictText, "Not available", "Missing verdict must default to 'Not available' (not 'Average')");
  assert.equal(emptyInsightsScore.arcPercent, 0, "Missing score arcPercent must be 0");

  const validScore = formatMintScoreDisplay(78, "Strong");
  assert.equal(validScore.scoreText, "78", "Valid score must be stringified");
  assert.equal(validScore.verdictText, "Strong", "Valid verdict must be preserved");
  assert.equal(validScore.arcPercent, 78, "Valid score arcPercent must match");
  console.log("✔ Score & Verdict Formatting PASSED on shared prod module");
}

console.log("================================================================================");
console.log("   ALL SHARED MODULE ASSERTIONS PASSED SUCCESSFULLY (EXIT 0)                    ");
console.log("================================================================================");
