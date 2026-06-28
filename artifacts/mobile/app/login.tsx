import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  Dimensions, StatusBar, ScrollView, Image,
} from "react-native";
import Animated, {
  useSharedValue, useAnimatedStyle, withSpring, withTiming, FadeIn,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useAuth } from "@/context/AuthContext";

const { width: W } = Dimensions.get("window");

/* ── Brand tokens (mirrors constants/colors.ts + splash) ── */
const GREEN       = "#16A34A";
const GREEN_DARK  = "#15803D";
const GREEN_LIGHT = "#DCFCE7";
const NAVY        = "#0B1A2E";
const BG          = "#FFFFFF";
const BORDER      = "#E5E7EB";
const MUTED_BG    = "#EFF6F2";
const MUTED       = "#6B7280";
const TEXT        = "#0B1A2E";
const ERROR       = "#EF4444";

const logo = require("@/assets/images/ipo-mint-logo.png");

type Step =
  | "welcome"
  | "login-phone"
  | "login-otp"
  | "register-details"
  | "register-otp"
  | "success";

/* ═══════════════════════════════════════════════════
   TOAST  (top-slide, auto-dismiss)
═══════════════════════════════════════════════════ */
type ToastKind = "error" | "success" | "info";
interface ToastState { visible: boolean; msg: string; kind: ToastKind }

function ToastBar({ state, onDismiss }: { state: ToastState; onDismiss: () => void }) {
  const ty = useSharedValue(-90);
  const op = useSharedValue(0);

  useEffect(() => {
    if (state.visible) {
      ty.value = withSpring(0, { damping: 18, stiffness: 240 });
      op.value = withTiming(1, { duration: 180 });
      const t = setTimeout(onDismiss, 3500);
      return () => clearTimeout(t);
    } else {
      ty.value = withTiming(-90, { duration: 220 });
      op.value = withTiming(0,   { duration: 180 });
    }
  }, [state.visible]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ translateY: ty.value }],
    opacity: op.value,
  }));

  const bg   = state.kind === "success" ? "#166534" : state.kind === "info" ? "#1D4ED8" : "#991B1B";
  const icon = state.kind === "success" ? "✓" : state.kind === "info" ? "ℹ" : "✕";

  return (
    <Animated.View style={[ts.bar, { backgroundColor: bg }, anim]} pointerEvents="none">
      <View style={ts.iconBox}><Text style={ts.icon}>{icon}</Text></View>
      <Text style={ts.msg} numberOfLines={2}>{state.msg}</Text>
    </Animated.View>
  );
}
const ts = StyleSheet.create({
  bar:     { position:"absolute", top:0, left:16, right:16, flexDirection:"row", alignItems:"center", borderRadius:16, padding:14, gap:10, zIndex:999, shadowColor:"#000", shadowOpacity:0.18, shadowRadius:14, shadowOffset:{width:0,height:4}, elevation:14 },
  iconBox: { width:26, height:26, borderRadius:13, backgroundColor:"rgba(255,255,255,0.22)", alignItems:"center", justifyContent:"center" },
  icon:    { color:"#fff", fontSize:13, fontWeight:"700" },
  msg:     { flex:1, color:"#fff", fontSize:14, fontWeight:"600", lineHeight:20 },
});

/* ═══════════════════════════════════════════════════
   OTP INPUT  — 6 individual TextInput boxes
═══════════════════════════════════════════════════ */
const OTP_LEN = 6;

