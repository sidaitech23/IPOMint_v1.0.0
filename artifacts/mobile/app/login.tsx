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
  Dimensions,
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
  FadeInDown,
  FadeInUp,
  ZoomIn,
  FadeOut,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useAuth } from "@/context/AuthContext";

const { height: SCREEN_H } = Dimensions.get("window");
const POPUP_DISMISS_MS = 420; // ms to wait after animation before clearing state

/* ─── Types ─── */
type ErrorKind = "network" | "tooMany" | "invalidPhone" | "captcha" | "quota" | "internal" | "generic";
interface ErrorInfo { kind: ErrorKind; title: string; subtitle: string }

function classifyError(msg: string): ErrorInfo {
  const m = msg.toLowerCase();
  if (m.includes("internet") || m.includes("network"))
    return { kind: "network",      title: "No Internet Connection",  subtitle: "Check your Wi-Fi or mobile data and try again." };
  if (m.includes("too many") || m.includes("wait"))
    return { kind: "tooMany",      title: "Too Many Attempts",        subtitle: "You've hit the rate limit. Please wait a few minutes." };
  if (m.includes("valid 10-digit") || m.includes("phone"))
    return { kind: "invalidPhone", title: "Invalid Phone Number",     subtitle: "Enter a valid 10-digit Indian mobile number." };
  if (m.includes("captcha") || m.includes("verification failed"))
    return { kind: "captcha",      title: "Verification Failed",      subtitle: "Security check failed. Tap Try Again." };
  if (m.includes("quota"))
    return { kind: "quota",        title: "OTP Quota Exceeded",       subtitle: "Daily OTP limit reached. Try again tomorrow." };
  if (m.includes("incorrect otp") || m.includes("invalid-verification"))
    return { kind: "generic",      title: "Incorrect OTP",            subtitle: "The code is wrong. Check and try again." };
  if (m.includes("expired"))
    return { kind: "generic",      title: "OTP Expired",              subtitle: "Code has expired. Request a new OTP." };
  return   { kind: "internal",     title: "Authentication Failed",    subtitle: "Couldn't verify your number. Please check your connection and try again." };
}

const ERROR_ICON: Record<ErrorKind, string> = {
  network: "☁️", tooMany: "⏱️", captcha: "🛡️", quota: "📵",
  invalidPhone: "📱", internal: "🔐", generic: "🔑",
};
const ERROR_COLOR: Record<ErrorKind, string> = {
  network: "#6B7280", tooMany: "#F59E0B", captcha: "#8B5CF6",
  quota: "#EF4444", invalidPhone: "#F97316", internal: "#EF4444", generic: "#EF4444",
};

const REASONS = [
  { icon: "📶", text: "Weak or no internet connection" },
  { icon: "🔒", text: "Server authentication unavailable" },
  { icon: "📱", text: "Invalid or unregistered phone number" },
  { icon: "⏳", text: "Request timed out — server slow" },
];

