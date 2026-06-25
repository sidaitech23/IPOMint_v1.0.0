import React, { useEffect, useRef } from "react";
import { Animated, Dimensions, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { GradientMintText } from "@/components/GradientMintText";

const mLogoImage = require("@/assets/images/m-logo-transparent.png");
const { width, height } = Dimensions.get("window");

const LOGO_SIZE   = Math.round(width * 0.44);
const FONT_SIZE   = Math.round(width * 0.135);

interface Props {
  onDone: () => void;
}

export function AppSplash({ onDone }: Props) {
  const logoScale      = useRef(new Animated.Value(0.5)).current;
  const logoOpacity    = useRef(new Animated.Value(0)).current;
  const textOpacity    = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const pill1Anim      = useRef(new Animated.Value(0)).current;
  const pill2Anim      = useRef(new Animated.Value(0)).current;
  const pill3Anim      = useRef(new Animated.Value(0)).current;
  const screenOpacity  = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const pillIn = (anim: Animated.Value, delay: number) =>
      Animated.spring(anim, { toValue: 1, tension: 80, friction: 9, delay, useNativeDriver: true });

    Animated.parallel([
      Animated.spring(logoScale,   { toValue: 1, tension: 90, friction: 8, useNativeDriver: true }),
      Animated.timing(logoOpacity,    { toValue: 1, duration: 380, useNativeDriver: true }),
      Animated.timing(textOpacity,    { toValue: 1, duration: 420, delay: 160, useNativeDriver: true }),
      Animated.timing(taglineOpacity, { toValue: 1, duration: 380, delay: 320, useNativeDriver: true }),
      pillIn(pill1Anim, 460),
      pillIn(pill2Anim, 570),
      pillIn(pill3Anim, 680),
    ]).start(() => {
      setTimeout(() => {
        Animated.timing(screenOpacity, { toValue: 0, duration: 480, useNativeDriver: true }).start(onDone);
      }, 1100);
    });
  }, []);

  return (
    <Animated.View style={[StyleSheet.absoluteFillObject, { opacity: screenOpacity, zIndex: 999 }]}>
      <LinearGradient
        colors={["#FFFFFF", "#F0F9F4", "#E6F5EC"]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.container}
      >
        {/* Logo + wordmark on one line — mirrors the header exactly */}
        <Animated.View
          style={[
            styles.brandRow,
            { opacity: logoOpacity, transform: [{ scale: logoScale }] },
          ]}
        >
          <Animated.Image
            source={mLogoImage}
            style={styles.logo}
            resizeMode="contain"
          />
          <Animated.View style={[styles.wordmarkRow, { opacity: textOpacity }]}>
            <Text style={styles.ipoText}>IPO </Text>
            <GradientMintText fontSize={FONT_SIZE} letterSpacing={-0.5} />
          </Animated.View>
        </Animated.View>

        {/* Gold divider */}
        <Animated.View style={[styles.divider, { opacity: taglineOpacity }]} />

        {/* Tagline */}
        <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>
          India's IPO Intelligence Platform
        </Animated.Text>

        {/* Keyword chips */}
        <View style={styles.pillRow}>
          {[
            { anim: pill1Anim, label: "Invest" },
            { anim: pill2Anim, label: "Grow" },
            { anim: pill3Anim, label: "Track" },
          ].map(({ anim, label }, i, arr) => (
            <React.Fragment key={label}>
              <Animated.View style={[styles.pill, { opacity: anim, transform: [{ scale: anim }] }]}>
                <Text style={styles.pillText}>{label}</Text>
              </Animated.View>
              {i < arr.length - 1 && (
                <Animated.View style={[styles.pillSep, { opacity: anim }]}>
                  <View style={styles.pillDot} />
                </Animated.View>
              )}
            </React.Fragment>
          ))}
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>IPO Mint © 2026</Text>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: height * 0.032,
  },
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
  wordmarkRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  ipoText: {
    fontSize: FONT_SIZE,
    fontFamily: "Inter_800ExtraBold",
    color: "#0B1A2E",
    letterSpacing: -0.5,
    lineHeight: FONT_SIZE * 1.15,
  },
  divider: {
    width: width * 0.52,
    height: 2.5,
    backgroundColor: "#D4AF37",
    borderRadius: 2,
    marginBottom: height * 0.016,
  },
  tagline: {
    fontSize: Math.max(12, Math.round(width * 0.034)),
    fontFamily: "Inter_500Medium",
    color: "#6B7280",
    letterSpacing: 0.3,
    marginBottom: height * 0.030,
    textAlign: "center",
  },
  pillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  pill: {
    backgroundColor: "rgba(22, 163, 74, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(22, 163, 74, 0.22)",
    borderRadius: 24,
    paddingHorizontal: Math.round(width * 0.045),
    paddingVertical: 8,
  },
  pillSep: { alignItems: "center", justifyContent: "center" },
  pillText: {
    fontSize: Math.max(12, Math.round(width * 0.033)),
    fontFamily: "Inter_600SemiBold",
    color: "#15803D",
    letterSpacing: 0.4,
  },
  pillDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: "#D4AF37" },
  footer: { position: "absolute", bottom: Math.max(32, height * 0.055) },
  footerText: { fontSize: 11, color: "#CBD5E1", letterSpacing: 0.3 },
});
