import "../loadEnv";
import { getPgPool } from "@workspace/db";

async function main() {
  const pool = getPgPool();
  
  const allDocs = await pool.query(`
    SELECT id, ipo_id, document_type, document_name, document_url, source
    FROM ipo_documents;
  `);

  console.log(`Total documents in ipo_documents: ${allDocs.rows.length}`);
  
  const anchorDocs = allDocs.rows.filter(d => 
    /anchor/i.test(d.document_name) || 
    /anchor/i.test(d.document_url) ||
    /allocation/i.test(d.document_name)
  );

  console.log(`Documents with 'anchor' or 'allocation': ${anchorDocs.length}`);
  anchorDocs.forEach(d => {
    console.log(`  - [${d.document_type}] ${d.document_name} -> URL: ${d.document_url}`);
  });

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
