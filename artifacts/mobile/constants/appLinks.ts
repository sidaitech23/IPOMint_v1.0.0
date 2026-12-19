// Supply actual owned/published URLs at build time. Public values only, no secrets.
export const appLinks = {
  website: process.env.EXPO_PUBLIC_WEBSITE_URL || "",
  androidStore: process.env.EXPO_PUBLIC_ANDROID_STORE_URL || "",
  iosStore: process.env.EXPO_PUBLIC_IOS_STORE_URL || "",
  supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL || "",
  privacy: process.env.EXPO_PUBLIC_PRIVACY_URL || "",
  terms: process.env.EXPO_PUBLIC_TERMS_URL || "",
};
export function publicHttps(value: string): string | null {
  try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password ? u.href : null; } catch { return null; }
}
