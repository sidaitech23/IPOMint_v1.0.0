/**
 * Normalizes a raw domain or website URL string down to its canonical domain format.
 * Removes protocols, www, paths, query parameters, fragments, and trailing slashes.
 */
export function normalizeDomain(rawDomain: string | null | undefined): string {
  if (!rawDomain) return "";
  
  let cleaned = rawDomain.trim().toLowerCase();
  
  // Remove protocol and subdomains
  cleaned = cleaned.replace(/^(https?:\/\/)?(www\.)?/, "");
  
  // Extract hostname part before path, query, hash, or ports
  cleaned = cleaned.split("/")[0];
  cleaned = cleaned.split("?")[0];
  cleaned = cleaned.split("#")[0];
  cleaned = cleaned.split(":")[0];
  
  return cleaned;
}

/**
 * List of known non-company / aggregator / registrar / exchange / BRLM / auditor / legal domains to block.
 * An issuer's official website must NEVER be any of these institutions.
 */
export const BLOCKED_DOMAINS = new Set([
  // Exchanges & Regulators
  "nseindia.com",
  "bseindia.com",
  "sebi.gov.in",
  "mca.gov.in",
  "rbi.org.in",

  // Depositories
  "nsdl.co.in",
  "cdslindia.com",

  // IPO Registrars
  "kfintech.com",
  "linkintime.co.in",
  "bigshareonline.com",
  "cameoindia.com",
  "skylinerta.com",
  "masserv.com",
  "purvashare.com",
  "integratedindia.in",
  "maheshwaridatamatics.com",
  "beetalfinancial.com",
  "alankit.com",
  "sarthakglobal.com",
  "datasoftonline.com",
  "adityagroup.com",
  "cbmsl.com",

  // Lead Managers / Merchant Bankers / BRLMs
  "kotak.com",
  "kotaksecurities.com",
  "axisbank.com",
  "axiscapital.co.in",
  "icicisecurities.com",
  "icicibank.com",
  "jmfl.com",
  "sbicaps.com",
  "damcapital.in",
  "iiflcap.com",
  "edelweissfin.com",
  "ambit.co",
  "motilaloswal.com",
  "nomuraholdings.com",
  "morganstanley.com",
  "goldmansachs.com",
  "jpmorgan.com",
  "citigroup.com",
  "jefferies.com",
  "hsbc.co.in",
  "clsa.com",
  "gyrfinancial.com",
  "shreni.in",
  "beelinecapital.in",
  "pantocapital.com",
  "narnolia.com",
  "swastika.co.in",
  "hemsecurities.com",
  "holaniconsultants.co.in",
  "holani.in",
  "fasttrackfin.com",
  "beeline.net.in",
  "horizon.in",
  "expertglobal.in",
  "khambattasecurities.com",
  "choiceindia.com",
  "marwadionline.com",
  "sarthi.in",
  "shareindia.com",

  // Auditors / Legal Advisers
  "ey.com",
  "pwc.in",
  "pwc.com",
  "deloitte.com",
  "kpmg.com",
  "bdo.in",
  "grantthornton.in",
  "cyrilshroff.com",
  "shardulamarchand.com",
  "khaitanco.com",
  "trilegal.com",
  "azbpartners.com",
  "jsalaw.com",

  // IPO Aggregators / Financial Portals / Brokers
  "groww.in",
  "chittorgarh.com",
  "ipoji.com",
  "investorgain.com",
  "moneycontrol.com",
  "ipowatch.in",
  "zerodha.com",
  "upstox.com",
  "angelone.in",
  "5paisa.com",
  "livemint.com",
  "economictimes.indiatimes.com",
  "financialexpress.com",
  "ndtvprofit.com",
  "cnbctv18.com",

  // Generic / Social / Domain Registrars
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "twitter.com",
  "x.com",
  "youtube.com",
  "wikipedia.org",
  "godaddy.com",
  "namecheap.com",
  "sedo.com",
  "dan.com",
  "gmail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com"
]);

