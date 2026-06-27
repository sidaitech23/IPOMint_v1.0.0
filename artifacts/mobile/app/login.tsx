import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Pressable,
} from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withSequence,
  withRepeat,
  withDelay,
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  ZoomIn,
  ZoomOut,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useAuth } from "@/context/AuthContext";

type Phase = "phone" | "loading" | "success" | "otp" | "verifying" | "error";
type ErrorKind =
  | "network"
  | "tooMany"
  | "invalidPhone"
  | "captcha"
  | "quota"
  | "internal"
  | "generic";

interface ErrorInfo {
  kind: ErrorKind;
  title: string;
  subtitle: string;
}

function classifyError(message: string): ErrorInfo {
  const m = message.toLowerCase();
  if (m.includes("internet") || m.includes("network"))
    return { kind: "network", title: "No Internet Connection", subtitle: "Please check your Wi-Fi or mobile data and try again." };
  if (m.includes("too many") || m.includes("wait"))
    return { kind: "tooMany", title: "Too Many Attempts", subtitle: "You've tried too many times. Please wait a few minutes before trying again." };
  if (m.includes("valid 10-digit") || m.includes("phone number"))
    return { kind: "invalidPhone", title: "Invalid Phone Number", subtitle: "Please enter a valid 10-digit Indian mobile number." };
  if (m.includes("recaptcha") || m.includes("captcha") || m.includes("verification failed"))
    return { kind: "captcha", title: "Verification Failed", subtitle: "Security check failed. Please tap Try Again." };
  if (m.includes("quota"))
    return { kind: "quota", title: "OTP Quota Exceeded", subtitle: "Daily OTP limit reached. Please try again tomorrow." };
  if (m.includes("incorrect otp") || m.includes("invalid-verification"))
    return { kind: "generic", title: "Incorrect OTP", subtitle: "The code you entered is wrong. Please check and try again." };
  if (m.includes("expired"))
    return { kind: "generic", title: "OTP Expired", subtitle: "The verification code has expired. Please request a new one." };
  return { kind: "internal", title: "Authentication Failed", subtitle: "We couldn't verify your number. Please check your connection or try again." };
}

const REASONS = [
  { icon: "📶", text: "Weak internet connection" },
  { icon: "🔒", text: "Firebase authentication unavailable" },
  { icon: "📱", text: "Invalid phone number format" },
  { icon: "⏳", text: "Request timed out" },
];

function ErrorIconCircle({ kind }: { kind: ErrorKind }) {
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withDelay(1800, withTiming(1.18, { duration: 300, easing: Easing.out(Easing.ease) })),
        withTiming(1, { duration: 300, easing: Easing.in(Easing.ease) }),
      ),
      -1,
    );
  }, []);
  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
    opacity: 0.18 + (pulse.value - 1) * 0.6,
  }));
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value > 1.05 ? 1.04 : 1 }],
  }));

  const icon = kind === "network" ? "☁️" : kind === "tooMany" ? "⏱️" : kind === "captcha" ? "🛡️" : kind === "quota" ? "📵" : "🔐";
  const color = kind === "network" ? "#6B7280" : "#EF4444";

  return (
    <View style={styles.iconWrapper}>
      <Animated.View style={[styles.iconGlow, { backgroundColor: color }, glowStyle]} />
      <View style={[styles.iconCircle, { backgroundColor: color + "20" }]}>
        <Animated.View style={[styles.iconInner, { backgroundColor: color }, iconStyle]}>
          <Text style={styles.iconEmoji}>{icon}</Text>
        </Animated.View>
      </View>
    </View>
  );
}

function SuccessIconCircle() {
  const scale = useSharedValue(0);
  useEffect(() => {
    scale.value = withSpring(1, { damping: 12, stiffness: 200 });
  }, []);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[styles.successCircle, style]}>
      <Text style={styles.successCheck}>✓</Text>
    </Animated.View>
  );
}

