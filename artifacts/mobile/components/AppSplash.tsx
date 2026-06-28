import React, { useEffect, useRef } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";

const mLogoImage   = require("@/assets/images/m-logo-transparent.png");
const ipoMintLogo  = require("@/assets/images/ipo-mint-logo.png");

const { width, height } = Dimensions.get("window");
const s = (n: number) => Math.round((width / 390) * n);

// Logo icon size (the M icon)
const ICON_SIZE  = s(108);

// Wordmark image: trimmed ipo-mint-logo.png is 1376×257 → ratio 5.354
const WORDMARK_W = Math.min(s(256), width - s(56));
const WORDMARK_H = Math.round(WORDMARK_W / 5.354);

const TAG_FS    = Math.max(12, s(14));
const PILL_FS   = Math.max(11, s(13));
const CHIP_PH   = s(20);
const CHIP_PV   = s(10);

// ── Loading Dots ─────────────────────────────────────────────────────────────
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
    backgroundColor: "#16A34A",
  },
});

// ── Main Splash ──────────────────────────────────────────────────────────────
interface Props { onDone: () => void }

export function AppSplash({ onDone }: Props) {
  // Icon pop-in
  const iconOpacity = useRef(new Animated.Value(0)).current;
  const iconScale   = useRef(new Animated.Value(0.72)).current;

  // Wordmark + tagline slide up
  const textOpacity   = useRef(new Animated.Value(0)).current;
  const textTranslate = useRef(new Animated.Value(24)).current;

  // Chips staggered
  const chip1 = useRef(new Animated.Value(0)).current;
  const chip2 = useRef(new Animated.Value(0)).current;
  const chip3 = useRef(new Animated.Value(0)).current;

  // Dots + fade-out
  const dotsOpacity   = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // On web, skip the full animation chain — just show briefly then dismiss.
    if (Platform.OS === "web") {
      iconOpacity.setValue(1);
      iconScale.setValue(1);
      textOpacity.setValue(1);
      textTranslate.setValue(0);
      chip1.setValue(1);
      chip2.setValue(1);
      chip3.setValue(1);
      dotsOpacity.setValue(1);
      const t = setTimeout(() => {
        Animated.timing(screenOpacity, { toValue: 0, duration: 400, useNativeDriver: false }).start(onDone);
      }, 1400);
      return () => clearTimeout(t);
    }

    const chipIn = (anim: Animated.Value, delay: number) =>
      Animated.spring(anim, { toValue: 1, tension: 85, friction: 8, delay, useNativeDriver: true });

    Animated.sequence([
      // 1) Icon pops in
      Animated.parallel([
        Animated.timing(iconOpacity, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.spring(iconScale,   { toValue: 1, tension: 100, friction: 8, useNativeDriver: true }),
      ]),
      // 2) Wordmark + tagline slide up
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
        colors={["#F0FAF4", "#DCEFD9", "#F8FFFC"]}
        locations={[0, 0.5, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.container}
      >
        {/* ── App icon ── */}
        <Animated.Image
          source={mLogoImage}
          style={[styles.icon, { opacity: iconOpacity, transform: [{ scale: iconScale }] }]}
          resizeMode="contain"
        />

        {/* ── Wordmark image + tagline (slide up) ── */}
        <Animated.View
          style={[styles.textBlock, { opacity: textOpacity, transform: [{ translateY: textTranslate }] }]}
        >
          <Image
            source={ipoMintLogo}
            style={styles.wordmark}
            resizeMode="contain"
          />

          {/* Gold divider */}
          <View style={styles.divider} />

          {/* Tagline */}
          <Text style={styles.tagline}>India's IPO Intelligence Platform</Text>
        </Animated.View>

        {/* ── Chips ── */}
        <View style={styles.chipRow}>
          {[
            { anim: chip1, label: "Invest" },
            { anim: chip2, label: "Grow"   },
            { anim: chip3, label: "Track"  },
          ].map(({ anim, label }, i, arr) => (
            <React.Fragment key={label}>
              <Animated.View style={[styles.chip, { opacity: anim, transform: [{ scale: anim }] }]}>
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

        {/* ── Footer ── */}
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

  // App icon
  icon: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    marginBottom: s(18),
  },

  // Text block
  textBlock: {
    alignItems: "center",
    marginBottom: s(28),
  },

  // Wordmark image (ipo-mint-logo.png cropped, ratio 5.354:1)
  wordmark: {
    width: WORDMARK_W,
    height: WORDMARK_H,
    marginBottom: s(12),
  },

  // Gold divider
  divider: {
    width: s(180),
    height: 2,
    backgroundColor: "#D4AF37",
    borderRadius: 1,
    marginBottom: s(10),
  },

  tagline: {
    fontSize: TAG_FS,
    fontFamily: "Inter_500Medium",
    color: "#4B7A5E",
    letterSpacing: 0.2,
    textAlign: "center",
  },

  // Chips
  chipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(10),
    marginBottom: s(32),
  },
  chip: {
    backgroundColor: "rgba(22, 163, 74, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(22, 163, 74, 0.28)",
    borderRadius: s(32),
    paddingHorizontal: CHIP_PH,
    paddingVertical: CHIP_PV,
    shadowColor: "#16A34A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 2,
  },
  chipText: {
    fontSize: PILL_FS,
    fontFamily: "Inter_600SemiBold",
    color: "#15803D",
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
    color: "#6B8F72",
    letterSpacing: 0.3,
  },
});
