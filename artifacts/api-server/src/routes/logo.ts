import { Router, Request, Response } from "express";
import path from "path";
import fs from "fs";
import { db, companiesTable, iposTable, companyLogosTable } from "@workspace/db";
import { eq, desc, or } from "drizzle-orm";
import { LogoStorageService } from "../services/logo/LogoStorageService";
import { normalizeDomain, validateDomain, getCompanyInitials } from "../services/logo/domainUtils";
import { logger } from "../lib/logger";

const router = Router();

export interface UnifiedLogoApiResponse {
  companyId: string;
  companyName: string;
  logoUrl: string | null;
  logoVerified: boolean;
  logoSource: string | null;
  fallbackInitials: string;
}

/**
 * GET /api/logo/files/:filename
 * Safely serves stored logo image assets with long-term immutable caching.
 */
router.get("/files/:filename", (req: Request, res: Response) => {
  const { filename } = req.params;

  // Strict path traversal guard
  if (!filename || typeof filename !== "string" || !/^[a-zA-Z0-9_\-\.]+$/.test(filename) || filename.includes("..")) {
    return res.status(400).json({ error: "Invalid filename format" });
  }

  const storageDir = LogoStorageService.getStorageDir();
  const filePath = path.join(storageDir, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "Logo asset not found in storage" });
  }

  const ext = path.extname(filename).toLowerCase();
  let contentType = "image/png";
  if (ext === ".jpg" || ext === ".jpeg") contentType = "image/jpeg";
  else if (ext === ".webp") contentType = "image/webp";
  else if (ext === ".svg") contentType = "image/svg+xml";
  else if (ext === ".ico") contentType = "image/x-icon";

  res.setHeader("Content-Type", contentType);
  // Immutable caching only when the filename includes a content checksum hash
  if (/_([a-f0-9]{8,})\.[a-z]+$/i.test(filename)) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  } else {
    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
  }
  return res.sendFile(filePath);
});

/**
 * GET /api/logo/company/:companyId
 * Standard API contract returning verified logo or fallback initials for a company.
 */
