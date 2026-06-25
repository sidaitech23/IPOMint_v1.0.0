import colors from "@/constants/colors";

/**
 * Returns light mode design tokens for IPO Mint.
 * Dark mode is disabled — light mode only.
 */
export function useColors() {
  return { ...colors.light, radius: colors.radius };
}
