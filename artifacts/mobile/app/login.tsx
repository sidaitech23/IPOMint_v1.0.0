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
  Pressable,
  Dimensions,
  StatusBar,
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
  FadeIn,
  SlideInRight,
  SlideOutLeft,
  ZoomIn,
  FadeOut,
  interpolate,
  Extrapolation,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useAuth } from "@/context/AuthContext";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

/* ─── Error classification ─── */
type ErrorKind = "network" | "tooMany" | "invalidPhone" | "captcha" | "quota" | "internal" | "generic";
interface ErrorInfo { kind: ErrorKind; title: string; subtitle: string }

function classifyError(msg: string): ErrorInfo {
  const m = msg.toLowerCase();
  if (m.includes("internet") || m.includes("network"))
    return { kind: "network",      title: "No Internet",              subtitle: "Check your Wi-Fi or mobile data and try again." };
  if (m.includes("too many") || m.includes("wait"))
    return { kind: "tooMany",      title: "Too Many Attempts",        subtitle: "You've hit the rate limit. Please wait a few minutes." };
  if (m.includes("valid 10-digit") || m.includes("phone"))
    return { kind: "invalidPhone", title: "Invalid Number",           subtitle: "Enter a valid 10-digit Indian mobile number." };
  if (m.includes("captcha") || m.includes("verification failed"))
    return { kind: "captcha",      title: "Verification Failed",      subtitle: "Security check failed. Please try again." };
  if (m.includes("quota"))
    return { kind: "quota",        title: "OTP Limit Reached",        subtitle: "Daily OTP limit reached. Try again tomorrow." };
  if (m.includes("incorrect otp") || m.includes("invalid-verification"))
    return { kind: "generic",      title: "Incorrect OTP",            subtitle: "The code doesn't match. Please check and retry." };
  if (m.includes("expired"))
    return { kind: "generic",      title: "OTP Expired",              subtitle: "Code expired. Request a new one." };
  return   { kind: "internal",     title: "Sign In Failed",           subtitle: "Couldn't verify your number. Please try again." };
}

const ERROR_ICON: Record<ErrorKind, string> = {
  network: "☁️", tooMany: "⏱️", captcha: "🛡️", quota: "📵",
  invalidPhone: "📱", internal: "🔐", generic: "🔑",
};
const ERROR_COLOR: Record<ErrorKind, string> = {
  network: "#6B7280", tooMany: "#F59E0B", captcha: "#8B5CF6",
  quota: "#EF4444", invalidPhone: "#F97316", internal: "#EF4444", generic: "#EF4444",
};

