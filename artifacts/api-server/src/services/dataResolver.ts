import { db } from "@workspace/db";
import { iposTable, ipoSourceDataTable } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import { logger } from "../lib/logger";

export interface SourceObservation {
  source: string;
  sourceUrl?: string | null;
  fieldName: string;
  fieldValue: string | null;
  confidenceScore: number;
}

const SOURCE_PRIORITIES: Record<string, number> = {
  "nse": 100,
  "bse": 100,
  "sebi": 100,
  "rhp": 95,
  "prospectus": 95,
  "registrar": 95,
  "company_website": 95,
  "groww": 85,
  "moneycontrol": 85,
  "yahoo": 80,
  "finnhub": 80,
  "ipowatch": 75,
  "iposmart": 75,
  "ipoguru": 70,
  "scraped": 60,
  "derived": 40,
};

export function getSourcePriorityScore(source: string): number {
  return SOURCE_PRIORITIES[source.toLowerCase()] || 50;
}

/**
 * Logs a new observation from an external source into `ipo_source_data`
 */
export async function logObservation(
  ipoId: string,
  source: string,
  fieldName: string,
  fieldValue: any,
  sourceUrl?: string | null
): Promise<void> {
  const valueStr = fieldValue != null ? String(fieldValue).trim() : null;
  const score = getSourcePriorityScore(source);
  const uuid = `${ipoId}-${source}-${fieldName}-${Date.now()}`;

  try {
    // Delete older observations of the same field from the same source to keep logs clean
    await db.delete(ipoSourceDataTable).where(
      and(
        eq(ipoSourceDataTable.ipoId, ipoId),
        eq(ipoSourceDataTable.source, source),
        eq(ipoSourceDataTable.fieldName, fieldName)
      )
    );

    // Save the new observation
    await db.insert(ipoSourceDataTable).values({
      id: uuid,
      ipoId,
      source,
      sourceUrl,
      fieldName,
      fieldValue: valueStr,
      confidenceScore: score,
      fetchedAt: new Date(),
      verifiedAt: new Date()
    });
  } catch (err: any) {
    logger.warn({ err: err.message, ipoId, source, fieldName }, "Failed to log source data observation");
  }
}

/**
 * Resolves the master value for a specific field based on source priority and agreement.
 */
export async function resolveField(ipoId: string, fieldName: string): Promise<{ value: string | null; confidence: number; source: string }> {
  try {
    const observations = await db
      .select()
      .from(ipoSourceDataTable)
      .where(and(eq(ipoSourceDataTable.ipoId, ipoId), eq(ipoSourceDataTable.fieldName, fieldName)));

    if (observations.length === 0) {
      return { value: null, confidence: 0, source: "unknown" };
    }

    // Group observations by value
    const groups: Record<string, { value: string | null; totalScore: number; sources: string[]; maxIndividualScore: number }> = {};

    for (const obs of observations) {
      const val = obs.fieldValue;
      const key = val === null ? "__NULL__" : val;
      const score = Number(obs.confidenceScore || 50);

      if (!groups[key]) {
        groups[key] = {
          value: val,
          totalScore: 0,
          sources: [],
          maxIndividualScore: 0
        };
      }

      groups[key].totalScore += score;
      groups[key].sources.push(obs.source);
      if (score > groups[key].maxIndividualScore) {
        groups[key].maxIndividualScore = score;
      }
    }

    // Sort groups by total score
    const sortedGroups = Object.values(groups).sort((a, b) => b.totalScore - a.totalScore);
    const winner = sortedGroups[0];

    // If multiple sources agree, we boost the confidence score
    let confidence = winner.maxIndividualScore;
    if (winner.sources.length > 1) {
      confidence = Math.min(100, confidence + (winner.sources.length - 1) * 10);
    }

    return {
      value: winner.value,
      confidence,
      source: winner.sources.join(" + ")
    };
  } catch (err: any) {
    logger.error({ err: err.message, ipoId, fieldName }, "Error resolving field value");
    return { value: null, confidence: 0, source: "error" };
  }
}

/**
 * Runs the resolver for all major IPO parameters and syncs them back to the master `ipos` record
 */
export async function syncMasterRecord(ipoId: string): Promise<void> {
  const fieldsToResolve = [
    "priceBand",
    "lotSize",
    "issueSize",
    "openDate",
    "closeDate",
    "allotmentDate",
    "listingDate",
    "registrar",
    "symbol",
    "type",
    "exchange"
  ];

  try {
    const allObservations = await db
      .select()
      .from(ipoSourceDataTable)
      .where(eq(ipoSourceDataTable.ipoId, ipoId));

    if (allObservations.length === 0) return;

    // Group observations by fieldName in memory
    const obsByField: Record<string, typeof allObservations> = {};
    for (const obs of allObservations) {
      if (!obsByField[obs.fieldName]) obsByField[obs.fieldName] = [];
      obsByField[obs.fieldName].push(obs);
    }

    const resolvedValues: Record<string, any> = {};

    for (const field of fieldsToResolve) {
      const observations = obsByField[field] || [];
      if (observations.length === 0) continue;

      const groups: Record<string, { value: string | null; totalScore: number; sources: string[]; maxIndividualScore: number }> = {};
      for (const obs of observations) {
        const val = obs.fieldValue;
        const key = val === null ? "__NULL__" : val;
        const score = Number(obs.confidenceScore || 50);

        if (!groups[key]) {
          groups[key] = {
            value: val,
            totalScore: 0,
            sources: [],
            maxIndividualScore: 0
          };
        }

        groups[key].totalScore += score;
        groups[key].sources.push(obs.source);
        if (score > groups[key].maxIndividualScore) {
          groups[key].maxIndividualScore = score;
        }
      }

      const sortedGroups = Object.values(groups).sort((a, b) => b.totalScore - a.totalScore);
      const winner = sortedGroups[0];
      if (winner && winner.value !== null) {
        if (field === "lotSize") {
          resolvedValues[field] = parseInt(winner.value, 10) || null;
        } else {
          resolvedValues[field] = winner.value;
        }
      }
    }

    if (Object.keys(resolvedValues).length > 0) {
      await db
        .update(iposTable)
        .set({
          ...resolvedValues,
          updatedAt: new Date()
        })
        .where(eq(iposTable.id, ipoId));

      logger.info({ ipoId, resolvedFields: Object.keys(resolvedValues) }, "IPO Master record successfully updated from sources");
    }
  } catch (err: any) {
    logger.error({ err: err.message, ipoId }, "Failed to update master record from resolved data");
  }
}
