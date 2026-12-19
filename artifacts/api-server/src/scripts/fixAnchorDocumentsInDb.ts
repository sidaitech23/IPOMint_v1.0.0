import "../loadEnv";
import { getPgPool } from "@workspace/db";

async function main() {
  const pool = getPgPool();

  console.log("=== REMOVING MISCLASSIFIED ANCHOR ALLOCATION LETTERS FROM RHP CLASSIFICATION ===");

  const res = await pool.query(`
    UPDATE ipo_documents
    SET document_type = 'ANCHOR_NOTICE',
        document_name = REPLACE(document_name, 'RHP', 'Anchor Notice')
    WHERE (document_url ILIKE '%anchor%' OR document_url ILIKE '%allocation%' OR document_name ILIKE '%anchor%')
      AND document_type = 'RHP'
    RETURNING id, ipo_id, document_type, document_name, document_url;
  `);

  console.log(`Updated ${res.rows.length} documents:`);
  res.rows.forEach(r => {
    console.log(`- [${r.ipo_id}] ${r.document_name} -> type=${r.document_type}`);
  });

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
