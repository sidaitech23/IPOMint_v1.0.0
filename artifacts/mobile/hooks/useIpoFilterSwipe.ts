import { useMemo, useCallback } from "react";
import * as Haptics from "expo-haptics";
import { Gesture } from "react-native-gesture-handler";
import {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
} from "react-native-reanimated";

export type StatusFilterKey = "upcoming" | "live" | "closed";

export const FILTER_ORDER: StatusFilterKey[] = ["upcoming", "live", "closed"];

const SWIPE_THRESHOLD = 50; // px distance threshold
const VELOCITY_THRESHOLD = 450; // px/s velocity threshold

interface UseIpoFilterSwipeOptions {
  selectedFilter: StatusFilterKey;
  onFilterChange: (nextFilter: StatusFilterKey) => void;
  enabled?: boolean;
}

export function useIpoFilterSwipe({
  selectedFilter,
  onFilterChange,
  enabled = true,
}: UseIpoFilterSwipeOptions) {
  const translateX = useSharedValue(0);

  const currentIndex = useMemo(() => {
    const idx = FILTER_ORDER.indexOf(selectedFilter);
    return idx !== -1 ? idx : 0;
  }, [selectedFilter]);

  const triggerFilterChange = useCallback(
    (nextFilter: StatusFilterKey) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onFilterChange(nextFilter);
    },
    [onFilterChange]
  );

  const panGesture = useMemo(() => {
    return Gesture.Pan()
      .enabled(enabled)
      .activeOffsetX([-20, 20])
      .failOffsetY([-15, 15])
      .onUpdate((event) => {
        const { translationX } = event;

        // Boundary resistance calculation
        const isAtStartBoundary = currentIndex === 0 && translationX > 0; // Swiping right on Upcoming
        const isAtEndBoundary = currentIndex === FILTER_ORDER.length - 1 && translationX < 0; // Swiping left on Closed

        if (isAtStartBoundary || isAtEndBoundary) {
          // Rubber-band resistance
          translateX.value = translationX * 0.25;
        } else {
          translateX.value = translationX * 0.85;
        }
      })
      .onEnd((event) => {
        const { translationX, velocityX } = event;
        let nextFilter: StatusFilterKey | null = null;

        // Swipe Left -> Go to Next Filter (e.g. Upcoming -> Live -> Closed)
        if (translationX < -SWIPE_THRESHOLD || velocityX < -VELOCITY_THRESHOLD) {
          if (currentIndex < FILTER_ORDER.length - 1) {
            nextFilter = FILTER_ORDER[currentIndex + 1];
          }
        }
        // Swipe Right -> Go to Previous Filter (e.g. Closed -> Live -> Upcoming)
        else if (translationX > SWIPE_THRESHOLD || velocityX > VELOCITY_THRESHOLD) {
          if (currentIndex > 0) {
            nextFilter = FILTER_ORDER[currentIndex - 1];
          }
        }

        if (nextFilter && nextFilter !== selectedFilter) {
          runOnJS(triggerFilterChange)(nextFilter);
        }

        // Reset translation with smooth spring
        translateX.value = withSpring(0, { damping: 22, stiffness: 250 });
      });
  }, [currentIndex, enabled, selectedFilter, triggerFilterChange, translateX]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: translateX.value }],
    };
  });

  return {
    panGesture,
    animatedStyle,
  };
}
