import "../loadEnv";
import { getPgPool } from "@workspace/db";

async function inspectLogos() {
  const pool = getPgPool();
  const colRes = await pool.query(`
    SELECT column_name, data_type, is_nullable 
    FROM information_schema.columns 
    WHERE table_name = 'company_logos' 
    ORDER BY ordinal_position;
  `);
  console.log("company_logos Columns:");
  console.table(colRes.rows);

  const countRes = await pool.query("SELECT count(*) FROM company_logos;");
  console.log("Total rows in company_logos:", countRes.rows[0].count);

  const sampleRes = await pool.query("SELECT * FROM company_logos LIMIT 5;");
  console.log("Sample rows in company_logos:", sampleRes.rows);

  const iposLogoStats = await pool.query(`
    SELECT 
      count(*) as total,
      count(logo_url) as with_logo_url,
      count(CASE WHEN logo_verified = true THEN 1 END) as verified_logos,
      count(DISTINCT logo_source) as distinct_sources
    FROM ipos;
  `);
  console.log("IPOs Logo Stats:");
  console.table(iposLogoStats.rows);

  await pool.end();
}

inspectLogos().catch(console.error);
