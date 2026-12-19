import { db } from "@workspace/db";
import { iposTable, subscriptionsTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

export interface ScoreDetails {
  mintScore: number;
  mintVerdict: string;
  riskLevel: string;
  strengths: string[];
  risks: string[];
}

export function calculateMintScore(
  gmpPercent: number | null,
  totalSub: number | null,
  qibSub: number | null,
  retailSub: number | null,
  rating: number | null,
  issueSize: string | null
): ScoreDetails {
  let gmpScore = 50; // default neutral
  let subScore = 50;
  let fundScore = (rating || 3) * 20; // convert 1-5 rating to 0-100

  // 1. Evaluate GMP
  if (gmpPercent != null) {
    if (gmpPercent >= 50) gmpScore = 95;
    else if (gmpPercent >= 20) gmpScore = 80;
    else if (gmpPercent >= 5) gmpScore = 65;
    else if (gmpPercent < 0) gmpScore = 20;
    else gmpScore = 50;
  }

  // 2. Evaluate Subscription Demand
  if (totalSub != null) {
    if (totalSub >= 50) subScore = 95;
    else if (totalSub >= 15) subScore = 85;
    else if (totalSub >= 5) subScore = 70;
    else if (totalSub >= 1) subScore = 55;
    else subScore = 40;
  }
  
  // Specific interest adjustments
  if (qibSub && qibSub >= 30) subScore = Math.min(100, subScore + 5);
  if (retailSub && retailSub >= 15) subScore = Math.min(100, subScore + 3);

  // 3. Combined weighted score
  // 30% GMP, 30% Sub, 40% Fundamentals (rating)
  const score = Math.round(gmpScore * 0.3 + subScore * 0.3 + fundScore * 0.4);
  const mintScore = Math.max(10, Math.min(100, score));

  // 4. Generate Verdict
  let mintVerdict = "Neutral";
  if (mintScore >= 80) mintVerdict = "Very Strong";
  else if (mintScore >= 65) mintVerdict = "Strong";
  else if (mintScore >= 45) mintVerdict = "Neutral";
  else if (mintScore >= 30) mintVerdict = "Weak";
  else mintVerdict = "Very Weak";

  // 5. Calculate Risk Level
  let riskLevel = "Moderate";
  const sizeNum = parseFloat(issueSize?.replace(/[^0-9.]/g, "") || "0");
  const isSme = issueSize?.toLowerCase().includes("sme") || sizeNum < 100; // Small issues are riskier

  if (isSme) {
    riskLevel = "High";
    if (gmpPercent && gmpPercent > 70) riskLevel = "Very High"; // High volatility
  } else {
    if (mintScore >= 75) riskLevel = "Low";
    else if (mintScore >= 50) riskLevel = "Moderate";
    else riskLevel = "High";
  }

  // 6. Strengths and Risks Lists
  const strengths: string[] = [];
  const risks: string[] = [];

  if (gmpScore >= 80) strengths.push("Strong premium in grey market (GMP)");
  if (subScore >= 85) strengths.push("Very high demand from institutional investors");
  if (fundScore >= 80) strengths.push("Highly rated business fundamentals");
  if (!isSme) strengths.push("Mainboard listing with high liquidity");

  if (gmpScore <= 30) risks.push("Negative or low grey market premium");
  if (isSme) risks.push("SME category with potentially low post-listing volume");
  if (fundScore <= 50) risks.push("Below-average financial evaluation rating");
  if (sizeNum > 2000) risks.push("Large issue size might dilute demand");

  if (strengths.length === 0) strengths.push("Balanced listing prospects");
  if (risks.length === 0) risks.push("No major risks identified");

  return {
    mintScore,
    mintVerdict,
    riskLevel,
    strengths,
    risks,
  };
}

export async function updateIpoScores(ipoId: string): Promise<void> {
  try {
    const ipo = await db.select().from(iposTable).where(eq(iposTable.id, ipoId)).limit(1);
    if (ipo.length === 0) return;

    const sub = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, ipoId)).limit(1);
    const subRecord = sub[0] || null;

    const details = calculateMintScore(
      ipo[0].gmpPercent,
      subRecord?.total ?? null,
      subRecord?.qib ?? null,
      subRecord?.retail ?? null,
      ipo[0].rating,
      ipo[0].issueSize
    );

    await db.update(iposTable).set({
      mintScore: details.mintScore,
      mintVerdict: details.mintVerdict,
      updatedAt: new Date()
    }).where(eq(iposTable.id, ipoId));

  } catch (err: any) {
    // Ignore or log error
  }
}