/* ─── Animated press wrapper ─── */
function PressBtn({ onPress, disabled, style, children }: {
  onPress: () => void; disabled?: boolean; style?: object; children: React.ReactNode;
}) {
  const sc = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  return (
    <Pressable
      onPressIn={() => { sc.value = withSpring(0.96, { damping: 20, stiffness: 300 }); }}
      onPressOut={() => { sc.value = withSpring(1,    { damping: 20, stiffness: 300 }); }}
      onPress={onPress}
      disabled={disabled}
    >
      <Animated.View style={[anim, style]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

/* ─── Error icon with bounce + pulse ─── */
function ErrorIcon({ kind }: { kind: ErrorKind }) {
  const color   = ERROR_COLOR[kind];
  const bounceY = useSharedValue(-40);
  const bounceO = useSharedValue(0);
  const pulse   = useSharedValue(1);

  useEffect(() => {
    bounceO.value = withTiming(1, { duration: 200 });
    bounceY.value = withSpring(0, { damping: 10, stiffness: 180 });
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

/* ─── OTP digit box ─── */
function OtpBox({ value, focused, onFocus }: { value: string; focused: boolean; onFocus: () => void }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (value) {
      scale.value = withSequence(
        withSpring(1.12, { damping: 12, stiffness: 280 }),
        withSpring(1,    { damping: 18, stiffness: 260 }),
      );
    }
  }, [value]);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable onPress={onFocus}>
      <Animated.View style={[
        otpS.box,
        focused && otpS.boxFocused,
        value    && otpS.boxFilled,
        animStyle,
      ]}>
        {value
          ? <Text style={otpS.digit}>{value}</Text>
          : focused
            ? <View style={otpS.cursor} />
            : <View style={otpS.placeholder} />
        }
      </Animated.View>
    </Pressable>
  );
}

/* ─── Main screen ─── */
export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { sendOtp, verifyOtp, signInWithGoogle, isAuthenticated } = useAuth();

  const [phone, setPhone]                   = useState("");
  const [otp, setOtp]                       = useState(["","","","","",""]);
  const [focusedOtp, setFocusedOtp]         = useState<number>(-1);
  const [step, setStep]                     = useState<"phone" | "otp">("phone");
  const [devOtp, setDevOtp]                 = useState<string | undefined>();
  const [phoneLoading, setPhoneLoading]     = useState(false);
  const [otpLoading, setOtpLoading]         = useState(false);
  const [googleLoading, setGoogleLoading]   = useState(false);
  const [countdown, setCountdown]           = useState(0);
  const [phoneHasError, setPhoneHasError]   = useState(false);
  const [errorInfo, setErrorInfo]           = useState<ErrorInfo | null>(null);
  const [popupOpen, setPopupOpen]           = useState(false);

  const otpInputRef   = useRef<TextInput | null>(null);
  const timerRef      = useRef<ReturnType<typeof setInterval> | null>(null);
  const dismissTimer  = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* shake animation */
  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.value }] }));
  function triggerShake() {
    setPhoneHasError(true);
    shakeX.value = withSequence(
      withTiming(-10,{duration:45}), withTiming(10,{duration:45}),
      withTiming(-8, {duration:45}), withTiming(8, {duration:45}),
      withTiming(-4, {duration:45}), withTiming(4, {duration:45}),
      withTiming(0,  {duration:45}),
    );
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(()=>{});
  }

  /* popup */
  const popupY    = useSharedValue(SCREEN_H);
  const backdropO = useSharedValue(0);
  const popupAnim   = useAnimatedStyle(() => ({ transform: [{ translateY: popupY.value }] }));
  const backdropAnim = useAnimatedStyle(() => ({ opacity: backdropO.value }));

  const showPopup = useCallback((info: ErrorInfo) => {
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    setErrorInfo(info);
    setPopupOpen(true);
    backdropO.value = withTiming(1, { duration: 260 });
    popupY.value    = withSpring(0, { damping: 18, stiffness: 180 });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(()=>{});
  }, []);

  const hidePopup = useCallback(() => {
    setPopupOpen(false);
    backdropO.value = withTiming(0, { duration: 220 });
    popupY.value    = withSpring(SCREEN_H, { damping: 24, stiffness: 240 });
    dismissTimer.current = setTimeout(() => setErrorInfo(null), 380);
  }, []);

  useEffect(() => () => { if (dismissTimer.current) clearTimeout(dismissTimer.current); }, []);
  useEffect(() => { if (isAuthenticated) router.replace("/(tabs)"); }, [isAuthenticated]);
  useEffect(() => {
    if (countdown > 0) {
      timerRef.current = setInterval(() => {
        setCountdown(c => { if (c <= 1) { clearInterval(timerRef.current!); return 0; } return c - 1; });
      }, 1000);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [countdown]);

  /* hidden single-field OTP input technique */
  function handleOtpKey(text: string) {
    const digits = text.replace(/\D/g,"").slice(0, 6).split("");
    const next = ["","","","","",""];
    digits.forEach((d, i) => { next[i] = d; });
    setOtp(next);
    setFocusedOtp(Math.min(digits.length, 5));
  }

  async function handleSendOtp() {
    const cleaned = phone.replace(/\D/g,"");
    if (cleaned.length !== 10) {
      triggerShake();
      showPopup({ kind: "invalidPhone", title: "Invalid Number", subtitle: "Enter a valid 10-digit Indian mobile number." });
      return;
    }
    setPhoneHasError(false);
    setPhoneLoading(true);
    try {
      const result = await sendOtp(cleaned);
      setDevOtp(result.devOtp);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
      setStep("otp");
      setCountdown(60);
      setTimeout(() => otpInputRef.current?.focus(), 400);
    } catch (err: any) {
      triggerShake();
      showPopup(classifyError(err.message ?? ""));
    } finally {
      setPhoneLoading(false);
    }
  }

  async function handleVerifyOtp() {
    const code = otp.join("");
    if (code.length !== 6) { triggerShake(); return; }
    setOtpLoading(true);
    try {
      await verifyOtp(phone, code);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
    } catch (err: any) {
      showPopup(classifyError(err.message ?? ""));
      setOtp(["","","","","",""]);
      setFocusedOtp(0);
      triggerShake();
    } finally { setOtpLoading(false); }
  }

  async function handleResend() {
    if (countdown > 0) return;
    setOtp(["","","","","",""]);
    setFocusedOtp(-1);
    await handleSendOtp();
  }

  function handleGoogle() {
    setGoogleLoading(true);
    try {
      signInWithGoogle();
      setTimeout(() => setGoogleLoading(false), 10_000);
    } catch (err: any) {
      showPopup(classifyError(err.message ?? ""));
      setGoogleLoading(false);
    }
  }

  const isLoading = phoneLoading || otpLoading || googleLoading;

  return (
    <View style={s.root}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FFF9" />

      {/* Soft gradient bg */}
      <LinearGradient
        colors={["#F0FDF4","#FFFFFF","#F0FDF4"]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {/* Decorative circles */}
      <View style={[s.decor, s.decorTL]} />
      <View style={[s.decor, s.decorBR]} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}
      >
        <View style={[s.inner, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24 }]}>

          {/* ── Logo ── */}
          <Animated.View entering={FadeInDown.duration(500).delay(50).springify().damping(18)} style={s.logoSection}>
            <View style={s.logoRing}>
              <LinearGradient colors={["#22C55E","#15803D"]} start={{x:0,y:0}} end={{x:1,y:1}} style={s.logoGrad}>
                <Text style={s.logoText}>₹</Text>
              </LinearGradient>
            </View>
            <Text style={s.appName}>IPO Mint</Text>
            <Text style={s.tagline}>India's IPO Intelligence Platform</Text>
          </Animated.View>

          {/* ── Step: Phone ── */}
          {step === "phone" && (
            <Animated.View
              key="phone-step"
              entering={FadeInUp.duration(420).delay(120).springify().damping(18)}
              exiting={SlideOutLeft.duration(260)}
              style={s.card}
            >
              <Text style={s.cardTitle}>Sign In</Text>
              <Text style={s.cardSub}>Enter your mobile number to get started</Text>

              <Animated.View style={[s.phoneRow, shakeStyle]}>
                <View style={[s.prefix, phoneHasError && s.inputErr]}>
                  <Text style={s.prefixText}>🇮🇳  +91</Text>
                </View>
                <TextInput
                  style={[s.phoneInput, phoneHasError && s.inputErr]}
                  placeholder="10-digit number"
                  placeholderTextColor={phoneHasError ? "#FCA5A5" : "#9CA3AF"}
                  keyboardType="number-pad"
                  maxLength={10}
                  value={phone}
                  onChangeText={t => { setPhone(t.replace(/\D/g,"")); setPhoneHasError(false); }}
                  editable={!isLoading}
                  returnKeyType="done"
                  onSubmitEditing={handleSendOtp}
                />
              </Animated.View>

              <PressBtn onPress={handleSendOtp} disabled={isLoading} style={{ marginTop: 8 }}>
                <LinearGradient colors={["#22C55E","#15803D"]} start={{x:0,y:0}} end={{x:1,y:0}} style={[s.primaryBtn, isLoading && {opacity:0.7}]}>
                  {phoneLoading
                    ? <><ActivityIndicator color="#fff" size="small" /><Text style={[s.primaryBtnText,{marginLeft:10}]}>Sending OTP…</Text></>
                    : <Text style={s.primaryBtnText}>Get OTP  →</Text>
                  }
                </LinearGradient>
              </PressBtn>

              <View style={s.divRow}>
                <View style={s.divLine} />
                <Text style={s.divLabel}>or</Text>
                <View style={s.divLine} />
              </View>

              <PressBtn onPress={handleGoogle} disabled={isLoading}>
                <View style={[s.googleBtn, googleLoading && {opacity:0.65}]}>
                  {googleLoading
                    ? <><ActivityIndicator color="#374151" size="small" /><Text style={s.googleText}>  Opening Google…</Text></>
                    : <>
                        <View style={s.googleIconBox}><Text style={s.googleG}>G</Text></View>
                        <Text style={s.googleText}>Continue with Google</Text>
                      </>
                  }
                </View>
              </PressBtn>

              <Text style={s.terms}>
                By continuing, you agree to our{" "}
                <Text style={s.termsLink}>Terms</Text>
                <Text style={s.terms}>{" & "}</Text>
                <Text style={s.termsLink}>Privacy Policy</Text>
              </Text>
            </Animated.View>
          )}

          {/* ── Step: OTP ── */}
          {step === "otp" && (
            <Animated.View
              key="otp-step"
              entering={SlideInRight.duration(300).springify().damping(20)}
              exiting={SlideOutLeft.duration(220)}
              style={s.card}
            >
              {/* Back button */}
              <TouchableOpacity
                style={s.backBtn}
                onPress={() => { setStep("phone"); setOtp(["","","","","",""]); setDevOtp(undefined); }}
                disabled={otpLoading}
              >
                <Text style={s.backArrow}>←</Text>
                <Text style={s.backText}>Change number</Text>
              </TouchableOpacity>

              <Animated.View entering={FadeInDown.duration(320).delay(60)}>
                <Text style={s.cardTitle}>Enter OTP</Text>
                <Text style={s.cardSub}>
                  Sent to <Text style={s.phoneBold}>+91 {phone}</Text>
                </Text>

                {/* Dev OTP banner */}
                {devOtp && (
                  <Animated.View entering={ZoomIn.springify().damping(14)} style={s.devBanner}>
                    <View style={s.devBannerLeft}>
                      <Text style={s.devBannerIcon}>🛠</Text>
                    </View>
                    <View style={{flex:1}}>
                      <Text style={s.devBannerLabel}>Dev Mode — OTP Code</Text>
                      <Text style={s.devBannerCode}>{devOtp}</Text>
                    </View>
                  </Animated.View>
                )}

                {/* OTP visual boxes + hidden input */}
                <View style={s.otpArea}>
                  <View style={s.otpBoxRow}>
                    {otp.map((digit, i) => (
                      <OtpBox
                        key={i}
                        value={digit}
                        focused={focusedOtp === i && !otpLoading}
                        onFocus={() => { setFocusedOtp(i); otpInputRef.current?.focus(); }}
                      />
                    ))}
                  </View>
                  {/* Hidden real input */}
                  <TextInput
                    ref={otpInputRef}
                    style={s.hiddenInput}
                    value={otp.join("")}
                    onChangeText={handleOtpKey}
                    onFocus={() => setFocusedOtp(prev => prev < 0 ? 0 : prev)}
                    onBlur={() => setFocusedOtp(-1)}
                    keyboardType="number-pad"
                    maxLength={6}
                    editable={!otpLoading}
                    caretHidden
                  />
                </View>

                {/* Resend */}
                <View style={s.resendRow}>
                  {countdown > 0
                    ? <Text style={s.countdownText}>Resend in <Text style={{fontWeight:"700"}}>{countdown}s</Text></Text>
                    : <TouchableOpacity onPress={handleResend} disabled={isLoading}>
                        <Text style={s.resendLink}>↺  Resend OTP</Text>
                      </TouchableOpacity>
                  }
                </View>

                <PressBtn onPress={handleVerifyOtp} disabled={isLoading || otp.join("").length !== 6} style={{marginTop:4}}>
                  <LinearGradient
                    colors={otp.join("").length === 6 ? ["#22C55E","#15803D"] : ["#D1D5DB","#9CA3AF"]}
                    start={{x:0,y:0}} end={{x:1,y:0}}
                    style={[s.primaryBtn, (isLoading || otp.join("").length !== 6) && {opacity:0.75}]}
                  >
                    {otpLoading
                      ? <><ActivityIndicator color="#fff" size="small" /><Text style={[s.primaryBtnText,{marginLeft:10}]}>Verifying…</Text></>
                      : <Text style={s.primaryBtnText}>Verify & Sign In  ✓</Text>
                    }
                  </LinearGradient>
                </PressBtn>
              </Animated.View>
            </Animated.View>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* ── Error backdrop ── */}
      {errorInfo && (
        <Animated.View
          style={[StyleSheet.absoluteFill, s.backdrop, backdropAnim]}
          pointerEvents={popupOpen ? "auto" : "none"}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={hidePopup} />
        </Animated.View>
      )}

      {/* ── Error bottom sheet ── */}
      {errorInfo && (
        <Animated.View style={[s.popup, { paddingBottom: insets.bottom + 12 }, popupAnim]}>
          <View style={s.handle} />
          <ErrorIcon key={errorInfo.title} kind={errorInfo.kind} />
          <Text style={s.popTitle}>{errorInfo.title}</Text>
          <Text style={s.popSub}>{errorInfo.subtitle}</Text>

          <PressBtn onPress={hidePopup} style={{ width: "100%", marginTop: 20 }}>
            <LinearGradient colors={["#22C55E","#15803D"]} start={{x:0,y:0}} end={{x:1,y:0}} style={s.primaryBtn}>
              <Text style={s.primaryBtnText}>Try Again</Text>
            </LinearGradient>
          </PressBtn>

          <PressBtn onPress={() => { hidePopup(); setTimeout(handleGoogle, 320); }} disabled={googleLoading} style={{ width:"100%", marginTop:10 }}>
            <View style={s.googleBtn}>
              <View style={s.googleIconBox}><Text style={s.googleG}>G</Text></View>
              <Text style={s.googleText}>Use Google instead</Text>
            </View>
          </PressBtn>

          <Text style={s.dismissHint}>Tap outside to dismiss</Text>
        </Animated.View>
      )}
    </View>
  );
}

/* ─── OTP box styles ─── */
const otpS = StyleSheet.create({
  box: {
    width: 46, height: 58, borderRadius: 14,
    borderWidth: 1.5, borderColor: "#E5E7EB",
    backgroundColor: "#F9FAFB",
    alignItems: "center", justifyContent: "center",
  },
  boxFocused: { borderColor: "#22C55E", backgroundColor: "#F0FDF4", borderWidth: 2, shadowColor: "#22C55E", shadowOpacity: 0.18, shadowRadius: 6, shadowOffset:{width:0,height:2}, elevation:3 },
  boxFilled:  { borderColor: "#16A34A", backgroundColor: "#F0FDF4" },
  digit:      { fontSize: 24, fontWeight: "800", color: "#111827" },
  cursor:     { width: 2, height: 26, borderRadius: 1, backgroundColor: "#22C55E" },
  placeholder:{ width: 8, height: 2, borderRadius: 1, backgroundColor: "#D1D5DB" },
});

/* ─── ErrorIcon styles ─── */
const ec = StyleSheet.create({
  wrap:  { alignItems:"center", marginBottom:16 },
  glow:  { position:"absolute", width:108, height:108, borderRadius:54 },
  ring:  { width:88,  height:88,  borderRadius:44, alignItems:"center", justifyContent:"center" },
  inner: { width:68,  height:68,  borderRadius:34, alignItems:"center", justifyContent:"center" },
  emoji: { fontSize:28 },
});

/* ─── Screen styles ─── */
const s = StyleSheet.create({
  root:    { flex:1, backgroundColor:"#F8FFF9" },
  inner:   { flex:1, paddingHorizontal:20, justifyContent:"center" },

  /* decorative bg blobs */
  decor:   { position:"absolute", borderRadius:999, opacity:0.06 },
  decorTL: { width:280, height:280, backgroundColor:"#22C55E", top:-80, left:-80 },
  decorBR: { width:220, height:220, backgroundColor:"#15803D", bottom:-60, right:-60 },

  /* logo */
  logoSection: { alignItems:"center", marginBottom:32 },
  logoRing:    { width:88, height:88, borderRadius:44, padding:3, backgroundColor:"#E6F9EF", marginBottom:14, shadowColor:"#22C55E", shadowOpacity:0.28, shadowRadius:20, shadowOffset:{width:0,height:8}, elevation:10 },
  logoGrad:    { flex:1, borderRadius:40, alignItems:"center", justifyContent:"center" },
  logoText:    { color:"#fff", fontSize:36, fontWeight:"800" },
  appName:     { fontSize:30, fontWeight:"800", color:"#14532D", letterSpacing:-0.5 },
  tagline:     { fontSize:13, color:"#6B7280", marginTop:5, letterSpacing:0.1 },

  /* card */
  card: {
    backgroundColor:"#fff",
    borderRadius:28,
    padding:26,
    shadowColor:"#000",
    shadowOpacity:0.07,
    shadowRadius:24,
    shadowOffset:{width:0,height:10},
    elevation:6,
    borderWidth:1,
    borderColor:"#F0FDF4",
  },
  cardTitle: { fontSize:22, fontWeight:"800", color:"#111827", marginBottom:6 },
  cardSub:   { fontSize:14, color:"#6B7280", marginBottom:22, lineHeight:20 },

  /* phone input */
  phoneRow:  { flexDirection:"row", gap:8, marginBottom:14 },
  prefix:    { backgroundColor:"#F3F4F6", borderRadius:14, paddingHorizontal:14, justifyContent:"center", borderWidth:1.5, borderColor:"#E5E7EB", minWidth:100 },
  prefixText:{ fontSize:15, fontWeight:"700", color:"#374151" },
  phoneInput:{ flex:1, backgroundColor:"#F9FAFB", borderRadius:14, paddingHorizontal:16, paddingVertical:15, fontSize:16, borderWidth:1.5, borderColor:"#E5E7EB", color:"#111827", fontWeight:"600" },
  inputErr:  { borderColor:"#FCA5A5", backgroundColor:"#FFF5F5" },

  /* buttons */
  primaryBtn:     { borderRadius:16, paddingVertical:17, alignItems:"center", flexDirection:"row", justifyContent:"center" },
  primaryBtnText: { color:"#fff", fontSize:16, fontWeight:"800", letterSpacing:0.1 },

  /* divider */
  divRow:  { flexDirection:"row", alignItems:"center", marginVertical:18, gap:10 },
  divLine: { flex:1, height:1, backgroundColor:"#F3F4F6" },
  divLabel:{ color:"#9CA3AF", fontSize:13, fontWeight:"600" },

  /* google button */
  googleBtn:     { flexDirection:"row", alignItems:"center", justifyContent:"center", borderRadius:16, borderWidth:1.5, borderColor:"#E5E7EB", backgroundColor:"#fff", paddingVertical:15, gap:10, shadowColor:"#000", shadowOpacity:0.04, shadowRadius:6, shadowOffset:{width:0,height:2} },
  googleIconBox: { width:28, height:28, borderRadius:6, backgroundColor:"#F3F4F6", alignItems:"center", justifyContent:"center" },
  googleG:       { fontSize:16, fontWeight:"800", color:"#4285F4" },
  googleText:    { fontSize:15, fontWeight:"700", color:"#374151" },

  /* terms */
  terms:     { textAlign:"center", color:"#9CA3AF", fontSize:12, marginTop:18, lineHeight:18 },
  termsLink: { color:"#16A34A", fontWeight:"600" },

  /* OTP step */
  backBtn:   { flexDirection:"row", alignItems:"center", gap:6, marginBottom:18 },
  backArrow: { fontSize:20, color:"#374151", fontWeight:"700" },
  backText:  { fontSize:14, color:"#6B7280", fontWeight:"500" },
  phoneBold: { fontWeight:"700", color:"#14532D" },

  devBanner:      { flexDirection:"row", alignItems:"center", backgroundColor:"#FEFCE8", borderRadius:14, padding:14, marginBottom:18, borderWidth:1.5, borderColor:"#FDE047", gap:12 },
  devBannerLeft:  { width:40, height:40, borderRadius:10, backgroundColor:"#FEF08A", alignItems:"center", justifyContent:"center" },
  devBannerIcon:  { fontSize:20 },
  devBannerLabel: { fontSize:12, fontWeight:"600", color:"#92400E", marginBottom:4 },
  devBannerCode:  { fontSize:26, fontWeight:"800", color:"#78350F", letterSpacing:8 },

  otpArea:    { position:"relative", marginBottom:6 },
  otpBoxRow:  { flexDirection:"row", justifyContent:"space-between", marginBottom:0 },
  hiddenInput:{ position:"absolute", opacity:0, width:1, height:1 },

  resendRow:     { alignItems:"center", marginVertical:16 },
  countdownText: { color:"#9CA3AF", fontSize:13 },
  resendLink:    { color:"#16A34A", fontSize:14, fontWeight:"700" },

  /* popup */
  backdrop: { backgroundColor:"rgba(0,0,0,0.48)" },
  popup:    {
    position:"absolute", bottom:0, left:0, right:0,
    backgroundColor:"#fff",
    borderTopLeftRadius:28, borderTopRightRadius:28,
    padding:28,
    shadowColor:"#000", shadowOpacity:0.18, shadowRadius:24, shadowOffset:{width:0,height:-6},
    elevation:20,
  },
  handle:     { width:40, height:4, borderRadius:2, backgroundColor:"#E5E7EB", alignSelf:"center", marginBottom:22 },
  popTitle:   { fontSize:20, fontWeight:"800", color:"#111827", textAlign:"center", marginBottom:8 },
  popSub:     { fontSize:14, color:"#6B7280", textAlign:"center", lineHeight:21 },
  dismissHint:{ textAlign:"center", color:"#9CA3AF", fontSize:12, marginTop:16 },
});
