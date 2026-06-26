---
name: IPO Mint live pipeline constraint
description: Why Indian IPO live data doesn't work from cloud servers and the only viable solution
---

## The constraint

ALL Indian IPO data providers block cloud/datacenter IPs:
- NSE API (`nseindia.com/api/*`) — 404
- BSE API — redirect loop
- Chittorgarh — non-200 (bot protection)
- Groww — blocked (CDN/bot check)
- Moneycontrol — 503/404
- NSE Archives CSV — 404

This is Cloudflare + TLS fingerprint bot protection — it's infrastructure-level, not a code problem.

## The only viable free solution

**Finnhub** (`finnhub.io`) — a proper REST API designed for server access:
- Free tier: 60 calls/minute, no credit card
- Works from any cloud server (Replit, Render, Railway, VPS)
- Endpoint: `GET https://finnhub.io/api/v1/calendar/ipo?from=&to=&token=`
- Requires: `FINNHUB_TOKEN` environment variable

**Why:** Finnhub is not a scraper — it's a licensed financial data provider with proper API authentication. No bot protection.

**Limitation:** Finnhub IPO data for India is missing: lot size, close date, listing date, GMP, subscription (retail/QIB/NII).

## Architecture (post-cleanup)

- DB starts empty — no seed records
- `clearSeedData()` runs on every sync and deletes known seeded IDs
- `pruneRemovedEntries()` runs after every successful sync — deletes non-listed entries not in latest live result
- If all providers fail → DB retains last successfully-synced records (NOT seed data)
- Health endpoint: `status: "no_provider"` when FINNHUB_TOKEN not set

## Seeded IDs (now deleted)

Real IPOs that were hardcoded as seed data (now removed from DB and code):
swiggy, hyundai, waaree, bajajhfl, ixigo, emcure, awfis, ather-energy,
ntpcgreen, tata-capital, zepto, boat, sagility

Fictional IDs (permanently blocked):
oyo-hotels, navi-tech, moksha8-pharma, physics-wallah, bluestone-co,
pine-labs, groww, meesho, rajsree-elec, orion-infra, vedic-agro

**Why:** These were hardcoded in SEED_IPOS in ipoAggregator.ts and upserted on every sync,
making the DB look populated when all live providers were failing. User removed them to ensure
honest empty state until a real live provider is configured.
