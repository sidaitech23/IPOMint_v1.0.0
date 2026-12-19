import React, { useEffect, useState } from "react";
import { View, StyleSheet, AccessibilityInfo } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from "react-native-reanimated";

export function IPODetailSkeleton() {
  const [reduceMotion, setReduceMotion] = useState(false);
  const opacity = useSharedValue(0.5);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
  }, []);

  useEffect(() => {
    if (!reduceMotion) {
      opacity.value = withRepeat(
        withTiming(0.9, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        -1,
        true
      );
    }
  }, [reduceMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <View style={styles.container}>
      {/* Header Bar Skeleton */}
      <View style={styles.header}>
        <Animated.View style={[styles.backBtn, animatedStyle]} />
        <Animated.View style={[styles.headerTitle, animatedStyle]} />
        <View style={styles.headerIcons}>
          <Animated.View style={[styles.iconCircle, animatedStyle]} />
          <Animated.View style={[styles.iconCircle, animatedStyle]} />
        </View>
      </View>

      {/* Hero Card Skeleton */}
      <View style={styles.heroCard}>
        <View style={styles.companyRow}>
          <Animated.View style={[styles.logoTile, animatedStyle]} />
          <View style={styles.nameBlock}>
            <Animated.View style={[styles.companyName, animatedStyle]} />
            <Animated.View style={[styles.symbolLine, animatedStyle]} />
          </View>
        </View>

        <View style={styles.heroMetrics}>
          <View style={styles.metricCol}>
            <Animated.View style={[styles.labelLine, animatedStyle]} />
            <Animated.View style={[styles.valLine, animatedStyle]} />
          </View>
          <View style={styles.metricCol}>
            <Animated.View style={[styles.labelLine, animatedStyle]} />
            <Animated.View style={[styles.valLine, animatedStyle]} />
          </View>
          <View style={styles.metricCol}>
            <Animated.View style={[styles.labelLine, animatedStyle]} />
            <Animated.View style={[styles.valLine, animatedStyle]} />
          </View>
        </View>

        <Animated.View style={[styles.applyBtn, animatedStyle]} />
      </View>

      {/* Tab Row Skeleton */}
      <View style={styles.tabRow}>
        {[1, 2, 3, 4].map((t) => (
          <Animated.View key={t} style={[styles.tabPill, animatedStyle]} />
        ))}
      </View>

      {/* Score Card Skeleton */}
      <View style={styles.card}>
        <Animated.View style={[styles.cardHeaderTitle, animatedStyle]} />
        <View style={styles.scoreRow}>
          <Animated.View style={[styles.donutCircle, animatedStyle]} />
          <View style={{ gap: 8, flex: 1 }}>
            <Animated.View style={[styles.companyName, { width: "60%" }, animatedStyle]} />
            <Animated.View style={[styles.symbolLine, { width: "85%" }, animatedStyle]} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    padding: 16,
    gap: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#E2E8F0",
  },
  headerTitle: {
    width: 140,
    height: 18,
    borderRadius: 4,
    backgroundColor: "#E2E8F0",
  },
  headerIcons: {
    flexDirection: "row",
    gap: 8,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#E2E8F0",
  },
  heroCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 16,
  },
  companyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  logoTile: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#E2E8F0",
  },
  nameBlock: {
    flex: 1,
    gap: 6,
  },
  companyName: {
    height: 16,
    width: "70%",
    borderRadius: 4,
    backgroundColor: "#E2E8F0",
  },
  symbolLine: {
    height: 12,
    width: "40%",
    borderRadius: 3,
    backgroundColor: "#F1F5F9",
  },
  heroMetrics: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: "#F1F5F9",
  },
  metricCol: {
    gap: 4,
    flex: 1,
  },
  labelLine: {
    height: 10,
    width: "60%",
    borderRadius: 3,
    backgroundColor: "#F1F5F9",
  },
  valLine: {
    height: 14,
    width: "80%",
    borderRadius: 4,
    backgroundColor: "#E2E8F0",
  },
  applyBtn: {
    height: 44,
    borderRadius: 10,
    backgroundColor: "#E2E8F0",
  },
  tabRow: {
    flexDirection: "row",
    gap: 8,
  },
  tabPill: {
    height: 34,
    flex: 1,
    borderRadius: 8,
    backgroundColor: "#E2E8F0",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 12,
  },
  cardHeaderTitle: {
    height: 16,
    width: "40%",
    borderRadius: 4,
    backgroundColor: "#E2E8F0",
  },
  scoreRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  donutCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#E2E8F0",
  },
});
