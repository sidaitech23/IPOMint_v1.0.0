import { db } from "@workspace/db";
import { ipoAliasesTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "../lib/logger";

interface AliasRecord {
  id: string;
  canonicalIpoId: string;
  aliasIpoId: string;
  sourceProvider: string;
  identityEvidence: string | null;
  createdAt: Date;
}

class IpoAliasService {
  private aliasToCanonical = new Map<string, string>();
  private canonicalToAliases = new Map<string, Set<string>>();
  private initialized = false;

  constructor() {
    // Hardcoded baseline fallbacks
    this.setInMemoryAlias("zetwerk-manufacturing", "zetwerk");
    this.setInMemoryAlias("star-imaging", "sme-star-imaging-path-lab");
  }

  private setInMemoryAlias(alias: string, canonical: string) {
    const a = alias.trim().toLowerCase();
    const c = canonical.trim().toLowerCase();
    if (a === c) return;

    this.aliasToCanonical.set(a, c);
    let set = this.canonicalToAliases.get(c);
    if (!set) {
      set = new Set<string>();
      this.canonicalToAliases.set(c, set);
    }
    set.add(a);
  }

  /**
   * Initializes the persistent alias service from Neon PostgreSQL.
   * Creates the table if not present, and loads all persistent aliases.
   */
  public async initialize(): Promise<void> {
    try {
      // 1. Ensure table exists in database
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS ipo_aliases (
          id TEXT PRIMARY KEY,
          canonical_ipo_id TEXT NOT NULL,
          alias_ipo_id TEXT NOT NULL UNIQUE,
          source_provider TEXT DEFAULT 'IPOWatch',
          identity_evidence TEXT,
          created_at TIMESTAMP DEFAULT NOW()
        );
      `);

      // 2. Ensure baseline Zetwerk alias is persisted
      const existingZetwerk = await db
        .select()
        .from(ipoAliasesTable)
        .where(eq(ipoAliasesTable.aliasIpoId, "zetwerk-manufacturing"))
        .limit(1);

      if (existingZetwerk.length === 0) {
        await db.insert(ipoAliasesTable).values({
          id: "alias-zetwerk-manufacturing",
          canonicalIpoId: "zetwerk",
          aliasIpoId: "zetwerk-manufacturing",
          sourceProvider: "IPOWatch",
          identityEvidence: JSON.stringify({
            evidenceType: "DUPLICATE_PROVIDER_INGESTION",
            verifiedBy: "Batch 1.1 / Batch 3.1 Forensics",
            canonical: "zetwerk",
            alias: "zetwerk-manufacturing",
            legalIssuerName: "Zetwerk Manufacturing Businesses Private Limited",
            issueWindow: "15 Oct 2026 - 19 Oct 2026",
            notes: "Non-destructive alias link. Preserves both source rows without deletion."
          }),
          createdAt: new Date(),
        });
      }

      // 3. Load all aliases into cache
      const rows = await db.select().from(ipoAliasesTable);
      for (const row of rows) {
        this.setInMemoryAlias(row.aliasIpoId, row.canonicalIpoId);
      }

      this.initialized = true;
      logger.info({ count: rows.length }, "[IpoAliasService] Persistent IPO aliases initialized successfully");
    } catch (err: any) {
      logger.warn({ err: err.message }, "[IpoAliasService] Database initialization failed. Using in-memory fallback.");
      this.setInMemoryAlias("zetwerk-manufacturing", "zetwerk");
    }
  }

  /**
   * Resolves any IPO ID or alias to its canonical IPO identifier.
   * Supports multiple aliases and prevents cyclical resolution (A -> B -> A).
   */
  public resolveCanonicalIpoId(idOrSymbol: string | null | undefined): string {
    if (!idOrSymbol) return "";
    let current = idOrSymbol.trim().toLowerCase();
    const visited = new Set<string>();

    while (this.aliasToCanonical.has(current)) {
      if (visited.has(current)) {
        logger.warn({ current, chain: Array.from(visited) }, "[IpoAliasService] Cycle detected in alias resolution!");
        break;
      }
      visited.add(current);
      const next = this.aliasToCanonical.get(current)!;
      current = next;
    }

    return current;
  }

  /**
   * Returns true if the identifier is an alternate alias (should be hidden from top-level list endpoints).
   */
  public isAlias(idOrSymbol: string | null | undefined): boolean {
    if (!idOrSymbol) return false;
    const needle = idOrSymbol.trim().toLowerCase();
    return this.aliasToCanonical.has(needle);
  }

  /**
   * Returns all related identifiers for an IPO (canonical ID + all registered aliases).
   */
  public getRelatedIpoIds(idOrSymbol: string | null | undefined): string[] {
    if (!idOrSymbol) return [];
    const canonical = this.resolveCanonicalIpoId(idOrSymbol);
    const related = new Set<string>([canonical]);

    // Add direct and indirect aliases
    const aliases = this.canonicalToAliases.get(canonical);
    if (aliases) {
      for (const a of aliases) {
        related.add(a);
      }
    }

    return Array.from(related);
  }

  /**
   * Registers a new persistent IPO alias.
   * Enforces cycle prevention, validity checks, and database persistence.
   */
  public async registerAlias(
    canonicalIpoId: string,
    aliasIpoId: string,
    sourceProvider: string = "IPOWatch",
    identityEvidence: Record<string, any> = {}
  ): Promise<{ success: boolean; reason?: string }> {
    const canonical = canonicalIpoId.trim().toLowerCase();
    const alias = aliasIpoId.trim().toLowerCase();

    if (!canonical || !alias) {
      return { success: false, reason: "Canonical ID and Alias ID are required" };
    }

    if (canonical === alias) {
      return { success: false, reason: "Canonical ID and Alias ID cannot be identical" };
    }

    // Check for potential cycle: does canonical already resolve to alias?
    const resolvedCanonical = this.resolveCanonicalIpoId(canonical);
    if (resolvedCanonical === alias) {
      return { success: false, reason: `Cycle detected: ${canonical} already resolves to ${alias}` };
    }

    try {
      await db
        .insert(ipoAliasesTable)
        .values({
          id: `alias-${alias}`,
          canonicalIpoId: canonical,
          aliasIpoId: alias,
          sourceProvider,
          identityEvidence: JSON.stringify(identityEvidence),
          createdAt: new Date(),
        })
        .onConflictDoUpdate({
          target: ipoAliasesTable.aliasIpoId,
          set: {
            canonicalIpoId: canonical,
            sourceProvider,
            identityEvidence: JSON.stringify(identityEvidence),
          },
        });

      this.setInMemoryAlias(alias, canonical);
      return { success: true };
    } catch (err: any) {
      return { success: false, reason: err.message };
    }
  }

  /**
   * Returns a copy of the active in-memory dictionary for backward compatibility.
   */
  public getActiveDictionary(): Record<string, string> {
    const dict: Record<string, string> = {};
    for (const [alias, canonical] of this.aliasToCanonical.entries()) {
      dict[alias] = canonical;
    }
    return dict;
  }
}

export const ipoAliasService = new IpoAliasService();
