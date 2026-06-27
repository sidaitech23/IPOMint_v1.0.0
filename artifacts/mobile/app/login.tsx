import React, { useState, useRef, useEffect } from "react";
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
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  ZoomIn,
  runOnJS,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useAuth } from "@/context/AuthContext";

const { height: SCREEN_H } = Dimensions.get("window");

/* ─── Error classification ─── */
type ErrorKind = "network" | "tooMany" | "invalidPhone" | "captcha" | "quota" | "internal" | "generic";
interface ErrorInfo { kind: ErrorKind; title: string; subtitle: string }

function classifyError(message: string): ErrorInfo {
  const m = message.toLowerCase();
  if (m.includes("internet") || m.includes("network"))
    return { kind: "network",      title: "No Internet Connection",  subtitle: "Check your Wi-Fi or mobile data and try again." };
  if (m.includes("too many") || m.includes("wait"))
    return { kind: "tooMany",      title: "Too Many Attempts",        subtitle: "You've hit the rate limit. Please wait a few minutes." };
  if (m.includes("valid 10-digit") || m.includes("phone number"))
    return { kind: "invalidPhone", title: "Invalid Phone Number",     subtitle: "Enter a valid 10-digit Indian mobile number." };
  if (m.includes("captcha") || m.includes("verification failed"))
    return { kind: "captcha",      title: "Verification Failed",      subtitle: "Security check failed. Tap Try Again." };
  if (m.includes("quota"))
    return { kind: "quota",        title: "OTP Quota Exceeded",       subtitle: "Daily OTP limit reached. Try again tomorrow." };
  if (m.includes("incorrect otp") || m.includes("invalid-verification"))
    return { kind: "generic",      title: "Incorrect OTP",            subtitle: "The code is wrong. Check and try again." };
  if (m.includes("expired"))
    return { kind: "generic",      title: "OTP Expired",              subtitle: "Code has expired. Request a new one." };
  return   { kind: "internal",     title: "Authentication Failed",    subtitle: "Couldn't verify your number. Check connection and try again." };
}

const ERROR_ICON: Record<ErrorKind, string> = {
  network: "☁️", tooMany: "⏱️", captcha: "🛡️", quota: "📵",
  invalidPhone: "📱", internal: "🔐", generic: "🔐",
};

const REASONS = [
  { icon: "📶", text: "Weak internet connection" },
  { icon: "🔒", text: "Firebase auth unavailable" },
  { icon: "📱", text: "Invalid phone number" },
  { icon: "⏳", text: "Request timed out" },
];

/* ─── Animated press button ─── */
function PressBtn({
  onPress, disabled, style, children,
}: { onPress: () => void; disabled?: boolean; style?: object; children: React.ReactNode }) {
  const sc = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  return (
    <Pressable
      onPressIn={() => { sc.value = withSpring(0.97, { damping: 20 }); }}
      onPressOut={() => { sc.value = withSpring(1,    { damping: 20 }); }}
      onPress={onPress}
      disabled={disabled}
    >
      <Animated.View style={[anim, disabled && { opacity: 0.55 }, style]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

/* ─── Pulsing error icon ─── */
function ErrorIcon({ kind }: { kind: ErrorKind }) {
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withDelay(1800, withTiming(1.2,  { duration: 280, easing: Easing.out(Easing.ease) })),
        withTiming(1,   { duration: 280, easing: Easing.in(Easing.ease) }),
      ), -1,
    );
  }, []);
  const glowStyle   = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }], opacity: 0.12 + (pulse.value - 1) * 0.5 }));
  const innerStyle  = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value > 1.06 ? 1.05 : 1 }] }));
  const color = kind === "network" ? "#6B7280" : "#EF4444";
  return (
    <View style={ec.iconWrap}>
      <Animated.View style={[ec.glow, { backgroundColor: color }, glowStyle]} />
      <View style={[ec.ring, { backgroundColor: color + "22" }]}>
        <Animated.View style={[ec.inner, { backgroundColor: color }, innerStyle]}>
          <Text style={ec.emoji}>{ERROR_ICON[kind]}</Text>
        </Animated.View>
      </View>
    </View>
  );
}