router.get("/company/:companyId", async (req: Request, res: Response) => {
  const companyId = String(req.params.companyId);
  if (!companyId) {
    return res.status(400).json({ error: "companyId parameter is required" });
  }

  try {
    const [comp] = await db
      .select()
      .from(companiesTable)
      .where(eq(companiesTable.id, companyId))
      .limit(1);

    if (!comp) {
      return res.status(404).json({ error: "Company not found" });
    }

    const initials = getCompanyInitials(comp.displayName || comp.legalName);
    const isVerifiedDomain = comp.domainVerified === true && (comp.domainConfidence ?? 0) >= 80;
    const isManualLocked = (comp as any).manualLogoLocked === true || comp.logoSource === "manual";

    let logoUrl: string | null = null;
    let logoVerified = false;
    let logoSource = "initials";

    if (isManualLocked && comp.logoUrl) {
      logoUrl = comp.logoUrl;
      logoVerified = true;
      logoSource = "manual";
    } else if (isVerifiedDomain && comp.logoUrl) {
      logoUrl = comp.logoUrl;
      logoVerified = true;
      logoSource = comp.logoSource || "logo_dev";
    }

    const response: UnifiedLogoApiResponse = {
      companyId: comp.id,
      companyName: comp.displayName || comp.legalName,
      logoUrl,
      logoVerified,
      logoSource,
      fallbackInitials: initials,
    };

    return res.json(response);
  } catch (err: any) {
    logger.error({ err: err.message, companyId }, "Error querying company logo");
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * GET /api/logo/ipo/:ipoId
 * Standard API contract returning verified logo or fallback initials for an IPO.
 */
router.get("/ipo/:ipoId", async (req: Request, res: Response) => {
  const ipoId = String(req.params.ipoId);
  if (!ipoId) {
    return res.status(400).json({ error: "ipoId parameter is required" });
  }

  try {
    const [ipo] = await db
      .select({
        id: iposTable.id,
        name: iposTable.name,
        companyId: iposTable.companyId,
        logoUrl: iposTable.logoUrl,
        logoSource: iposTable.logoSource,
        logoVerified: iposTable.logoVerified,
        domainVerified: companiesTable.domainVerified,
        domainConfidence: companiesTable.domainConfidence,
        companyLegalName: companiesTable.legalName,
        companyDisplayName: companiesTable.displayName,
      })
      .from(iposTable)
      .leftJoin(companiesTable, eq(iposTable.companyId, companiesTable.id))
      .where(eq(iposTable.id, ipoId))
      .limit(1);

    if (!ipo) {
      return res.status(404).json({ error: "IPO not found" });
    }

    const companyName = ipo.companyDisplayName || ipo.companyLegalName || ipo.name;
    const initials = getCompanyInitials(companyName);
    const isDomainVerified = ipo.domainVerified === true && (ipo.domainConfidence ?? 0) >= 80;
    const isManual = ipo.logoSource === "manual";

    let logoUrl: string | null = null;
    let logoVerified = false;
    let logoSource = "initials";

    if (isManual && ipo.logoUrl) {
      logoUrl = ipo.logoUrl;
      logoVerified = true;
      logoSource = "manual";
    } else if (isDomainVerified && ipo.logoUrl) {
      logoUrl = ipo.logoUrl;
      logoVerified = true;
      logoSource = ipo.logoSource || "logo_dev";
    } else if (ipo.logoSource === "ipowatch" && ipo.logoUrl?.startsWith("/api/logo/files/ipowatch-")) {
      logoUrl = ipo.logoUrl;
      logoVerified = false;
      logoSource = "ipowatch";
    }

    const response: UnifiedLogoApiResponse = {
      companyId: ipo.companyId || `comp-${ipo.id}`,
      companyName,
      logoUrl,
      logoVerified,
      logoSource,
      fallbackInitials: initials,
    };

    return res.json(response);
  } catch (err: any) {
    logger.error({ err: err.message, ipoId }, "Error querying IPO logo");
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * Backward compatibility route: GET /api/logo/cached/:domain
 */
router.get("/cached/:domain", async (req: Request, res: Response) => {
  const { domain } = req.params;
  if (!domain || typeof domain !== "string" || !domain.includes(".")) {
    return res.status(400).json({ error: "Invalid domain format" });
  }

  const clean = normalizeDomain(domain);

  // Check if domain is a verified canonical company domain in DB
  const [comp] = await db
    .select()
    .from(companiesTable)
    .where(eq(companiesTable.companyDomain, clean))
    .limit(1);

  if (comp && comp.domainVerified && comp.logoUrl) {
    // If local path, send file
    if (comp.logoUrl.startsWith("/api/logo/files/")) {
      const filename = comp.logoUrl.replace("/api/logo/files/", "");
      const filePath = path.join(LogoStorageService.getStorageDir(), filename);
      if (fs.existsSync(filePath)) {
        return res.sendFile(filePath, { maxAge: "7d" });
      }
    }
    return res.redirect(307, comp.logoUrl);
  }

  return res.status(404).json({
    error: "Logo not resolved for unverified domain",
    domain: clean,
    fallbackInitials: getCompanyInitials(clean.split(".")[0]),
  });
});

/**
 * Backward compatibility route: GET /api/logo/:idOrDomain
 */
router.get("/:idOrDomain", async (req: Request, res: Response) => {
  const idOrDomain = String(req.params.idOrDomain);
  if (!idOrDomain) {
    return res.status(400).json({ error: "Parameter required" });
  }

  // If looks like domain, route to cached handler
  if (idOrDomain.includes(".")) {
    return res.redirect(`/api/logo/cached/${idOrDomain}`);
  }

  // Otherwise check if it's an IPO id or Company id
  if (idOrDomain.startsWith("comp-")) {
    return res.redirect(`/api/logo/company/${idOrDomain}`);
  }

  return res.redirect(`/api/logo/ipo/${idOrDomain}`);
});

export default router;
