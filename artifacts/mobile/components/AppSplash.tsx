import React, { useEffect, useRef } from "react";
import { Animated, Dimensions, StyleSheet, Text, View, Easing } from "react-native";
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
const { width } = Dimensions.get("window");

// Single SVG wordmark: "IPO Mint" with gradient Mint + SVG leaves above "i"
function BrandWordmark() {
  // ViewBox: 300w × 85h
  // "IPO " baseline at y=72, "Mint" baseline at y=72
  // Leaves sit at roughly y=6-30, centered above the "i" in "Mint"
  // At fontSize=52 ExtraBold: "IPO " ≈ 130px, "M" ≈ 42px → "i" center ≈ x=186
  return (
    <Svg width={280} height={85} viewBox="0 0 280 85">
      <Defs>
        {/* Vertical gradient for "Mint" — bright green top → deep forest bottom */}
        <SvgLinearGradient id="mintGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#22C55E" />
          <Stop offset="60%" stopColor="#16A34A" />
          <Stop offset="100%" stopColor="#15803D" />
        </SvgLinearGradient>
        {/* Gradient for SVG leaves */}
        <SvgLinearGradient id="leafGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#86EFAC" />
          <Stop offset="100%" stopColor="#16A34A" />
        </SvgLinearGradient>
      </Defs>

      {/* ── "IPO" — deep navy, ultra-bold ── */}
      <SvgText
        fill="#0B1A2E"
        fontSize={54}
        fontWeight="800"
        fontFamily="Inter_800ExtraBold"
        letterSpacing={-1}
        x={2}
        y={72}
      >
        IPO
      </SvgText>

      {/* ── "Mint" — green gradient ── */}
      <SvgText
        fill="url(#mintGrad)"
        fontSize={54}
        fontWeight="800"
        fontFamily="Inter_800ExtraBold"
        letterSpacing={-1}
        x={108}
        y={72}
      >
        Mint
      </SvgText>

      {/* ── Two SVG leaves above the "i" in "Mint" ── */}
      {/* Mint starts at x=108, "M" ≈ 42px wide → "i" center ≈ 108+42+8 = 158 */}
      <G transform="translate(153, 22)">
        {/* Left leaf — tilted outward to the left */}
        <G transform="rotate(-28)">
          <Path
            d="M 0,16 C -5.5,10 -5.5,2 0,-8 C 5.5,2 5.5,10 0,16 Z"
            fill="url(#leafGrad)"
          />
        </G>
        {/* Right leaf — tilted outward to the right */}
        <G transform="translate(6,0) rotate(28)">
          <Path
            d="M 0,16 C -5.5,10 -5.5,2 0,-8 C 5.5,2 5.5,10 0,16 Z"
            fill="url(#leafGrad)"
          />
        </G>
      </G>
    </Svg>
  );
}

interface Props {
  onDone: () => void;
}

export function AppSplash({ onDone }: Props) {
  const logoScale   = useRef(new Animated.Value(0.5)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const pill1Anim   = useRef(new Animated.Value(0)).current;
  const pill2Anim   = useRef(new Animated.Value(0)).current;
  const pill3Anim   = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const pillIn = (anim: Animated.Value, delay: number) =>
      Animated.spring(anim, {
        toValue: 1,
        tension: 80,
        friction: 9,
        delay,
        useNativeDriver: true,
      });

    Animated.parallel([
      Animated.spring(logoScale, { toValue: 1, tension: 100, friction: 8, useNativeDriver: true }),
      Animated.timing(logoOpacity, { toValue: 1, duration: 350, useNativeDriver: true }),
      Animated.timing(textOpacity, { toValue: 1, duration: 400, delay: 120, useNativeDriver: true }),
      Animated.timing(taglineOpacity, { toValue: 1, duration: 380, delay: 280, useNativeDriver: true }),
      pillIn(pill1Anim, 420),
      pillIn(pill2Anim, 530),
      pillIn(pill3Anim, 640),
    ]).start(() => {
      setTimeout(() => {
        Animated.timing(screenOpacity, {
          toValue: 0,
          duration: 480,
          useNativeDriver: true,
        }).start(onDone);
      }, 1100);
    });
  }, []);

  return (
    <Animated.View style={[StyleSheet.absoluteFillObject, { opacity: screenOpacity, zIndex: 999 }]}>
      <LinearGradient
        colors={["#FFFFFF", "#F0F9F4", "#E8F5EE"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.container}
      >
        {/* M Logo */}
        <Animated.Image
          source={mLogoImage}
          style={[
            styles.logo,
            { opacity: logoOpacity, transform: [{ scale: logoScale }] },
          ]}
          resizeMode="contain"
        />

        {/* SVG brand wordmark */}
        <Animated.View style={[styles.wordmarkWrap, { opacity: textOpacity }]}>
          <BrandWordmark />
        </Animated.View>

        {/* Gold divider */}
        <Animated.View style={[styles.divider, { opacity: taglineOpacity }]} />

        {/* Tagline — no flag, clean professional */}
        <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>
          India's IPO Intelligence Platform
        </Animated.Text>

        {/* Three keyword chips — staggered spring-in, no emojis */}
        <View style={styles.pillRow}>
          <Animated.View style={[styles.pill, {
            opacity: pill1Anim,
            transform: [{ scale: pill1Anim }],
          }]}>
            <Text style={styles.pillText}>Invest</Text>
          </Animated.View>

          <Animated.View style={[styles.pillSep, { opacity: pill2Anim }]}>
            <View style={styles.pillDot} />
          </Animated.View>

          <Animated.View style={[styles.pill, {
            opacity: pill2Anim,
            transform: [{ scale: pill2Anim }],
          }]}>
            <Text style={styles.pillText}>Grow</Text>
          </Animated.View>

          <Animated.View style={[styles.pillSep, { opacity: pill3Anim }]}>
            <View style={styles.pillDot} />
          </Animated.View>

          <Animated.View style={[styles.pill, {
            opacity: pill3Anim,
            transform: [{ scale: pill3Anim }],
          }]}>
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
  },
  logo: {
    width: width * 0.36,
    height: width * 0.36,
    marginBottom: 20,
  },
  wordmarkWrap: {
    marginBottom: 4,
  },
  divider: {
    width: width * 0.48,
    height: 2,
    backgroundColor: "#D4AF37",
    borderRadius: 1,
    marginBottom: 12,
  },
  tagline: {
    fontSize: 12.5,
    fontFamily: "Inter_500Medium",
    color: "#6B7280",
    letterSpacing: 0.35,
    marginBottom: 18,
  },
  pillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pill: {
    backgroundColor: "rgba(22, 163, 74, 0.07)",
    borderWidth: 1,
    borderColor: "rgba(22, 163, 74, 0.20)",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  pillSep: {
    alignItems: "center",
    justifyContent: "center",
  },
  pillText: {
    fontSize: 12.5,
    fontFamily: "Inter_600SemiBold",
    color: "#15803D",
    letterSpacing: 0.4,
  },
  pillDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D4AF37",
  },
  footer: {
    position: "absolute",
    bottom: 40,
  },
  footerText: {
    fontSize: 11,
    color: "#CBD5E1",
    letterSpacing: 0.3,
  },
});
