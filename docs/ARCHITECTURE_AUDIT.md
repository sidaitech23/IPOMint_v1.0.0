# IPO MINT v1.0 — MASTER ARCHITECTURE AUDIT

**Date:** October 17, 2026  
**Auditor:** Principal Software Architect, Full-Stack & Site Reliability Engineer  
**Environment:** Neon Cloud PostgreSQL (Serverless HTTP + `pg.Pool` Transaction Layer), Node.js v22/Express API, Expo SDK 57 React Native Mobile Client, TypeScript  
**Repository:** `s:\AI Application\IPO-Mint v1.0`

---

## 1. EXECUTIVE SUMMARY & VERIFIED MONOREPO STRUCTURE

IPO Mint v1.0 is an enterprise Indian IPO discovery, analysis, Grey Market Premium (GMP) intelligence, and subscription demand tracking platform.  
The workspace is organized as a pnpm monorepo using TypeScript with strict project boundary contracts:

```
s:\AI Application\IPO-Mint v1.0\
├── artifacts/
│   ├── api-server/         # Express 5.x REST API, Scraping Engines & Background Schedulers
│   ├── mobile/             # Expo SDK 57 / React Native iOS & Android application
│   ├── mockup-sandbox/     # Isolated component preview harness
│   └── public/             # Durable static assets & local logo CDN
├── lib/
│   ├── db/                 # Dual Drizzle ORM client (Neon HTTP + pg.Pool) & PostgreSQL Schemas
│   ├── api-spec/           # OpenAPI 3.0 specification schemas
│   ├── api-zod/            # Shared Zod validation contracts
│   └── api-client-react/   # TanStack Query v5 hooks & fetch client
├── docs/                   # Engineering audits, dependency graphs & bug registers
├── scripts/                # Repository maintenance & tooling
├── package.json            # Root workspace orchestrator
├── pnpm-workspace.yaml     # Monorepo package boundaries & catalog overrides
└── tsconfig.base.json      # Shared TypeScript base configuration
```

---

## 2. MOBILE APPLICATION ARCHITECTURAL MAPPING

### Layered Client-to-Backend Flow
$$\text{Screen (Expo Router)} \longrightarrow \text{Components} \longrightarrow \text{Custom Hooks / React Query} \longrightarrow \text{API Client (apiFetch / api-client-react)} \longrightarrow \text{Express API} \longrightarrow \text{PostgreSQL / Caches}$$

### Complete Screen-to-Database Mapping

| Screen / Route | File Path | Core Components | Hooks / State | API Endpoint | Backend Service / Handler | Database Tables Involved |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Home Screen** | `artifacts/mobile/app/(tabs)/index.tsx` | `IPOCard`, `FilterRow`, `LivePulse`, `IPOCardSkeleton`, `TopProgressBar` | `useListIpos()`, `useWatchlist()`, `useDrawer()`, `useIpoFilterSwipe()` | `GET /api/ipos` | `iposRouter.get("/")` via `loadIposFromDb()` + `batchFetchPrices()` | `ipos`, `companies`, `company_logos`, `subscriptions`, `ipo_reservations` |
| **IPO Detail** | `artifacts/mobile/app/ipo/[id].tsx` | `CompanyLogo`, `TimelineStep`, `GmpChart`, `SubscriptionBar`, `FinancialTable` | `useQuery(['ipo', id])`, `useQuery(['gmp-history', id])`, `useQuery(['sub-history', id])` | `GET /api/ipos/:id`<br>`GET /api/ipos/:id/gmp-history`<br>`GET /api/ipos/:id/subscription-history`<br>`GET /api/ipos/:id/financials`<br>`GET /api/ipos/:id/documents` | `iposRouter.get("/:id")`<br>`iposRouter.get("/:id/gmp-history")`<br>`iposRouter.get("/:id/subscription-history")`<br>`iposRouter.get("/:id/financials")`<br>`iposRouter.get("/:id/documents")` | `ipos`, `companies`, `company_logos`, `subscriptions`, `ipo_gmp_history`, `ipo_subscription_history`, `ipo_subscription_categories`, `ipo_financials`, `ipo_documents`, `ipo_reservations`, `ipo_lead_managers`, `ipo_promoters`, `ipo_issue_objects` |
| **Watchlist** | `artifacts/mobile/app/(tabs)/watchlist.tsx` | `WatchlistCard`, `EmptyState`, `SearchInput` | `useWatchlist()`, `useListIpos()` | `GET /api/auth/watchlist`<br>`POST /api/auth/watchlist/sync` | `authRouter.get("/auth/watchlist")`<br>`authRouter.post("/auth/watchlist/sync")` | `user_watchlist`, `ipos`, `companies`, `subscriptions` |
| **Allotment** | `artifacts/mobile/app/(tabs)/allotment.tsx` | `AllotmentCard`, `RegistrarDirectLink`, `PanSearchModal` | `useListIpos()`, `useState` | `GET /api/ipos` | `iposRouter.get("/")` | `ipos`, `companies`, `subscriptions` |
| **Market News** | `artifacts/mobile/app/(tabs)/news.tsx` | `NewsCard`, `CategoryChips` | `useListNews()` | `GET /api/ipos/news` | `iposRouter.get("/news")` -> `newsService.getNews()` | `news` |
| **Buybacks** | `artifacts/mobile/app/(tabs)/buybacks.tsx` | Redirect component | None | Redirects to `/` | N/A | None (Hidden from visible tab bar) |
| **Authentication** | `artifacts/mobile/app/login.tsx` | `PhoneInput`, `OtpModal`, `GoogleButton` | `useAuth()`, `AuthContext` | `POST /api/auth/send-otp`<br>`POST /api/auth/verify-otp`<br>`GET /api/auth/google` | `authRouter.post("/auth/send-otp")`<br>`authRouter.post("/auth/verify-otp")`<br>`authRouter.get("/auth/google")` | `users`, `otp_codes`, `user_activity` |

