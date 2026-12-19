# IPO MINT v1.0 — APPLICATION DEPENDENCY GRAPH

**Date:** October 17, 2026  
**File:** `docs/DEPENDENCY_MAP.md`  
**System:** IPO Mint Production Ecosystem (React Native Mobile + Express API + PostgreSQL)

---

## 1. FEATURE DEPENDENCY CHAINS

### Feature 1: Live & Upcoming IPO Listing & Discovery
1. **Entry Point:** Mobile User opens App or selects "Upcoming" / "Live" / "Closed" / "Listed" tabs.
2. **Calling Component / Function:** `artifacts/mobile/app/(tabs)/index.tsx` (`DashboardScreen`), executing `useListIpos()` hook generated in `lib/api-client-react/src/generated/api.ts`.
3. **API Route:** `GET /api/ipos` defined in `artifacts/api-server/src/routes/ipos.ts`.
4. **Service Handler:** `iposRouter.get("/")` handler calling `loadIposFromDb()` + `batchFetchPrices(ids)`.
5. **Repository / Model:** `lib/db/src/schema/index.ts` mapping `iposTable`, `subscriptionsTable`, `companiesTable`, `companyLogosTable`, `listingsTable`, `ipoReservationsTable`.
6. **Database Tables:** `ipos` (left joined with `subscriptions`, `listings`, `companies`).
7. **External Data Provider:** IPOWatch (`artifacts/api-server/src/collectors/ipowatchCollector.ts`), Yahoo Finance (`fetchYahooPrice` for listed quotes).
8. **Cache Layer:**
   - Server-side in-memory `ipoCache` (`artifacts/api-server/src/routes/ipos.ts`) with invalidation via `clearIpoCache()`.
   - Client-side TanStack React Query cache (`staleTime: 3 * 60 * 1000`, `refetchInterval: 5 * 60 * 1000`).
   - Local device fallback: `AsyncStorage.getItem("ipo_cache_mainboard")`.
9. **Failure Handling:** Returns cached server data if DB read errors; client gracefully falls back to `AsyncStorage` cached rows if offline or network error; zero placeholder fabrication.
10. **User-Visible Impact:** Cards rendered via `artifacts/mobile/components/IPOCard.tsx` showing company initials or verified logo, price band, lot size, dates, live GMP badge, and issue size.

---

### Feature 2: Comprehensive IPO Detail Screen
1. **Entry Point:** Mobile User taps an IPO card in Home or Watchlist.
2. **Calling Component / Function:** `artifacts/mobile/app/ipo/[id].tsx` (`IpoDetailScreen`), dispatching parallel queries:
   - `useQuery({ queryKey: ["ipo", id], queryFn: () => apiGet('/ipos/' + id) })`
   - `useQuery({ queryKey: ["gmp-history", id], queryFn: () => apiGet('/ipos/' + id + '/gmp-history') })`
   - `useQuery({ queryKey: ["subscription-history", id], queryFn: () => apiGet('/ipos/' + id + '/subscription-history') })`
   - `useQuery({ queryKey: ["financials", id], queryFn: () => apiGet('/ipos/' + id + '/financials') })`
   - `useQuery({ queryKey: ["documents", id], queryFn: () => apiGet('/ipos/' + id + '/documents') })`
3. **API Route:** `GET /api/ipos/:id` and sub-resources in `artifacts/api-server/src/routes/ipos.ts`.
4. **Service Handler:** Multi-table parallel resolver combining company canonical profile, registrar info, allotment dates, documents, and quotas.
5. **Repository / Database:** `ipos`, `companies`, `company_logos`, `subscriptions`, `ipo_financials`, `ipo_documents`, `ipo_reservations`, `ipo_lead_managers`, `ipo_promoters`, `ipo_issue_objects`.
6. **External Data Provider:** SEBI Edgar/Prospectus records (`artifacts/api-server/src/services/SebiProspectusParser.ts`).
7. **Cache Layer:** TanStack Query cache in client.
8. **Failure Handling:** If ID is missing/invalid, returns 404 `{ success: false, error: "IPO not found" }`; client renders `ErrorFallback.tsx` with a return button.
9. **User-Visible Impact:** Timeline stepper, issue details, quota reservation breakdown, document links (DRHP/RHP), and promoter shareholdings.

---

### Feature 3: Live Grey Market Premium (GMP) Tracking & Trend
1. **Entry Point:** User views GMP badge on `IPOCard` or inspects GMP trend chart on `IpoDetailScreen`.
2. **Calling Component / Function:** `artifacts/mobile/app/ipo/[id].tsx` invoking `useQuery(['gmp-history', id])`.
3. **API Route:** `GET /api/ipos/:id/gmp-history` in `artifacts/api-server/src/routes/ipos.ts`.
4. **Service Handler:** `artifacts/api-server/src/collectors/gmpCollector.ts` (`updateGmpForActiveIpos`).
5. **Repository / Database:** `lib/db/src/schema/index.ts` `ipoGmpHistoryTable`.
6. **Database Table:** `ipo_gmp_history`.
7. **External Data Provider:** IPOWatch live GMP table (`https://ipowatch.in/ipo-grey-market-premium-latest-ipo-gmp/`).
8. **Cache Layer:** Chronological snapshot logging indexed by `(ipo_id, recorded_at)`.
9. **Failure Handling:** If no GMP has been announced, returns `[]` and master `gmp` remains `null`; UI displays neutral "TBA / NA" badge instead of fabricated ₹0.
10. **User-Visible Impact:** Clean line chart showing premium trend over time, estimated listing price, and percentage gain.