export function extractCleanDomain(urlOrString: string | null | undefined): string | null {
  if (!urlOrString) return null;
  const norm = normalizeDomain(urlOrString);
  return validateDomain(norm) ? norm : null;
}

export function isPublicOrAggregatorDomain(domain: string | null | undefined): boolean {
  if (!domain) return true;
  const norm = normalizeDomain(domain);
  return BLOCKED_DOMAINS.has(norm);
}

/**
 * Validates whether a normalized string matches a standard domain structure and is NOT blocked.
 */
export function validateDomain(domain: string | null | undefined): boolean {
  if (!domain) return false;
  const norm = normalizeDomain(domain);
  if (!norm) return false;

  const domainRegex = /^[a-zA-Z0-9][a-zA-Z0-9-]*[a-zA-Z0-9](\.[a-zA-Z]{2,})+$/;
  
  if (norm.includes("/") || norm.includes("?") || norm.includes(" ")) {
    return false;
  }

  if (BLOCKED_DOMAINS.has(norm)) {
    return false;
  }
  
  return domainRegex.test(norm);
}

/**
 * Normalizes a company name specifically for domain discovery and matching.
 * Strips noise words: IPO, Limited, Ltd, Private, Pvt, Public Issue, Corp, etc.
 */
export function normalizeCompanyName(name: string | null | undefined): string {
  if (!name) return "";
  
  return name
    .toLowerCase()
    .replace(/\b(ipo|public issue|limited|ltd|private|pvt|india|corporation|corp|co|company|industries|finance|financial|services|solutions|holdings|group|technologies|tech|systems|infra|infrastructure)\b/gi, "")
    .replace(/[^a-z0-9]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Checks if a domain slug is an authentic abbreviation or token subsequence of a company name
 * (e.g. "M. K. Sons Fine Jewels" -> "mkjewels", "Bombay Coated and Special Steels" -> "bcsspl").
 */
export function isAbbreviationOrSlugMatch(companyName: string, domainSlug: string): boolean {
  if (!companyName || !domainSlug) return false;
  const clean = companyName.toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const STOP = new Set(["limited", "ltd", "private", "pvt", "company", "corp", "corporation", "industries", "industry", "services", "solutions"]);
  const tokens = clean.split(/\s+/).filter(t => t.length > 0 && !STOP.has(t));
  if (tokens.length === 0) return false;

  const fullConcat = tokens.join("");
  if (fullConcat === domainSlug || fullConcat.includes(domainSlug) || domainSlug.includes(fullConcat)) {
    return true;
  }

  // Check ordered token or initial subsequence: e.g. ["m", "k", "sons", "fine", "jewels"] -> "mkjewels"
  let pos = 0;
  let matchedTokens = 0;
  for (const token of tokens) {
    if (domainSlug.startsWith(token, pos)) {
      pos += token.length;
      matchedTokens++;
    } else if (token.length > 1 && domainSlug.startsWith(token[0], pos)) {
      pos += 1;
      matchedTokens++;
    }
    if (pos === domainSlug.length) break;
  }
  if (pos === domainSlug.length && matchedTokens >= 2) {
    return true;
  }

  return false;
}

/**
 * Derives a candidate domain name from a company name.
 /**
 * [DISABLED AS CANONICAL FALLBACK]
 * Guessed domain derivation is disabled in production to prevent wrong domains
 * (e.g. raysofbelief.com or deepajewellers.com) from becoming canonical.
 */
export function deriveDomainFromCompanyName(_name: string | null | undefined): string | null {
  return null;
}

export interface DomainVerificationResult {
  domain: string | null;
  verified: boolean;
  confidence: number;
  source: string;
  reason?: string;
}

/**
 * Verifies domain ownership confidence score based on company legal entity matching.
 * Returns confidence score (0-100). Verified if confidence >= 85.
 */
export async function verifyCompanyDomainWithScore(
  companyName: string,
  candidateDomain: string | null | undefined,
  isCuratedManual: boolean = false
): Promise<DomainVerificationResult> {
  if (!candidateDomain) {
    return { domain: null, verified: false, confidence: 0, source: "none", reason: "Missing domain" };
  }

  const norm = normalizeDomain(candidateDomain);
  if (!validateDomain(norm)) {
    return { domain: null, verified: false, confidence: 0, source: "rejected", reason: "Blocked or malformed domain" };
  }

  // Curated manual mapping domain receives +95 confidence
  if (isCuratedManual) {
    return { domain: norm, verified: true, confidence: 95, source: "curated_map" };
  }

  let score = 0;
  const cleanComp = normalizeCompanyName(companyName);

  // Score 1: Domain name contains core company name words
  const domainParts = norm.split(".")[0];
  if (cleanComp && domainParts.includes(cleanComp.replace(/\s+/g, ""))) {
    score += 40;
  } else if (cleanComp && cleanComp.split(" ").some((w) => w.length > 3 && domainParts.includes(w))) {
    score += 25;
  }

  // Score 2: HTTP probe homepage check
  try {
    const res = await fetch(`https://${norm}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(5000),
    });

    if (res.ok) {
      score += 15;
      const html = await res.text();
      const htmlLower = html.toLowerCase();
      const firstWord = cleanComp.split(" ")[0];

      if (firstWord && htmlLower.includes(firstWord)) {
        score += 15;
      }
      if (htmlLower.includes("investor") || htmlLower.includes("about us") || htmlLower.includes("corporate")) {
        score += 10;
      }
    }
  } catch {
    score -= 20;
  }

  // Network probe alone NEVER proves company identity or verifies a canonical domain without regulatory proof
  const confidence = Math.min(75, Math.max(0, score));
  const verified = false;

  return {
    domain: norm,
    verified,
    confidence,
    source: "candidate_discovery",
    reason: "Unverified candidate: HTTP probe alone does not prove regulatory issuer identity",
  };
}

/**
 * Calculates clean initials for a company name (maximum 2 characters),
 * stripping legal entity suffixes. Never returns generic "IP".
 * Examples:
 *   "Deepa Jewellers" -> "DJ"
 *   "Rays of Belief"  -> "RB"
 *   "Purple Style Labs" -> "PS"
 *   "ABC Industries"  -> "AI"
 */
export function getCompanyInitials(companyName: string | null | undefined): string {
  if (!companyName || typeof companyName !== "string") return "CO";
  
  // Strip legal suffixes
  const cleaned = companyName
    .replace(/\b(limited|ltd|private|pvt|ipo|inc|corp|corporation|holdings|group|co|company|public issue)\b/gi, "")
    .replace(/[^a-zA-Z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
    
  if (!cleaned) {
    const fallback = companyName.replace(/[^a-zA-Z0-9]/g, "");
    return fallback.slice(0, 2).toUpperCase() || "CO";
  }
  
  const words = cleaned.split(" ").filter(Boolean);
  const STOP_WORDS = new Set(["of", "and", "the", "in", "for", "at", "by", "to", "a", "an"]);
  const significantWords = words.filter(w => !STOP_WORDS.has(w.toLowerCase()));
  const effectiveWords = significantWords.length >= 2 ? significantWords : words;

  if (effectiveWords.length >= 2) {
    return (effectiveWords[0].charAt(0) + effectiveWords[1].charAt(0)).toUpperCase();
  }
  
  return cleaned.slice(0, 2).toUpperCase();
}

/**
 * Computes confidence score strictly based on verifiable evidence.
 * First 5 characters or substring matches no longer grant false >=85 confidence.
 */
export function computeConfidenceScore(companyName: string, matchName?: string | null, domain?: string | null): number {
  if (!domain) return 0;
  const cleanComp = normalizeCompanyName(companyName).replace(/[^a-z0-9]/g, "");
  const cleanDom = domain.toLowerCase().replace(/[^a-z0-9]/g, "").split(".")[0];
  if (!cleanComp || !cleanDom) return 0;

  // Exact matching of core normalized name
  if (cleanComp === cleanDom) {
    return 80;
  }
  if (cleanComp.includes(cleanDom) || cleanDom.includes(cleanComp)) {
    return 60;
  }
  return 30;
}
