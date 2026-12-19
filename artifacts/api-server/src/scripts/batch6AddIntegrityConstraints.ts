import "../loadEnv";
import { db, getPgPool } from "@workspace/db";

async function applyIntegrityConstraints() {
  console.log("================================================================================");
  console.log("TASK 8: NON-DESTRUCTIVE DATABASE INTEGRITY CONSTRAINTS & INDEXES");
  console.log("================================================================================\n");

  const pool = getPgPool();

  const ddlStatements = [
    // 1. Performance and lookup indexes
    {
      name: "idx_ipos_company_id",
      sql: `CREATE INDEX IF NOT EXISTS idx_ipos_company_id ON ipos (company_id);`,
    },
    {
      name: "idx_ipos_company_domain",
      sql: `CREATE INDEX IF NOT EXISTS idx_ipos_company_domain ON ipos (company_domain);`,
    },
    {
      name: "idx_companies_normalized_name",
      sql: `CREATE INDEX IF NOT EXISTS idx_companies_normalized_name ON companies (normalized_name);`,
    },
    {
      name: "idx_companies_domain",
      sql: `CREATE INDEX IF NOT EXISTS idx_companies_domain ON companies (company_domain);`,
    },
    {
      name: "idx_companies_cin",
      sql: `CREATE INDEX IF NOT EXISTS idx_companies_cin ON companies (cin);`,
    },
    {
      name: "idx_company_domain_history_company_id",
      sql: `CREATE INDEX IF NOT EXISTS idx_company_domain_history_company_id ON company_domain_history (company_id);`,
    },
    {
      name: "idx_company_logos_company_id",
      sql: `CREATE INDEX IF NOT EXISTS idx_company_logos_company_id ON company_logos (company_id);`,
    },
    // 2. Uniqueness protection for normalized entity names to prevent duplicate company creation
    {
      name: "uniq_companies_normalized_name",
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS uniq_companies_normalized_name ON companies (normalized_name) WHERE normalized_name IS NOT NULL AND normalized_name != '';`,
    },
    // 3. Foreign key from ipos.company_id to companies.id with ON DELETE SET NULL
    {
      name: "fk_ipos_company_id",
      sql: `
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'fk_ipos_company_id'
          ) THEN
            ALTER TABLE ipos
            ADD CONSTRAINT fk_ipos_company_id
            FOREIGN KEY (company_id)
            REFERENCES companies (id)
            ON DELETE SET NULL;
          END IF;
        END $$;
      `,
    },
  ];

  console.log("Executing DDL migrations...");
  for (const stmt of ddlStatements) {
    try {
      console.log(`  -> Applying ${stmt.name}...`);
      await pool.query(stmt.sql);
      console.log(`     ✅ Applied ${stmt.name}`);
    } catch (err: any) {
      console.error(`     ❌ Error applying ${stmt.name}:`, err.message);
      throw err;
    }
  }

  console.log("\nVerifying constraints in catalog...");
  const indexesRes = await pool.query(`
    SELECT tablename, indexname
    FROM pg_indexes
    WHERE tablename IN ('companies', 'ipos', 'company_domain_history')
      AND indexname LIKE '%idx_%' OR indexname LIKE '%uniq_%';
  `);
  console.table(indexesRes.rows);

  const fkRes = await pool.query(`
    SELECT conname, contype
    FROM pg_constraint
    WHERE conname = 'fk_ipos_company_id';
  `);
  console.log("Foreign Key Constraint Verification:", fkRes.rows);

  console.log("\n✅ TASK 8 DATABASE CONSTRAINTS & INDEXES APPLIED SUCCESSFULLY!");
  process.exit(0);
}

applyIntegrityConstraints().catch((err) => {
  console.error("Task 8 failed:", err);
  process.exit(1);
});
