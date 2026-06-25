import React, { useEffect, useRef } from "react";
import { Animated, Dimensions, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  Text as SvgText,
  Path,
  G,
} from "react-native-svg";

const mLogoImage = require("@/assets/images/m-logo-transparent.png");

const { width, height } = Dimensions.get("window");

const LOGO_SIZE = Math.round(width * 0.46);
const WM_WIDTH  = Math.round(width * 0.82);
const WM_HEIGHT = Math.round(WM_WIDTH * 0.30);
const FONT_SIZE = Math.round(WM_WIDTH * 0.205);

function BrandWordmark() {
  const vw = 320;
  const vh = 96;
  const fs = 60;

  return (
    <Svg width={WM_WIDTH} height={WM_HEIGHT} viewBox={`0 0 ${vw} ${vh}`}>
      <Defs>
        <SvgLinearGradient id="mintGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%"   stopColor="#22C55E" />
          <Stop offset="55%"  stopColor="#16A34A" />
          <Stop offset="100%" stopColor="#14532D" />
        </SvgLinearGradient>
        <SvgLinearGradient id="leafGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%"   stopColor="#86EFAC" />
          <Stop offset="100%" stopColor="#16A34A" />
        </SvgLinearGradient>
      </Defs>

      {/* IPO */}
      <SvgText
        fill="#0B1A2E"
        fontSize={fs}
        fontWeight="800"
        fontFamily="Inter_800ExtraBold"
        letterSpacing={-1.5}
        x={2}
        y={78}
      >
        IPO
      </SvgText>

      {/* space gap */}
      {/* Mint */}
      <SvgText
        fill="url(#mintGrad)"
        fontSize={fs}
        fontWeight="800"
        fontFamily="Inter_800ExtraBold"
        letterSpacing={-1.5}
        x={122}
        y={78}
      >
        Mint
      </SvgText>

      {/* Two leaves above the "i" dot */}
      <G transform="translate(168, 24)">
        <G transform="rotate(-30)">
          <Path d="M 0,18 C -6,11 -6,2 0,-9 C 6,2 6,11 0,18 Z" fill="url(#leafGrad)" />
        </G>
        <G transform="translate(7,0) rotate(30)">
          <Path d="M 0,18 C -6,11 -6,2 0,-9 C 6,2 6,11 0,18 Z" fill="url(#leafGrad)" />
        </G>
      </G>
    </Svg>
  );
}

interface Props {
  onDone: () => void;
}

export function AppSplash({ onDone }: Props) {
  const logoScale      = useRef(new Animated.Value(0.4)).current;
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
      Animated.spring(logoScale, { toValue: 1, tension: 90, friction: 8, useNativeDriver: true }),
      Animated.timing(logoOpacity,    { toValue: 1, duration: 380, useNativeDriver: true }),
      Animated.timing(textOpacity,    { toValue: 1, duration: 420, delay: 140, useNativeDriver: true }),
      Animated.timing(taglineOpacity, { toValue: 1, duration: 380, delay: 300, useNativeDriver: true }),
      pillIn(pill1Anim, 450),
      pillIn(pill2Anim, 560),
      pillIn(pill3Anim, 670),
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
        {/* Logo */}
        <Animated.Image
          source={mLogoImage}
          style={[styles.logo, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}
          resizeMode="contain"
        />

        {/* Wordmark */}
        <Animated.View style={[styles.wordmarkWrap, { opacity: textOpacity }]}>
          <BrandWordmark />
        </Animated.View>

        {/* Gold divider */}
        <Animated.View style={[styles.divider, { opacity: taglineOpacity }]} />

        {/* Tagline */}
        <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>
          India's IPO Intelligence Platform
        </Animated.Text>

        {/* Keyword chips */}
        <View style={styles.pillRow}>
          <Animated.View style={[styles.pill, { opacity: pill1Anim, transform: [{ scale: pill1Anim }] }]}>
            <Text style={styles.pillText}>Invest</Text>
          </Animated.View>
          <Animated.View style={[styles.pillSep, { opacity: pill2Anim }]}>
            <View style={styles.pillDot} />
          </Animated.View>
          <Animated.View style={[styles.pill, { opacity: pill2Anim, transform: [{ scale: pill2Anim }] }]}>
            <Text style={styles.pillText}>Grow</Text>
          </Animated.View>
          <Animated.View style={[styles.pillSep, { opacity: pill3Anim }]}>
            <View style={styles.pillDot} />
          </Animated.View>
          <Animated.View style={[styles.pill, { opacity: pill3Anim, transform: [{ scale: pill3Anim }] }]}>
            <Text style={styles.pillText}>Track</Text>
          </Animated.View>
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
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    marginBottom: height * 0.032,
  },
  wordmarkWrap: {
    marginBottom: height * 0.018,
    alignItems: "center",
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
    marginBottom: height * 0.028,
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
