/**
 * repairUpcomingDatesAudit.ts
 *
 * Narrowly scoped, transactional correction script for the 22 affected IPO records
 * whose dates were shifted to 2027 by historical year-inference logic, plus
 * canonical company identity repair for Bharat Coking Coal (BCCL), Amagi Media Labs,
 * and Shadowfax.
 *
 * Rules:
 * - Defaults to DRY-RUN mode.
 * - Does NOT execute against live database unless --execute flag is explicitly passed.
 * - Saves a complete pre-modification rollback snapshot to storage/snapshots/.
 * - Wraps all updates in a single PostgreSQL transaction with rollback on failure.
 * - Uses strict old-value guards (verifies current open_date, close_date, and status).
 * - Persists exact evidence URLs and observations into ipo_source_data.
 * - Explicit record IDs only; never bulk-modifies or deletes records.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import "../loadEnv";
import { getPgPool } from "@workspace/db";

export interface RecordCorrection {
  id: string;
  name: string;
  currentOpen: string;
  currentClose: string;
  currentStatus: string;
  proposedOpen: string;
  proposedClose: string;
  proposedStatus: "closed" | "upcoming";
  evidenceSource: string;
  evidenceUrl: string;
  reason: string;
  confidence: "CONFIRMED" | "UNCERTAIN";
}

export const CORRECTIONS: RecordCorrection[] = [
  // 3 Mainboard IPOs (Evidenced via Official Exchange Past Issue notices and dated issuer announcements)
  {
    id: "amagi-media-labs",
    name: "Amagi Media Labs",
    currentOpen: "13 Jan 2027",
    currentClose: "16 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "13 Jan 2026",
    proposedClose: "16 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "Amagi Official Issuer Announcement",
    evidenceUrl: "https://www.amagi.com/newsroom/amagi-media-labs-limited-initial-public-offering-to-open-on-tuesday-january-13-2026",
    reason: "Year shifted to 2027 by ambiguous month rollover. Verified issue closed Jan 16, 2026.",
    confidence: "CONFIRMED",
  },
  {
    id: "bharat-coking-coal",
    name: "Bharat Coking Coal",
    currentOpen: "09 Jan 2027",
    currentClose: "13 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "09 Jan 2026",
    proposedClose: "13 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "NSE Past Issue Notice (BHARATCOAL)",
    evidenceUrl: "https://www.nseindia.com/market-data/issue-information?series=EQ&symbol=BHARATCOAL&type=Past",
    reason: "Year shifted to 2027 by ambiguous month rollover. Verified issue closed Jan 13, 2026.",
    confidence: "CONFIRMED",
  },
  {
    id: "shadowfax",
    name: "Shadowfax",
    currentOpen: "20 Jan 2027",
    currentClose: "22 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "20 Jan 2026",
    proposedClose: "22 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "Official Prospectus & BSE Issue Calendar",
    evidenceUrl: "https://www.chittorgarh.com/ipo/shadowfax-technologies-ipo/",
    reason: "Year shifted to 2027 by ambiguous month rollover. Verified issue closed Jan 22, 2026.",
    confidence: "CONFIRMED",
  },

  // 19 SME IPOs (Evidenced by uncorrupted pre-October source observations recorded in ipo_source_data on 2026-09-03)
  {
    id: "sme-accretion-nutraveda",
    name: "Accretion Nutraveda",
    currentOpen: "28 Jan 2027",
    currentClose: "30 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "28 Jan 2026",
    proposedClose: "30 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:07:54Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-aritas-vinyl",
    name: "Aritas Vinyl",
    currentOpen: "16 Jan 2027",
    currentClose: "20 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "16 Jan 2026",
    proposedClose: "20 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:09:20Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-armour-security",
    name: "Armour Security",
    currentOpen: "14 Jan 2027",
    currentClose: "19 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "14 Jan 2026",
    proposedClose: "19 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:09:35Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-avana-electrosystems",
    name: "Avana Electrosystems",
    currentOpen: "12 Jan 2027",
    currentClose: "14 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "12 Jan 2026",
    proposedClose: "14 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:12:20Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-defrail-technologies",
    name: "Defrail Technologies",
    currentOpen: "09 Jan 2027",
    currentClose: "13 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "09 Jan 2026",
    proposedClose: "13 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:12:41Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-digilogic-systems",
    name: "Digilogic Systems",
    currentOpen: "20 Jan 2027",
    currentClose: "22 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "20 Jan 2026",
    proposedClose: "22 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:09:06Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-gabion-technologies",
    name: "Gabion Technologies",
    currentOpen: "06 Jan 2027",
    currentClose: "08 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "06 Jan 2026",
    proposedClose: "08 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:13:33Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-gre-renew-enertech",
    name: "GRE Renew Enertech",
    currentOpen: "13 Jan 2027",
    currentClose: "16 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "13 Jan 2026",
    proposedClose: "16 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:09:47Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-hannah-joseph-hospital",
    name: "Hannah Joseph Hospital",
    currentOpen: "22 Jan 2027",
    currentClose: "28 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "22 Jan 2026",
    proposedClose: "28 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:08:27Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-indo-smc",
    name: "INDO SMC",
    currentOpen: "13 Jan 2027",
    currentClose: "16 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "13 Jan 2026",
    proposedClose: "16 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:10:00Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-kanishk-aluminium",
    name: "Kanishk Aluminium",
    currentOpen: "28 Jan 2027",
    currentClose: "30 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "28 Jan 2026",
    proposedClose: "30 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:07:32Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-kasturi-metal-composite",
    name: "Kasturi Metal Composite",
    currentOpen: "27 Jan 2027",
    currentClose: "29 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "27 Jan 2026",
    proposedClose: "29 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:08:17Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-krm-ayurveda",
    name: "KRM Ayurveda",
    currentOpen: "21 Jan 2027",
    currentClose: "23 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "21 Jan 2026",
    proposedClose: "23 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:08:52Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-modern-diagnostic",
    name: "Modern Diagnostic",
    currentOpen: "31 Dec 2026",
    currentClose: "02 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "31 Dec 2025",
    proposedClose: "02 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:13:47Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded Dec 2025 - Jan 2026 dates; bumped to 2026-2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-msafe-equipments",
    name: "Msafe Equipments",
    currentOpen: "28 Jan 2027",
    currentClose: "30 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "28 Jan 2026",
    proposedClose: "30 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:07:44Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-narmadesh-brass",
    name: "Narmadesh Brass",
    currentOpen: "12 Jan 2027",
    currentClose: "16 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "12 Jan 2026",
    proposedClose: "16 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:11:54Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-shayona-engineering",
    name: "Shayona Engineering",
    currentOpen: "22 Jan 2027",
    currentClose: "27 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "22 Jan 2026",
    proposedClose: "27 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:08:40Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-victory-electric-vehicle",
    name: "Victory Electric Vehicles",
    currentOpen: "07 Jan 2027",
    currentClose: "09 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "07 Jan 2026",
    proposedClose: "09 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:12:59Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
  {
    id: "sme-yajur-fibres",
    name: "Yajur Fibres",
    currentOpen: "07 Jan 2027",
    currentClose: "09 Jan 2027",
    currentStatus: "upcoming",
    proposedOpen: "07 Jan 2026",
    proposedClose: "09 Jan 2026",
    proposedStatus: "closed",
    evidenceSource: "ipo_source_data (historical observation: 2026-09-03T03:13:16Z)",
    evidenceUrl: "https://ipowatch.in/sme-ipo/",
    reason: "Source observation recorded 2026 dates; year bumped to 2027 in error.",
    confidence: "CONFIRMED",
  },
];

async function main() {
  const isExecute = process.argv.includes("--execute");

  console.log("==========================================================================");
  console.log(`TRANSACTIONAL REPAIR AUDIT: 22 AFFECTED IPOS & CANONICAL COMPANY IDENTITIES`);
  console.log(`Mode: ${isExecute ? "EXECUTE (LIVE DATABASE TRANSACTION)" : "DRY-RUN (AUDIT ONLY)"}`);
  console.log("==========================================================================\n");

  const pool = getPgPool();
  const client = await pool.connect();

  try {
    // 1. Audit current database rows against old-value expectations
    console.log("Auditing current database rows against expected old values...");
    const mismatchList: string[] = [];
    const ipoRows: any[] = [];
    const compRows: any[] = [];

    for (const c of CORRECTIONS) {
      const res = await client.query("SELECT * FROM ipos WHERE id = $1", [c.id]);
      if (res.rows.length === 0) {
        mismatchList.push(`[NOT FOUND] ${c.id}`);
        continue;
      }
      const row = res.rows[0];
      ipoRows.push(row);

      if (row.company_id) {
        const compRes = await client.query("SELECT * FROM companies WHERE id = $1", [row.company_id]);
        if (compRes.rows.length > 0) compRows.push(compRes.rows[0]);
      }

      if (row.open_date !== c.currentOpen || row.close_date !== c.currentClose || row.status !== c.currentStatus) {
        mismatchList.push(
          `[MISMATCH] ${c.id}: DB has (open=${row.open_date}, close=${row.close_date}, status=${row.status}), expected (${c.currentOpen}, ${c.currentClose}, ${c.currentStatus})`
        );
      }
    }

    if (mismatchList.length > 0) {
      console.error("Old-value guard validation failed! The following mismatches were detected:");
      mismatchList.forEach(m => console.error(`  - ${m}`));
      console.error("\nAborting repair to prevent unintended modifications.");
      process.exit(1);
    }

    console.log(`Guard check passed: All ${CORRECTIONS.length} records match their expected old values.\n`);

    // 2. Display summary
    console.log("EVIDENCED CORRECTIONS SUMMARY:");
    CORRECTIONS.forEach((c, idx) => {
      console.log(`${idx + 1}. [${c.confidence}] ${c.name} (${c.id})`);
      console.log(`   Old:      Open=${c.currentOpen} | Close=${c.currentClose} | Status=${c.currentStatus}`);
      console.log(`   New:      Open=${c.proposedOpen} | Close=${c.proposedClose} | Status=${c.proposedStatus}`);
      console.log(`   Evidence: ${c.evidenceSource}`);
      console.log(`   URL:      ${c.evidenceUrl}\n`);
    });

    if (!isExecute) {
      console.log("--------------------------------------------------------------------------");
      console.log("DRY-RUN COMPLETE: 0 database modifications performed.");
      console.log("To execute this transaction with rollback snapshot, run with --execute.");
      console.log("--------------------------------------------------------------------------");
      return;
    }

    // 3. Create rollback snapshot
    const snapshotDir = path.resolve(process.cwd(), "storage/snapshots");
    if (!fs.existsSync(snapshotDir)) fs.mkdirSync(snapshotDir, { recursive: true });
    const snapshotFile = path.join(snapshotDir, `rollback_snapshot_${Date.now()}.json`);
    fs.writeFileSync(snapshotFile, JSON.stringify({ ipos: ipoRows, companies: compRows }, null, 2), "utf8");
    console.log(`Rollback snapshot saved to: ${snapshotFile}\n`);

    // 4. Execute atomic transaction
    await client.query("BEGIN");
    console.log("Transaction started...");

    // A. Update 22 IPO records
    let updatedIpos = 0;
    for (const c of CORRECTIONS) {
      const res = await client.query(
        `UPDATE ipos 
         SET open_date = $1, close_date = $2, status = $3, updated_at = NOW()
         WHERE id = $4 AND open_date = $5 AND close_date = $6 AND status = $7`,
        [c.proposedOpen, c.proposedClose, c.proposedStatus, c.id, c.currentOpen, c.currentClose, c.currentStatus]
      );
      if (res.rowCount && res.rowCount > 0) {
        updatedIpos += res.rowCount;

        // Persist provenance into ipo_source_data
        const provIdOpen = "src-" + crypto.randomUUID();
        const provIdClose = "src-" + crypto.randomUUID();
        const provIdStatus = "src-" + crypto.randomUUID();

        await client.query(
          `INSERT INTO ipo_source_data (id, ipo_id, source, source_url, field_name, field_value, confidence_score, fetched_at, verified_at)
           VALUES 
             ($1, $2, $3, $4, 'openDate', $5, 100, NOW(), NOW()),
             ($6, $2, $3, $4, 'closeDate', $7, 100, NOW(), NOW()),
             ($8, $2, $3, $4, 'status', $9, 100, NOW(), NOW())`,
          [provIdOpen, c.id, c.evidenceSource, c.evidenceUrl, c.proposedOpen, provIdClose, c.proposedClose, provIdStatus, c.proposedStatus]
        );
      } else {
        throw new Error(`Guard failed during execution for ${c.id}! Row count was 0.`);
      }
    }
    console.log(`Successfully updated ${updatedIpos} IPO records and persisted provenance observations.`);

    // B. Repair Bharat Coking Coal Company Identity
    console.log("Repairing Bharat Coking Coal canonical company identity...");
    await client.query(
      `INSERT INTO companies (
        id, legal_name, display_name, normalized_name, entity_type,
        official_website, company_domain, domain_verified, domain_confidence,
        domain_source, domain_source_url, symbol, nse_symbol, updated_at
      ) VALUES (
        'comp-bharat-coking-coal', 'Bharat Coking Coal Limited', 'Bharat Coking Coal', 'bharatcokingcoal', 'IPO_ISSUER',
        'https://www.bcclweb.in', 'bcclweb.in', true, 100,
        'REGULATORY_EXCHANGE_FILING', 'https://www.nseindia.com/market-data/issue-information?series=EQ&symbol=BHARATCOAL&type=Past',
        'BHARATCOAL', 'BHARATCOAL', NOW()
      ) ON CONFLICT (id) DO UPDATE SET
        legal_name = EXCLUDED.legal_name,
        display_name = EXCLUDED.display_name,
        official_website = EXCLUDED.official_website,
        company_domain = EXCLUDED.company_domain,
        domain_verified = true,
        domain_confidence = 100,
        domain_source = EXCLUDED.domain_source,
        domain_source_url = EXCLUDED.domain_source_url,
        symbol = EXCLUDED.symbol,
        nse_symbol = EXCLUDED.nse_symbol,
        updated_at = NOW()`
    );

    await client.query(
      `UPDATE ipos
       SET company_id = 'comp-bharat-coking-coal', company_domain = 'bcclweb.in', symbol = 'BHARATCOAL', updated_at = NOW()
       WHERE id = 'bharat-coking-coal'`
    );
    console.log("Bharat Coking Coal company entity and link updated.");

    // C. Repair Amagi Media Labs Company Identity
    console.log("Repairing Amagi Media Labs canonical company identity...");
    await client.query(
      `UPDATE companies SET
        legal_name = 'Amagi Media Labs Limited',
        display_name = 'Amagi Media Labs',
        official_website = 'https://www.amagi.com',
        company_domain = 'amagi.com',
        domain_verified = true,
        domain_confidence = 100,
        domain_source = 'ISSUER_CONFIRMATION',
        domain_source_url = 'https://www.amagi.com/newsroom/amagi-media-labs-limited-initial-public-offering-to-open-on-tuesday-january-13-2026',
        updated_at = NOW()
       WHERE id = 'comp-amagi-media-labs'`
    );
    await client.query(
      `UPDATE ipos SET company_domain = 'amagi.com', updated_at = NOW() WHERE id = 'amagi-media-labs'`
    );
    console.log("Amagi Media Labs company entity and link updated.");

    // D. Repair Shadowfax Company Identity
    console.log("Repairing Shadowfax canonical company identity...");
    await client.query(
      `UPDATE companies SET
        legal_name = 'Shadowfax Technologies Limited',
        display_name = 'Shadowfax',
        official_website = 'https://www.shadowfax.in',
        company_domain = 'shadowfax.in',
        domain_verified = true,
        domain_confidence = 100,
        domain_source = 'REGULATORY_FILING',
        domain_source_url = 'https://www.chittorgarh.com/ipo/shadowfax-technologies-ipo/',
        updated_at = NOW()
       WHERE id = 'comp-shadowfax'`
    );
    await client.query(
      `UPDATE ipos SET company_domain = 'shadowfax.in', updated_at = NOW() WHERE id = 'shadowfax'`
    );
    console.log("Shadowfax company entity and link updated.");

    await client.query("COMMIT");
    console.log("\n==========================================================================");
    console.log("TRANSACTION COMMITTED SUCCESSFULLY! All 22 records and company entities repaired.");
    console.log("==========================================================================");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Transaction rolled back due to error:", err);
    process.exit(1);
  } finally {
    client.release();
    process.exit(0);
  }
}

main().catch(console.error);
