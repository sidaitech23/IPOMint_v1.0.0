---
name: IPO Mint DB-first architecture
description: Key decisions about how IPO Mint stores and serves IPO data from PostgreSQL with NSE/BSE as best-effort sources.
---

## Rule
PostgreSQL (via Drizzle ORM) is the single source of truth for IPO data. The `ipoAggregator` runs at startup and every 5 min; when NSE/BSE block (always in server env), it falls back to refreshing statuses by re-evaluating real dates.

**Why:** NSE and BSE block all direct server-side HTTP requests (confirmed — both return non-200 or malformed HTTP). There is no workaround; curated seed data + date-based status computation is the reliable path.

**How to apply:**
- Never add real-time NSE/BSE API calls to route handlers (too slow, always blocked).
- Seed data lives in `ipoAggregator.ts` as `SEED_IPOS` array (19 IPOs as of June 2026).
- Status enum: `upcoming | live | closed | listed` — computed from `openDate`, `closeDate`, `listingDate`.
- IPO cache TTL: 60 s. News (Yahoo Finance) cache TTL: 120 s.
- `db.$count(table)` is valid Drizzle API — used to check if DB is empty before seeding.
- Yahoo Finance symbols map is in `ipos.ts` as `YAHOO_SYMBOLS` — update when adding new listed stocks.
