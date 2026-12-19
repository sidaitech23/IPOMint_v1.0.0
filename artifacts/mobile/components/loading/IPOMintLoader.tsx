import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, AccessibilityInfo } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
  FadeIn,
  FadeOut,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";

interface IPOMintLoaderProps {
  subtitle?: string;
  showProgress?: boolean;
}

const DEFAULT_MESSAGES = [
  "Fetching Live IPO Opportunities...",
  "Calculating Grey Market Premium (GMP)...",
  "Syncing Live Exchange Subscriptions...",
  "Verifying Allotment Feeds...",
];

export function IPOMintLoader({ subtitle, showProgress = true }: IPOMintLoaderProps) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [messageIndex, setMessageIndex] = useState(0);

  const rotationCW = useSharedValue(0);
  const rotationCCW = useSharedValue(0);
  const pulseScale = useSharedValue(1);
  const progressX = useSharedValue(-60);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
  }, []);

  // Cycle subtitle messages every 2.2 seconds if no custom subtitle provided
  useEffect(() => {
    if (subtitle) return;
    const interval = setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % DEFAULT_MESSAGES.length);
    }, 2200);
    return () => clearInterval(interval);
  }, [subtitle]);

  useEffect(() => {
    if (!reduceMotion) {
      // Clockwise rotation (outer ring)
      rotationCW.value = withRepeat(
        withTiming(360, { duration: 1100, easing: Easing.linear }),
        -1,
        false
      );

      // Counter-clockwise rotation (inner ring)
      rotationCCW.value = withRepeat(
        withTiming(-360, { duration: 1400, easing: Easing.linear }),
        -1,
        false
      );

      // Breathing pulse for center logo badge
      pulseScale.value = withRepeat(
        withSequence(
          withTiming(1.06, { duration: 900, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.95, { duration: 900, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );

      // Shimmer progress bar line animation
      progressX.value = withRepeat(
        withTiming(120, { duration: 1300, easing: Easing.inOut(Easing.cubic) }),
        -1,
        false
      );
    }
  }, [reduceMotion]);

  const spinCWStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotationCW.value}deg` }],
  }));

  const spinCCWStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotationCCW.value}deg` }],
  }));

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  const progressStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progressX.value }],
  }));

  const displaySubtitle = subtitle || DEFAULT_MESSAGES[messageIndex];

  return (
    <View style={styles.container}>
      {/* Background Soft Glow */}
      <View style={styles.ambientGlow} />

      {/* Main Glassmorphic Loading Card */}
      <View style={styles.card}>
        {/* Dual Orbital Ring Spinner with Center Icon */}
        <View style={styles.spinnerCenter}>
          {/* Outer Clockwise Gradient Ring */}
          {!reduceMotion && (
            <Animated.View style={[styles.outerRing, spinCWStyle]} />
          )}

          {/* Inner Counter-Clockwise Ring */}
          {!reduceMotion && (
            <Animated.View style={[styles.innerRing, spinCCWStyle]} />
          )}

          {/* Center Brand Icon Badge */}
          <Animated.View style={[styles.iconBadge, pulseStyle]}>
            <Ionicons name="trending-up" size={22} color="#10B981" />
          </Animated.View>
        </View>

        {/* Brand Name Header */}
        <View style={styles.brandRow}>
          <Text style={styles.ipoText}>IPO </Text>
          <Text style={styles.mintText}>Mint</Text>
        </View>

        {/* Dynamic Animated Subtitle */}
        <Animated.View key={displaySubtitle} entering={FadeIn.duration(300)} exiting={FadeOut.duration(200)}>
          <Text style={styles.subtitle}>{displaySubtitle}</Text>
        </Animated.View>

        {/* Shimmer Progress Track */}
        {showProgress && (
          <View style={styles.progressTrack}>
            <Animated.View style={[styles.progressIndicator, progressStyle]} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  ambientGlow: {
    position: "absolute",
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "#D1FAE5",
    opacity: 0.5,
    transform: [{ scale: 1.4 }],
  },
  card: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingVertical: 36,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#10B981",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 6,
  },
  spinnerCenter: {
    width: 80,
    height: 80,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  outerRing: {
    position: "absolute",
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 3.5,
    borderColor: "transparent",
    borderTopColor: "#10B981",
    borderRightColor: "#059669",
  },
  innerRing: {
    position: "absolute",
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2.5,
    borderColor: "transparent",
    borderBottomColor: "#34D399",
    borderLeftColor: "#6EE7B7",
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
  ipoText: {
    color: "#0F172A",
    fontSize: 26,
    fontWeight: "900",
    letterSpacing: -0.6,
  },
  mintText: {
    color: "#10B981",
    fontSize: 26,
    fontWeight: "900",
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    marginBottom: 18,
    minHeight: 20,
  },
  progressTrack: {
    width: 120,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#E2E8F0",
    overflow: "hidden",
  },
  progressIndicator: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#10B981",
  },
});