---

## 3. EXPRESS API ARCHITECTURAL & ROUTE AUDIT

### Middleware Pipeline (`artifacts/api-server/src/app.ts`)
1. **Pino HTTP Structured Logger:** Records duration, status code, method, sanitized URL.
2. **Helmet Security Headers:** Disables sniffing (`X-Content-Type-Options: nosniff`), clickjacking (`X-Frame-Options: DENY`), XSS filter, and enforces HSTS (180 days).
3. **HTTPS Redirection:** Enforces HTTPS in production mode based on `x-forwarded-proto`.
4. **CORS Policy:** Whitelists `http://localhost:8081`, `http://localhost:8082`, `http://localhost:19000`, `https://ipomint.pages.dev`, and passes mobile apps through.
5. **Rate Limiting:** Sliding-window per-IP limiter capped at 180 requests/minute.
6. **Body Parsers:** `express.json()`, `express.urlencoded({ extended: true })`.
7. **Static Asset Streaming:** `/public` mounted to `artifacts/public` for cached company logos.
8. **Admin Dashboard:** Served at `/admin` via `adminHtml.ts`.
9. **Global Error Sanitizer:** Intercepts unhandled errors, logs detailed metadata, and masks stack traces from public responses.

### Complete Registered Endpoint Inventory

| Method | Endpoint Path | Source Router File | Auth Requirement | Upstream Handler | Verified Response Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/healthz` | `health.ts` | None | Direct DB Ping `SELECT 1` | `200 { status: "ok", timestamp }` |
| `GET` | `/api/health` | `ipos.ts` | None | Aggregated provider telemetry | `200 { status, providers, uptime }` |
| `GET` | `/api/ipos` | `ipos.ts` | None | `loadIposFromDb()` + `batchFetchPrices()` | `200 Array<IpoRow>` |
| `GET` | `/api/ipos/debug` | `ipos.ts` | None | DB status summary & table counts | `200 { total, counts, list }` |
| `GET` | `/api/ipos/news` | `ipos.ts` | None | `newsService.getNews()` | `200 Array<NewsRow>` |
| `GET` | `/api/ipos/buybacks` | `ipos.ts` | None | In-memory curated buyback feed | `200 Array<BuybackRow>` |
| `GET` | `/api/ipos/backfill-logos` | `ipos.ts` | None | `logoCollector.backfillLogos()` | `200 { started: true }` |
| `GET` | `/api/ipos/backfill-logos-sync` | `ipos.ts` | None | `logoCollector.fetchLogoForCompany()` | `200 { results }` |
| `GET` | `/api/ipos/:id` | `ipos.ts` | None | Parallel multi-table join resolver | `200 IpoDetail` or `404 { success: false, error }` |
| `GET` | `/api/ipos/:id/gmp-history` | `ipos.ts` | None | `ipoGmpHistoryTable` ordered query | `200 Array<GmpHistoryRow>` |
| `GET` | `/api/ipos/:id/subscription-history` | `ipos.ts` | None | `ipoSubscriptionHistoryTable` query | `200 Array<SubscriptionHistoryRow>` |
| `GET` | `/api/ipos/:id/financials` | `ipos.ts` | None | `ipoFinancialsTable` query | `200 Array<FinancialRow>` |
| `GET` | `/api/ipos/:id/documents` | `ipos.ts` | None | `ipoDocumentsTable` query | `200 Array<DocumentRow>` |
| `GET` | `/api/ipos/:id/insights` | `ipos.ts` | None | Rule-based insight scoring engine | `200 { insights, score }` |
| `GET` | `/api/logo/files/:filename` | `logo.ts` | None | Local filesystem logo stream | `200 image/png` or `404` |
| `GET` | `/api/logo/company/:companyId` | `logo.ts` | None | Logo lookup by canonical company ID | `200 { logoUrl, source, verified }` |
| `GET` | `/api/logo/ipo/:ipoId` | `logo.ts` | None | Logo lookup by IPO ID | `200 { logoUrl, source, verified }` |
| `GET` | `/api/logo/cached/:domain` | `logo.ts` | None | Disk/memory cached logo lookup | `200 { logoUrl, source }` |
| `GET` | `/api/logo/:idOrDomain` | `logo.ts` | None | Unified fallback resolver | `200 { logoUrl }` |
| `POST` | `/api/auth/check-phone` | `auth.ts` | None | Validates phone format & user existence | `200 { exists, isRegistered }` |
| `POST` | `/api/auth/send-otp` | `auth.ts` | None | SMS / sandbox OTP dispatch | `200 { success: true }` |
| `POST` | `/api/auth/register-new` | `auth.ts` | None | User profile registration | `201 { token, user }` |
| `POST` | `/api/auth/verify-otp` | `auth.ts` | None | OTP validation & JWT generation | `200 { token, user }` |
| `GET` | `/api/auth/google` | `auth.ts` | None | Google OAuth flow redirect | `302 Redirect to Google` |
| `GET` | `/api/auth/google/callback` | `auth.ts` | None | Google OAuth token exchange | `302 Deep link redirect` |
| `GET` | `/api/auth/me` | `auth.ts` | `requireAuth` | JWT user identity retrieval | `200 UserProfile` |
| `POST` | `/api/auth/activity` | `auth.ts` | `requireAuth` | Client analytics & audit event logger | `200 { recorded: true }` |
| `GET` | `/api/auth/watchlist` | `auth.ts` | `requireAuth` | User watchlist retrieval | `200 Array<Ipo>` |
| `POST` | `/api/auth/watchlist/sync` | `auth.ts` | `requireAuth` | Watchlist differential state sync | `200 { synced: true }` |
| `GET` | `/api/admin/stats` | `admin.ts` | `requireAdmin` | Aggregated system telemetry | `200 AdminStats` |
| `GET` | `/api/admin/users` | `admin.ts` | `requireAdmin` | User directory with pagination | `200 { users, total }` |
| `GET` | `/api/admin/sebi-health` | `admin.ts` | Internal | Regulatory document extraction status | `200 SebiHealth` |
| `GET` | `/api/admin/logos/health` | `admin.ts` | Internal | Canonical logo coverage metrics | `200 LogoHealth` |

### Architectural Defect: Misplaced & Duplicate Routes in `ipos.ts`
- In `artifacts/api-server/src/routes/ipos.ts`, the following admin endpoints were mistakenly added:
  - `GET /admin/logos/health` (Mounted at `/api/ipos/admin/logos/health`)
  - `GET /admin/logos/unresolved` (Mounted at `/api/ipos/admin/logos/unresolved`)
  - `GET /admin/logos/manual-review` (Mounted at `/api/ipos/admin/logos/manual-review`)
  - `GET /admin/company-domains/health` (Mounted at `/api/ipos/admin/company-domains/health`)
- These conflict with `adminRouter` (`/api/admin/...`), calculate metrics with divergent algorithms, and clutter the public IPO router.

---

## 4. DATA INGESTION PIPELINES & PROVIDER HEALTH

```
[External Sources: IPOWatch, SEBI, Exchanges, InvestorGain]
                            │
                            ▼
                    [HTTP Fetch Layer]
   (With AbortSignal.timeout, Impersonated Headers, Retry Logic)
                            │
                            ▼
              [HTML / JSON Parser & Extraction]
       (Cheerio DOM traversal, Regex normalizer, Text sanitization)
                            │
                            ▼
                 [Identity Matching Engine]
   (Normalized Legal Name → Canonical Company ID → Entity Validator)
                            │
                            ▼
             [PostgreSQL ACID Transaction Layer]
    (withTransaction via pg.Pool: ipos, subscriptions, history tables)
                            │
                            ▼
             [Cache Invalidation Subsystem]
     (clearIpoCache() → React Query background sync on mobile)