function OtpInput({ value, onChange, autoFocus, disabled }: {
  value: string; onChange: (v: string) => void;
  autoFocus?: boolean; disabled?: boolean;
}) {
  const inputRefs = useRef<(TextInput | null)[]>([]);

  useEffect(() => {
    if (autoFocus) {
      const t = setTimeout(() => inputRefs.current[0]?.focus(), 120);
      return () => clearTimeout(t);
    }
  }, [autoFocus]);

  function focusBox(i: number) {
    inputRefs.current[Math.min(Math.max(i, 0), OTP_LEN - 1)]?.focus();
  }

  function handleChange(text: string, idx: number) {
    const cleaned = text.replace(/\D/g, "");
    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, OTP_LEN);
      onChange(pasted);
      focusBox(Math.min(pasted.length, OTP_LEN - 1));
      return;
    }
    const arr  = value.split("");
    arr[idx]   = cleaned.slice(-1);
    const next = arr.join("").slice(0, OTP_LEN);
    onChange(next);
    if (cleaned && idx < OTP_LEN - 1) focusBox(idx + 1);
  }

  function handleKeyPress(key: string, idx: number) {
    if (key === "Backspace") {
      const arr = value.split("");
      if (arr[idx]) {
        arr[idx] = "";
        onChange(arr.join("").slice(0, OTP_LEN));
      } else if (idx > 0) {
        arr[idx - 1] = "";
        onChange(arr.join("").slice(0, OTP_LEN));
        focusBox(idx - 1);
      }
    }
  }

  const BOX = Math.min(Math.floor((W - 88 - 8 * 5) / 6), 52);

  return (
    <View style={oi.row}>
      {Array.from({ length: OTP_LEN }, (_, i) => {
        const digit   = value[i] ?? "";
        const isFocus = value.length === i;
        return (
          <TextInput
            key={i}
            ref={el => { inputRefs.current[i] = el; }}
            style={[oi.box, { width:BOX, height:BOX + 6 }, digit && oi.boxFilled, isFocus && oi.boxActive]}
            value={digit}
            onChangeText={t => handleChange(t, i)}
            onKeyPress={({ nativeEvent }) => handleKeyPress(nativeEvent.key, i)}
            keyboardType="number-pad"
            maxLength={OTP_LEN}
            editable={!disabled}
            selectTextOnFocus
            caretHidden={false}
            textContentType={i === 0 ? "oneTimeCode" : "none"}
            autoComplete={i === 0 ? "sms-otp" : "off"}
            onFocus={() => { if (i > value.length) focusBox(value.length); }}
          />
        );
      })}
    </View>
  );
}
const oi = StyleSheet.create({
  row:       { flexDirection:"row", justifyContent:"center", gap:8, marginVertical:10 },
  box:       { borderWidth:1.5, borderColor:BORDER, borderRadius:14, backgroundColor:BG, alignItems:"center", justifyContent:"center", textAlign:"center", fontSize:22, fontWeight:"800", color:TEXT },
  boxFilled: { borderColor:GREEN, backgroundColor:GREEN_LIGHT, color:GREEN_DARK },
  boxActive: { borderColor:GREEN, borderWidth:2 },
});

/* ═══════════════════════════════════════════════════
   LABELED INPUT
═══════════════════════════════════════════════════ */
function LabeledInput({ label, value, onChangeText, keyboardType, returnKeyType,
  onSubmitEditing, inputRef, autoCapitalize, error, editable, placeholder }: {
  label: string; value: string; onChangeText: (t: string) => void;
  keyboardType?: "default" | "email-address" | "number-pad";
  returnKeyType?: "next" | "done";
  onSubmitEditing?: () => void;
  inputRef?: React.RefObject<TextInput | null>;
  autoCapitalize?: "none" | "words" | "sentences";
  error?: string; editable?: boolean; placeholder?: string;
}) {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? ERROR : focused ? GREEN : BORDER;
  return (
    <View style={li.wrap}>
      <Text style={li.label}>{label}</Text>
      <View style={[li.box, { borderColor }]}>
        <TextInput
          ref={inputRef as React.RefObject<TextInput>}
          style={li.input}
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType ?? "default"}
          returnKeyType={returnKeyType ?? "next"}
          onSubmitEditing={onSubmitEditing}
          autoCapitalize={autoCapitalize ?? "none"}
          editable={editable ?? true}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder ?? ""}
          placeholderTextColor="#9CA3AF"
          autoCorrect={false}
        />
      </View>
      {error ? <Text style={li.err}>{error}</Text> : null}
    </View>
  );
}
const li = StyleSheet.create({
  wrap:  { marginBottom:14 },
  label: { fontSize:13, fontWeight:"600", color:NAVY, marginBottom:6 },
  box:   { flexDirection:"row", alignItems:"center", borderWidth:1.5, borderRadius:14, backgroundColor:BG, overflow:"hidden" },
  input: { flex:1, paddingHorizontal:16, paddingVertical:15, fontSize:15, color:TEXT, fontWeight:"500" },
  err:   { fontSize:12, color:ERROR, marginTop:4, marginLeft:2 },
});

