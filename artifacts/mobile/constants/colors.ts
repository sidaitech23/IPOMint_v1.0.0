// IPO Mint — Brand Theme (Light Mode)
// Dark/Navy (#0F172A) + Mint Green (#069341) + White (#FFFFFF)
// Consistently maps brand colors across components.

const colors = {
  light: {
    text: "#0F172A",
    tint: "#069341",

    background: "#F8FAFC",
    foreground: "#0F172A",

    card: "#FFFFFF",
    cardForeground: "#0F172A",

    primary: "#069341",
    primarySoft: "#EBF8F0",
    primaryDark: "#057A36",
    primaryForeground: "#FFFFFF",

    secondary: "#EBF8F0",
    secondaryForeground: "#057A36",

    muted: "#F1F5F9",
    mutedForeground: "#64748B",

    accent: "#069341", // Mint green accent
    accentForeground: "#FFFFFF",

    destructive: "#EF4444",
    destructiveForeground: "#FFFFFF",

    border: "#E2E8F0",
    input: "#E2E8F0",

    success: "#069341", // Primary green for success/open states
    successLight: "#EBF8F0",
    warning: "#F59E0B",
    warningLight: "#FEF3C7",
    liveRed: "#069341", // In IPO-Mint, open state is green/Mint. We align open/live badge to Mint Green!
    liveRedLight: "#EBF8F0",

    textPrimary: "#0F172A",
    textSecondary: "#64748B",
    surface: "#FFFFFF",
    danger: "#EF4444",

    gradientStart: "#0F172A",
    gradientEnd: "#069341",

    tabBar: "#FFFFFF",
    headerBg: "#FFFFFF",
  },
  radius: 16,
};

export default colors;
export type ColorTheme = typeof colors.light;
export type ColorKey = keyof ColorTheme;
export type Colors = typeof colors;
export type ColorsType = ColorTheme;