```

### Ingestion Provider Audit Matrix

| Provider | File | Status | Root Cause & Real Behavior |
| :--- | :--- | :--- | :--- |
| **IPOWatch (Core IPOs)** | `ipowatchCollector.ts` | **HEALTHY** | Scrapes `/upcoming-ipo/` and `/sme-ipo/` using dynamic table header indexing (`colIdx`). Successfully parsed 557 raw observations. |
| **IPOWatch (Live GMP)** | `gmpCollector.ts` | **RECOVERABLE** | Code was calling obsolete URL `https://www.ipowatch.in/ipo-gmp-top-listed-ipo-gmp/`. Discovered active live endpoint `https://ipowatch.in/ipo-grey-market-premium-latest-ipo-gmp/` (Status 200, 47+ live entries). |
| **IPOSmart (SME)** | `iposmartCollector.ts` | **DEFUNCT** | Domain `www.iposmart.in` returns DNS `ENOTFOUND`. Unhandled retries block background cascade for up to 30s. Requires fail-fast bypass. |
| **NSE India (Official)** | `nseCollector.ts` | **DEFUNCT** | Endpoint `/api/allIpo` returned HTTP 404 (deprecated by exchange). |
| **BSE India (Official)** | `bseCollector.ts` | **BLOCKED** | Fails with `TypeError: fetch failed: redirect count exceeded` due to Cloudflare bot challenge redirect loops. |
| **Chittorgarh** | `chittorgarhCollector.ts` | **BLOCKED** | TLS connection resets (`read ECONNRESET`) and HTTP 404 on report paths. |
| **SEBI Prospectuses** | `SebiProspectusParser.ts` | **OPERATIONAL** | Extracts official filings and RHP documents. |

