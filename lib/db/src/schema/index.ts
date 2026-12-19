import { pgTable, text, real, timestamp, boolean, integer, serial } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const iposTable = pgTable("ipos", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  symbol: text("symbol").default(""),
  type: text("type").notNull().default("Mainboard"),
  exchange: text("exchange").notNull().default("NSE"),
  priceBand: text("price_band").default("TBA"),
  lotSize: integer("lot_size"),
  issueSize: text("issue_size").default("TBA"),
  openDate: text("open_date").default("TBA"),
  closeDate: text("close_date").default("TBA"),
  listingDate: text("listing_date").default("TBA"),
  allotmentDate: text("allotment_date").default("TBA"),
  status: text("status").notNull().default("upcoming"),
  source: text("source").default("Curated"),
  logoColor: text("logo_color").default("#16A34A"),
  logoInitial: text("logo_initial").default("I"),
  industry: text("industry").default("—"),
  rating: real("rating").default(3),
  gmp: real("gmp"),
  gmpPercent: real("gmp_percent"),
  registrar: text("registrar").default("KFintech"),
  companyDomain: text("company_domain"),
  companyId: text("company_id"),
  logoUrl: text("logo_url"),
  logoSource: text("logo_source"),
  logoVerified: boolean("logo_verified").default(false),
  logoLastChecked: timestamp("logo_last_checked"),
  logoFetchedAt: timestamp("logo_fetched_at"),
  mintScore: integer("mint_score"),
  mintVerdict: text("mint_verdict"),
  pipelineStatus: text("pipeline_status"),
  pipelineReason: text("pipeline_reason"),
  pipelineLastCheckedAt: timestamp("pipeline_last_checked_at"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const subscriptionsTable = pgTable("subscriptions", {
  ipoId: text("ipo_id").primaryKey(),
  retail: real("retail"),
  qib: real("qib"),
  nii: real("nii"),
  bNii: real("b_nii"),
  sNii: real("s_nii"),
  employee: real("employee"),
  shareholder: real("shareholder"),
  marketMaker: real("market_maker"),
  total: real("total"),
  source: text("source"),
  isFinal: boolean("is_final").default(false),
  lastSuccessfulAt: timestamp("last_successful_at"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const ipoSubscriptionCategoriesTable = pgTable("ipo_subscription_categories", {
  id: text("id").primaryKey(),
  ipoId: text("ipo_id").notNull(),
  category: text("category").notNull(), // 'qib', 'nii', 'bnii', 'snii', 'retail', 'employee', 'shareholder', 'market_maker', 'total'
  offeredShares: real("offered_shares"),
  appliedShares: real("applied_shares"),
  subscriptionMultiple: real("subscription_multiple"),
  applicationsReserved: real("applications_reserved"),
  applicationsReceived: real("applications_received"),
  applicationMultiple: real("application_multiple"),
  source: text("source"),
  capturedAt: timestamp("captured_at").defaultNow(),
});

export const newsTable = pgTable("news", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  summary: text("summary").default(""),
  source: text("source").notNull(),
  url: text("url").default(""),
  category: text("category").default("IPO Update"),
  imageUrl: text("image_url").default(""),
  publishedAt: timestamp("published_at").defaultNow(),
});

export const listingsTable = pgTable("listings", {
  ipoId: text("ipo_id").primaryKey(),
  listingPrice: real("listing_price"),
  closePrice: real("close_price"),
  gainPercent: real("gain_percent"),
});

export const usersTable = pgTable("users", {
  id: text("id").primaryKey(),
  phone: text("phone"),
  email: text("email"),
  name: text("name").default(""),
  photoUrl: text("photo_url").default(""),
  authProvider: text("auth_provider").notNull(),
  role: text("role").notNull().default("user"),
  isBlocked: text("is_blocked").notNull().default("false"),
  fcmToken: text("fcm_token").default(""),
  lastSeenAt: timestamp("last_seen_at").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const userActivityTable = pgTable("user_activity", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  action: text("action").notNull(),
  meta: text("meta").default("{}"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const userWatchlistTable = pgTable("user_watchlist", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  ipoId: text("ipo_id").notNull(),
  addedAt: timestamp("added_at").defaultNow(),
});

export const otpTable = pgTable("otp_codes", {
  id:        text("id").primaryKey(),
  phone:     text("phone").notNull(),
  code:      text("code").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  used:      boolean("used").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertIpoSchema = createInsertSchema(iposTable);
export const insertSubscriptionSchema = createInsertSchema(subscriptionsTable);
export const insertNewsSchema = createInsertSchema(newsTable);
export const insertListingSchema = createInsertSchema(listingsTable);
export const insertUserSchema = createInsertSchema(usersTable);
export const insertUserActivitySchema = createInsertSchema(userActivityTable);
export const insertUserWatchlistSchema = createInsertSchema(userWatchlistTable);
export const insertOtpSchema = createInsertSchema(otpTable);

export type InsertIpo = z.infer<typeof insertIpoSchema>;
export type Ipo = typeof iposTable.$inferSelect;
export type InsertSubscription = z.infer<typeof insertSubscriptionSchema>;
export type Subscription = typeof subscriptionsTable.$inferSelect;
export type InsertNews = z.infer<typeof insertNewsSchema>;
export type News = typeof newsTable.$inferSelect;
export type InsertListing = z.infer<typeof insertListingSchema>;
export type Listing = typeof listingsTable.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
export type InsertUserActivity = z.infer<typeof insertUserActivitySchema>;
export type UserActivity = typeof userActivityTable.$inferSelect;
export type InsertUserWatchlist = z.infer<typeof insertUserWatchlistSchema>;
export type UserWatchlist = typeof userWatchlistTable.$inferSelect;
export type InsertOtp = z.infer<typeof insertOtpSchema>;
export type Otp = typeof otpTable.$inferSelect;

export const syncLogsTable = pgTable("sync_logs", {
  id: serial("id").primaryKey(),
  source: text("source").notNull(),
  rowsFetched: integer("rows_fetched").default(0),
  rowsFailed: integer("rows_failed").default(0),
  durationMs: integer("duration_ms").default(0),
  timestamp: timestamp("timestamp").defaultNow(),
  status: text("status").notNull(),
});

export const insertSyncLogSchema = createInsertSchema(syncLogsTable);
export type InsertSyncLog = z.infer<typeof insertSyncLogSchema>;
export type SyncLog = typeof syncLogsTable.$inferSelect;

// ==========================================
// Verified IPO Intelligence System Tables
// ==========================================

export const companiesTable = pgTable("companies", {
  id: text("id").primaryKey(),
  legalName: text("legal_name").notNull(),
  displayName: text("display_name").notNull(),
  brandName: text("brand_name"),
  normalizedName: text("normalized_name").notNull(),
  entityType: text("entity_type").default("IPO_ISSUER"), // 'IPO_ISSUER', 'LISTED_ISSUER', 'FUND', 'EXCHANGE', 'BROKER', 'REGISTRAR', 'SOURCE_CONTAMINATION', 'UNKNOWN'
  cin: text("cin"),
  isin: text("isin"),
  symbol: text("symbol"),
  officialWebsite: text("official_website"),
  companyDomain: text("company_domain"),
  domainVerified: boolean("domain_verified").default(false),
  domainConfidence: integer("domain_confidence").default(0),
  domainSource: text("domain_source"),
  domainSourceUrl: text("domain_source_url"),
  domainVerificationMethod: text("domain_verification_method"),
  domainLastCheckedAt: timestamp("domain_last_checked_at"),
  candidateDomain: text("candidate_domain"),
  candidateSource: text("candidate_source"),
  candidateConfidence: integer("candidate_confidence").default(0),
  candidateStatus: text("candidate_status"),
  manualDomainLocked: boolean("manual_domain_locked").default(false),
  manualDomainReason: text("manual_domain_reason"),
  manualOfficialWebsite: text("manual_official_website"),
  manualCompanyDomain: text("manual_company_domain"),
  industry: text("industry"),
  sector: text("sector"),
  description: text("description"),
  city: text("city"),
  state: text("state"),
  country: text("country"),
  logoUrl: text("logo_url"),
  logoSource: text("logo_source"),
  logoConfidence: real("logo_confidence"),
  nseSymbol: text("nse_symbol"),
  bseCode: text("bse_code"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const companyDomainHistoryTable = pgTable("company_domain_history", {
  id: text("id").primaryKey(),
  companyId: text("company_id").notNull(),
  oldDomain: text("old_domain"),
  newDomain: text("new_domain"),
  oldSource: text("old_source"),
  newSource: text("new_source"),
  sourceUrl: text("source_url"),
  confidence: integer("confidence"),
  reason: text("reason"),
  changedAt: timestamp("changed_at").defaultNow(),
  changedBy: text("changed_by").default("system"),
});

export const companyDomainCandidatesTable = pgTable("company_domain_candidates", {
  id: text("id").primaryKey(),
  companyId: text("company_id").notNull(),
  candidateDomain: text("candidate_domain").notNull(),
  candidateWebsite: text("candidate_website"),
  source: text("source").notNull(),
  sourceUrl: text("source_url"),
  confidence: integer("confidence").default(0),
  verificationStatus: text("verification_status").default("pending"),
  evidenceJson: text("evidence_json"),
  failureReason: text("failure_reason"),
  checkedAt: timestamp("checked_at").defaultNow(),
});

export const companyLogosTable = pgTable("company_logos", {
  id: text("id").primaryKey(),
  companyId: text("company_id"),
  ipoId: text("ipo_id").notNull(),
  companyDomain: text("company_domain"),
  logoUrl: text("logo_url"),
  cachedLogoUrl: text("cached_logo_url"),
  source: text("source"),
  sourceUrl: text("source_url"),
  verificationStatus: text("verification_status").default("pending"),
  confidenceScore: real("confidence_score"),
  width: integer("width"),
  height: integer("height"),
  mimeType: text("mime_type"),
  checksum: text("checksum"),
  errorReason: text("error_reason"),
  lastCheckedAt: timestamp("last_checked_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const ipoSourceDataTable = pgTable("ipo_source_data", {
  id: text("id").primaryKey(),
  ipoId: text("ipo_id").notNull(),
  source: text("source").notNull(),
  sourceUrl: text("source_url"),
  fieldName: text("field_name").notNull(),
  fieldValue: text("field_value"),
  confidenceScore: real("confidence_score"),
  fetchedAt: timestamp("fetched_at").defaultNow(),
  verifiedAt: timestamp("verified_at"),
});

export const rawSourcePayloadTable = pgTable("raw_source_payload", {
  id: text("id").primaryKey(),
  source: text("source").notNull(),
  entityType: text("entity_type").notNull(),
  entityKey: text("entity_key").notNull(),
  requestUrl: text("request_url"),
  rawJson: text("raw_json"),
  rawHtml: text("raw_html"),
  httpStatus: integer("http_status"),
  checksum: text("checksum"),
  fetchedAt: timestamp("fetched_at").defaultNow(),
  expiresAt: timestamp("expires_at"),
});

export const ipoGmpHistoryTable = pgTable("ipo_gmp_history", {
  id: text("id").primaryKey(),
  ipoId: text("ipo_id").notNull(),
  gmp: real("gmp").notNull(),
  gmpPercent: real("gmp_percent"),
  estimatedListingPrice: real("estimated_listing_price"),
  source: text("source").notNull(),
  sourcePublicationTime: timestamp("source_publication_time"),
  issuerObservationTime: text("issuer_observation_time"),
  fetchedAt: timestamp("fetched_at"),
  recordedAt: timestamp("recorded_at").defaultNow(),
});

export const ipoSubscriptionHistoryTable = pgTable("ipo_subscription_history", {
  id: text("id").primaryKey(),
  ipoId: text("ipo_id").notNull(),
  retail: real("retail"),
  qib: real("qib"),
  nii: real("nii"),
  employee: real("employee"),
  total: real("total"),
  dayNumber: integer("day_number").notNull(),
  source: text("source").notNull(),
  capturedAt: timestamp("captured_at").defaultNow(),
});

export const ipoReservationsTable = pgTable("ipo_reservations", {
  id: text("id").primaryKey(),
  ipoId: text("ipo_id").notNull(),
  category: text("category").notNull(),
  reservedShares: real("reserved_shares"),
  reservationPercent: real("reservation_percent"),
  source: text("source"),
  sourceUrl: text("source_url"),
  verified: boolean("verified").default(true),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const ipoFinancialsTable = pgTable("ipo_financials", {
  id: text("id").primaryKey(),
  ipoId: text("ipo_id").notNull(),
  revenue: real("revenue"),
  pat: real("pat"),
  ebitda: real("ebitda"),
  netWorth: real("net_worth"),
  totalAssets: real("total_assets"),
  borrowings: real("borrowings"),
  roe: real("roe"),
  roce: real("roce"),
  eps: real("eps"),
  pe: real("pe"),
  nav: real("nav"),
  financialYear: text("financial_year").notNull(), // e.g. "FY24"
  recordedAt: timestamp("recorded_at").defaultNow(),
});

export const ipoDocumentsTable = pgTable("ipo_documents", {
  id: text("id").primaryKey(),
  ipoId: text("ipo_id").notNull(),
  documentType: text("document_type").notNull(), // e.g. "PROSPECTUS", "RHP", "UDRHP", "DRHP"
  documentName: text("document_name").notNull(),
  documentUrl: text("document_url").notNull(),
  originalUrl: text("original_url"),
  finalUrl: text("final_url"),
  source: text("source"),
  publishedAt: timestamp("published_at"),
  documentHash: text("document_hash"),
  fileSize: integer("file_size"),
  downloadStatus: text("download_status").default("pending"), // 'pending', 'downloaded', 'failed'
  parseStatus: text("parse_status").default("pending"), // 'pending', 'parsed', 'failed', 'empty', 'invalid_response'
  downloadedAt: timestamp("downloaded_at"),
  parsedAt: timestamp("parsed_at"),
  parserVersion: text("parser_version").default("v1.0"),
  lastCheckedAt: timestamp("last_checked_at").defaultNow(),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  uploadedAt: timestamp("uploaded_at").defaultNow(),
});

export const ipoSourceSnapshotsTable = pgTable("ipo_source_snapshots", {
  id: text("id").primaryKey(),
  ipoId: text("ipo_id"),
  dataType: text("data_type").notNull(), // 'core', 'gmp', 'subscription', 'reservation', 'logo'
  provider: text("provider").notNull(),
  providerIpoIdentifier: text("provider_ipo_identifier"),
  requestUrl: text("request_url"),
  httpStatus: integer("http_status"),
  contentType: text("content_type"),
  rawPayload: text("raw_payload"),
  parsedPayload: text("parsed_payload"),
  matchMethod: text("match_method"),
  matchConfidence: integer("match_confidence"),
  validationStatus: text("validation_status"),
  failureReason: text("failure_reason"),
  capturedAt: timestamp("captured_at").defaultNow(),
});

export const providerHealthTable = pgTable("provider_health", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull(),
  dataType: text("data_type").notNull(),
  enabled: boolean("enabled").default(true),
  lastSuccessAt: timestamp("last_success_at"),
  lastFailureAt: timestamp("last_failure_at"),
  successCount: integer("success_count").default(0),
  failureCount: integer("failure_count").default(0),
  lastHttpStatus: integer("last_http_status"),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const ipoLeadManagersTable = pgTable("ipo_lead_managers", {
  id: text("id").primaryKey(),
  ipoId: text("ipo_id").notNull(),
  name: text("name").notNull(),
  sebiRegistrationNo: text("sebi_registration_no"),
  website: text("website"),
  source: text("source"),
});

export const ipoPromotersTable = pgTable("ipo_promoters", {
  id: text("id").primaryKey(),
  ipoId: text("ipo_id").notNull(),
  name: text("name").notNull(),
  promoterType: text("promoter_type"),
  preIssueHoldingPercent: real("pre_issue_holding_percent"),
  postIssueHoldingPercent: real("post_issue_holding_percent"),
  source: text("source"),
});

export const ipoIssueObjectsTable = pgTable("ipo_issue_objects", {
  id: text("id").primaryKey(),
  ipoId: text("ipo_id").notNull(),
  title: text("title").notNull(),
  amountCrore: real("amount_crore"),
  description: text("description"),
  source: text("source"),
});

export const companyAliasesTable = pgTable("company_aliases", {
  id: text("id").primaryKey(),
  companyId: text("company_id").notNull(),
  alias: text("alias").notNull(),
  aliasType: text("alias_type").notNull(), // 'LEGAL_VARIANT', 'BRAND', 'OLD_NAME', 'EXCHANGE_NAME', 'RHP_NAME'
  source: text("source").default("AUTOMATED"),
  verified: boolean("verified").default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export const ipoAliasesTable = pgTable("ipo_aliases", {
  id: text("id").primaryKey(),
  canonicalIpoId: text("canonical_ipo_id").notNull(),
  aliasIpoId: text("alias_ipo_id").notNull().unique(),
  sourceProvider: text("source_provider").default("IPOWatch"),
  identityEvidence: text("identity_evidence"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertCompanySchema = createInsertSchema(companiesTable);
export const insertCompanyLogoSchema = createInsertSchema(companyLogosTable);
export const insertIpoSourceDataSchema = createInsertSchema(ipoSourceDataTable);
export const insertRawSourcePayloadSchema = createInsertSchema(rawSourcePayloadTable);
export const insertIpoGmpHistorySchema = createInsertSchema(ipoGmpHistoryTable);
export const insertIpoSubscriptionHistorySchema = createInsertSchema(ipoSubscriptionHistoryTable);
export const insertIpoReservationSchema = createInsertSchema(ipoReservationsTable);
export const insertIpoFinancialsSchema = createInsertSchema(ipoFinancialsTable);
export const insertIpoDocumentsSchema = createInsertSchema(ipoDocumentsTable);
export const insertIpoSourceSnapshotsSchema = createInsertSchema(ipoSourceSnapshotsTable);
export const insertProviderHealthSchema = createInsertSchema(providerHealthTable);
export const insertIpoLeadManagersSchema = createInsertSchema(ipoLeadManagersTable);
export const insertIpoPromotersSchema = createInsertSchema(ipoPromotersTable);
export const insertIpoIssueObjectsSchema = createInsertSchema(ipoIssueObjectsTable);
export const insertIpoSubscriptionCategoriesSchema = createInsertSchema(ipoSubscriptionCategoriesTable);
export const insertCompanyAliasesSchema = createInsertSchema(companyAliasesTable);
export const insertIpoAliasesSchema = createInsertSchema(ipoAliasesTable);

export type Company = typeof companiesTable.$inferSelect;
export type InsertCompany = z.infer<typeof insertCompanySchema>;
export type CompanyLogo = typeof companyLogosTable.$inferSelect;
export type InsertCompanyLogo = z.infer<typeof insertCompanyLogoSchema>;
export type IpoSourceData = typeof ipoSourceDataTable.$inferSelect;
export type InsertIpoSourceData = z.infer<typeof insertIpoSourceDataSchema>;
export type RawSourcePayload = typeof rawSourcePayloadTable.$inferSelect;
export type InsertRawSourcePayload = z.infer<typeof insertRawSourcePayloadSchema>;
export type IpoGmpHistory = typeof ipoGmpHistoryTable.$inferSelect;
export type InsertIpoGmpHistory = z.infer<typeof insertIpoGmpHistorySchema>;
export type IpoSubscriptionHistory = typeof ipoSubscriptionHistoryTable.$inferSelect;
export type InsertIpoSubscriptionHistory = z.infer<typeof insertIpoSubscriptionHistorySchema>;
export type IpoReservation = typeof ipoReservationsTable.$inferSelect;
export type InsertIpoReservation = z.infer<typeof insertIpoReservationSchema>;
export type IpoFinancials = typeof ipoFinancialsTable.$inferSelect;
export type InsertIpoFinancials = z.infer<typeof insertIpoFinancialsSchema>;
export type IpoDocuments = typeof ipoDocumentsTable.$inferSelect;
export type InsertIpoDocuments = z.infer<typeof insertIpoDocumentsSchema>;
export type IpoSourceSnapshot = typeof ipoSourceSnapshotsTable.$inferSelect;
export type InsertIpoSourceSnapshot = z.infer<typeof insertIpoSourceSnapshotsSchema>;
export type ProviderHealth = typeof providerHealthTable.$inferSelect;
export type InsertProviderHealth = z.infer<typeof insertProviderHealthSchema>;
export type IpoLeadManager = typeof ipoLeadManagersTable.$inferSelect;
export type InsertIpoLeadManager = z.infer<typeof insertIpoLeadManagersSchema>;
export type IpoPromoter = typeof ipoPromotersTable.$inferSelect;
export type InsertIpoPromoter = z.infer<typeof insertIpoPromotersSchema>;
export type IpoIssueObject = typeof ipoIssueObjectsTable.$inferSelect;
export type InsertIpoIssueObject = z.infer<typeof insertIpoIssueObjectsSchema>;
export type CompanyAlias = typeof companyAliasesTable.$inferSelect;
export type InsertCompanyAlias = z.infer<typeof insertCompanyAliasesSchema>;
export type IpoAlias = typeof ipoAliasesTable.$inferSelect;
export type InsertIpoAlias = z.infer<typeof insertIpoAliasesSchema>;
