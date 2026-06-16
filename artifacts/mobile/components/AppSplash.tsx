import React, { useEffect, useRef } from "react";
import { Animated, Dimensions, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

const mLogoImage = require("@/assets/images/m-logo-transparent.png");
const { width } = Dimensions.get("window");

interface Props {
  onDone: () => void;
}

export function AppSplash({ onDone }: Props) {
  const logoScale = useRef(new Animated.Value(0.4)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const dotScale = useRef(new Animated.Value(0.6)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Phase 1 — logo springs in
    Animated.parallel([
      Animated.spring(logoScale, {
        toValue: 1,
        tension: 100,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
    ]).start(() => {
      // Phase 2 — text + tagline fade in
      Animated.parallel([
        Animated.timing(textOpacity, {
          toValue: 1,
          duration: 350,
          useNativeDriver: true,
        }),
        Animated.timing(taglineOpacity, {
          toValue: 1,
          duration: 500,
          delay: 150,
          useNativeDriver: true,
        }),
        Animated.spring(dotScale, {
          toValue: 1,
          tension: 120,
          friction: 7,
          useNativeDriver: true,
        }),
      ]).start(() => {
        // Phase 3 — hold for 900ms then fade out
        setTimeout(() => {
          Animated.timing(screenOpacity, {
            toValue: 0,
            duration: 500,
            useNativeDriver: true,
          }).start(onDone);
        }, 900);
      });
    });
  }, []);

  return (
    <Animated.View style={[StyleSheet.absoluteFillObject, { opacity: screenOpacity, zIndex: 999 }]}>
      <LinearGradient
        colors={["#0A1628", "#0D2137", "#0F2D3F"]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={styles.container}
      >
        {/* Logo */}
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

        {/* Brand name */}
        <Animated.View style={[styles.brandRow, { opacity: textOpacity }]}>
          <Text style={styles.brandIpo}>IPO </Text>
          <Text style={styles.brandMint}>Mint</Text>
        </Animated.View>

        {/* Tagline */}
        <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>
          India's IPO Intelligence Platform
        </Animated.Text>

        {/* Live indicator */}
        <Animated.View
          style={[
            styles.liveRow,
            { opacity: taglineOpacity, transform: [{ scale: dotScale }] },
          ]}
        >
          <View style={styles.liveDot} />
          <Text style={styles.liveLabel}>Live Data</Text>
        </Animated.View>

        {/* Bottom wordmark */}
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
    width: width * 0.38,
    height: width * 0.38,
    marginBottom: 28,
    tintColor: undefined,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "baseline",
    marginBottom: 10,
  },
  brandIpo: {
    fontSize: 42,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.5,
  },
  brandMint: {
    fontSize: 42,
    fontWeight: "700",
    color: "#22C55E",
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 13,
    color: "rgba(255,255,255,0.55)",
    letterSpacing: 0.4,
    marginBottom: 20,
  },
  liveRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#22C55E",
  },
  liveLabel: {
    fontSize: 11,
    color: "#22C55E",
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  footer: {
    position: "absolute",
    bottom: 40,
  },
  footerText: {
    fontSize: 11,
    color: "rgba(255,255,255,0.2)",
    letterSpacing: 0.3,
  },
});