---

## 5. BACKGROUND PROCESSING & DISTRIBUTED LOCKS

### Concurrency & Fencing Leases (`artifacts/api-server/src/lib/jobLock.ts`)
- Distributed PostgreSQL lease locks managed via `job_locks` table.
- Each worker acquires lease with `withJobLock(jobName, fn)`:
  - Generates unique `owner_token` (UUID).
  - Increments `fencing_token` for strong optimistic concurrency.
  - Heartbeat timer automatically renews lease every 10 seconds.
  - Stale leases expire after 30 seconds of worker inactivity.

### Active Scheduled Tasks (`artifacts/api-server/src/index.ts`)

| Job Name | Schedule | Concurrency Lock | Upstream Function | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `ipo_aggregator` | Every 5 minutes | `withJobLock("ipo_aggregator")` | `syncAndClear()` -> `runAggregator()` | Scrapes live catalog, dedups records, updates statuses. |
| `gmp_collector` | Every 15 minutes | `withJobLock("gmp_collector")` | `runGmpUpdate()` -> `updateGmpForActiveIpos()` | Ingests latest premium figures into `ipo_gmp_history`. |
| `subscription_collector` | Every 10 minutes | `withJobLock("subscription_collector")` | `runSubscriptionRefresh()` | Refreshes bidding multiples into `subscriptions` & history. |
| `news_scheduler` | Every 30 minutes | Standalone timer | `startNewsScheduler()` | Collects market announcements into `news`. |
| `logo_collector` | Every 60 minutes | Standalone timer | `startLogoScheduler()` | Backfills unverified company logos and validates domains. |

