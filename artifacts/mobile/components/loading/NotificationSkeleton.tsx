import React, { useEffect, useState } from "react";
import { View, StyleSheet, AccessibilityInfo } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from "react-native-reanimated";

export function NotificationSkeleton() {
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
      {[1, 2, 3].map((key) => (
        <View key={key} style={styles.row}>
          <Animated.View style={[styles.avatar, animatedStyle]} />
          <View style={styles.content}>
            <Animated.View style={[styles.titleLine, animatedStyle]} />
            <Animated.View style={[styles.subLine, animatedStyle]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#E2E8F0",
  },
  content: {
    flex: 1,
    gap: 6,
  },
  titleLine: {
    height: 14,
    width: "75%",
    borderRadius: 4,
    backgroundColor: "#E2E8F0",
  },
  subLine: {
    height: 11,
    width: "45%",
    borderRadius: 3,
    backgroundColor: "#F1F5F9",
  },
});
