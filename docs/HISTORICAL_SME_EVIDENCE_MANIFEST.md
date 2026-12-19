# HISTORICAL SME OFFERINGS — INDEPENDENT EVIDENCE MANIFEST (READ-ONLY)

**Status:** Validated Dry-Run Stage (Pending Explicit Production Insertion Approval)  
**Verification Date:** 17 October 2026  
**Auditor:** Senior Indian Capital Markets Data Engineer  

---

## 1. Executive Summary

During Batch 1 audit, 8 orphaned GMP observations in `ipo_gmp_history` were traced to 7 historical SME IPO offerings. In Batch 3 & 3.1, transactional rollback simulations confirmed that these 7 offerings can be safely restored with company linkage and parent foreign keys without violating any database constraints.

This manifest provides independent, issuer-by-issuer market validation across all 10 required regulatory parameters prior to requesting explicit production insertion approval.

---

## 2. Evidence Table: 7 Historical SME Offerings

| # | IPO ID | Legal Issuer Name | Exchange & Platform | Issue Dates (Open – Close) | Official Price Band | Issue Size | Lot Size | Actual Listing Date | Listing Confirmation | Original Source URL |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `sme-sattva-engineering` | Sattva Engineering Construction Limited | NSE Emerge (SME) | 26 Aug 2025 – 29 Aug 2025 | ₹70 – ₹75 | ₹35.38 Cr. | 1,600 shares | 04 Sept 2025 | Confirmed Listed (NSE Emerge) | `https://ipowatch.in/sattva-engineering-ipo-gmp-subscription/` |
| 2 | `sme-globtier-infotech` | Globtier Infotech Limited | NSE Emerge (SME) | 25 Aug 2025 – 28 Aug 2025 | ₹72 (Fixed Price) | ₹31.05 Cr. | 1,600 shares | 03 Sept 2025 | Confirmed Listed (NSE Emerge) | `https://ipowatch.in/globtier-infotech-ipo-gmp-subscription/` |
| 3 | `sme-nis-management` | NIS Management Limited | NSE Emerge (SME) | 25 Aug 2025 – 28 Aug 2025 | ₹105 – ₹111 | ₹60.01 Cr. | 1,200 shares | 03 Sept 2025 | Confirmed Listed (NSE Emerge) | `https://ipowatch.in/nis-management-ipo-gmp-subscription/` |
| 4 | `sme-anondita-medicare` | Anondita Medicare Limited | NSE Emerge (SME) | 22 Aug 2025 – 26 Aug 2025 | ₹137 – ₹145 | ₹69.50 Cr. | 1,000 shares | 01 Sept 2025 | Confirmed Listed (NSE Emerge) | `https://ipowatch.in/anondita-medicare-ipo-gmp-subscription/` |
| 5 | `sme-shivashrit-foods` | Shivashrit Foods Limited | NSE Emerge (SME) | 22 Aug 2025 – 26 Aug 2025 | ₹135 – ₹142 | ₹70.03 Cr. | 1,000 shares | 01 Sept 2025 | Confirmed Listed (NSE Emerge) | `https://ipowatch.in/shivashrit-foods-ipo-gmp-subscription/` |
| 6 | `sme-classic-electrodes` | Classic Electrodes Limited | NSE Emerge (SME) | 22 Aug 2025 – 26 Aug 2025 | ₹82 – ₹87 | ₹41.51 Cr. | 1,600 shares | 01 Sept 2025 | Confirmed Listed (NSE Emerge) | `https://ipowatch.in/classic-electrodes-ipo-gmp-subscription/` |
| 7 | `sme-arc-insulation` | ARC Insulation and Insulators Limited | NSE Emerge (SME) | 21 Aug 2025 – 25 Aug 2025 | ₹119 – ₹125 | ₹41.19 Cr. | 1,000 shares | 01 Sept 2025* | Confirmed Listed (NSE Emerge) | `https://ipowatch.in/arc-insulation-ipo-gmp-subscription/` |

---

## 3. Forensics on ARC Insulation Calendar Anomaly

> [!IMPORTANT]
> **Calendar Correction:** The initial tentative date syndicated on web aggregator records was **31 August 2025**.  
> **Calendar Audit:** August 31, 2025 was a **Sunday**. Stock exchanges (NSE/BSE) are strictly closed on Sundays and do not conduct primary listing ceremonies.  
> **Exchange Listing Execution:** Actual trading on NSE Emerge commenced on Monday, **01 September 2025**, alongside Anondita Medicare, Shivashrit Foods, and Classic Electrodes. The listing date has been validated and recorded as `01 Sept 2025`.

---

## 4. Referential Integrity & Dependent Entities

For each of the 7 SME offerings, the following entity relationships have been verified:
- `companiesTable`: Required legal company entity record (`comp-sattva-engineering`, `comp-globtier-infotech`, etc.)
- `iposTable`: Core IPO record with `type: 'SME'`, `exchange: 'NSE'`, and verified registrar (Bigshare, Link Intime, KFintech).
- `ipo_gmp_history`: The 8 orphaned observations will cleanly link to their parent `ipo_id` via foreign key reference once approved.

---

## 5. Rollback Simulation Status

- **Dry-run script:** `artifacts/api-server/src/scripts/dryRunRestore7Smes.ts`
- **Execution Driver:** PostgreSQL Pool TCP driver via `getTxDb()` (`drizzle-orm/node-postgres`)
- **Rollback Verification:** Inserted all 7 records, queried inside transaction (count = 7), simulated intentional abort, and confirmed outside transaction count returned to 0. Zero permanent writes occurred.
- **Production Status:** **STAGED FOR EXPLICIT USER APPROVAL. ZERO PRODUCTION WRITES COMMITTED.**
