import React, { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, View, AccessibilityInfo } from "react-native";

interface LivePulseProps {
  color?: string;
  size?: number;
}

export function LivePulse({ color = "#069341", size = 8 }: LivePulseProps) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const pulse1 = useRef(new Animated.Value(1)).current;
  const pulse2 = useRef(new Animated.Value(1)).current;
  const opacity1 = useRef(new Animated.Value(0.8)).current;
  const opacity2 = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      setReduceMotion(enabled);
    });
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      pulse1.setValue(1);
      pulse2.setValue(1);
      opacity1.setValue(1);
      opacity2.setValue(1);
      return;
    }

    const anim = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(pulse1, { toValue: 2.0, duration: 1800, useNativeDriver: true }),
          Animated.timing(pulse1, { toValue: 1, duration: 0, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(opacity1, { toValue: 0, duration: 1800, useNativeDriver: true }),
          Animated.timing(opacity1, { toValue: 0.8, duration: 0, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.delay(600),
          Animated.timing(pulse2, { toValue: 2.4, duration: 1800, useNativeDriver: true }),
          Animated.timing(pulse2, { toValue: 1, duration: 0, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.delay(600),
          Animated.timing(opacity2, { toValue: 0, duration: 1800, useNativeDriver: true }),
          Animated.timing(opacity2, { toValue: 0.6, duration: 0, useNativeDriver: true }),
        ]),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [pulse1, pulse2, opacity1, opacity2, reduceMotion]);

  return (
    <View style={[styles.container, { width: size * 3, height: size * 3 }]}>
      {!reduceMotion && (
        <>
          <Animated.View
            style={[
              styles.ring,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                backgroundColor: color,
                transform: [{ scale: pulse2 }],
                opacity: opacity2,
              },
            ]}
          />
          <Animated.View
            style={[
              styles.ring,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                backgroundColor: color,
                transform: [{ scale: pulse1 }],
                opacity: opacity1,
              },
            ]}
          />
        </>
      )}
      <View
        style={[
          styles.dot,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    position: "absolute",
  },
  dot: {
    position: "absolute",
  },
});
