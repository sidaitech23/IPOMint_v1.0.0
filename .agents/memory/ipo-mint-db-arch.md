---
name: IPO Mint DB-first architecture
description: DB is source of truth; status computed at READ TIME via computeLiveStatus(); ipoDateUtils.ts is the shared date utility.
---

## Rule

PostgreSQL (via Drizzle ORM) is the single source of truth. NSE/BSE block all server-side requests. IPO Watch (`/upcoming-ipo/` + `/sme-ipo/`) is the live data source.

**Status is computed at READ TIME, not at scrape/store time.**

**Why:** Scrapers run every 5 min but status changes at midnight IST daily. Computing at read-time always reflects reality without extra DB update cycles. Stored `status` in DB is always `"upcoming"` (placeholder).

## Shared date utility: `ipoDateUtils.ts`

`artifacts/api-server/src/lib/ipoDateUtils.ts` exports:
- `parseIpoDate(s)` — handles all date formats ipowatch.in returns
- `formatIpoDate(d)` — formats as "DD Mon YYYY" (en-IN locale, 2-digit day)
- `computeLiveStatus(openDate, closeDate, listingDate)` — IST-aware, returns "upcoming"/"live"/"closed"/"listed"

`routes/ipos.ts` calls `computeLiveStatus()` inside `mapRowToIpo()` for every API response. Do not compute status anywhere else.

## Aggregator rules

- Store `status: "upcoming"` as placeholder — never call `computeStatus` in aggregator/collector.
- `pruneRemovedEntries`, `refreshSubscriptions`, `purgeStaleUpcoming` all use `computeLiveStatus()` (not stored status).
- Logo colours: `LOGO_COLORS[name.charCodeAt(0) % LOGO_COLORS.length]` — deterministic; same array in aggregator + collector.
- `refreshDbStatuses()` is a no-op (kept for compat) — status refresh happens at read time.

## Routes

- `GET /api/ipos/debug` — `{ total, byStatus, byType, ipos: [{storedStatus, liveStatus, ...}] }`. Registered BEFORE `/ipos/:id`.
- `GET /api/ipos?status=open` normalised to `"live"` — both accepted.
- `GET /api/ipos?category=sme` lowercased before filter.

## ipowatch.in pages

- `/upcoming-ipo/` → 200 (Mainboard Table 0 + SME Table 1, skip Table 2 DRHP/RHP)
- `/sme-ipo/` → 200 (historical listed SME IPOs)
- `/closed-ipos/` → 404
- `/ipo-subscription-status-live-today/` → 404

Date range format on upcoming page: `"DD-DD Month"` (e.g. "1-3 July"). Use `parseDateRange()` in collector. Full dates on sme page: `"Mon DD, YYYY"` — use `parseFullDate()` (delegates to `parseIpoDate` + `formatIpoDate`).

## Mobile detail screen

- `lotSize === 0` → show "TBA"; `gmp === 0` → show "—"; upcoming IPOs show "Awaited" in subscription section.
- Client-side category filtering via `i.category === "mainboard"` / `"sme"` in each tab.

## Other

- IPO cache TTL: 60 s. News cache TTL: 120 s.
- `db.$count(table)` is valid Drizzle API.
