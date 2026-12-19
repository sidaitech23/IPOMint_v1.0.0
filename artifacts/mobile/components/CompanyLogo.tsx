import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet } from "react-native";
import Reanimated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
  cancelAnimation,
} from "react-native-reanimated";
import { Image } from "expo-image";
import { getApiBaseUrl } from "../lib/apiFetch";

export interface LogoMetadata {
  url: string | null;
  provider?: string;
  source?: string;
  verified: boolean;
  confidence?: number;
}

interface CompanyLogoProps {
  companyName?: string;
  name?: string;
  logoUrl?: string | null;
  logo?: LogoMetadata | null;
  symbol?: string | null;
  logoInitial?: string;
  logoColor?: string;
  size?: number;
  width?: number;
  height?: number;
  imageSize?: number;
  imageWidth?: number;
  imageHeight?: number;
  zoom?: number;
  borderRadius?: number;
  sharedTag?: string;
}

/**
 * Generates clean company initials (maximum 2 characters), stripping legal entity suffixes.
 * Never returns generic "CO" or "IP" when name/symbol is available.
 * Examples:
 *   "Deepa Jewellers" -> "DJ"
 *   "Rays of Belief"  -> "RB"
 *   "Purple Style Labs" -> "PS"
 */
export function getCompanyInitials(companyName: string | null | undefined, symbol?: string | null | undefined): string {
  if (!companyName && symbol && typeof symbol === "string" && symbol.trim().length > 0) {
    const symClean = symbol.replace(/[^a-zA-Z0-9]/g, "").trim();
    if (symClean.length > 0) return symClean.slice(0, 2).toUpperCase();
  }

  if (!companyName || typeof companyName !== "string") {
    if (symbol && typeof symbol === "string" && symbol.trim().length > 0) {
      return symbol.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "—";
    }
    return "—";
  }

  const cleaned = companyName
    .replace(/\b(limited|ltd|private|pvt|ipo|inc|corp|corporation|holdings|group|co|company|public issue)\b/gi, "")
    .replace(/[^a-zA-Z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    const fallback = companyName.replace(/[^a-zA-Z0-9]/g, "").trim();
    if (fallback.length > 0) return fallback.slice(0, 2).toUpperCase();
    if (symbol && typeof symbol === "string" && symbol.trim().length > 0) {
      return symbol.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase();
    }
    return "—";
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

export function CompanyLogo({
  companyName,
  name,
  logoUrl,
  logo,
  symbol,
  logoInitial,
  size = 46,
  width,
  height,
  imageSize,
  imageWidth,
  imageHeight,
  zoom,
  borderRadius = 10,
  sharedTag,
}: CompanyLogoProps) {
  const [hasError, setHasError] = useState(false);
  const [loading, setLoading] = useState(true);

  const resolvedName = companyName || name || symbol || "";

  const isRemoteLogoValid = logo
    ? Boolean(logo.url && (logo.verified === true || (logo.confidence ?? 0) >= 85 || (logo.source === "ipowatch" && logo.url.startsWith("/api/logo/files/ipowatch-"))))
    : Boolean(logoUrl && !logoUrl.includes("initials"));

  const rawLogoUrl = isRemoteLogoValid ? (logo?.url || logoUrl) : null;
  const baseUrl = getApiBaseUrl();
  const activeLogoUrl = rawLogoUrl
    ? (rawLogoUrl.startsWith("http") ? rawLogoUrl : `${baseUrl}${rawLogoUrl.startsWith("/") ? "" : "/"}${rawLogoUrl}`)
    : null;

  useEffect(() => {
    setHasError(false);
    setLoading(true);
  }, [activeLogoUrl, resolvedName]);

  // Shimmer pulse animation - active ONLY during active image loading, cancelled otherwise
  const pulseOpacity = useSharedValue(0.4);
  useEffect(() => {
    if (loading && activeLogoUrl && !hasError) {
      pulseOpacity.value = withRepeat(
        withTiming(0.8, { duration: 850, easing: Easing.inOut(Easing.ease) }),
        -1,
        true
      );
    } else {
      cancelAnimation(pulseOpacity);
      pulseOpacity.value = 0.4;
    }
    return () => {
      cancelAnimation(pulseOpacity);
    };
  }, [loading, activeLogoUrl, hasError]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
  }));

  const boxWidth = width ?? size;
  const boxHeight = height ?? size;

  const containerStyle = [
    styles.logoContainer,
    {
      width: boxWidth,
      height: boxHeight,
      borderRadius: borderRadius,
    },
  ];

  // Dynamic 2-letter initials (e.g. Deepa Jewellers -> "DJ", Rays of Belief -> "RB")
  const placeholderInitial = logoInitial || getCompanyInitials(resolvedName, symbol);

  // Full logo proper display without cutting
  const effectiveImageWidth = imageWidth ?? (imageSize ?? boxWidth);
  const effectiveImageHeight = imageHeight ?? (imageSize ?? boxHeight);
  const zoomScale = zoom ?? 1;

  let content;

  if (activeLogoUrl && !hasError) {
    content = (
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        {loading && (
          <Reanimated.View
            style={[
              StyleSheet.absoluteFill,
              pulseStyle,
              { backgroundColor: "#F1F5F9", borderRadius: borderRadius },
            ]}
          />
        )}
        <Image
          source={{ uri: activeLogoUrl }}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onError={(e) => {
            if (__DEV__) {
              console.warn(`[CompanyLogo] Failed loading logo for "${resolvedName}": ${activeLogoUrl}`, e?.error);
            }
            setHasError(true);
            setLoading(false);
          }}
          style={[
            styles.logoImage,
            {
              width: effectiveImageWidth,
              height: effectiveImageHeight,
              ...(zoomScale !== 1 ? { transform: [{ scale: zoomScale }] } : {}),
            },
          ]}
          contentFit="contain"
          transition={150}
        />
      </View>
    );
  } else {
    // 2-Letter initials fallback
    content = (
      <View style={[styles.fallbackBg, { width: boxWidth, height: boxHeight, borderRadius: borderRadius }]}>
        <Text style={[styles.logoText, { fontSize: Math.max(Math.min(boxWidth, boxHeight) * 0.36, 12), color: "#334155" }]}>
          {placeholderInitial}
        </Text>
      </View>
    );
  }

  if (sharedTag) {
    return (
      <Reanimated.View sharedTransitionTag={sharedTag} style={containerStyle}>
        {content}
      </Reanimated.View>
    );
  }

  return <View style={containerStyle}>{content}</View>;
}

const styles = StyleSheet.create({
  logoContainer: {
    borderWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
  },
  logoImage: {
    borderRadius: 4,
  },
  fallbackBg: {
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: {
    fontFamily: "Inter_700Bold",
    letterSpacing: -0.2,
  },
});
