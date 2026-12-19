import React, { useEffect, useRef } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";

const mLogoImage = require("@/assets/images/m-logo-transparent.png");
const ipoMintLogo = require("@/assets/images/ipo-mint-logo.png");

const { width, height } = Dimensions.get("window");
const s = (n: number) => Math.round((width / 390) * n);

const ICON_SIZE = s(128);
const WORDMARK_W = Math.min(s(224), width - s(56));
const WORDMARK_H = Math.round(WORDMARK_W / 5.354);

// Create animated components
const AnimatedImage = Animated.createAnimatedComponent(Image);

interface Props {
  onDone: () => void;
}

export function AppSplash({ onDone }: Props) {
  // Main screen container animations
  const contentOpacity = useRef(new Animated.Value(1)).current;
  const contentScale = useRef(new Animated.Value(1)).current;
  const contentTranslateY = useRef(new Animated.Value(0)).current;

  // Background gradient brightening on exit
  const bgBrighten = useRef(new Animated.Value(0)).current;

  // Background particles (Bokeh)
  const particle1Y = useRef(new Animated.Value(height + s(50))).current;
  const particle2Y = useRef(new Animated.Value(height + s(150))).current;
  const particle3Y = useRef(new Animated.Value(height + s(250))).current;
  const particle4Y = useRef(new Animated.Value(height + s(350))).current;

  // Background light bloom drift
  const bloomX = useRef(new Animated.Value(-s(150))).current;
  const bloomY = useRef(new Animated.Value(height * 0.7)).current;

  // Full screen wipe transition overlay on exit (runs completely solid)
  const screenWipeX = useRef(new Animated.Value(-width * 1.8)).current;

  // Intro Burst lens flare pulse (0.0s - 0.6s)
  const flareScale = useRef(new Animated.Value(0)).current;
  const flareOpacity = useRef(new Animated.Value(0)).current;

  // 1. Logo container 3D Entrance (0.3s - 1.1s)
  const logoScale = useRef(new Animated.Value(0.4)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoRotateX = useRef(new Animated.Value(-20)).current;
  const logoRotateY = useRef(new Animated.Value(25)).current;

  // 2. Logo Layer Animations (running 100% on Native Driver)
  // M Base Layer (fade, translate up, and scale pop)
  const mBaseOpacity = useRef(new Animated.Value(0)).current;
  const mBaseScale = useRef(new Animated.Value(0.85)).current;
  const mBaseY = useRef(new Animated.Value(20)).current;

  // Candlesticks rising translation offsets (start hidden below crop window)
  const candle1Y = useRef(new Animated.Value(ICON_SIZE * 0.20)).current;
  const candle2Y = useRef(new Animated.Value(ICON_SIZE * 0.28)).current;
  const candle3Y = useRef(new Animated.Value(ICON_SIZE * 0.37)).current;
  const candle4Y = useRef(new Animated.Value(ICON_SIZE * 0.43)).current;

  // Gold trendline slide progress (0 -> 1)
  const arrowProgress = useRef(new Animated.Value(0)).current;
  const cometOpacity = useRef(new Animated.Value(0)).current;

  // Leaves spring pop + rotational wiggle
  const leavesScale = useRef(new Animated.Value(0)).current;
  const leavesRotate = useRef(new Animated.Value(-15)).current;

  // 3. Wordmark Reveal (1.6s - 2.4s)
  const wordmarkOpacity = useRef(new Animated.Value(0)).current;
  const wordmarkTranslateY = useRef(new Animated.Value(16)).current;
  const textSweepX = useRef(new Animated.Value(-s(150))).current;

  // 4. Divider + Tagline (2.2s - 2.8s)
  const dividerOpacity = useRef(new Animated.Value(0)).current;
  const dividerWidth = useRef(new Animated.Value(0)).current;
  const dividerGlowX = useRef(new Animated.Value(0)).current;
  const dividerGlowOpacity = useRef(new Animated.Value(0)).current;

  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const taglineSpacing = useRef(new Animated.Value(0)).current; // condensed -> normal

  // 5. Bottom Tags (2.8s - 3.4s) - bouncy spring entrance
  const tag1Opacity = useRef(new Animated.Value(0)).current;
  const tag1Scale = useRef(new Animated.Value(0.4)).current;
  const tag1Y = useRef(new Animated.Value(24)).current;

  const dot1Opacity = useRef(new Animated.Value(0)).current;

  const tag2Opacity = useRef(new Animated.Value(0)).current;
  const tag2Scale = useRef(new Animated.Value(0.4)).current;
  const tag2Y = useRef(new Animated.Value(24)).current;

  const dot2Opacity = useRef(new Animated.Value(0)).current;

  const tag3Opacity = useRef(new Animated.Value(0)).current;
  const tag3Scale = useRef(new Animated.Value(0.4)).current;
  const tag3Y = useRef(new Animated.Value(24)).current;

  // 6. Footer (3.2s - 3.8s)
  const footerOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Background light bloom drift loop (4s duration)
    Animated.parallel([
      Animated.timing(bloomX, { toValue: width + s(100), duration: 4000, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(bloomY, { toValue: height * 0.15, duration: 4000, easing: Easing.linear, useNativeDriver: true }),
    ]).start();

    // Background bokeh particles drift loop (4s duration)
    Animated.parallel([
      Animated.timing(particle1Y, { toValue: -s(50), duration: 4000, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(particle2Y, { toValue: -s(50), duration: 3800, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(particle3Y, { toValue: -s(50), duration: 3900, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(particle4Y, { toValue: -s(50), duration: 3700, easing: Easing.linear, useNativeDriver: true }),
    ]).start();

    // Intro Lens Flare Burst (0.0s - 0.6s)
    const flareAnimation = Animated.parallel([
      Animated.timing(flareScale, {
        toValue: 2.8,
        duration: 600,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(flareOpacity, { toValue: 0.7, duration: 250, useNativeDriver: true }),
        Animated.timing(flareOpacity, { toValue: 0, duration: 350, useNativeDriver: true }),
      ]),
    ]);

    // Logo 3D tilt entrance (0.3s - 1.1s)
    const logoEntranceAnimation = Animated.parallel([
      Animated.spring(logoScale, { toValue: 1.0, tension: 80, friction: 6.5, delay: 300, useNativeDriver: true }),
      Animated.timing(logoOpacity, { toValue: 1.0, duration: 600, delay: 300, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      Animated.spring(logoRotateX, { toValue: 0, tension: 80, friction: 7.5, delay: 300, useNativeDriver: true }),
      Animated.spring(logoRotateY, { toValue: 0, tension: 80, friction: 7.5, delay: 300, useNativeDriver: true }),
    ]);

    // Logo build sequence (0.8s - 2.2s) - All using useNativeDriver: true
    const logoAnimation = Animated.parallel([
      // 0.8s - 1.2s: M base vertical fade, slide up, and scale
      Animated.parallel([
        Animated.timing(mBaseOpacity, { toValue: 1, duration: 450, delay: 800, useNativeDriver: true }),
        Animated.spring(mBaseScale, { toValue: 1, tension: 85, friction: 6, delay: 800, useNativeDriver: true }),
        Animated.spring(mBaseY, { toValue: 0, tension: 85, friction: 6, delay: 800, useNativeDriver: true }),
      ]),
      // 1.1s - 1.6s: Candlesticks rising staggered (spring translation up)
      Animated.parallel([
        Animated.spring(candle1Y, { toValue: 0, tension: 100, friction: 6, delay: 1100, useNativeDriver: true }),
        Animated.spring(candle2Y, { toValue: 0, tension: 100, friction: 6, delay: 1180, useNativeDriver: true }),
        Animated.spring(candle3Y, { toValue: 0, tension: 100, friction: 6, delay: 1260, useNativeDriver: true }),
        Animated.spring(candle4Y, { toValue: 0, tension: 100, friction: 6, delay: 1340, useNativeDriver: true }),
      ]),
      // 1.5s - 2.0s: Gold trendline arc with comet glow trail (ease-out-quint)
      Animated.parallel([
        Animated.timing(arrowProgress, { toValue: 1, duration: 500, delay: 1500, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }),
        Animated.sequence([
          Animated.delay(1500),
          Animated.timing(cometOpacity, { toValue: 1, duration: 80, useNativeDriver: true }),
          Animated.delay(470),
          Animated.timing(cometOpacity, { toValue: 0, duration: 50, useNativeDriver: true }),
        ]),
      ]),
      // 1.9s - 2.2s: Springy leaves pop with rotational wiggle
      Animated.parallel([
        Animated.spring(leavesScale, { toValue: 1, tension: 120, friction: 5, delay: 1900, useNativeDriver: true }),
        Animated.spring(leavesRotate, { toValue: 0, tension: 90, friction: 4, delay: 1900, useNativeDriver: true }),
      ]),
    ]);

    // Wordmark reveal (1.6s - 2.4s)
    const wordmarkAnimation = Animated.parallel([
      Animated.timing(wordmarkOpacity, {
        toValue: 1,
        duration: 800,
        delay: 1600,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(wordmarkTranslateY, {
        toValue: 0,
        duration: 800,
        delay: 1600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      // Shimmer sweep across logo during wordmark fade
      Animated.timing(textSweepX, {
        toValue: 250,
        duration: 600,
        delay: 1800,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    ]);

    // Divider line draw & Tagline contraction fade (2.2s - 2.8s)
    const taglineAnimation = Animated.parallel([
      // Divider drawing with glowing tip
      Animated.parallel([
        Animated.timing(dividerOpacity, { toValue: 1, duration: 450, delay: 2200, useNativeDriver: false }),
        Animated.timing(dividerWidth, { toValue: s(180), duration: 450, delay: 2200, easing: Easing.out(Easing.ease), useNativeDriver: false }),
        Animated.timing(dividerGlowX, { toValue: s(180), duration: 450, delay: 2200, easing: Easing.out(Easing.ease), useNativeDriver: false }),
        Animated.sequence([
          Animated.delay(2200),
          Animated.timing(dividerGlowOpacity, { toValue: 1, duration: 50, useNativeDriver: false }),
          Animated.delay(350),
          Animated.timing(dividerGlowOpacity, { toValue: 0, duration: 50, useNativeDriver: false }),
        ]),
      ]),
      // Tagline contraction
      Animated.parallel([
        Animated.timing(taglineOpacity, { toValue: 1, duration: 450, delay: 2400, useNativeDriver: true }),
        Animated.timing(taglineSpacing, { toValue: 1, duration: 450, delay: 2400, easing: Easing.out(Easing.ease), useNativeDriver: false }),
      ]),
    ]);

    // Bottom tags spring rise staggered (2.8s - 3.4s) - bouncy physics
    const tagReveal = (opacity: Animated.Value, scale: Animated.Value, translateY: Animated.Value, delay: number) =>
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 350, delay, useNativeDriver: true }),
        Animated.spring(scale, { toValue: 1.0, tension: 105, friction: 5.5, delay, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: 0, duration: 350, delay, easing: Easing.out(Easing.back(1.5)), useNativeDriver: true }),
      ]);

    const tagsAnimation = Animated.parallel([
      tagReveal(tag1Opacity, tag1Scale, tag1Y, 2800),
      Animated.timing(dot1Opacity, { toValue: 1, duration: 150, delay: 2950, useNativeDriver: true }),

      tagReveal(tag2Opacity, tag2Scale, tag2Y, 3000),
      Animated.timing(dot2Opacity, { toValue: 1, duration: 150, delay: 3150, useNativeDriver: true }),

      tagReveal(tag3Opacity, tag3Scale, tag3Y, 3200),
    ]);

    // Footer Fade In (3.2s - 3.8s)
    const footerAnimation = Animated.timing(footerOpacity, {
      toValue: 1,
      duration: 500,
      delay: 3200,
      useNativeDriver: true,
    });

    // Start all sequences synchronously
    Animated.parallel([
      flareAnimation,
      logoEntranceAnimation,
      logoAnimation,
      wordmarkAnimation,
      taglineAnimation,
      tagsAnimation,
      footerAnimation,
    ]).start(() => {
      // 3.6s - 3.8s: Hold steady
      // 3.8s - 4.3s: Outro zoom out + bright fade + full screen sweep transition
      setTimeout(() => {
        Animated.parallel([
          Animated.timing(contentOpacity, {
            toValue: 0,
            duration: 400,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(contentScale, {
            toValue: 1.04, // Subtle cinematic scale-up reveal
            duration: 400,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(contentTranslateY, {
            toValue: -s(16), // Elegant upward drift
            duration: 400,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(bgBrighten, {
            toValue: 1,
            duration: 450,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(screenWipeX, {
            toValue: width * 1.8,
            duration: 500,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]).start(onDone);
      }, 200); // 3.6s (tags complete) + 200ms = 3.8s exit trigger
    });
  }, []);

  // Interpolated letter spacing for tagline (slightly wide-spaced to normal/contracted)
  const letterSpacingStyle = taglineSpacing.interpolate({
    inputRange: [0, 1],
    outputRange: [3.8, 0.3], // Elegant spacing contraction reveal
  });

  // Leaves rotation interpolation
  const leavesRotateStr = leavesRotate.interpolate({
    inputRange: [-15, 0],
    outputRange: ["-15deg", "0deg"],
  });

  // 3D rotation string conversions
  const logoRotateXStr = logoRotateX.interpolate({
    inputRange: [-20, 0],
    outputRange: ["-20deg", "0deg"],
  });
  const logoRotateYStr = logoRotateY.interpolate({
    inputRange: [0, 25],
    outputRange: ["0deg", "25deg"],
  });

  // Sliding window translations for the trendline (arrowW = ICON_SIZE * 0.75)
  const arrowW = ICON_SIZE * 0.75;
  const arrowTranslateParent = arrowProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [-arrowW, 0],
  });
  const arrowTranslateChild = arrowProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [arrowW, 0],
  });

  // Native comet translation calculations mapped directly from progress to pixels
  // Multiplying coordinate values by ICON_SIZE / 100 to map coordinates correctly
  const cK = ICON_SIZE / 100;

  // Lead Comet Dot
  const cometTranslateX = arrowProgress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [23 * cK, 40 * cK, 60 * cK, 80 * cK, 93 * cK],
  });
  const cometTranslateY = arrowProgress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [57 * cK, 61 * cK, 49 * cK, 33 * cK, 14 * cK],
  });

  // Trail Comet Dot 1 (delayed coordinates)
  const comet2TranslateX = arrowProgress.interpolate({
    inputRange: [0, 0.1, 0.35, 0.6, 0.85, 1],
    outputRange: [23 * cK, 23 * cK, 40 * cK, 60 * cK, 80 * cK, 93 * cK],
  });
  const comet2TranslateY = arrowProgress.interpolate({
    inputRange: [0, 0.1, 0.35, 0.6, 0.85, 1],
    outputRange: [57 * cK, 57 * cK, 61 * cK, 49 * cK, 33 * cK, 14 * cK],
  });

  // Trail Comet Dot 2 (further delayed coordinates)
  const comet3TranslateX = arrowProgress.interpolate({
    inputRange: [0, 0.2, 0.45, 0.7, 0.95, 1],
    outputRange: [23 * cK, 23 * cK, 23 * cK, 40 * cK, 60 * cK, 80 * cK],
  });
  const comet3TranslateY = arrowProgress.interpolate({
    inputRange: [0, 0.2, 0.45, 0.7, 0.95, 1],
    outputRange: [57 * cK, 57 * cK, 57 * cK, 61 * cK, 49 * cK, 33 * cK],
  });

  return (
    <View style={StyleSheet.absoluteFill}>
      {/* 1. Base Mesh Gradient Background (Stays visible at 100% opacity during transition) */}
      <View style={StyleSheet.absoluteFill}>
        <LinearGradient
          colors={["#EAF6EC", "#FBFDFB"]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/* Brightening overlay for exit reveal */}
        <Animated.View style={[styles.brightOverlay, { opacity: bgBrighten }]} />

        {/* Slow moving ambient light bloom */}
        <Animated.View
          style={[
            styles.lightBloom,
            {
              transform: [
                { translateX: bloomX },
                { translateY: bloomY },
              ],
            },
          ]}
        />

        {/* Floating Bokeh Particles */}
        <Animated.View style={[styles.bokeh, styles.bokehGold, { transform: [{ translateY: particle1Y }] }]} />
        <Animated.View style={[styles.bokeh, styles.bokehMint, { transform: [{ translateY: particle2Y }] }]} />
        <Animated.View style={[styles.bokeh, styles.bokehGoldSmall, { transform: [{ translateY: particle3Y }] }]} />
        <Animated.View style={[styles.bokeh, styles.bokehMintSmall, { transform: [{ translateY: particle4Y }] }]} />
      </View>

      {/* 2. Intro burst lens flare */}
      <Animated.View
        style={[
          styles.flare,
          {
            opacity: flareOpacity,
            transform: [{ scale: flareScale }],
          },
        ]}
      />

      {/* 3. Main content group (Fades out and drifts independently from the transition wipe) */}
      <Animated.View
        style={[
          styles.contentWrapper,
          {
            opacity: contentOpacity,
            transform: [
              { scale: contentScale },
              { translateY: contentTranslateY },
            ],
          },
        ]}
      >
        {/* Floating Logo (Split into layers via Animated.View cropping for 100% native driver 60fps animations) */}
        <View style={styles.logoContainerWrapper}>
          <Animated.View
            style={[
              styles.logoContainer,
              {
                opacity: logoOpacity,
                transform: [
                  { scale: logoScale },
                  { rotateX: logoRotateXStr },
                  { rotateY: logoRotateYStr },
                ],
              },
            ]}
          >
            {/* Layer A: M Base Layer (fade + slide up + scale spring) */}
            <Animated.View
              style={[
                styles.mBaseCrop,
                {
                  opacity: mBaseOpacity,
                  transform: [
                    { scale: mBaseScale },
                    { translateY: mBaseY },
                  ],
                },
              ]}
            >
              <Image source={mLogoImage} style={styles.mBaseImage} resizeMode="contain" />
            </Animated.View>

            {/* Layer B: Candlesticks rising staggered (spring translate up) */}
            <Animated.View style={[styles.candleCrop, styles.c1, { transform: [{ translateY: candle1Y }] }]}>
              <Image source={mLogoImage} style={[styles.fullImage, styles.c1Image]} resizeMode="contain" />
            </Animated.View>
            <Animated.View style={[styles.candleCrop, styles.c2, { transform: [{ translateY: candle2Y }] }]}>
              <Image source={mLogoImage} style={[styles.fullImage, styles.c2Image]} resizeMode="contain" />
            </Animated.View>
            <Animated.View style={[styles.candleCrop, styles.c3, { transform: [{ translateY: candle3Y }] }]}>
              <Image source={mLogoImage} style={[styles.fullImage, styles.c3Image]} resizeMode="contain" />
            </Animated.View>
            <Animated.View style={[styles.candleCrop, styles.c4, { transform: [{ translateY: candle4Y }] }]}>
              <Image source={mLogoImage} style={[styles.fullImage, styles.c4Image]} resizeMode="contain" />
            </Animated.View>

            {/* Layer C: Gold trendline arc drawing (sliding window reveal) */}
            <Animated.View style={[styles.arrowCrop, { transform: [{ translateX: arrowTranslateParent }] }]}>
              <AnimatedImage
                source={mLogoImage}
                style={[
                  styles.arrowImage,
                  {
                    transform: [{ translateX: arrowTranslateChild }],
                  },
                ]}
                resizeMode="contain"
              />
            </Animated.View>

            {/* Layer D: Leaves Pop in */}
            <Animated.View
              style={[
                styles.leavesCrop,
                {
                  transform: [
                    { scale: leavesScale },
                    { rotate: leavesRotateStr },
                  ],
                },
              ]}
            >
              <Image source={mLogoImage} style={styles.leavesImage} resizeMode="contain" />
            </Animated.View>
          </Animated.View>

          {/* Native Comet Trail (3 particles) positioned absolutely over the SVG wrapper */}
          <Animated.View
            style={[
              styles.cometGlow,
              styles.cometLead,
              {
                opacity: cometOpacity,
                transform: [
                  { translateX: cometTranslateX },
                  { translateY: cometTranslateY }
                ]
              }
            ]}
          />
          <Animated.View
            style={[
              styles.cometGlow,
              styles.cometTail1,
              {
                opacity: Animated.multiply(cometOpacity, 0.6),
                transform: [
                  { translateX: comet2TranslateX },
                  { translateY: comet2TranslateY }
                ]
              }
            ]}
          />
          <Animated.View
            style={[
              styles.cometGlow,
              styles.cometTail2,
              {
                opacity: Animated.multiply(cometOpacity, 0.3),
                transform: [
                  { translateX: comet3TranslateX },
                  { translateY: comet3TranslateY }
                ]
              }
            ]}
          />
        </View>

        {/* Wordmark (Single unified image to keep exact typography, fade + slide up) */}
        <View style={styles.wordmarkWrapper}>
          <Animated.View
            style={[
              styles.textContainer,
              {
                opacity: wordmarkOpacity,
                transform: [{ translateY: wordmarkTranslateY }],
              },
            ]}
          >
            <Image source={ipoMintLogo} style={styles.wordmark} resizeMode="contain" />

            {/* Shimmer sweep over wordmark */}
            <Animated.View
              style={[
                styles.textSweep,
                {
                  transform: [
                    { translateX: textSweepX },
                    { rotate: "25deg" },
                  ],
                },
              ]}
            >
              <LinearGradient
                colors={[
                  "rgba(255,255,255,0)",
                  "rgba(255,255,255,0.5)",
                  "rgba(255,255,255,0)",
                ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </Animated.View>
        </View>

        {/* Divider & Tagline */}
        <View style={styles.taglineBlock}>
          {/* Gold divider line with glowing tip */}
          <View style={styles.dividerWrapper}>
            <Animated.View
              style={[
                styles.divider,
                {
                  opacity: dividerOpacity,
                  width: dividerWidth,
                },
              ]}
            />
            {/* Drawing tip glow */}
            <Animated.View
              style={[
                styles.dividerTipGlow,
                {
                  opacity: dividerGlowOpacity,
                  transform: [{ translateX: dividerGlowX }],
                },
              ]}
            />
          </View>

          {/* Tagline */}
          <Animated.View style={{ opacity: taglineOpacity }}>
            <Animated.Text style={[styles.tagline, { letterSpacing: letterSpacingStyle }]}>
              India's IPO Intelligence Platform
            </Animated.Text>
          </Animated.View>
        </View>

        {/* Bottom tags (Vibrant emerald-to-teal gradient pills with bouncy spring-up) */}
        <View style={styles.footerTags}>
          {/* Invest */}
          <Animated.View
            style={[
              styles.tagPillWrapper,
              { opacity: tag1Opacity, transform: [{ scale: tag1Scale }, { translateY: tag1Y }] },
            ]}
          >
            <LinearGradient
              colors={["#10B981", "#059669"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.tagPill}
            >
              <Text style={styles.tagText}>Invest</Text>
            </LinearGradient>
          </Animated.View>

          {/* Dot 1 */}
          <Animated.View style={[styles.tagDot, { opacity: dot1Opacity }]}>
            <Text style={styles.dotText}>•</Text>
          </Animated.View>

          {/* Grow */}
          <Animated.View
            style={[
              styles.tagPillWrapper,
              { opacity: tag2Opacity, transform: [{ scale: tag2Scale }, { translateY: tag2Y }] },
            ]}
          >
            <LinearGradient
              colors={["#10B981", "#059669"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.tagPill}
            >
              <Text style={styles.tagText}>Grow</Text>
            </LinearGradient>
          </Animated.View>

          {/* Dot 2 */}
          <Animated.View style={[styles.tagDot, { opacity: dot2Opacity }]}>
            <Text style={styles.dotText}>•</Text>
          </Animated.View>

          {/* Track */}
          <Animated.View
            style={[
              styles.tagPillWrapper,
              { opacity: tag3Opacity, transform: [{ scale: tag3Scale }, { translateY: tag3Y }] },
            ]}
          >
            <LinearGradient
              colors={["#10B981", "#059669"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.tagPill}
            >
              <Text style={styles.tagText}>Track</Text>
            </LinearGradient>
          </Animated.View>
        </View>
      </Animated.View>

      {/* Footer copyright (Fades out with content) */}
      <Animated.View style={[styles.footer, { opacity: Animated.multiply(footerOpacity, contentOpacity) }]}>
        <Text style={styles.footerText}>© 2026 IPO Mint</Text>
      </Animated.View>

      {/* Full-screen Swipe Transition overlay (Slides at 100% solid opacity across the screen) */}
      <Animated.View
        style={[
          styles.screenWipe,
          {
            transform: [
              { translateX: screenWipeX },
              { rotate: "20deg" },
            ],
          },
        ]}
      >
        <LinearGradient
          colors={[
            "rgba(248, 252, 249, 0)",
            "rgba(248, 252, 249, 0.95)",
            "#F8FCF9", // Solid off-white core that fully covers the view swap
            "#F8FCF9",
            "rgba(248, 252, 249, 0.95)",
            "rgba(248, 252, 249, 0)",
          ]}
          locations={[0, 0.25, 0.45, 0.55, 0.75, 1.0]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Ambient Mesh overlays
  brightOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#FBFDFB",
  },
  lightBloom: {
    position: "absolute",
    width: s(280),
    height: s(280),
    borderRadius: s(140),
    backgroundColor: "rgba(16, 185, 129, 0.04)", // Soft green glow
    ...Platform.select({
      ios: {
        shadowColor: "#10B981",
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.18,
        shadowRadius: s(64),
      },
    }),
  },

  // Floating Bokeh dots
  bokeh: {
    position: "absolute",
    borderRadius: 99,
  },
  bokehGold: {
    width: s(12),
    height: s(12),
    backgroundColor: "rgba(212, 175, 55, 0.05)",
    left: "15%",
  },
  bokehMint: {
    width: s(16),
    height: s(16),
    backgroundColor: "rgba(46, 125, 50, 0.04)",
    left: "82%",
  },
  bokehGoldSmall: {
    width: s(8),
    height: s(8),
    backgroundColor: "rgba(212, 175, 55, 0.04)",
    left: "52%",
  },
  bokehMintSmall: {
    width: s(10),
    height: s(10),
    backgroundColor: "rgba(46, 125, 50, 0.03)",
    left: "35%",
  },

  // Intro Burst
  flare: {
    position: "absolute",
    width: s(120),
    height: s(120),
    borderRadius: s(60),
    backgroundColor: "rgba(16, 185, 129, 0.06)",
    left: (width - s(120)) / 2,
    top: (height - s(120)) / 2 - s(40),
    ...Platform.select({
      ios: {
        shadowColor: "#10B981",
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.35,
        shadowRadius: 36,
      },
    }),
  },

  // Main Content Wrapper
  contentWrapper: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: s(28),
  },

  logoContainerWrapper: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: s(36),
  },

  // Logo wrapper
  logoContainer: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    position: "relative",
  },

  // Comet trail glows (3 stacked elements)
  cometGlow: {
    position: "absolute",
    top: 0,
    left: 0,
    backgroundColor: "#E5B824",
    ...Platform.select({
      ios: {
        shadowColor: "#E5B824",
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.95,
        shadowRadius: 5,
      },
    }),
  },
  cometLead: {
    width: s(5.5),
    height: s(5.5),
    borderRadius: s(3),
  },
  cometTail1: {
    width: s(4.2),
    height: s(4.2),
    borderRadius: s(2.1),
    marginTop: s(0.65),
    marginLeft: s(0.65),
  },
  cometTail2: {
    width: s(3.0),
    height: s(3.0),
    borderRadius: s(1.5),
    marginTop: s(1.25),
    marginLeft: s(1.25),
  },

  // Image Cropping layers using standard absolute layouts
  mBaseCrop: {
    position: "absolute",
    left: 0,
    top: ICON_SIZE * 0.33,
    width: ICON_SIZE,
    height: ICON_SIZE * 0.67,
    overflow: "hidden",
  },
  mBaseImage: {
    position: "absolute",
    left: 0,
    top: -ICON_SIZE * 0.33,
    width: ICON_SIZE,
    height: ICON_SIZE,
  },

  candleCrop: {
    position: "absolute",
    overflow: "hidden",
  },
  fullImage: {
    position: "absolute",
    width: ICON_SIZE,
    height: ICON_SIZE,
  },
  c1: {
    left: ICON_SIZE * 0.34,
    top: ICON_SIZE * 0.38,
    width: ICON_SIZE * 0.08,
    height: ICON_SIZE * 0.20,
  },
  c1Image: {
    left: -ICON_SIZE * 0.34,
    top: -ICON_SIZE * 0.38,
  },
  c2: {
    left: ICON_SIZE * 0.44,
    top: ICON_SIZE * 0.30,
    width: ICON_SIZE * 0.08,
    height: ICON_SIZE * 0.28,
  },
  c2Image: {
    left: -ICON_SIZE * 0.44,
    top: -ICON_SIZE * 0.30,
  },
  c3: {
    left: ICON_SIZE * 0.54,
    top: ICON_SIZE * 0.21,
    width: ICON_SIZE * 0.08,
    height: ICON_SIZE * 0.37,
  },
  c3Image: {
    left: -ICON_SIZE * 0.54,
    top: -ICON_SIZE * 0.21,
  },
  c4: {
    left: ICON_SIZE * 0.64,
    top: ICON_SIZE * 0.15,
    width: ICON_SIZE * 0.08,
    height: ICON_SIZE * 0.43,
  },
  c4Image: {
    left: -ICON_SIZE * 0.64,
    top: -ICON_SIZE * 0.15,
  },

  arrowCrop: {
    position: "absolute",
    left: ICON_SIZE * 0.20,
    top: ICON_SIZE * 0.10,
    width: ICON_SIZE * 0.75,
    height: ICON_SIZE * 0.52,
    overflow: "hidden",
  },
  arrowImage: {
    position: "absolute",
    left: -ICON_SIZE * 0.20,
    top: -ICON_SIZE * 0.10,
    width: ICON_SIZE,
    height: ICON_SIZE,
  },

  leavesCrop: {
    position: "absolute",
    left: ICON_SIZE * 0.35,
    top: ICON_SIZE * 0.70,
    width: ICON_SIZE * 0.45,
    height: ICON_SIZE * 0.30,
    overflow: "hidden",
  },
  leavesImage: {
    position: "absolute",
    left: -ICON_SIZE * 0.35,
    top: -ICON_SIZE * 0.70,
    width: ICON_SIZE,
    height: ICON_SIZE,
  },

  // Wordmark Container
  wordmarkWrapper: {
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    marginBottom: s(12),
    overflow: "hidden",
  },
  textContainer: {
    alignItems: "center",
    position: "relative",
  },
  wordmark: {
    width: WORDMARK_W,
    height: WORDMARK_H,
  },

  // Shimmer over wordmark
  textSweep: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: s(40),
    opacity: 0.65,
  },

  // Divider + Tagline Block
  taglineBlock: {
    alignItems: "center",
    marginBottom: s(40),
  },
  dividerWrapper: {
    position: "relative",
    width: s(180),
    height: 1.5,
    marginBottom: s(12),
  },
  divider: {
    height: 1.5,
    backgroundColor: "#D4AF37", // Golden Accent line
    borderRadius: 1,
  },
  dividerTipGlow: {
    position: "absolute",
    top: -s(1.5),
    left: -s(2),
    width: s(4),
    height: s(4),
    borderRadius: 2,
    backgroundColor: "#E5B824",
    ...Platform.select({
      ios: {
        shadowColor: "#E5B824",
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8,
        shadowRadius: 3,
      },
    }),
  },
  tagline: {
    fontSize: Math.max(11.5, s(13)),
    fontFamily: "Inter_500Medium",
    color: "#4E6A5B", // Muted grey-green color
    textAlign: "center",
  },

  // Staggered footer tags (Green bordered pills)
  footerTags: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: s(24),
  },
  tagPillWrapper: {
    borderRadius: s(24),
    overflow: "hidden",
    ...Platform.select({
      ios: {
        shadowColor: "#059669",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.22,
        shadowRadius: 6,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  tagPill: {
    paddingHorizontal: s(20),
    paddingVertical: s(8.5),
    alignItems: "center",
    justifyContent: "center",
  },
  tagText: {
    fontSize: Math.max(12, s(13.5)),
    fontFamily: "Inter_700Bold", // Bolder premium font
    color: "#FFFFFF", // Bright white text
    letterSpacing: 0.6,
  },
  tagDot: {
    paddingHorizontal: s(6),
  },
  dotText: {
    fontSize: Math.max(12, s(13.5)),
    fontFamily: "Inter_600SemiBold",
    color: "#D4AF37", // Gold Accent dot
  },

  // Footer Copyright Text
  footer: {
    position: "absolute",
    bottom: Math.max(s(24), height * 0.04),
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  footerText: {
    fontSize: s(11),
    fontFamily: "Inter_400Regular",
    color: "#7CA48D",
    letterSpacing: 0.2,
  },

  // Screen Wipe transition sheet (Solid off-white cover)
  screenWipe: {
    position: "absolute",
    top: -height * 0.2,
    bottom: -height * 0.2,
    width: width * 1.2, // wide enough to completely cover screen in middle of transition
    zIndex: 1000,
  },
});