/* ═══════════════════════════════════════════════════
   PHONE INPUT
═══════════════════════════════════════════════════ */
function PhoneInput({ label = "Mobile Number", value, onChange, error, inputRef, onSubmit, editable = true }: {
  label?: string; value: string; onChange: (t: string) => void; error?: string;
  inputRef?: React.RefObject<TextInput | null>; onSubmit?: () => void; editable?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? ERROR : focused ? GREEN : BORDER;
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={li.label}>{label}</Text>
      <View style={[li.box, { borderColor }]}>
        <View style={ph.prefix}><Text style={ph.pfx}>🇮🇳  +91</Text></View>
        <View style={ph.div} />
        <TextInput
          ref={inputRef as React.RefObject<TextInput>}
          style={[li.input, { flex:1 }]}
          value={value}
          onChangeText={t => onChange(t.replace(/\D/g, ""))}
          keyboardType="number-pad"
          maxLength={10}
          returnKeyType="done"
          onSubmitEditing={onSubmit}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          editable={editable}
          placeholder="10-digit number"
          placeholderTextColor="#9CA3AF"
        />
      </View>
      {error ? <Text style={li.err}>{error}</Text> : null}
    </View>
  );
}
const ph = StyleSheet.create({
  prefix: { paddingHorizontal:14, paddingVertical:15 },
  pfx:    { fontSize:14, fontWeight:"700", color:NAVY },
  div:    { width:1, height:28, backgroundColor:BORDER },
});

/* ═══════════════════════════════════════════════════
   PRIMARY BUTTON  (flat solid green — no gradient)
═══════════════════════════════════════════════════ */
function PrimaryBtn({ label, onPress, loading, disabled }: {
  label: string; onPress: () => void; loading?: boolean; disabled?: boolean;
}) {
  const sc     = useSharedValue(1);
  const anim   = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  const active = !disabled && !loading;
  return (
    <Pressable
      onPressIn={() => { if (active) sc.value = withSpring(0.97, { damping: 20 }); }}
      onPressOut={() => { sc.value = withSpring(1, { damping: 20 }); }}
      onPress={() => { if (active) onPress(); }}
    >
      <Animated.View style={anim}>
        <View style={[pb.btn, { backgroundColor: active ? GREEN : "#9CA3AF" }]}>
          {loading
            ? <><ActivityIndicator color="#fff" size="small" /><Text style={[pb.txt,{marginLeft:10}]}>Please wait…</Text></>
            : <Text style={pb.txt}>{label}</Text>
          }
        </View>
      </Animated.View>
    </Pressable>
  );
}
const pb = StyleSheet.create({
  btn: { height:56, borderRadius:18, flexDirection:"row", alignItems:"center", justifyContent:"center" },
  txt: { color:"#fff", fontSize:16, fontWeight:"800", letterSpacing:0.1 },
});

/* ═══════════════════════════════════════════════════
   OUTLINE BUTTON  (green border, green text)
═══════════════════════════════════════════════════ */
function OutlineBtn({ label, onPress, loading }: {
  label: string; onPress: () => void; loading?: boolean;
}) {
  const sc   = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  return (
    <Pressable
      onPressIn={() => { sc.value = withSpring(0.97, { damping: 20 }); }}
      onPressOut={() => { sc.value = withSpring(1,    { damping: 20 }); }}
      onPress={onPress}
      disabled={loading}
    >
      <Animated.View style={anim}>
        <View style={ob.btn}>
          {loading
            ? <ActivityIndicator color={GREEN} size="small" />
            : <Text style={ob.txt}>{label}</Text>
          }
        </View>
      </Animated.View>
    </Pressable>
  );
}
const ob = StyleSheet.create({
  btn: { height:56, borderRadius:18, borderWidth:1.5, borderColor:GREEN, backgroundColor:"transparent", alignItems:"center", justifyContent:"center" },
  txt: { color:GREEN, fontSize:16, fontWeight:"800", letterSpacing:0.1 },
});

