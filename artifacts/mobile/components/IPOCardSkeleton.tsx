import React, { useEffect, useState } from "react";
import { StyleSheet, View, AccessibilityInfo } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { useColors } from "@/hooks/useColors";

export function IPOCardSkeleton() {
  const colors = useColors();
  const [width, setWidth] = useState(300);
  const [reduceMotion, setReduceMotion] = useState(false);

  const shimmerX = useSharedValue(-1);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      setReduceMotion(enabled);
    });
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      shimmerX.value = -1;
      return;
    }
    shimmerX.value = withRepeat(
      withTiming(1, {
        duration: 1800,
        easing: Easing.linear,
      }),
      -1,
      false
    );
  }, [reduceMotion]);

  const shimmerStyle = useAnimatedStyle(() => {
    return {
      transform: [
        {
          translateX: shimmerX.value * (width + 120) - 60,
        },
      ],
    };
  });

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
        },
      ]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={[styles.logoPlaceholder, { backgroundColor: colors.muted }]} />
        <View style={styles.nameBlock}>
          <View style={[styles.titlePlaceholder, { backgroundColor: colors.muted }]} />
          <View style={[styles.subtitlePlaceholder, { backgroundColor: colors.muted }]} />
        </View>
        <View style={[styles.headerBookmarkPlaceholder, { backgroundColor: colors.muted }]} />
      </View>

      {/* Stats Grid */}
      <View style={styles.statsGrid}>
        <View style={styles.statColumn}>
          <View style={[styles.statLabelPlaceholder, { backgroundColor: colors.muted }]} />
          <View style={[styles.statValuePlaceholder, { backgroundColor: colors.muted }]} />
        </View>
        <View style={styles.statColumn}>
          <View style={[styles.statLabelPlaceholder, { backgroundColor: colors.muted }]} />
          <View style={[styles.statValuePlaceholder, { backgroundColor: colors.muted }]} />
        </View>
        <View style={styles.statColumn}>
          <View style={[styles.statLabelPlaceholder, { backgroundColor: colors.muted }]} />
          <View style={[styles.statValuePlaceholder, { backgroundColor: colors.muted }]} />
        </View>
      </View>

      {/* Divider */}
      <View style={[styles.divider, { backgroundColor: colors.border }]} />

      {/* Footer */}
      <View style={styles.footerRow}>
        <View style={[styles.badgePlaceholder, { backgroundColor: colors.muted }]} />
        <View style={[styles.sharePlaceholder, { backgroundColor: colors.muted }]} />
      </View>

      {/* Shimmer Overlay */}
      {!reduceMotion && (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.shimmerContainer,
            shimmerStyle,
          ]}
        >
          <LinearGradient
            colors={[
              "rgba(255, 255, 255, 0)",
              "rgba(224, 242, 254, 0.15)",
              "rgba(209, 250, 229, 0.4)",
              "rgba(224, 242, 254, 0.15)",
              "rgba(255, 255, 255, 0)",
            ]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  logoPlaceholder: {
    width: 88,
    height: 48,
    borderRadius: 10,
  },
  nameBlock: {
    flex: 1,
    gap: 6,
  },
  titlePlaceholder: {
    width: 170,
    height: 14,
    borderRadius: 3,
  },
  subtitlePlaceholder: {
    width: 140,
    height: 10,
    borderRadius: 3,
  },
  statsGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  statColumn: {
    flex: 1,
    gap: 6,
  },
  statLabelPlaceholder: {
    width: 50,
    height: 8,
    borderRadius: 2,
  },
  statValuePlaceholder: {
    width: 70,
    height: 12,
    borderRadius: 3,
  },
  divider: {
    height: 1,
    marginBottom: 10,
  },
  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  badgePlaceholder: {
    width: 90,
    height: 22,
    borderRadius: 6,
  },
  sharePlaceholder: {
    width: 16,
    height: 16,
    borderRadius: 4,
  },
  headerBookmarkPlaceholder: {
    width: 18,
    height: 18,
    borderRadius: 4,
    alignSelf: "flex-start",
    marginTop: 2,
  },
  shimmerContainer: {
    width: 150,
    height: "100%",
    position: "absolute",
    top: 0,
    bottom: 0,
  },
});
