import React, { useEffect, useRef } from "react";
import { Animated, Dimensions, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

const mLogoImage = require("@/assets/images/m-logo-transparent.png");
const { width } = Dimensions.get("window");

interface Props {
  onDone: () => void;
}

export function AppSplash({ onDone }: Props) {
  const logoScale = useRef(new Animated.Value(0.5)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // All elements animate in together
    Animated.parallel([
      Animated.spring(logoScale, {
        toValue: 1,
        tension: 100,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 350,
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 400,
        delay: 120,
        useNativeDriver: true,
      }),
      Animated.timing(taglineOpacity, {
        toValue: 1,
        duration: 450,
        delay: 260,
        useNativeDriver: true,
      }),
    ]).start(() => {
      // Hold then fade out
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
            {
              opacity: logoOpacity,
              transform: [{ scale: logoScale }],
            },
          ]}
          resizeMode="contain"
        />

        {/* Brand name — "IPO" dark navy + "Mint" green with two leaves above the "i" */}
        <Animated.View style={[styles.brandRow, { opacity: textOpacity }]}>
          <Text style={styles.brandIpo}>IPO </Text>
          {/* Mint rendered letter-by-letter so leaves sit above the "i" */}
          <View style={styles.mintWord}>
            <Text style={styles.brandMint}>M</Text>
            <View style={styles.mintIBox}>
              <View style={styles.leavesRow}>
                <Text style={[styles.leafEmoji, styles.leafL]}>🍃</Text>
                <Text style={[styles.leafEmoji, styles.leafR]}>🍃</Text>
              </View>
              <Text style={styles.brandMint}>i</Text>
            </View>
            <Text style={styles.brandMint}>nt</Text>
          </View>
        </Animated.View>

        {/* Divider line matching brand sheet */}
        <Animated.View style={[styles.divider, { opacity: taglineOpacity }]} />

        {/* Tagline with icon */}
        <Animated.View style={[styles.taglineRow, { opacity: taglineOpacity }]}>
          <Text style={styles.taglineIcon}>🇮🇳</Text>
          <Text style={styles.tagline}>India's IPO Intelligence Platform</Text>
        </Animated.View>

        {/* Three keyword chips */}
        <Animated.View style={[styles.pillRow, { opacity: taglineOpacity }]}>
          <View style={styles.pill}>
            <Text style={styles.pillIcon}>📈</Text>
            <Text style={styles.pillText}>Invest</Text>
          </View>
          <View style={styles.pillDot} />
          <View style={styles.pill}>
            <Text style={styles.pillIcon}>🌱</Text>
            <Text style={styles.pillText}>Grow</Text>
          </View>
          <View style={styles.pillDot} />
          <View style={styles.pill}>
            <Text style={styles.pillIcon}>🔍</Text>
            <Text style={styles.pillText}>Track</Text>
          </View>
        </Animated.View>

        {/* Bottom copyright */}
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
    marginBottom: 24,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginBottom: 8,
  },
  // Dark navy — exactly matching brand sheet "IPO"
  brandIpo: {
    fontSize: 52,
    fontFamily: "Inter_800ExtraBold",
    color: "#0B1A2E",
    letterSpacing: -1,
    lineHeight: 60,
  },
  mintWord: {
    flexDirection: "row",
    alignItems: "flex-end",
  },
  mintIBox: {
    alignItems: "center",
  },
  leavesRow: {
    flexDirection: "row",
    marginBottom: -6,
  },
  leafEmoji: {
    fontSize: 13,
    lineHeight: 16,
  },
  leafL: {
    transform: [{ scaleX: -1 }, { rotate: "-10deg" }],
    marginRight: -2,
  },
  leafR: {
    transform: [{ rotate: "10deg" }],
    marginLeft: -2,
  },
  // Bright green — exactly matching brand sheet "Mint"
  brandMint: {
    fontSize: 52,
    fontFamily: "Inter_800ExtraBold",
    color: "#16A34A",
    letterSpacing: -1,
    lineHeight: 60,
  },
  divider: {
    width: width * 0.45,
    height: 2,
    backgroundColor: "#D4AF37",
    borderRadius: 1,
    marginBottom: 12,
  },
  taglineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 20,
  },
  taglineIcon: {
    fontSize: 16,
  },
  tagline: {
    fontSize: 13.5,
    fontFamily: "Inter_600SemiBold",
    color: "#374151",
    letterSpacing: 0.2,
  },
  pillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 18,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(22, 163, 74, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(22, 163, 74, 0.22)",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  pillIcon: {
    fontSize: 14,
  },
  pillText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    color: "#0B1A2E",
    letterSpacing: 0.2,
  },
  pillDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D4AF37",
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(22, 163, 74, 0.10)",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(22, 163, 74, 0.25)",
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#16A34A",
  },
  liveLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    color: "#16A34A",
    letterSpacing: 0.5,
    textTransform: "uppercase",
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
