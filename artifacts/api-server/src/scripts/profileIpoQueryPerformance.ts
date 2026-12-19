import "../loadEnv";
import { db, iposTable, subscriptionsTable, listingsTable, companiesTable, companyLogosTable, ipoReservationsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

async function profile() {
  console.log("=== PROFILING QUERY PERFORMANCE ===\n");

  // Query A: Current implementation with companyLogosTable join
  const startA = Date.now();
  const rowsA = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      companyId: iposTable.companyId,
      companyLegalName: companiesTable.legalName,
      canonicalCompanyDomain: companiesTable.companyDomain,
      domainVerified: companiesTable.domainVerified,
      domainConfidence: companiesTable.domainConfidence,
      companyLogoUrl: companyLogosTable.logoUrl,
      companyLogoConfidence: companyLogosTable.confidenceScore,
      storedGmp: iposTable.gmp,
      retail: subscriptionsTable.retail,
      total: subscriptionsTable.total,
    })
    .from(iposTable)
    .leftJoin(subscriptionsTable, eq(iposTable.id, subscriptionsTable.ipoId))
    .leftJoin(listingsTable, eq(iposTable.id, listingsTable.ipoId))
    .leftJoin(companiesTable, eq(iposTable.companyId, companiesTable.id))
    .leftJoin(companyLogosTable, eq(companiesTable.id, companyLogosTable.companyId));
  const durationA = Date.now() - startA;
  console.log(`Query A (with companyLogosTable join): ${rowsA.length} raw rows returned in ${durationA}ms`);

  // Query B: Optimized query using companiesTable.logoUrl directly
  const startB = Date.now();
  const rowsB = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      companyId: iposTable.companyId,
      companyLegalName: companiesTable.legalName,
      canonicalCompanyDomain: companiesTable.companyDomain,
      domainVerified: companiesTable.domainVerified,
      domainConfidence: companiesTable.domainConfidence,
      companyLogoUrl: companiesTable.logoUrl,
      companyLogoConfidence: companiesTable.logoConfidence,
      storedGmp: iposTable.gmp,
      retail: subscriptionsTable.retail,
      total: subscriptionsTable.total,
    })
    .from(iposTable)
    .leftJoin(subscriptionsTable, eq(iposTable.id, subscriptionsTable.ipoId))
    .leftJoin(listingsTable, eq(iposTable.id, listingsTable.ipoId))
    .leftJoin(companiesTable, eq(iposTable.companyId, companiesTable.id));
  const durationB = Date.now() - startB;
  console.log(`Query B (optimized without companyLogosTable join): ${rowsB.length} raw rows returned in ${durationB}ms`);

  console.log(`\nLatency reduction: ${durationA - durationB}ms (${Math.round(((durationA - durationB) / durationA) * 100)}% faster)`);
  process.exit(0);
}

profile().catch(console.error);
