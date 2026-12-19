import React, { useEffect } from "react";
import { View, StyleSheet, LayoutAnimation, Platform } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from "react-native-reanimated";

interface TopProgressBarProps {
  visible: boolean;
}

export function TopProgressBar({ visible }: TopProgressBarProps) {
  const translateX = useSharedValue(-100);

  useEffect(() => {
    if (visible) {
      translateX.value = withRepeat(
        withTiming(100, { duration: 650, easing: Easing.inOut(Easing.ease) }),
        -1,
        false
      );
    } else {
      translateX.value = -100;
    }
  }, [visible]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: `${translateX.value}%` }],
  }));

  if (!visible) return null;

  return (
    <View style={styles.track}>
      <Animated.View style={[styles.bar, animatedStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 2,
    width: "100%",
    backgroundColor: "#D1FAE5",
    overflow: "hidden",
  },
  bar: {
    height: 2,
    width: "50%",
    backgroundColor: "#10B981",
  },
});
