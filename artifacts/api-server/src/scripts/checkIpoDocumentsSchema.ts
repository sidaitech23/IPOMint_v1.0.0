import "../loadEnv";
import { getPgPool } from "@workspace/db";

async function main() {
  const pool = getPgPool();
  const cols = await pool.query(`
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'ipo_documents'
    ORDER BY ordinal_position;
  `);
  console.log("ipo_documents columns:", cols.rows);

  const docs = await pool.query(`
    SELECT * FROM ipo_documents LIMIT 5;
  `);
  console.log("Sample ipo_documents:", docs.rows);

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
