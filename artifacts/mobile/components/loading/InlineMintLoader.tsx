import React, { useEffect, useState } from "react";
import { View, StyleSheet, AccessibilityInfo } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from "react-native-reanimated";

interface InlineMintLoaderProps {
  size?: number;
  variant?: "mint" | "light";
}

export function InlineMintLoader({ size = 16, variant = "mint" }: InlineMintLoaderProps) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const rotation = useSharedValue(0);

  const activeColor = variant === "light" ? "#FFFFFF" : "#10B981";
  const trackColor = variant === "light" ? "rgba(255, 255, 255, 0.25)" : "#D1FAE5";

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
  }, []);

  useEffect(() => {
    if (!reduceMotion) {
      rotation.value = withRepeat(
        withTiming(360, { duration: 800, easing: Easing.linear }),
        -1,
        false
      );
    }
  }, [reduceMotion]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  const borderWidth = Math.max(2, Math.round(size / 7));

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <View
        style={[
          styles.track,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth,
            borderColor: trackColor,
          },
        ]}
      />
      {!reduceMotion && (
        <Animated.View
          style={[
            styles.segment,
            spinStyle,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              borderWidth,
              borderColor: "transparent",
              borderTopColor: activeColor,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
  track: {
    position: "absolute",
  },
  segment: {
    position: "absolute",
  },
});