function AnimatedButton({
  onPress,
  disabled,
  children,
  style: outerStyle,
}: {
  onPress: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  style?: object;
}) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      onPressIn={() => { scale.value = withSpring(0.97, { damping: 20 }); }}
      onPressOut={() => { scale.value = withSpring(1, { damping: 20 }); }}
      onPress={onPress}
      disabled={disabled}
    >
      <Animated.View style={[animStyle, disabled && { opacity: 0.6 }, outerStyle]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

export default function LoginScreen() {
  const { signInWithPhone, confirmOtp, signInWithGoogle, isAuthenticated } = useAuth();

  const [phase, setPhase] = useState<Phase>("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [errorInfo, setErrorInfo] = useState<ErrorInfo | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const otpRefs = useRef<(TextInput | null)[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Phone input shake animation
  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.value }] }));

  function triggerShake() {
    shakeX.value = withSequence(
      withTiming(-10, { duration: 60 }),
      withTiming(10, { duration: 60 }),
      withTiming(-8, { duration: 60 }),
      withTiming(8, { duration: 60 }),
      withTiming(-4, { duration: 60 }),
      withTiming(0, { duration: 60 }),
    );
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  }

  useEffect(() => {
    if (isAuthenticated) router.replace("/(tabs)");
  }, [isAuthenticated]);

  useEffect(() => {
    if (countdown > 0) {
      timerRef.current = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) { clearInterval(timerRef.current!); return 0; }
          return c - 1;
        });
      }, 1000);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [countdown]);

  async function handleSendOtp() {
    const cleaned = phone.replace(/\D/g, "");
    if (cleaned.length !== 10) {
      triggerShake();
      setErrorInfo({ kind: "invalidPhone", title: "Invalid Number", subtitle: "Please enter a valid 10-digit mobile number." });
      setPhase("error");
      return;
    }
    setPhase("loading");
    try {
      const vid = await signInWithPhone(cleaned);
      setVerificationId(vid);
      setPhase("success");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setTimeout(() => {
        setPhase("otp");
        setCountdown(60);
        setTimeout(() => otpRefs.current[0]?.focus(), 300);
      }, 1500);
    } catch (err: any) {
      triggerShake();
      setErrorInfo(classifyError(err.message ?? ""));
      setPhase("error");
    }
  }

  function handleOtpChange(val: string, idx: number) {
    const digit = val.replace(/\D/g, "").slice(-1);
    const next = [...otp];
    next[idx] = digit;
    setOtp(next);
    if (digit && idx < 5) otpRefs.current[idx + 1]?.focus();
    if (!digit && idx > 0) otpRefs.current[idx - 1]?.focus();
  }

  async function handleVerifyOtp() {
    const code = otp.join("");
    if (code.length !== 6) {
      triggerShake();
      return;
    }
    if (!verificationId) return;
    setPhase("verifying");
    try {
      await confirmOtp(verificationId, code);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err: any) {
      setErrorInfo(classifyError(err.message ?? ""));
      setPhase("error");
      setOtp(["", "", "", "", "", ""]);
      triggerShake();
    }
  }

  async function handleResendOtp() {
    if (countdown > 0) return;
    setOtp(["", "", "", "", "", ""]);
    setErrorInfo(null);
    await handleSendOtp();
  }

  async function handleGoogle() {
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setErrorInfo(classifyError(err.message ?? ""));
      setPhase("error");
    } finally {
      setGoogleLoading(false);
    }
  }

  function handleTryAgain() {
    setErrorInfo(null);
    setOtp(["", "", "", "", "", ""]);
    setPhase(verificationId ? "otp" : "phone");
  }

  const isLoading = phase === "loading" || phase === "verifying";

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Logo */}
        <Animated.View entering={FadeInDown.duration(500).delay(100)} style={styles.logoSection}>
          <View style={styles.logoCircle}>
            <Text style={styles.logoText}>IPO</Text>
          </View>
          <Text style={styles.appName}>IPO Mint</Text>
          <Text style={styles.tagline}>India's IPO Intelligence Platform</Text>
        </Animated.View>

        {/* ─── SUCCESS CARD ─── */}
        {phase === "success" && (
          <Animated.View entering={ZoomIn.duration(400)} exiting={FadeOut.duration(300)} style={styles.successCard}>
            <SuccessIconCircle />
            <Text style={styles.successTitle}>OTP Sent Successfully! 🎉</Text>
            <Text style={styles.successSubtitle}>
              Verification code sent to{"\n"}+91 {phone}
            </Text>
            <ActivityIndicator color="#16A34A" style={{ marginTop: 16 }} />
          </Animated.View>
        )}

        {/* ─── ERROR CARD ─── */}
        {phase === "error" && errorInfo && (
          <Animated.View entering={FadeInDown.duration(450).springify()} exiting={FadeOut.duration(250)} style={styles.errorCard}>
            <ErrorIconCircle kind={errorInfo.kind} />
            <Text style={styles.errorCardTitle}>{errorInfo.title}</Text>
            <Text style={styles.errorCardSubtitle}>{errorInfo.subtitle}</Text>

            {errorInfo.kind === "internal" || errorInfo.kind === "generic" || errorInfo.kind === "network" ? (
              <View style={styles.reasonsBox}>
                {REASONS.map((r, i) => (
                  <View key={i} style={styles.reasonRow}>
                    <Text style={styles.reasonIcon}>{r.icon}</Text>
                    <Text style={styles.reasonText}>{r.text}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <AnimatedButton onPress={handleTryAgain} style={styles.tryAgainBtn}>
              <LinearGradient
                colors={["#22C55E", "#16A34A"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.tryAgainGradient}
              >
                <Text style={styles.tryAgainText}>🔄  Try Again</Text>
              </LinearGradient>
            </AnimatedButton>

            <AnimatedButton onPress={handleGoogle} disabled={googleLoading} style={styles.googleOutlineBtn}>
              <View style={styles.googleOutlineInner}>
                {googleLoading ? (
                  <ActivityIndicator color="#374151" size="small" />
                ) : (
                  <>
                    <Text style={styles.googleGlyph}>G</Text>
                    <Text style={styles.googleOutlineText}>Use Google Sign-In</Text>
                  </>
                )}
              </View>
            </AnimatedButton>

            <View style={styles.helpRow}>
              <Text style={styles.helpText}>Need help? </Text>
              <TouchableOpacity>
                <Text style={styles.helpLink}>Retry after a few seconds</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}

        {/* ─── MAIN CARD (phone / otp phases) ─── */}
        {(phase === "phone" || phase === "loading" || phase === "otp" || phase === "verifying") && (
          <Animated.View entering={FadeInUp.duration(500).delay(200)} style={styles.card}>
            <Text style={styles.sectionTitle}>Sign in with Mobile</Text>

            {/* Phone input row */}
            <Animated.View style={[styles.phoneRow, shakeStyle]}>
              <View style={styles.prefixBox}>
                <Text style={styles.prefixText}>+91</Text>
              </View>
              <TextInput
                style={[styles.phoneInput, (phase === "otp" || phase === "verifying") && styles.phoneInputDim]}
                placeholder="10-digit mobile number"
                placeholderTextColor="#9CA3AF"
                keyboardType="number-pad"
                maxLength={10}
                value={phone}
                onChangeText={(t) => setPhone(t.replace(/\D/g, ""))}
                editable={phase === "phone" || phase === "loading"}
              />
            </Animated.View>

            {/* OTP section */}
            {(phase === "otp" || phase === "verifying") && (
              <Animated.View entering={FadeInDown.duration(400)}>
                <Text style={styles.otpHint}>
                  Enter the 6-digit OTP sent to{" "}
                  <Text style={{ fontWeight: "700", color: "#16A34A" }}>+91 {phone}</Text>
                </Text>
                <View style={styles.otpRow}>
                  {otp.map((digit, i) => (
                    <TextInput
                      key={i}
                      ref={(r) => { otpRefs.current[i] = r; }}
                      style={[styles.otpBox, digit ? styles.otpBoxFilled : null]}
                      value={digit}
                      onChangeText={(v) => handleOtpChange(v, i)}
                      keyboardType="number-pad"
                      maxLength={1}
                      selectTextOnFocus
                      editable={phase === "otp"}
                    />
                  ))}
                </View>
                <View style={styles.resendRow}>
                  {countdown > 0 ? (
                    <Text style={styles.countdownText}>Resend in {countdown}s</Text>
                  ) : (
                    <TouchableOpacity onPress={handleResendOtp}>
                      <Text style={styles.resendText}>↺  Resend OTP</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </Animated.View>
            )}

            {/* Loading state */}
            {phase === "loading" && (
              <Animated.View entering={FadeIn.duration(300)} style={styles.loadingRow}>
                <ActivityIndicator color="#16A34A" />
                <Text style={styles.loadingText}>Requesting OTP…</Text>
              </Animated.View>
            )}

            {/* Primary CTA */}
            {phase !== "loading" && (
              <AnimatedButton
                onPress={phase === "otp" ? handleVerifyOtp : phase === "verifying" ? () => {} : handleSendOtp}
                disabled={isLoading}
                style={{ marginTop: 12 }}
              >
                <LinearGradient
                  colors={["#22C55E", "#16A34A"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.gradientBtn}
                >
                  {phase === "verifying" ? (
                    <>
                      <ActivityIndicator color="#fff" size="small" />
                      <Text style={[styles.btnText, { marginLeft: 8 }]}>Verifying…</Text>
                    </>
                  ) : phase === "otp" ? (
                    <Text style={styles.btnText}>✓  Verify OTP</Text>
                  ) : (
                    <Text style={styles.btnText}>Get OTP →</Text>
                  )}
                </LinearGradient>
              </AnimatedButton>
            )}

            {/* OR divider */}
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>OR</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Google button */}
            <AnimatedButton onPress={handleGoogle} disabled={googleLoading || isLoading}>
              <View style={[styles.googleBtn, (googleLoading || isLoading) && { opacity: 0.6 }]}>
                {googleLoading ? (
                  <ActivityIndicator color="#374151" size="small" />
                ) : (
                  <>
                    <Text style={styles.googleBtnG}>G</Text>
                    <Text style={styles.googleBtnText}>Sign in with Google</Text>
                  </>
                )}
              </View>
            </AnimatedButton>

            {/* Terms */}
            <Text style={styles.terms}>
              By continuing you agree to our{" "}
              <Text style={styles.link}>Terms of Service</Text>
              {" "}and{" "}
              <Text style={styles.link}>Privacy Policy</Text>
            </Text>
          </Animated.View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container:           { flex: 1, backgroundColor: "#F5FFF7" },
  scroll:              { flexGrow: 1, justifyContent: "center", padding: 20, paddingBottom: 40 },

  // Logo
  logoSection:         { alignItems: "center", marginBottom: 28 },
  logoCircle:          { width: 80, height: 80, borderRadius: 40, backgroundColor: "#16A34A", justifyContent: "center", alignItems: "center", marginBottom: 12, shadowColor: "#16A34A", shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  logoText:            { color: "#fff", fontSize: 22, fontWeight: "800" },
  appName:             { fontSize: 28, fontWeight: "800", color: "#14532D" },
  tagline:             { fontSize: 13, color: "#6B7280", marginTop: 4, letterSpacing: 0.2 },

  // Main card
  card:                { backgroundColor: "#fff", borderRadius: 24, padding: 24, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 5 },
  sectionTitle:        { fontSize: 18, fontWeight: "700", color: "#1F2937", marginBottom: 18 },

  // Phone input
  phoneRow:            { flexDirection: "row", marginBottom: 12 },
  prefixBox:           { backgroundColor: "#F3F4F6", borderRadius: 12, paddingHorizontal: 14, justifyContent: "center", marginRight: 8, borderWidth: 1, borderColor: "#E5E7EB" },
  prefixText:          { fontSize: 16, fontWeight: "700", color: "#374151" },
  phoneInput:          { flex: 1, backgroundColor: "#F9FAFB", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, borderWidth: 1.5, borderColor: "#E5E7EB", color: "#111827" },
  phoneInputDim:       { opacity: 0.55 },

  // OTP
  otpHint:             { fontSize: 13, color: "#6B7280", marginBottom: 14, textAlign: "center", lineHeight: 19 },
  otpRow:              { flexDirection: "row", justifyContent: "space-between", marginBottom: 10 },
  otpBox:              { width: 44, height: 54, borderRadius: 12, borderWidth: 1.5, borderColor: "#D1D5DB", backgroundColor: "#F9FAFB", textAlign: "center", fontSize: 22, fontWeight: "700", color: "#111827" },
  otpBoxFilled:        { borderColor: "#16A34A", backgroundColor: "#F0FDF4", shadowColor: "#16A34A", shadowOpacity: 0.15, shadowRadius: 4, elevation: 2 },
  resendRow:           { alignItems: "center", marginBottom: 4 },
  countdownText:       { color: "#9CA3AF", fontSize: 13 },
  resendText:          { color: "#16A34A", fontSize: 13, fontWeight: "700" },

  // Loading
  loadingRow:          { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 14, gap: 10 },
  loadingText:         { color: "#16A34A", fontSize: 15, fontWeight: "600" },

  // Gradient CTA
  gradientBtn:         { borderRadius: 14, paddingVertical: 16, alignItems: "center", flexDirection: "row", justifyContent: "center" },
  btnText:             { color: "#fff", fontSize: 16, fontWeight: "700", letterSpacing: 0.3 },

  // Google button
  googleBtn:           { flexDirection: "row", alignItems: "center", justifyContent: "center", borderRadius: 14, paddingVertical: 14, borderWidth: 1.5, borderColor: "#E5E7EB", backgroundColor: "#fff", marginTop: 8 },
  googleBtnG:          { fontSize: 18, fontWeight: "800", color: "#4285F4" },
  googleBtnText:       { color: "#374151", fontSize: 15, fontWeight: "600", marginLeft: 8 },

  // Divider
  divider:             { flexDirection: "row", alignItems: "center", marginVertical: 18 },
  dividerLine:         { flex: 1, height: 1, backgroundColor: "#F3F4F6" },
  dividerText:         { marginHorizontal: 14, color: "#9CA3AF", fontWeight: "600", fontSize: 13 },

  // Terms
  terms:               { textAlign: "center", color: "#9CA3AF", fontSize: 11.5, marginTop: 18, lineHeight: 17 },
  link:                { color: "#16A34A", fontWeight: "600" },

  // ─── Success card ───
  successCard:         { backgroundColor: "#fff", borderRadius: 24, padding: 32, alignItems: "center", shadowColor: "#16A34A", shadowOpacity: 0.1, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 5, marginBottom: 16 },
  successCircle:       { width: 80, height: 80, borderRadius: 40, backgroundColor: "#16A34A", alignItems: "center", justifyContent: "center", marginBottom: 20, shadowColor: "#16A34A", shadowOpacity: 0.3, shadowRadius: 16, elevation: 6 },
  successCheck:        { fontSize: 38, color: "#fff", fontWeight: "800" },
  successTitle:        { fontSize: 20, fontWeight: "800", color: "#14532D", textAlign: "center", marginBottom: 8 },
  successSubtitle:     { fontSize: 14, color: "#6B7280", textAlign: "center", lineHeight: 21 },

  // ─── Error card ───
  errorCard:           { backgroundColor: "#fff", borderRadius: 24, padding: 28, shadowColor: "#EF4444", shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 5, marginBottom: 16 },
  iconWrapper:         { alignItems: "center", marginBottom: 20, paddingVertical: 8 },
  iconGlow:            { position: "absolute", width: 110, height: 110, borderRadius: 55 },
  iconCircle:          { width: 90, height: 90, borderRadius: 45, alignItems: "center", justifyContent: "center" },
  iconInner:           { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  iconEmoji:           { fontSize: 30 },
  errorCardTitle:      { fontSize: 20, fontWeight: "800", color: "#1F2937", textAlign: "center", marginBottom: 8 },
  errorCardSubtitle:   { fontSize: 14, color: "#6B7280", textAlign: "center", lineHeight: 21, marginBottom: 20 },

  reasonsBox:          { width: "100%", backgroundColor: "#FFF9F9", borderRadius: 16, padding: 16, marginBottom: 20, borderWidth: 1, borderColor: "#FEE2E2" },
  reasonRow:           { flexDirection: "row", alignItems: "center", paddingVertical: 7 },
  reasonIcon:          { fontSize: 18, marginRight: 12, width: 26 },
  reasonText:          { fontSize: 13, color: "#374151", flex: 1 },

  tryAgainBtn:         { width: "100%", marginBottom: 10 },
  tryAgainGradient:    { borderRadius: 14, paddingVertical: 16, alignItems: "center", flexDirection: "row", justifyContent: "center" },
  tryAgainText:        { color: "#fff", fontSize: 16, fontWeight: "700" },

  googleOutlineBtn:    { width: "100%", marginBottom: 16 },
  googleOutlineInner:  { flexDirection: "row", alignItems: "center", justifyContent: "center", borderRadius: 14, paddingVertical: 14, borderWidth: 1.5, borderColor: "#D1D5DB", backgroundColor: "#fff" },
  googleGlyph:         { fontSize: 17, fontWeight: "800", color: "#4285F4" },
  googleOutlineText:   { color: "#374151", fontSize: 15, fontWeight: "600", marginLeft: 8 },

  helpRow:             { flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap" },
  helpText:            { fontSize: 13, color: "#9CA3AF" },
  helpLink:            { fontSize: 13, color: "#16A34A", fontWeight: "600" },
});