/* ═══════════════════════════════════════════════════
   GOOGLE BUTTON
═══════════════════════════════════════════════════ */
function GoogleBtn({ onPress, loading }: { onPress: () => void; loading?: boolean }) {
  const sc   = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  return (
    <Pressable
      onPressIn={() => { sc.value = withSpring(0.97, { damping: 20 }); }}
      onPressOut={() => { sc.value = withSpring(1,    { damping: 20 }); }}
      onPress={onPress}
      disabled={loading}
    >
      <Animated.View style={[gb.btn, loading && { opacity:0.65 }]}>
        {loading
          ? <><ActivityIndicator color={MUTED} size="small" /><Text style={[gb.txt,{marginLeft:10}]}>Opening Google…</Text></>
          : <>
              <View style={gb.iconBox}><Text style={gb.g}>G</Text></View>
              <Text style={gb.txt}>Continue with Google</Text>
            </>
        }
      </Animated.View>
    </Pressable>
  );
}
const gb = StyleSheet.create({
  btn:     { height:54, borderRadius:16, borderWidth:1.5, borderColor:BORDER, backgroundColor:"#fff", flexDirection:"row", alignItems:"center", justifyContent:"center", gap:10, shadowColor:NAVY, shadowOpacity:0.05, shadowRadius:6, shadowOffset:{width:0,height:2}, elevation:2 },
  iconBox: { width:30, height:30, borderRadius:8, backgroundColor:MUTED_BG, alignItems:"center", justifyContent:"center", borderWidth:1, borderColor:BORDER },
  g:       { fontSize:17, fontWeight:"800", color:"#4285F4" },
  txt:     { fontSize:15, fontWeight:"700", color:NAVY },
});

/* ═══════════════════════════════════════════════════
   OR DIVIDER
═══════════════════════════════════════════════════ */
function OrDivider() {
  return (
    <View style={dv.row}>
      <View style={dv.line} />
      <Text style={dv.txt}>or</Text>
      <View style={dv.line} />
    </View>
  );
}
const dv = StyleSheet.create({
  row:  { flexDirection:"row", alignItems:"center", marginVertical:16, gap:12 },
  line: { flex:1, height:1, backgroundColor:BORDER },
  txt:  { fontSize:13, fontWeight:"600", color:MUTED },
});

/* ═══════════════════════════════════════════════════
   DEV OTP BANNER  (only when SMS delivery fails)
═══════════════════════════════════════════════════ */
function DevOtpBanner({ code }: { code: string }) {
  return (
    <Animated.View entering={FadeIn.duration(200)} style={dob.box}>
      <Text style={dob.icon}>🛠</Text>
      <View style={{ flex:1 }}>
        <Text style={dob.label}>SMS not delivered — use this code</Text>
        <Text style={dob.code}>{code}</Text>
      </View>
    </Animated.View>
  );
}
const dob = StyleSheet.create({
  box:   { flexDirection:"row", alignItems:"center", backgroundColor:"#FEFCE8", borderRadius:14, padding:14, marginBottom:14, borderWidth:1.5, borderColor:"#FDE047", gap:12 },
  icon:  { fontSize:22 },
  label: { fontSize:12, fontWeight:"600", color:"#92400E", marginBottom:4 },
  code:  { fontSize:28, fontWeight:"800", color:"#78350F", letterSpacing:10 },
});

/* ═══════════════════════════════════════════════════
   BACK BUTTON
═══════════════════════════════════════════════════ */
function BackBtn({ onPress }: { onPress: () => void }) {
  return (
    <TouchableOpacity style={bk.row} onPress={onPress} activeOpacity={0.7}>
      <Text style={bk.arr}>←</Text>
      <Text style={bk.txt}>Back</Text>
    </TouchableOpacity>
  );
}
const bk = StyleSheet.create({
  row: { flexDirection:"row", alignItems:"center", gap:6, marginBottom:20 },
  arr: { fontSize:20, color:NAVY, fontWeight:"700" },
  txt: { fontSize:14, color:MUTED, fontWeight:"600" },
});

/* ═══════════════════════════════════════════════════
   RESEND ROW
═══════════════════════════════════════════════════ */
function ResendRow({ countdown, onResend }: { countdown: number; onResend: () => void }) {
  return (
    <View style={{ alignItems:"center", marginTop:16 }}>
      {countdown > 0
        ? <Text style={{ color:MUTED, fontSize:13 }}>Resend OTP in <Text style={{ fontWeight:"700" }}>{countdown}s</Text></Text>
        : <TouchableOpacity onPress={onResend} activeOpacity={0.7}>
            <Text style={{ color:GREEN, fontSize:14, fontWeight:"700" }}>Resend OTP</Text>
          </TouchableOpacity>
      }
    </View>
  );
}

