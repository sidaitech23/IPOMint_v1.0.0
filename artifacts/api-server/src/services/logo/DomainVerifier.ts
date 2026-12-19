import * as cheerio from "cheerio";
import { normalizeDomain, validateDomain, normalizeCompanyName } from "./domainUtils";
import { logger } from "../../lib/logger";

export interface DomainVerificationResult {
  domain: string;
  valid: boolean;
  confidenceScore: number;
  status: "verified" | "manual_review" | "rejected";
  reason: string;
}

export async function verifyCompanyDomain(
  companyName: string,
  candidateDomain: string | null,
  rhpUrl?: string | null
): Promise<DomainVerificationResult> {
  if (!candidateDomain) {
    return {
      domain: "",
      valid: false,
      confidenceScore: 0,
      status: "rejected",
      reason: "No candidate domain provided",
    };
  }

  const normDomain = normalizeDomain(candidateDomain);
  if (!validateDomain(normDomain)) {
    return {
      domain: normDomain,
      valid: false,
      confidenceScore: 0,
      status: "rejected",
      reason: "Invalid domain format",
    };
  }

  // Reject known aggregator, exchange, or registrar domains (-100)
  const forbiddenDomains = [
    "kfintech.com", "linkintime.co.in", "bigshareonline.com", "cameoindia.com",
    "nseindia.com", "bseindia.com", "sebi.gov.in",
    "groww.in", "chittorgarh.com", "ipoji.com", "investorgain.com", "ipowatch.in", "moneycontrol.com",
    "facebook.com", "linkedin.com", "twitter.com", "instagram.com"
  ];

  if (forbiddenDomains.some(f => normDomain.includes(f))) {
    return {
      domain: normDomain,
      valid: false,
      confidenceScore: -100,
      status: "rejected",
      reason: "Domain belongs to aggregator, registrar, or exchange",
    };
  }

  let score = 0;
  const reasons: string[] = [];

  // Check if domain keyword matches clean company name
  const cleanCompName = normalizeCompanyName(companyName);
  const compTokens = cleanCompName.split(" ").filter(t => t.length > 2);
  const domainKeyword = normDomain.split(".")[0].toLowerCase();

  const matchedTokens = compTokens.filter(t => domainKeyword.includes(t) || t.includes(domainKeyword));
  if (matchedTokens.length > 0) {
    score += 35;
    reasons.push(`Domain contains company keyword (${matchedTokens.join(", ")})`);
  }

  // Try fetching site homepage to verify legal identity
  try {
    const siteUrl = `https://${normDomain}`;
    const res = await fetch(siteUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Accept": "text/html"
      },
      signal: AbortSignal.timeout(5000),
    });

    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      const pageText = $("body").text().toLowerCase();

      // Check for company name on page (+40)
      if (compTokens.length > 0 && compTokens.every(t => pageText.includes(t))) {
        score += 40;
        reasons.push("Exact company tokens found on homepage");
      } else if (compTokens.some(t => pageText.includes(t))) {
        score += 20;
        reasons.push("Partial company name found on homepage");
      }

      // Check JSON-LD Organization name (+30)
      $('script[type="application/ld+json"]').each((_, el) => {
        try {
          const json = JSON.parse($(el).html() || "{}");
          const items = Array.isArray(json) ? json : [json];
          for (const item of items) {
            const orgName = (item.name || item.legalName || "").toLowerCase();
            if (orgName && compTokens.some(t => orgName.includes(t))) {
              score += 30;
              reasons.push(`JSON-LD Organization name match (${item.name})`);
            }
          }
        } catch {}
      });
    }
  } catch (err: any) {
    logger.debug({ domain: normDomain, err: err.message }, "verifyCompanyDomain fetch failed");
  }

  const confidenceScore = Math.min(100, score);

  if (confidenceScore >= 85) {
    return {
      domain: normDomain,
      valid: true,
      confidenceScore,
      status: "verified",
      reason: reasons.join("; ") || "Verified high confidence domain",
    };
  }

  if (confidenceScore >= 60) {
    return {
      domain: normDomain,
      valid: false,
      confidenceScore,
      status: "manual_review",
      reason: `Moderate confidence (${confidenceScore}): ${reasons.join("; ")}`,
    };
  }

  return {
    domain: normDomain,
    valid: false,
    confidenceScore,
    status: "rejected",
    reason: `Low confidence score (${confidenceScore})`,
  };
}
