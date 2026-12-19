import "../loadEnv";
import { db, iposTable, companyLogosTable } from "@workspace/db";
import { sql } from "drizzle-orm";

async function sanitizeDbLogoTokens() {
  console.log("Sanitizing exposed secret tokens from DB logo_url columns...");

  // Strip query strings containing token= from iposTable
  await db.execute(sql`
    UPDATE ipos
    SET logo_url = SPLIT_PART(logo_url, '?', 1)
    WHERE logo_url LIKE '%token=%' OR logo_url LIKE '%pk_%' OR logo_url LIKE '%sk_%';
  `);

  // Strip query strings containing token= from company_logos
  await db.execute(sql`
    UPDATE company_logos
    SET logo_url = SPLIT_PART(logo_url, '?', 1)
    WHERE logo_url LIKE '%token=%' OR logo_url LIKE '%pk_%' OR logo_url LIKE '%sk_%';
  `);

  console.log("DB logo_url token sanitization complete!");
  process.exit(0);
}

sanitizeDbLogoTokens().catch((err) => console.error(err));