---

## 6. POSTGRESQL DATABASE CATALOG & LIVE METRICS (NEON PROD)

### Live Query Verification (Executed October 17, 2026)

| Table Name | Live Row Count | Primary Key | Description & Integrity Status |
| :--- | :--- | :--- | :--- |
| `ipos` | **290** | `id (TEXT)` | Master IPO records: 254 `upcoming`, 36 `closed`, 0 `live`. |
| `companies` | **568** | `id (TEXT)` | Canonical company records: 260 have domains, **12 domain_verified = true**. |
| `company_logos` | **705** | `id (TEXT)` | Logo records: **12 verified**, 693 pending/fallback initials. |
| `subscriptions` | **290** | `ipo_id (TEXT)` | Current subscription demand snapshot per IPO. |
| `ipo_subscription_history` | **26** | `id (TEXT)` | Day-by-day bidding progress (last captured August 30, 2026). |
| `ipo_subscription_categories`| **18** | `id (TEXT)` | Category breakdown (Retail, QIB, NII). |
| `ipo_gmp_history` | **334** | `id (TEXT)` | Historical GMP trend points (last captured August 29-30, 2026). |
| `ipo_financials` | **0** | `id (TEXT)` | **EMPTY TABLE** — fundamental financial ratios not yet extracted. |
| `ipo_documents` | **45** | `id (TEXT)` | SEBI filings: 30 DRHP, 9 RHP, 4 ANCHOR_NOTICE, 1 PROSPECTUS, 1 UDRHP. |
| `ipo_reservations` | **842** | `id (TEXT)` | Verified retail, QIB, and NII quota percentages. |
| `news` | **4** | `id (TEXT)` | Market news headlines. |
| `users` | **1** | `id (TEXT)` | Registered user profile. |
| `user_activity` | **9** | `id (TEXT)` | Audit telemetry events. |
| `user_watchlist` | **0** | `id (TEXT)` | Saved watchlist items. |
| `otp_codes` | **6** | `id (TEXT)` | One-time authentication tokens. |
| `sync_logs` | **58** | `id (SERIAL)` | Background scraper audit history. |
| `job_locks` | **6** | `job_name (TEXT)` | Distributed fencing leases. |
| `company_domain_history` | **333** | `id (TEXT)` | Audit trail of domain verification transitions. |
| `company_domain_candidates`| **36** | `id (TEXT)` | Candidate web domains pending verification. |
| `ipo_source_data` | **5,574** | `id (TEXT)` | Raw unmerged provider attributes. |

---

## 7. SUMMARY OF ARCHITECTURAL DEFECTS IDENTIFIED

1. **GMP Stall (P1):** `gmpCollector.ts` fetches outdated URL `https://www.ipowatch.in/ipo-gmp-top-listed-ipo-gmp/`. Active URL is `https://ipowatch.in/ipo-grey-market-premium-latest-ipo-gmp/`.
2. **Defunct SME Collector (P1):** `iposmartCollector.ts` connects to unresolvable domain `www.iposmart.in`, stalling sync cascade.
3. **Exchange Scraper Blockade (P1):** NSE `/api/allIpo` returns 404; BSE fails on Cloudflare redirect loop.
4. **Duplicate API Routes (P2):** Misplaced `/admin/logos/health` and other admin routes in `ipos.ts` conflict with `admin.ts`.
5. **Mobile Network Fallback Discrepancy (P1):** `_layout.tsx` hardcoded `10.38.163.43:5000` while `apiFetch.ts` hardcoded `10.118.133.43:5000`.
6. **Zero Financials Ingestion (P2):** `ipo_financials` table contains 0 records because no parser maps RHP balance sheets to the table.
7. **N+1 Database Queries in Ingestion (P2):** `upsertIpos` runs 12 roundtrips sequentially per IPO across 290 items.
8. **TypeScript Compiler Schema Drift in Scripts (P3):** 15+ scripts in `artifacts/api-server/src/scripts` reference deprecated schema columns (`logoConfidence`, `domainVerified` on `iposTable`).
