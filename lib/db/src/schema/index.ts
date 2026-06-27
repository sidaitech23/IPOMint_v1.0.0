import { pgTable, text, real, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const iposTable = pgTable("ipos", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  symbol: text("symbol").default(""),
  type: text("type").notNull().default("Mainboard"),
  exchange: text("exchange").notNull().default("NSE"),
  priceBand: text("price_band").default("TBA"),
  lotSize: real("lot_size").default(0),
  issueSize: text("issue_size").default("TBA"),
  openDate: text("open_date").default("TBA"),
  closeDate: text("close_date").default("TBA"),
  allotmentDate: text("allotment_date").default("TBA"),
  listingDate: text("listing_date").default("TBA"),
  status: text("status").notNull().default("upcoming"),
  source: text("source").default("Curated"),
  logoColor: text("logo_color").default("#16A34A"),
  logoInitial: text("logo_initial").default("I"),
  industry: text("industry").default("—"),
  rating: real("rating").default(3),
  gmp: real("gmp").default(0),
  gmpPercent: real("gmp_percent").default(0),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const subscriptionsTable = pgTable("subscriptions", {
  ipoId: text("ipo_id").primaryKey(),
  retail: real("retail").default(0),
  qib: real("qib").default(0),
  nii: real("nii").default(0),
  employee: real("employee").default(0),
  total: real("total").default(0),
  updatedAt: timestamp("updated_at").defaultNow(),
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