/* ═══════════════════════════════════════════════════
   MAIN SCREEN
═══════════════════════════════════════════════════ */
export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { sendOtp, verifyLogin, registerNew, signInWithGoogle, isAuthenticated } = useAuth();

  const [step, setStep] = useState<Step>("welcome");

  /* Login fields */
  const [loginPhone,    setLoginPhone]    = useState("");
  const [loginPhoneErr, setLoginPhoneErr] = useState("");
  const [loginNotFound, setLoginNotFound] = useState(false);

  /* Register fields */
  const [regName,      setRegName]      = useState("");
  const [regPhone,     setRegPhone]     = useState("");
  const [regNameErr,   setRegNameErr]   = useState("");
  const [regPhoneErr,  setRegPhoneErr]  = useState("");
  const [regAlreadyEx, setRegAlreadyEx] = useState(false);

  /* Shared */
  const [otpVal,       setOtpVal]       = useState("");
  const [devOtp,       setDevOtp]       = useState<string | undefined>();
  const [countdown,    setCountdown]    = useState(0);
  const [loading,      setLoading]      = useState(false);
  const [gLoading,     setGLoading]     = useState(false);
  const [successName,  setSuccessName]  = useState("");

  /* Toast */
  const [toastState, setToastState] = useState<ToastState>({ visible:false, msg:"", kind:"error" });

  /* Success checkmark animation */
  const checkScale = useSharedValue(0);
  const checkAnim  = useAnimatedStyle(() => ({ transform: [{ scale: checkScale.value }] }));

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const showToast = useCallback((msg: string, kind: ToastKind = "error") => {
    Haptics.notificationAsync(
      kind === "success"
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Error,
    ).catch(() => {});
    setToastState({ visible:true, msg, kind });
  }, []);

  const hideToast = useCallback(() => setToastState(s => ({ ...s, visible:false })), []);

  useEffect(() => { if (isAuthenticated) router.replace("/(tabs)"); }, [isAuthenticated]);

  /* Countdown timer */
  useEffect(() => {
    if (countdown <= 0) { if (timerRef.current) clearInterval(timerRef.current); return; }
    timerRef.current = setInterval(() => {
      setCountdown(c => { if (c <= 1) { clearInterval(timerRef.current!); return 0; } return c - 1; });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [countdown]);

  /* Auto-navigate from success screen after 3s */
  useEffect(() => {
    if (step === "success") {
      checkScale.value = withSpring(1, { damping: 12, stiffness: 200 });
      const t = setTimeout(() => router.replace("/(tabs)"), 3000);
      return () => clearTimeout(t);
    }
  }, [step]);

  function goToOtp(nextStep: "login-otp" | "register-otp", otp?: string) {
    setOtpVal("");
    setDevOtp(otp);
    setCountdown(60);
    setStep(nextStep);
  }

  /* ── Login flow ── */
  async function handleLoginSendOtp() {
    const cleaned = loginPhone.replace(/\D/g, "");
    if (cleaned.length !== 10) {
      setLoginPhoneErr("Enter a valid 10-digit mobile number");
      setLoginNotFound(false);
      return;
    }
    setLoginPhoneErr("");
    setLoginNotFound(false);
    setLoading(true);
    try {
      const res = await sendOtp(loginPhone, "login");
      goToOtp("login-otp", res.devOtp);
    } catch (err: any) {
      const code = ((err as any).code as string ?? "").toLowerCase();
      if (code === "not_registered") {
        setLoginNotFound(true);
      } else {
        showToast(err.message ?? "Failed to send OTP. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLoginVerify() {
    if (otpVal.length !== 6) { showToast("Please enter the 6-digit OTP"); return; }
    setLoading(true);
    try {
      await verifyLogin(loginPhone, otpVal);
      // isAuthenticated effect redirects automatically
    } catch (err: any) {
      showToast(err.message ?? "Incorrect OTP. Please try again.");
      setOtpVal("");
    } finally {
      setLoading(false);
    }
  }

  /* ── Register flow ── */
  async function handleRegisterSendOtp() {
    const nameClean = regName.trim();
    const cleaned   = regPhone.replace(/\D/g, "");
    let hasErr = false;

    if (nameClean.length < 2) {
      setRegNameErr("Please enter your full name (minimum 2 characters)");
      hasErr = true;
    } else {
      setRegNameErr("");
    }

    if (cleaned.length !== 10) {
      setRegPhoneErr("Enter a valid 10-digit mobile number");
      setRegAlreadyEx(false);
      hasErr = true;
    } else {
      setRegPhoneErr("");
    }

    if (hasErr) return;
    setRegAlreadyEx(false);
    setLoading(true);
    try {
      const res = await sendOtp(regPhone, "register");
      goToOtp("register-otp", res.devOtp);
    } catch (err: any) {
      const code = ((err as any).code as string ?? "").toLowerCase();
      if (code === "already_registered") {
        setRegAlreadyEx(true);
      } else {
        showToast(err.message ?? "Failed to send OTP. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterVerify() {
    if (otpVal.length !== 6) { showToast("Please enter the 6-digit OTP"); return; }
    setLoading(true);
    try {
      await registerNew(regPhone, otpVal, regName.trim());
      setSuccessName(regName.trim().split(" ")[0] ?? regName.trim());
      setStep("success");
    } catch (err: any) {
      showToast(err.message ?? "Incorrect OTP. Please try again.");
      setOtpVal("");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (countdown > 0) return;
    if (step === "login-otp")    { await handleLoginSendOtp(); }
    else                          { await handleRegisterSendOtp(); }
  }

  function handleGoogle() {
    setGLoading(true);
    signInWithGoogle();
    setTimeout(() => setGLoading(false), 10_000);
  }

  /* ── Helpers ── */
  function phoneDisplay(raw: string) {
    const d = raw.replace(/\D/g, "");
    return `+91 ${d.slice(0, 5)} ${d.slice(5)}`.trim();
  }

  const anyBusy = loading || gLoading;

  return (
    <View style={s.root}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      {/* Splash-matching gradient background */}
      <LinearGradient
        colors={["#F0FAF4", "#DCEFD9", "#F8FFFC"]}
        locations={[0, 0.5, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Toast */}
      <ToastBar state={toastState} onDismiss={hideToast} />

      <KeyboardAvoidingView
        style={{ flex:1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 24}
      >
        <ScrollView
          contentContainerStyle={[s.scroll, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 40 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ── Brand ── */}
          {step !== "success" && (
            <View style={s.brand}>
              <Image source={logo} style={s.wordmark} resizeMode="contain" />
              <Text style={s.tagline}>India's IPO Intelligence Platform</Text>
            </View>
          )}

          {/* ── Card ── */}
          <View style={step === "success" ? s.successWrap : s.card}>

            {/* ════ SCREEN 1 — Welcome ════ */}
            {step === "welcome" && (
              <Animated.View key="welcome" entering={FadeIn.duration(220)}>
                <Text style={s.cardTitle}>Welcome to IPO Mint</Text>
                <Text style={s.cardSub}>Track every IPO. Never miss an opportunity.</Text>

                <View style={{ gap:12, marginTop:8 }}>
                  <PrimaryBtn
                    label="Register — Create Account"
                    onPress={() => setStep("register-details")}
                  />
                  <OutlineBtn
                    label="Login — I already have an account"
                    onPress={() => setStep("login-phone")}
                  />
                </View>

                <OrDivider />

                <GoogleBtn onPress={handleGoogle} loading={gLoading} />

                <Text style={s.terms}>
                  By continuing you agree to our{" "}
                  <Text style={s.link}>Terms</Text>{" & "}
                  <Text style={s.link}>Privacy Policy</Text>
                </Text>
              </Animated.View>
            )}

            {/* ════ SCREEN 2a — Login: Phone ════ */}
            {step === "login-phone" && (
              <Animated.View key="login-phone" entering={FadeIn.duration(220)}>
                <BackBtn onPress={() => { setLoginPhoneErr(""); setLoginNotFound(false); setStep("welcome"); }} />
                <Text style={s.cardTitle}>Login to IPO Mint</Text>
                <Text style={s.cardSub}>Enter your registered mobile number</Text>

                <View style={{ marginTop:16 }}>
                  <PhoneInput
                    label="Registered Mobile Number"
                    value={loginPhone}
                    onChange={t => { setLoginPhone(t); setLoginPhoneErr(""); setLoginNotFound(false); }}
                    error={loginPhoneErr}
                    onSubmit={handleLoginSendOtp}
                    editable={!anyBusy}
                  />

                  {loginNotFound && (
                    <View style={s.inlineErr}>
                      <Text style={s.inlineErrMsg}>
                        No account found with this mobile number.{"\n"}Please register to create your account.
                      </Text>
                      <TouchableOpacity
                        onPress={() => {
                          setLoginNotFound(false);
                          setRegPhone(loginPhone);
                          setStep("register-details");
                        }}
                        activeOpacity={0.7}
                      >
                        <Text style={s.inlineLink}>Register Now →</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  <View style={{ marginTop:6 }}>
                    <PrimaryBtn label="Send OTP" onPress={handleLoginSendOtp} loading={loading} disabled={anyBusy} />
                  </View>
                </View>
              </Animated.View>
            )}

            {/* ════ SCREEN 2b — Login: OTP ════ */}
            {step === "login-otp" && (
              <Animated.View key="login-otp" entering={FadeIn.duration(220)}>
                <BackBtn onPress={() => { setOtpVal(""); setDevOtp(undefined); setCountdown(0); setStep("login-phone"); }} />
                <Text style={s.cardTitle}>Verify OTP</Text>
                <Text style={s.cardSub}>OTP sent to {phoneDisplay(loginPhone)}</Text>

                {devOtp && <DevOtpBanner code={devOtp} />}

                <OtpInput value={otpVal} onChange={setOtpVal} autoFocus disabled={loading} />
                <ResendRow countdown={countdown} onResend={handleResend} />

                <View style={{ marginTop:16 }}>
                  <PrimaryBtn label="Verify & Login" onPress={handleLoginVerify} loading={loading} disabled={anyBusy} />
                </View>
              </Animated.View>
            )}

            {/* ════ SCREEN 3a — Register: Details ════ */}
            {step === "register-details" && (
              <Animated.View key="reg-details" entering={FadeIn.duration(220)}>
                <BackBtn onPress={() => { setRegNameErr(""); setRegPhoneErr(""); setRegAlreadyEx(false); setStep("welcome"); }} />
                <Text style={s.cardTitle}>Create Account</Text>
                <Text style={s.cardSub}>Join IPO Mint to track your investments</Text>

                <View style={{ marginTop:16 }}>
                  <LabeledInput
                    label="Full Name"
                    value={regName}
                    onChangeText={t => { setRegName(t); setRegNameErr(""); }}
                    autoCapitalize="words"
                    returnKeyType="next"
                    placeholder="Enter your full name"
                    error={regNameErr}
                    editable={!anyBusy}
                  />

                  <PhoneInput
                    label="Mobile Number"
                    value={regPhone}
                    onChange={t => { setRegPhone(t); setRegPhoneErr(""); setRegAlreadyEx(false); }}
                    error={regPhoneErr}
                    onSubmit={handleRegisterSendOtp}
                    editable={!anyBusy}
                  />

                  {regAlreadyEx && (
                    <View style={s.inlineErr}>
                      <Text style={s.inlineErrMsg}>
                        An account already exists with this mobile number.{"\n"}Please login to continue.
                      </Text>
                      <TouchableOpacity
                        onPress={() => {
                          setRegAlreadyEx(false);
                          setLoginPhone(regPhone);
                          setStep("login-phone");
                        }}
                        activeOpacity={0.7}
                      >
                        <Text style={s.inlineLink}>Login →</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  <View style={{ marginTop:6 }}>
                    <PrimaryBtn label="Send OTP" onPress={handleRegisterSendOtp} loading={loading} disabled={anyBusy} />
                  </View>
                </View>
              </Animated.View>
            )}

            {/* ════ SCREEN 3b — Register: OTP ════ */}
            {step === "register-otp" && (
              <Animated.View key="reg-otp" entering={FadeIn.duration(220)}>
                <BackBtn onPress={() => { setOtpVal(""); setDevOtp(undefined); setCountdown(0); setStep("register-details"); }} />
                <Text style={s.cardTitle}>Verify OTP</Text>
                <Text style={s.cardSub}>OTP sent to {phoneDisplay(regPhone)}</Text>

                {devOtp && <DevOtpBanner code={devOtp} />}

                <OtpInput value={otpVal} onChange={setOtpVal} autoFocus disabled={loading} />
                <ResendRow countdown={countdown} onResend={handleResend} />

                <View style={{ marginTop:16 }}>
                  <PrimaryBtn label="Verify & Create Account" onPress={handleRegisterVerify} loading={loading} disabled={anyBusy} />
                </View>
              </Animated.View>
            )}

            {/* ════ SCREEN 4 — Registration Success ════ */}
            {step === "success" && (
              <Animated.View key="success" entering={FadeIn.duration(300)} style={s.successCard}>
                <Animated.View style={[s.checkCircle, checkAnim]}>
                  <Text style={s.checkIcon}>✓</Text>
                </Animated.View>

                <Text style={s.successTitle}>Welcome to IPO Mint!</Text>
                <Text style={s.successSub}>
                  Hello, <Text style={{ fontWeight:"800", color:GREEN }}>{successName}</Text>!{"\n"}Your account is ready. Start exploring IPOs.
                </Text>

                <TouchableOpacity
                  style={s.successBtn}
                  onPress={() => router.replace("/(tabs)")}
                  activeOpacity={0.85}
                >
                  <Text style={s.successBtnTxt}>Start Exploring IPOs →</Text>
                </TouchableOpacity>
              </Animated.View>
            )}

          </View>

          {step !== "success" && (
            <Text style={s.footer}>🔒 Secure sign-in · IPO Mint</Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/* ═══════════════════════════════════════════════════
   STYLES
═══════════════════════════════════════════════════ */
const s = StyleSheet.create({
  root:  { flex:1 },
  scroll:{ paddingHorizontal:20, flexGrow:1 },

  brand:    { alignItems:"center", marginBottom:32 },
  wordmark: { width: Math.min(W * 0.58, 220), height: 44 },
  tagline:  { fontSize:13, color:MUTED, marginTop:8, letterSpacing:0.2 },

  card: {
    backgroundColor:"#FFFFFF",
    borderRadius:22,
    padding:24,
    shadowColor:"#000",
    shadowOpacity:0.18,
    shadowRadius:28,
    shadowOffset:{width:0,height:10},
    elevation:10,
  },

  cardTitle: { fontSize:22, fontWeight:"800", color:TEXT, marginBottom:6 },
  cardSub:   { fontSize:14, color:MUTED, marginBottom:4, lineHeight:20 },

  /* Inline error blocks */
  inlineErr:    { backgroundColor:"#FEF2F2", borderRadius:12, padding:14, marginBottom:14, borderWidth:1, borderColor:"#FECACA" },
  inlineErrMsg: { fontSize:13, color:"#991B1B", lineHeight:19, marginBottom:8 },
  inlineLink:   { fontSize:14, fontWeight:"800", color:GREEN },

  terms:  { textAlign:"center", color:MUTED, fontSize:12, marginTop:18, lineHeight:18 },
  link:   { color:GREEN, fontWeight:"700" },
  footer: { textAlign:"center", color:MUTED, fontSize:12, marginTop:28 },

  /* Success screen */
  successWrap: { alignItems:"center" },
  successCard: { alignItems:"center", paddingVertical:16 },
  checkCircle: {
    width:88, height:88, borderRadius:44,
    backgroundColor:GREEN, alignItems:"center", justifyContent:"center",
    marginBottom:28,
    shadowColor:GREEN, shadowOpacity:0.35, shadowRadius:20, shadowOffset:{width:0,height:8}, elevation:12,
  },
  checkIcon:    { fontSize:42, color:"#fff", fontWeight:"800" },
  successTitle: { fontSize:26, fontWeight:"800", color:TEXT, textAlign:"center", marginBottom:12 },
  successSub:   { fontSize:15, color:MUTED, textAlign:"center", lineHeight:24, marginBottom:36 },
  successBtn:   { backgroundColor:GREEN, borderRadius:18, paddingVertical:16, paddingHorizontal:32, shadowColor:GREEN, shadowOpacity:0.3, shadowRadius:12, shadowOffset:{width:0,height:6}, elevation:8 },
  successBtnTxt:{ color:"#fff", fontSize:16, fontWeight:"800", letterSpacing:0.2 },
});