/* ─── Main screen ─── */
export default function LoginScreen() {
  const { signInWithPhone, confirmOtp, signInWithGoogle, isAuthenticated } = useAuth();

  const [phone, setPhone]                   = useState("");
  const [otp, setOtp]                       = useState(["","","","","",""]);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [phoneLoading, setPhoneLoading]     = useState(false);
  const [otpLoading, setOtpLoading]         = useState(false);
  const [googleLoading, setGoogleLoading]   = useState(false);
  const [showSuccess, setShowSuccess]       = useState(false);
  const [countdown, setCountdown]           = useState(0);
  const [errorInfo, setErrorInfo]           = useState<ErrorInfo | null>(null);
  const otpRefs   = useRef<(TextInput | null)[]>([]);
  const timerRef  = useRef<ReturnType<typeof setInterval> | null>(null);

  /* shake animation for phone row */
  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.value }] }));
  function triggerShake() {
    shakeX.value = withSequence(
      withTiming(-10,{duration:55}), withTiming(10,{duration:55}),
      withTiming(-8, {duration:55}), withTiming(8, {duration:55}),
      withTiming(-4, {duration:55}), withTiming(0, {duration:55}),
    );
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(()=>{});
  }

  /* error popup slide-up */
  const popupY   = useSharedValue(SCREEN_H);
  const backdropO = useSharedValue(0);
  const popupStyle   = useAnimatedStyle(() => ({ transform: [{ translateY: popupY.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropO.value }));

  function showError(info: ErrorInfo) {
    setErrorInfo(info);
    backdropO.value = withTiming(1, { duration: 250 });
    popupY.value    = withSpring(0, { damping: 18, stiffness: 180 });
  }
  function hideError() {
    popupY.value    = withSpring(SCREEN_H, { damping: 20, stiffness: 200 });
    backdropO.value = withTiming(0, { duration: 200 });
  }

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
      showError({ kind: "invalidPhone", title: "Invalid Number", subtitle: "Enter a valid 10-digit mobile number." });
      return;
    }
    setPhoneLoading(true);
    try {
      const vid = await signInWithPhone(cleaned);
      setVerificationId(vid);
      setShowSuccess(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
      setTimeout(() => { setShowSuccess(false); setCountdown(60); setTimeout(() => otpRefs.current[0]?.focus(), 300); }, 1600);
    } catch (err: any) {
      triggerShake();
      showError(classifyError(err.message ?? ""));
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
      await confirmOtp(verificationId, code);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
    } catch (err: any) {
      showError(classifyError(err.message ?? ""));
      setOtp(["","","","","",""]);
      triggerShake();
    } finally { setOtpLoading(false); }
  }

  async function handleResendOtp() {
    if (countdown > 0) return;
    setOtp(["","","","","",""]); await handleSendOtp();
  }

  async function handleGoogle() {
    setGoogleLoading(true);
    try { await signInWithGoogle(); }
    catch (err: any) { showError(classifyError(err.message ?? "")); }
    finally { setGoogleLoading(false); }
  }

  const isLoading = phoneLoading || otpLoading || googleLoading;

  return (
    <View style={s.root}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

          {/* Logo */}
          <Animated.View entering={FadeInDown.duration(500).delay(80)} style={s.logoSection}>
            <View style={s.logoCircle}><Text style={s.logoText}>IPO</Text></View>
            <Text style={s.appName}>IPO Mint</Text>
            <Text style={s.tagline}>India's IPO Intelligence Platform</Text>
          </Animated.View>

          {/* Main card — always visible */}
          <Animated.View entering={FadeInUp.duration(500).delay(180)} style={s.card}>
            <Text style={s.sectionTitle}>Sign in with Mobile</Text>

            {/* Phone input */}
            <Animated.View style={[s.phoneRow, shakeStyle]}>
              <View style={s.prefixBox}><Text style={s.prefixText}>+91</Text></View>
              <TextInput
                style={[s.phoneInput, verificationId ? s.phoneInputDim : null]}
                placeholder="10-digit mobile number"
                placeholderTextColor="#9CA3AF"
                keyboardType="number-pad"
                maxLength={10}
                value={phone}
                onChangeText={t => setPhone(t.replace(/\D/g,""))}
                editable={!verificationId && !isLoading}
              />
            </Animated.View>

            {/* Success banner (inline, within card) */}
            {showSuccess && (
              <Animated.View entering={ZoomIn.duration(350)} exiting={FadeOut.duration(200)} style={s.successBanner}>
                <Text style={s.successIcon}>✓</Text>
                <View>
                  <Text style={s.successTitle}>OTP Sent!</Text>
                  <Text style={s.successSub}>Code sent to +91 {phone}</Text>
                </View>
              </Animated.View>
            )}

            {/* OTP boxes */}
            {verificationId && !showSuccess && (
              <Animated.View entering={FadeInDown.duration(380)}>
                <Text style={s.otpHint}>
                  Enter the 6-digit OTP sent to{" "}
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
                    ? <Text style={s.countdownText}>Resend in {countdown}s</Text>
                    : <TouchableOpacity onPress={handleResendOtp}><Text style={s.resendText}>↺  Resend OTP</Text></TouchableOpacity>
                  }
                </View>
              </Animated.View>
            )}

            {/* CTA button */}
            {!showSuccess && (
              <PressBtn
                onPress={verificationId ? handleVerifyOtp : handleSendOtp}
                disabled={isLoading}
                style={{ marginTop: 14 }}
              >
                <LinearGradient colors={["#22C55E","#16A34A"]} start={{x:0,y:0}} end={{x:1,y:0}} style={s.gradBtn}>
                  {phoneLoading ? (
                    <><ActivityIndicator color="#fff" size="small" /><Text style={[s.btnText,{marginLeft:8}]}>Requesting OTP…</Text></>
                  ) : otpLoading ? (
                    <><ActivityIndicator color="#fff" size="small" /><Text style={[s.btnText,{marginLeft:8}]}>Verifying…</Text></>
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
              <View style={[s.googleBtn, isLoading && {opacity:0.55}]}>
                {googleLoading
                  ? <ActivityIndicator color="#374151" size="small" />
                  : <><Text style={s.googleG}>G</Text><Text style={s.googleTxt}>Sign in with Google</Text></>
                }
              </View>
            </PressBtn>

            <Text style={s.terms}>
              By continuing you agree to our <Text style={s.link}>Terms of Service</Text> and <Text style={s.link}>Privacy Policy</Text>
            </Text>
          </Animated.View>

        </ScrollView>
      </KeyboardAvoidingView>

      {/* ─── Backdrop ─── */}
      {errorInfo && (
        <Animated.View
          style={[StyleSheet.absoluteFill, s.backdrop, backdropStyle]}
          pointerEvents={errorInfo ? "auto" : "none"}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={hideError} />
        </Animated.View>
      )}

      {/* ─── Error popup (slides up from bottom) ─── */}
      {errorInfo && (
        <Animated.View style={[s.popup, popupStyle]}>
          {/* Drag handle */}
          <View style={s.handle} />

          <ErrorIcon kind={errorInfo.kind} />
          <Text style={s.popTitle}>{errorInfo.title}</Text>
          <Text style={s.popSub}>{errorInfo.subtitle}</Text>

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

          <PressBtn onPress={hideError} style={s.tryBtn}>
            <LinearGradient colors={["#22C55E","#16A34A"]} start={{x:0,y:0}} end={{x:1,y:0}} style={s.tryGrad}>
              <Text style={s.tryText}>🔄  Try Again</Text>
            </LinearGradient>
          </PressBtn>

          <PressBtn onPress={() => { hideError(); handleGoogle(); }} disabled={googleLoading} style={s.googleOutBtn}>
            <View style={s.googleOutInner}>
              <Text style={s.googleG}>G</Text>
              <Text style={s.googleTxt}>Use Google Sign-In</Text>
            </View>
          </PressBtn>

          <Text style={s.helpText}>
            Tap anywhere outside to dismiss  •  <Text style={s.helpLink}>Retry in a few seconds</Text>
          </Text>
        </Animated.View>
      )}
    </View>
  );
}

/* ─── Error icon styles ─── */
const ec = StyleSheet.create({
  iconWrap: { alignItems:"center", marginBottom:18, paddingVertical:8 },
  glow:     { position:"absolute", width:108, height:108, borderRadius:54 },
  ring:     { width:90, height:90, borderRadius:45, alignItems:"center", justifyContent:"center" },
  inner:    { width:70, height:70, borderRadius:35, alignItems:"center", justifyContent:"center" },
  emoji:    { fontSize:28 },
});

/* ─── Main styles ─── */
const s = StyleSheet.create({
  root:         { flex:1, backgroundColor:"#F5FFF7" },
  scroll:       { flexGrow:1, justifyContent:"center", padding:20, paddingBottom:48 },

  logoSection:  { alignItems:"center", marginBottom:28 },
  logoCircle:   { width:80, height:80, borderRadius:40, backgroundColor:"#16A34A", justifyContent:"center", alignItems:"center", marginBottom:12, shadowColor:"#16A34A", shadowOpacity:0.3, shadowRadius:16, shadowOffset:{width:0,height:6}, elevation:8 },
  logoText:     { color:"#fff", fontSize:22, fontWeight:"800" },
  appName:      { fontSize:28, fontWeight:"800", color:"#14532D" },
  tagline:      { fontSize:13, color:"#6B7280", marginTop:4, letterSpacing:0.2 },

  card:         { backgroundColor:"#fff", borderRadius:24, padding:24, shadowColor:"#000", shadowOpacity:0.06, shadowRadius:20, shadowOffset:{width:0,height:8}, elevation:5 },
  sectionTitle: { fontSize:18, fontWeight:"700", color:"#1F2937", marginBottom:18 },

  phoneRow:     { flexDirection:"row", marginBottom:12 },
  prefixBox:    { backgroundColor:"#F3F4F6", borderRadius:12, paddingHorizontal:14, justifyContent:"center", marginRight:8, borderWidth:1, borderColor:"#E5E7EB" },
  prefixText:   { fontSize:16, fontWeight:"700", color:"#374151" },
  phoneInput:   { flex:1, backgroundColor:"#F9FAFB", borderRadius:12, paddingHorizontal:16, paddingVertical:14, fontSize:16, borderWidth:1.5, borderColor:"#E5E7EB", color:"#111827" },
  phoneInputDim:{ opacity:0.5 },

  successBanner:{ flexDirection:"row", alignItems:"center", backgroundColor:"#F0FDF4", borderRadius:14, padding:14, marginBottom:12, borderWidth:1, borderColor:"#BBF7D0", gap:12 },
  successIcon:  { width:36, height:36, borderRadius:18, backgroundColor:"#16A34A", color:"#fff", fontSize:20, fontWeight:"800", textAlign:"center", lineHeight:36 },
  successTitle: { fontSize:15, fontWeight:"700", color:"#14532D" },
  successSub:   { fontSize:12, color:"#6B7280", marginTop:1 },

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

  /* backdrop */
  backdrop:     { backgroundColor:"rgba(0,0,0,0.45)", zIndex:10 },

  /* popup */
  popup:        { position:"absolute", bottom:0, left:0, right:0, backgroundColor:"#fff", borderTopLeftRadius:28, borderTopRightRadius:28, padding:28, paddingBottom:40, zIndex:20, shadowColor:"#000", shadowOpacity:0.18, shadowRadius:24, shadowOffset:{width:0,height:-6}, elevation:20 },
  handle:       { width:44, height:5, borderRadius:3, backgroundColor:"#E5E7EB", alignSelf:"center", marginBottom:20 },

  popTitle:     { fontSize:20, fontWeight:"800", color:"#1F2937", textAlign:"center", marginBottom:8 },
  popSub:       { fontSize:14, color:"#6B7280", textAlign:"center", lineHeight:21, marginBottom:20 },

  reasonsBox:   { width:"100%", backgroundColor:"#FFF9F9", borderRadius:16, padding:16, marginBottom:20, borderWidth:1, borderColor:"#FEE2E2" },
  reasonRow:    { flexDirection:"row", alignItems:"center", paddingVertical:6 },
  reasonIcon:   { fontSize:18, marginRight:12, width:26 },
  reasonText:   { fontSize:13, color:"#374151", flex:1 },

  tryBtn:       { width:"100%", marginBottom:10 },
  tryGrad:      { borderRadius:14, paddingVertical:16, alignItems:"center", flexDirection:"row", justifyContent:"center" },
  tryText:      { color:"#fff", fontSize:16, fontWeight:"700" },

  googleOutBtn: { width:"100%", marginBottom:16 },
  googleOutInner:{ flexDirection:"row", alignItems:"center", justifyContent:"center", borderRadius:14, paddingVertical:14, borderWidth:1.5, borderColor:"#D1D5DB", backgroundColor:"#fff" },

  helpText:     { textAlign:"center", color:"#9CA3AF", fontSize:12 },
  helpLink:     { color:"#16A34A", fontWeight:"600" },
});
