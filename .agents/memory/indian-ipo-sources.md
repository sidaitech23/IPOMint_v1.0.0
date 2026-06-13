---
name: Indian IPO Data Sources
description: Which data sources work/fail for fetching Indian IPO data server-side from Replit
---

## Working sources
- Yahoo Finance `query1.finance.yahoo.com/v8/finance/chart/SYMBOL.NS` — live stock prices
- Livemint RSS `livemint.com/rss/markets` and `/rss/companies` — news
- Economic Times live blogs — scraped HTML returns real IPO details (price band, dates, subscription)

## Blocked sources
- NSE API `nseindia.com/api/*` — 403 Cloudflare block from cloud IPs
- BSE API `api.bseindia.com` — blocked
- Chittorgarh — JS-rendered via RSC, actual IPO data not in server HTML
- Investorgain — JS-rendered table
- IPOMatrix — JS-rendered

## Verified Yahoo Finance .NS symbols
TATACAP.NS, PINELABS.NS, GROWW.NS, MEESHO.NS, SWIGGY.NS, HYUNDAI.NS,
WAAREEENER.NS, BAJAJHFL.NS, SAGILITY.NS, NTPCGREEN.NS, IXIGO.NS,
EMCURE.NS, AWFIS.NS, AFCONS.NS — NSDL uses .BO suffix

## Architecture decision
Free server-side Indian IPO subscription data is unavailable.
Solution: curated real IPO database (verified from ET live blogs) + Yahoo Finance for live prices.
Status computed from actual historical dates. Subscription data from final BSE filings for closed IPOs; S-curve simulation for live ones.
When updating IPO data: verify price bands/dates from ET live blog pages; verify tickers on Yahoo Finance.