/* ─── Animated press button ─── */
function PressBtn({ onPress, disabled, style, children }: {
  onPress: () => void; disabled?: boolean; style?: object; children: React.ReactNode;
}) {
  const sc = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  return (
    <Pressable
      onPressIn={() => { sc.value = withSpring(0.96, { damping: 18, stiffness: 300 }); }}
      onPressOut={() => { sc.value = withSpring(1,    { damping: 18, stiffness: 300 }); }}
      onPress={onPress}
      disabled={disabled}
    >
      <Animated.View style={[anim, disabled && { opacity: 0.5 }, style]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

/* ─── Error icon with spring bounce + pulse glow ─── */
function ErrorIcon({ kind }: { kind: ErrorKind }) {
  const color  = ERROR_COLOR[kind];
  const bounceY = useSharedValue(-40);
  const bounceO = useSharedValue(0);
  const pulse   = useSharedValue(1);

  useEffect(() => {
    // Bounce in
    bounceO.value = withTiming(1, { duration: 200 });
    bounceY.value = withSpring(0, { damping: 10, stiffness: 180 });
    // Then start pulse glow
    setTimeout(() => {
      pulse.value = withRepeat(
        withSequence(
          withDelay(1600, withTiming(1.22, { duration: 320, easing: Easing.out(Easing.ease) })),
          withTiming(1,   { duration: 320, easing: Easing.in(Easing.ease) }),
        ), -1,
      );
    }, 600);
  }, []);

  const bounceStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: bounceY.value }],
    opacity: bounceO.value,
  }));
  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
    opacity: 0.12 + (pulse.value - 1) * 0.55,
  }));
  const innerScale = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value > 1.08 ? 1.06 : 1 }],
  }));

  return (
    <Animated.View style={[ec.wrap, bounceStyle]}>
      <Animated.View style={[ec.glow, { backgroundColor: color }, glowStyle]} />
      <View style={[ec.ring, { backgroundColor: color + "1A" }]}>
        <Animated.View style={[ec.inner, { backgroundColor: color }, innerScale]}>
          <Text style={ec.emoji}>{ERROR_ICON[kind]}</Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

/* ─── Main screen ─── */
export default function LoginScreen() {
  const { sendOtp, verifyOtp, signInWithGoogle, isAuthenticated } = useAuth();

  const [phone, setPhone]                   = useState("");
  const [otp, setOtp]                       = useState(["","","","","",""]);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [devOtp, setDevOtp]                 = useState<string | undefined>();
  const [phoneLoading, setPhoneLoading]     = useState(false);
  const [otpLoading, setOtpLoading]         = useState(false);
  const [googleLoading, setGoogleLoading]   = useState(false);
  const [showSuccess, setShowSuccess]       = useState(false);
  const [countdown, setCountdown]           = useState(0);
  const [phoneHasError, setPhoneHasError]   = useState(false);
  // errorInfo drives the popup: null = popup not rendered at all
  const [errorInfo, setErrorInfo]           = useState<ErrorInfo | null>(null);
  // popupOpen drives the animation; errorInfo stays until animation is done
  const [popupOpen, setPopupOpen]           = useState(false);

  const otpRefs   = useRef<(TextInput | null)[]>([]);
  const timerRef  = useRef<ReturnType<typeof setInterval> | null>(null);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* shake + red-border on phone input */
  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.value }] }));
  function triggerShake() {
    setPhoneHasError(true);
    shakeX.value = withSequence(
      withTiming(-11,{duration:50}), withTiming(11,{duration:50}),
      withTiming(-9, {duration:50}), withTiming(9, {duration:50}),
      withTiming(-5, {duration:50}), withTiming(5, {duration:50}),
      withTiming(0,  {duration:50}),
    );
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(()=>{});
  }

  /* popup slide-up / backdrop */
  const popupY    = useSharedValue(SCREEN_H);
  const backdropO = useSharedValue(0);
  const popupAnim   = useAnimatedStyle(() => ({ transform: [{ translateY: popupY.value }] }));
  const backdropAnim = useAnimatedStyle(() => ({ opacity: backdropO.value }));

  const showPopup = useCallback((info: ErrorInfo) => {
    // Cancel any pending dismiss
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    setErrorInfo(info);
    setPopupOpen(true);
    backdropO.value = withTiming(1, { duration: 280 });
    popupY.value    = withSpring(0, { damping: 16, stiffness: 160, overshootClamping: false });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(()=>{});
  }, []);

  const hidePopup = useCallback(() => {
    setPopupOpen(false);
    backdropO.value = withTiming(0, { duration: 250 });
    popupY.value    = withSpring(SCREEN_H, { damping: 22, stiffness: 220 });
    // Clear state AFTER animation so backdrop is gone before unmounting
    dismissTimer.current = setTimeout(() => {
      setErrorInfo(null);
    }, POPUP_DISMISS_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
  }, []);

  useEffect(() => { if (isAuthenticated) router.replace("/(tabs)"); }, [isAuthenticated]);

  useEffect(() => {
    if (countdown > 0) {
      timerRef.current = setInterval(() => {
        setCountdown(c => { if (c <= 1) { clearInterval(timerRef.current!); return 0; } return c - 1; });
      }, 1000);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [countdown]);

  async function handleSendOtp() {
    const cleaned = phone.replace(/\D/g, "");
    if (cleaned.length !== 10) {
      triggerShake();
      showPopup({ kind: "invalidPhone", title: "Invalid Phone Number", subtitle: "Please enter a valid 10-digit Indian mobile number." });
      return;
    }
    setPhoneHasError(false);
    setPhoneLoading(true);
    try {
      const result = await sendOtp(cleaned);
      setDevOtp(result.devOtp);
      setVerificationId("sent");
      setShowSuccess(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
      setTimeout(() => {
        setShowSuccess(false);
        setCountdown(60);
        setTimeout(() => otpRefs.current[0]?.focus(), 300);
      }, 1700);
    } catch (err: any) {
      triggerShake();
      showPopup(classifyError(err.message ?? ""));
    } finally {
      setPhoneLoading(false);
    }
  }

  function handleOtpChange(val: string, idx: number) {
    const digit = val.replace(/\D/g,"").slice(-1);
    const next = [...otp]; next[idx] = digit; setOtp(next);
    if (digit && idx < 5) otpRefs.current[idx+1]?.focus();
    if (!digit && idx > 0) otpRefs.current[idx-1]?.focus();
  }

  async function handleVerifyOtp() {
    const code = otp.join("");
    if (code.length !== 6) { triggerShake(); return; }
    if (!verificationId) return;
    setOtpLoading(true);
    try {
      await verifyOtp(phone, code);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
    } catch (err: any) {
      showPopup(classifyError(err.message ?? ""));
      setOtp(["","","","","",""]);
      triggerShake();
    } finally { setOtpLoading(false); }
  }

  async function handleResendOtp() {
    if (countdown > 0) return;
    setOtp(["","","","","",""]); await handleSendOtp();
  }

  function handleGoogle() {
    setGoogleLoading(true);
    try {
      signInWithGoogle(); // opens device browser → deep-link returns JWT
      // Auto-clear loading after 10s (user completed or cancelled in browser)
      setTimeout(() => setGoogleLoading(false), 10_000);
    } catch (err: any) {
      showPopup(classifyError(err.message ?? ""));
      setGoogleLoading(false);
    }
  }

  const isLoading = phoneLoading || otpLoading || googleLoading;

  return (
    <View style={s.root}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          // Prevent scroll while popup is open
          scrollEnabled={!popupOpen}
        >
          {/* Logo */}
          <Animated.View entering={FadeInDown.duration(480).delay(60)} style={s.logoSection}>
            <View style={s.logoCircle}><Text style={s.logoText}>IPO</Text></View>
            <Text style={s.appName}>IPO Mint</Text>
            <Text style={s.tagline}>India's IPO Intelligence Platform</Text>
          </Animated.View>

          {/* Main card — always stays on screen */}
          <Animated.View entering={FadeInUp.duration(480).delay(160)} style={s.card}>
            <Text style={s.sectionTitle}>Sign in with Mobile</Text>

            {/* Phone input with shake + red border on error */}
            <Animated.View style={[s.phoneRow, shakeStyle]}>
              <View style={[s.prefixBox, phoneHasError && s.inputError]}>
                <Text style={s.prefixText}>+91</Text>
              </View>
              <TextInput
                style={[s.phoneInput, phoneHasError && s.inputError, (verificationId && !showSuccess) && s.phoneInputDim]}
                placeholder="10-digit mobile number"
                placeholderTextColor={phoneHasError ? "#FCA5A5" : "#9CA3AF"}
                keyboardType="number-pad"
                maxLength={10}
                value={phone}
                onChangeText={t => { setPhone(t.replace(/\D/g,"")); setPhoneHasError(false); }}
                editable={!verificationId && !isLoading}
              />
            </Animated.View>

            {/* OTP sent success banner */}
            {showSuccess && (
              <Animated.View entering={ZoomIn.springify().damping(14)} exiting={FadeOut.duration(200)} style={s.successBanner}>
                <View style={s.successIconCircle}><Text style={s.successCheckText}>✓</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.successTitle}>OTP Sent Successfully!</Text>
                  <Text style={s.successSub}>Code sent to +91 {phone}</Text>
                </View>
              </Animated.View>
            )}

            {/* OTP boxes */}
            {verificationId && !showSuccess && (
              <Animated.View entering={FadeInDown.duration(360).springify()}>
                {/* Dev-mode OTP hint — only shown when Fast2SMS is not configured */}
                {devOtp && (
                  <View style={s.devOtpBox}>
                    <Text style={s.devOtpLabel}>🛠 Dev Mode OTP:</Text>
                    <Text style={s.devOtpCode}>{devOtp}</Text>
                    <Text style={s.devOtpHint}>(Fast2SMS not configured — using dev OTP)</Text>
                  </View>
                )}
                <Text style={s.otpHint}>
                  6-digit code sent to{" "}
                  <Text style={{ fontWeight: "700", color: "#16A34A" }}>+91 {phone}</Text>
                </Text>
                <View style={s.otpRow}>
                  {otp.map((digit, i) => (
                    <TextInput
                      key={i}
                      ref={r => { otpRefs.current[i] = r; }}
                      style={[s.otpBox, digit ? s.otpBoxFilled : null]}
                      value={digit}
                      onChangeText={v => handleOtpChange(v, i)}
                      keyboardType="number-pad"
                      maxLength={1}
                      selectTextOnFocus
                      editable={!otpLoading}
                    />
                  ))}
                </View>
                <View style={s.resendRow}>
                  {countdown > 0
                    ? <Text style={s.countdownText}>Resend OTP in {countdown}s</Text>
                    : <TouchableOpacity onPress={handleResendOtp}><Text style={s.resendText}>↺  Resend OTP</Text></TouchableOpacity>
                  }
                </View>
              </Animated.View>
            )}

            {/* Primary CTA */}
            {!showSuccess && (
              <PressBtn
                onPress={verificationId ? handleVerifyOtp : handleSendOtp}
                disabled={isLoading}
                style={{ marginTop: 14 }}
              >
                <LinearGradient colors={["#22C55E","#16A34A"]} start={{x:0,y:0}} end={{x:1,y:0}} style={s.gradBtn}>
                  {phoneLoading ? (
                    <><ActivityIndicator color="#fff" size="small" /><Text style={[s.btnText,{marginLeft:9}]}>Requesting OTP…</Text></>
                  ) : otpLoading ? (
                    <><ActivityIndicator color="#fff" size="small" /><Text style={[s.btnText,{marginLeft:9}]}>Verifying…</Text></>
                  ) : verificationId ? (
                    <Text style={s.btnText}>✓  Verify OTP</Text>
                  ) : (
                    <Text style={s.btnText}>Get OTP  →</Text>
                  )}
                </LinearGradient>
              </PressBtn>
            )}

            {/* Divider */}
            <View style={s.divider}>
              <View style={s.divLine} /><Text style={s.divText}>OR</Text><View style={s.divLine} />
            </View>

            {/* Google */}
            <PressBtn onPress={handleGoogle} disabled={isLoading}>
              <View style={[s.googleBtn, isLoading && {opacity:0.5}]}>
                {googleLoading
                  ? <><ActivityIndicator color="#374151" size="small" /><Text style={s.googleTxt}>  Opening Google...</Text></>
                  : <><Text style={s.googleG}>G</Text><Text style={s.googleTxt}>Sign in with Google</Text></>
                }
              </View>
            </PressBtn>

            <Text style={s.terms}>
              By continuing you agree to our <Text style={s.link}>Terms of Service</Text>{" "}
              and <Text style={s.link}>Privacy Policy</Text>
            </Text>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* ── Backdrop: only rendered when errorInfo exists ── */}
      {errorInfo && (
        <Animated.View
          style={[StyleSheet.absoluteFill, s.backdrop, backdropAnim]}
          pointerEvents={popupOpen ? "auto" : "none"}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={hidePopup} />
        </Animated.View>
      )}

      {/* ── Error popup bottom-sheet: only rendered when errorInfo exists ── */}
      {errorInfo && (
        <Animated.View style={[s.popup, popupAnim]}>
          {/* Drag handle */}
          <View style={s.handle} />

          {/* Icon bounces in, then pulses */}
          <ErrorIcon key={errorInfo.title} kind={errorInfo.kind} />

          <Text style={s.popTitle}>{errorInfo.title}</Text>
          <Text style={s.popSub}>{errorInfo.subtitle}</Text>

          {/* Reasons grid for generic/network/internal errors */}
          {(errorInfo.kind === "internal" || errorInfo.kind === "network" || errorInfo.kind === "generic") && (
            <View style={s.reasonsBox}>
              {REASONS.map((r, i) => (
                <View key={i} style={s.reasonRow}>
                  <Text style={s.reasonIcon}>{r.icon}</Text>
                  <Text style={s.reasonText}>{r.text}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Try Again */}
          <PressBtn onPress={hidePopup} style={s.tryBtn}>
            <LinearGradient colors={["#22C55E","#16A34A"]} start={{x:0,y:0}} end={{x:1,y:0}} style={s.tryGrad}>
              <Text style={s.tryText}>🔄  Try Again</Text>
            </LinearGradient>
          </PressBtn>

          {/* Google fallback */}
          <PressBtn onPress={() => { hidePopup(); setTimeout(handleGoogle, 300); }} disabled={googleLoading} style={s.googleOutBtn}>
            <View style={s.googleOutInner}>
              <Text style={s.googleG}>G</Text>
              <Text style={s.googleTxt}>Use Google Sign-In Instead</Text>
            </View>
          </PressBtn>

          <Text style={s.dismissHint}>Tap anywhere outside to dismiss</Text>
        </Animated.View>
      )}
    </View>
  );
}

/* ─── Error icon styles ─── */
const ec = StyleSheet.create({
  wrap:  { alignItems:"center", marginBottom:18 },
  glow:  { position:"absolute", width:112, height:112, borderRadius:56 },
  ring:  { width:92, height:92, borderRadius:46, alignItems:"center", justifyContent:"center" },
  inner: { width:72, height:72, borderRadius:36, alignItems:"center", justifyContent:"center" },
  emoji: { fontSize:30 },
});

/* ─── Screen styles ─── */
const s = StyleSheet.create({
  root:         { flex:1, backgroundColor:"#F5FFF7" },
  scroll:       { flexGrow:1, justifyContent:"center", padding:20, paddingBottom:48 },

  logoSection:  { alignItems:"center", marginBottom:28 },
  logoCircle:   { width:80, height:80, borderRadius:40, backgroundColor:"#16A34A", justifyContent:"center", alignItems:"center", marginBottom:12, shadowColor:"#16A34A", shadowOpacity:0.32, shadowRadius:18, shadowOffset:{width:0,height:6}, elevation:8 },
  logoText:     { color:"#fff", fontSize:22, fontWeight:"800" },
  appName:      { fontSize:28, fontWeight:"800", color:"#14532D" },
  tagline:      { fontSize:13, color:"#6B7280", marginTop:4, letterSpacing:0.2 },

  card:         { backgroundColor:"#fff", borderRadius:24, padding:24, shadowColor:"#000", shadowOpacity:0.06, shadowRadius:20, shadowOffset:{width:0,height:8}, elevation:5 },
  sectionTitle: { fontSize:18, fontWeight:"700", color:"#1F2937", marginBottom:18 },

  phoneRow:     { flexDirection:"row", marginBottom:12 },
  prefixBox:    { backgroundColor:"#F3F4F6", borderRadius:12, paddingHorizontal:14, justifyContent:"center", marginRight:8, borderWidth:1.5, borderColor:"#E5E7EB" },
  prefixText:   { fontSize:16, fontWeight:"700", color:"#374151" },
  phoneInput:   { flex:1, backgroundColor:"#F9FAFB", borderRadius:12, paddingHorizontal:16, paddingVertical:14, fontSize:16, borderWidth:1.5, borderColor:"#E5E7EB", color:"#111827" },
  phoneInputDim:{ opacity:0.5 },
  inputError:   { borderColor:"#FCA5A5", backgroundColor:"#FFF5F5" },

  successBanner:     { flexDirection:"row", alignItems:"center", backgroundColor:"#F0FDF4", borderRadius:14, padding:14, marginBottom:12, borderWidth:1.5, borderColor:"#86EFAC", gap:12 },
  successIconCircle: { width:38, height:38, borderRadius:19, backgroundColor:"#16A34A", alignItems:"center", justifyContent:"center" },
  successCheckText:  { color:"#fff", fontSize:20, fontWeight:"800" },
  successTitle:      { fontSize:14, fontWeight:"700", color:"#14532D" },
  successSub:        { fontSize:12, color:"#6B7280", marginTop:2 },

  devOtpBox:    { backgroundColor:"#FEF9C3", borderRadius:10, padding:12, marginBottom:12, alignItems:"center", borderWidth:1, borderColor:"#FDE047" },
  devOtpLabel:  { fontSize:12, color:"#92400E", fontWeight:"600" },
  devOtpCode:   { fontSize:28, fontWeight:"800", color:"#92400E", letterSpacing:6 },
  devOtpHint:   { fontSize:11, color:"#A16207", marginTop:2 },

  otpHint:      { fontSize:13, color:"#6B7280", marginBottom:14, textAlign:"center", lineHeight:19 },
  otpRow:       { flexDirection:"row", justifyContent:"space-between", marginBottom:10 },
  otpBox:       { width:44, height:54, borderRadius:12, borderWidth:1.5, borderColor:"#D1D5DB", backgroundColor:"#F9FAFB", textAlign:"center", fontSize:22, fontWeight:"700", color:"#111827" },
  otpBoxFilled: { borderColor:"#16A34A", backgroundColor:"#F0FDF4" },
  resendRow:    { alignItems:"center", marginBottom:4 },
  countdownText:{ color:"#9CA3AF", fontSize:13 },
  resendText:   { color:"#16A34A", fontSize:13, fontWeight:"700" },

  gradBtn:      { borderRadius:14, paddingVertical:16, alignItems:"center", flexDirection:"row", justifyContent:"center" },
  btnText:      { color:"#fff", fontSize:16, fontWeight:"700", letterSpacing:0.2 },

  divider:      { flexDirection:"row", alignItems:"center", marginVertical:18 },
  divLine:      { flex:1, height:1, backgroundColor:"#F3F4F6" },
  divText:      { marginHorizontal:14, color:"#9CA3AF", fontWeight:"600", fontSize:13 },

  googleBtn:    { flexDirection:"row", alignItems:"center", justifyContent:"center", borderRadius:14, paddingVertical:14, borderWidth:1.5, borderColor:"#E5E7EB", backgroundColor:"#fff" },
  googleG:      { fontSize:17, fontWeight:"800", color:"#4285F4" },
  googleTxt:    { color:"#374151", fontSize:15, fontWeight:"600", marginLeft:8 },

  terms:        { textAlign:"center", color:"#9CA3AF", fontSize:11.5, marginTop:18, lineHeight:17 },
  link:         { color:"#16A34A", fontWeight:"600" },

  backdrop:     { backgroundColor:"rgba(0,0,0,0.48)", zIndex:10 },

  popup:        {
    position:"absolute", bottom:0, left:0, right:0,
    backgroundColor:"#fff",
    borderTopLeftRadius:28, borderTopRightRadius:28,
    paddingHorizontal:26, paddingTop:12, paddingBottom:44,
    zIndex:20,
    shadowColor:"#000", shadowOpacity:0.22, shadowRadius:28, shadowOffset:{width:0,height:-8},
    elevation:24,
  },
  handle:       { width:44, height:5, borderRadius:3, backgroundColor:"#E5E7EB", alignSelf:"center", marginBottom:22 },
  popTitle:     { fontSize:21, fontWeight:"800", color:"#1F2937", textAlign:"center", marginBottom:8 },
  popSub:       { fontSize:14, color:"#6B7280", textAlign:"center", lineHeight:21, marginBottom:20 },

  reasonsBox:   { backgroundColor:"#FFF9F9", borderRadius:16, padding:16, marginBottom:20, borderWidth:1, borderColor:"#FEE2E2" },
  reasonRow:    { flexDirection:"row", alignItems:"center", paddingVertical:6 },
  reasonIcon:   { fontSize:18, marginRight:12, width:26 },
  reasonText:   { fontSize:13, color:"#374151", flex:1 },

  tryBtn:       { marginBottom:10 },
  tryGrad:      { borderRadius:14, paddingVertical:16, alignItems:"center", flexDirection:"row", justifyContent:"center" },
  tryText:      { color:"#fff", fontSize:16, fontWeight:"700" },

  googleOutBtn: { marginBottom:16 },
  googleOutInner:{ flexDirection:"row", alignItems:"center", justifyContent:"center", borderRadius:14, paddingVertical:14, borderWidth:1.5, borderColor:"#D1D5DB", backgroundColor:"#fff" },

  dismissHint:  { textAlign:"center", color:"#9CA3AF", fontSize:12 },
});
