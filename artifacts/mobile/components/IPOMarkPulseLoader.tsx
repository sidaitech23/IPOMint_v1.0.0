import React, { useEffect } from "react";
import { StyleSheet, View, Text } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from "react-native-reanimated";

export function IPOMarkPulseLoader() {
  const scale = useSharedValue(0.96);
  const opacity = useSharedValue(0.85);

  useEffect(() => {
    scale.value = withRepeat(
      withTiming(1.04, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
    opacity.value = withRepeat(
      withTiming(1.0, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
  }, []);

  const pulseStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: scale.value }],
      opacity: opacity.value,
    };
  });

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.brandWrap, pulseStyle]}>
        <Text style={styles.ipoText}>IPO </Text>
        <Text style={styles.mintText}>Mint</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
  },
  brandWrap: {
    flexDirection: "row",
    alignItems: "center",
  },
  ipoText: {
    color: "#0F172A",
    fontSize: 34,
    fontWeight: "900",
    letterSpacing: -0.8,
  },
  mintText: {
    color: "#10B981",
    fontSize: 34,
    fontWeight: "900",
    letterSpacing: -0.8,
  },
});
