import React, { useEffect, useRef } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { GradientMintText } from "@/components/GradientMintText";

const mLogoImage = require("@/assets/images/m-logo-transparent.png");

const { width, height } = Dimensions.get("window");

// Responsive scale helper — baseline 390pt wide
const s = (n: number) => Math.round((width / 390) * n);

const LOGO_SIZE  = s(112);   // ~29% width — reduced 25-30% from old 44%
const BRAND_FS   = s(44);    // "IPO Mint" font size
const TAG_FS     = Math.max(12, s(14));
const PILL_FS    = Math.max(11, s(13));
const CHIP_PH    = s(20);
const CHIP_PV    = s(9);

// ── Loading Dots ────────────────────────────────────────────────────────────
function LoadingDots() {
  const dots = [
    useRef(new Animated.Value(0)).current,
    useRef(new Animated.Value(0)).current,
    useRef(new Animated.Value(0)).current,
  ];

  useEffect(() => {
    const pulse = (anim: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(anim, { toValue: 1, duration: 380, delay, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          Animated.timing(anim, { toValue: 0.25, duration: 380, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        ])
      );
    const anims = dots.map((d, i) => pulse(d, i * 160));
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, []);

  return (
    <View style={dotStyles.row}>
      {dots.map((anim, i) => (
        <Animated.View
          key={i}
          style={[dotStyles.dot, { opacity: anim, transform: [{ scale: anim }] }]}
        />
      ))}
    </View>
  );
}

const dotStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s(8) },
  dot: {
    width: s(8),
    height: s(8),
    borderRadius: s(4),
    backgroundColor: "#10B981",
  },
});

// ── Main Splash ─────────────────────────────────────────────────────────────
interface Props { onDone: () => void }

export function AppSplash({ onDone }: Props) {
  // Logo
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale   = useRef(new Animated.Value(0.72)).current;

  // Text block (brand + tagline) — slide up
  const textOpacity   = useRef(new Animated.Value(0)).current;
  const textTranslate = useRef(new Animated.Value(22)).current;

  // Chips staggered
  const chip1 = useRef(new Animated.Value(0)).current;
  const chip2 = useRef(new Animated.Value(0)).current;
  const chip3 = useRef(new Animated.Value(0)).current;

  // Dots fade
  const dotsOpacity = useRef(new Animated.Value(0)).current;

  // Screen fade-out
  const screenOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const chipIn = (anim: Animated.Value, delay: number) =>
      Animated.spring(anim, { toValue: 1, tension: 85, friction: 8, delay, useNativeDriver: true });

    Animated.sequence([
      // 1) Logo pops in
      Animated.parallel([
        Animated.timing(logoOpacity, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.spring(logoScale,   { toValue: 1, tension: 100, friction: 8, useNativeDriver: true }),
      ]),
      // 2) Text slides up
      Animated.parallel([
        Animated.timing(textOpacity,   { toValue: 1, duration: 360, delay: 60, useNativeDriver: true }),
        Animated.timing(textTranslate, { toValue: 0, duration: 360, delay: 60, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      // 3) Chips stagger + dots
      Animated.parallel([
        chipIn(chip1, 0),
        chipIn(chip2, 110),
        chipIn(chip3, 220),
        Animated.timing(dotsOpacity, { toValue: 1, duration: 300, delay: 300, useNativeDriver: true }),
      ]),
    ]).start(() => {
      setTimeout(() => {
        Animated.timing(screenOpacity, { toValue: 0, duration: 500, useNativeDriver: true }).start(onDone);
      }, 1200);
    });
  }, []);

  return (
    <Animated.View style={[StyleSheet.absoluteFillObject, { opacity: screenOpacity, zIndex: 999 }]}>
      <LinearGradient
        colors={["#F8FFFC", "#E8F8F0", "#FFFFFF"]}
        locations={[0, 0.55, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.container}
      >
        {/* ── Logo ── */}
        <Animated.Image
          source={mLogoImage}
          style={[styles.logo, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}
          resizeMode="contain"
        />

        {/* ── Brand name + tagline (slide up) ── */}
        <Animated.View
          style={[styles.textBlock, { opacity: textOpacity, transform: [{ translateY: textTranslate }] }]}
        >
          {/* "IPO Mint" — same components as header, just larger */}
          <View style={styles.brandRow}>
            <Text style={styles.ipoText}>IPO </Text>
            <GradientMintText fontSize={BRAND_FS} letterSpacing={-0.6} />
          </View>

          {/* Divider */}
          <View style={styles.divider} />

          {/* Tagline */}
          <Text style={styles.tagline}>India's IPO Intelligence Platform</Text>
        </Animated.View>

        {/* ── Glassmorphism chips ── */}
        <View style={styles.chipRow}>
          {[
            { anim: chip1, label: "Invest" },
            { anim: chip2, label: "Grow"   },
            { anim: chip3, label: "Track"  },
          ].map(({ anim, label }, i, arr) => (
            <React.Fragment key={label}>
              <Animated.View
                style={[
                  styles.chip,
                  { opacity: anim, transform: [{ scale: anim }] },
                ]}
              >
                <Text style={styles.chipText}>{label}</Text>
              </Animated.View>
              {i < arr.length - 1 && <View style={styles.chipDot} />}
            </React.Fragment>
          ))}
        </View>

        {/* ── Loading dots ── */}
        <Animated.View style={[styles.dotsWrap, { opacity: dotsOpacity }]}>
          <LoadingDots />
        </Animated.View>

        {/* ── Footer (pinned) ── */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>© 2026 IPO Mint</Text>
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
    paddingHorizontal: s(28),
  },

  // Logo
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    marginBottom: s(20),
  },

  // Text block
  textBlock: {
    alignItems: "center",
    marginBottom: s(28),
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: s(10),
  },
  ipoText: {
    fontSize: BRAND_FS,
    fontFamily: "Inter_800ExtraBold",
    color: "#0F172A",
    letterSpacing: -0.6,
    lineHeight: BRAND_FS * 1.1,
  },
  divider: {
    width: s(200),
    height: 2,
    backgroundColor: "#D4AF37",
    borderRadius: 1,
    marginBottom: s(10),
  },
  tagline: {
    fontSize: TAG_FS,
    fontFamily: "Inter_500Medium",
    color: "#64748B",
    letterSpacing: 0.2,
    textAlign: "center",
  },

  // Glassmorphism chips
  chipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(10),
    marginBottom: s(32),
  },
  chip: {
    backgroundColor: "rgba(16, 185, 129, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.28)",
    borderRadius: s(32),
    paddingHorizontal: CHIP_PH,
    paddingVertical: CHIP_PV,
    // Glassmorphism shadow
    shadowColor: "#10B981",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 2,
  },
  chipText: {
    fontSize: PILL_FS,
    fontFamily: "Inter_600SemiBold",
    color: "#059669",
    letterSpacing: 0.5,
  },
  chipDot: {
    width: s(4),
    height: s(4),
    borderRadius: s(2),
    backgroundColor: "#D4AF37",
  },

  // Loading dots
  dotsWrap: {
    marginBottom: s(4),
  },

  // Footer
  footer: {
    position: "absolute",
    bottom: Math.max(s(32), height * 0.048),
  },
  footerText: {
    fontSize: s(11),
    fontFamily: "Inter_400Regular",
    color: "#94A3B8",
    letterSpacing: 0.3,
  },
});
