# IPO Mint

India's IPO intelligence platform — track mainboard & SME IPOs, live subscriptions, GMP alerts, and live news in one place.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM (4 tables: ipos, subscriptions, news, listings)
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)
- Mobile: Expo (React Native) — light mode only

## Where things live

- `lib/db/src/schema/index.ts` — DB schema (ipos, subscriptions, news, listings tables)
- `lib/api-spec/openapi.yaml` — API contract (source of truth for codegen)
- `artifacts/api-server/src/routes/ipos.ts` — IPO, news, buyback route handlers
- `artifacts/api-server/src/collectors/` — NSE/BSE collectors + aggregator (auto-sync every 5 min)
- `artifacts/mobile/app/(tabs)/` — Mainboard tab (index.tsx), SME tab (watchlist.tsx), News tab (news.tsx)
- `artifacts/mobile/hooks/useColors.ts` — light-mode-only design tokens

## Architecture decisions

- **DB as source of truth**: All IPO data lives in PostgreSQL. NSE/BSE APIs are best-effort (they block server-side); aggregator falls back to 19 curated seed IPOs and refreshes statuses from dates.
- **5-min auto-sync**: `ipoAggregator.ts` runs at startup + every 5 min. Refreshes status fields (upcoming → live → closed → listed) based on real dates.
- **60s IPO cache / 120s news cache**: In-memory LRU-style caches reduce DB + external API load.
- **Yahoo Finance only for live data**: NSE/BSE block server-side. Yahoo Finance works for live stock prices and IPO news.
- **Light mode enforced**: `useColors()` always returns light tokens; dark mode variant removed entirely.

## Product

- **Mainboard tab**: Filter by Upcoming / Open / Closed / Listed, search by name/industry, live subscription data, Last Updated timestamp, pull-to-refresh + manual Refresh button.
- **SME tab**: Same filter pills (Upcoming/Open/Closed/Listed), sub-header with Last Updated, Refresh button.
- **News tab**: Live Yahoo Finance IPO news, auto-refresh every 2 min, sub-header with Last Updated + Refresh button.
- **Buybacks**: Live IT sector buyback data with Yahoo Finance prices and premium calculations.

## User preferences

- Light mode only — no dark mode.
- NSE/BSE as sole official data sources (NSE/BSE block server-side; collector retries are best-effort).

## Gotchas

- NSE and BSE both block server-side fetch requests. Collectors log a WARN and return `[]` gracefully; DB seed data is the live fallback.
- Do not run `pnpm dev` at workspace root — use `restart_workflow` instead.
- `db.$count()` is valid Drizzle ORM API — do not remove.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