---

### Feature 4: Subscription Demand Tracking & Category Allocation
1. **Entry Point:** User selects "Subscription" tab on `IpoDetailScreen`.
2. **Calling Component / Function:** `artifacts/mobile/app/ipo/[id].tsx` calling `GET /api/ipos/:id/subscription-history`.
3. **API Route:** `GET /api/ipos/:id/subscription-history` in `artifacts/api-server/src/routes/ipos.ts`.
4. **Service Handler:** `artifacts/api-server/src/collectors/subscriptionCollector.ts` (`refreshAllSubscriptions`).
5. **Repository / Database:** `ipoSubscriptionHistoryTable` and `ipoSubscriptionCategoriesTable`.
6. **Database Table:** `subscriptions`, `ipo_subscription_history`, `ipo_subscription_categories`.
7. **External Data Provider:** NSE/BSE official exchange feeds & financial aggregator.
8. **Cache Layer:** Snapshots persisted with `day_number` and `captured_at`.
9. **Failure Handling:** Preserves existing numbers for closed IPOs without wiping; null categories remain null without coercion to zero.
10. **User-Visible Impact:** Subscription progress bars broken down by Retail, QIB, and NII (bNII / sNII).

---

### Feature 5: Company Identity, Domain Verification & Logo Pipeline
1. **Entry Point:** Rendering of `artifacts/mobile/components/CompanyLogo.tsx` inside `IPOCard.tsx` or `IpoDetailScreen`.
2. **Calling Component / Function:** `CompanyLogo` component loading `logoUrl` with graceful error fallback to initials badge (`logoColor`, `logoInitial`).
3. **API Route:** Direct CDN URL or local static stream `GET /api/logo/files/:filename` (`artifacts/api-server/src/routes/logo.ts`).
4. **Service:** `artifacts/api-server/src/services/CompanyDomainResolver.ts` & `artifacts/api-server/src/collectors/logoCollector.ts`.
5. **Repository:** `companyRepository.ts` executing atomic transactions via `withTransaction()` in `@workspace/db`.
6. **Database Tables:** `companies`, `company_logos`, `company_domain_history`, `company_domain_candidates`.
7. **External Data Provider:** SEBI RHP issuer corporate details, Logo.dev, Brandfetch.
8. **Cache Layer:** Local durable disk storage (`artifacts/public/logos/*.png`).
9. **Failure Handling:** Only verified domains or manual overrides display remote logos; unverified issuers display deterministic initials badge with accessible contrast palette.
10. **User-Visible Impact:** 100% clean logo display with zero broken image icons.

---

### Feature 6: Distributed Schedulers & Auto-Sync
1. **Entry Point:** Server background timer initiated on boot in `artifacts/api-server/src/index.ts`.
2. **Calling Function:** `syncAndClear()`, `runGmpUpdate()`, `runSubscriptionRefresh()`, `startNewsScheduler()`, `startLogoScheduler()`.
3. **API Route:** Triggered internally by interval timers or on-demand via `/admin/sync`.
4. **Service Handler:** `withJobLock(jobName, fn)` in `artifacts/api-server/src/lib/jobLock.ts`.
5. **Repository:** PostgreSQL distributed lease manager.
6. **Database Table:** `job_locks`, `sync_logs`.
7. **External Data Provider:** IPOWatch, SEBI Edgar.
8. **Cache Layer:** In-memory `clearIpoCache()`.
9. **Failure Handling:** Lease lock prevents multiple node processes from colliding; heartbeat timeout (30s) auto-releases locks if a process terminates abruptly.
10. **User-Visible Impact:** Always fresh catalog without manual server restarts.

---

### Feature 7: Watchlist Synchronization
1. **Entry Point:** User taps bookmark/heart icon on IPO card or detail screen.
2. **Calling Component / Function:** `artifacts/mobile/context/WatchlistContext.tsx` invoking `apiPost("/auth/watchlist/sync", ...)`.
3. **API Route:** `POST /api/auth/watchlist/sync` and `GET /api/auth/watchlist` in `artifacts/api-server/src/routes/auth.ts`.
4. **Service:** `artifacts/api-server/src/services/authService.ts`.
5. **Repository:** `@workspace/db` `userWatchlistTable`.
6. **Database Table:** `user_watchlist`, `users`.
7. **External Data Provider:** N/A.
8. **Cache Layer:** Device `AsyncStorage` + server-side PostgreSQL persistence.
9. **Failure Handling:** Offline changes queued locally and reconciled on next successful connection.
10. **User-Visible Impact:** Synchronized watchlists across user devices.
