import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  Dimensions, StatusBar, ScrollView, Image,
} from "react-native";
import Animated, {
  useSharedValue, useAnimatedStyle, withSpring, withTiming,
  FadeIn, interpolate, Extrapolation,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useAuth } from "@/context/AuthContext";

const { width: W } = Dimensions.get("window");
const GREEN       = "#16A34A";
const GREEN_DARK  = "#15803D";
const GREEN_LIGHT = "#F0FDF4";
const BORDER      = "#E5E7EB";
const MUTED       = "#6B7280";
const TEXT        = "#111827";
const ERROR       = "#DC2626";

const logo = require("@/assets/images/ipo-mint-logo.png");

/* ─────────────────────────────────────────────────
   TOAST
───────────────────────────────────────────────── */
type ToastKind = "error" | "success" | "info";
interface ToastState { visible: boolean; msg: string; kind: ToastKind }

function ToastBar({ state, onDismiss }: { state: ToastState; onDismiss: () => void }) {
  const ty = useSharedValue(-80);
  const op = useSharedValue(0);

  useEffect(() => {
    if (state.visible) {
      ty.value = withSpring(0, { damping: 18, stiffness: 240 });
      op.value = withTiming(1, { duration: 180 });
      const t = setTimeout(onDismiss, 3500);
      return () => clearTimeout(t);
    } else {
      ty.value = withTiming(-80, { duration: 220 });
      op.value = withTiming(0,  { duration: 180 });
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
  bar:     { position:"absolute", top:0, left:16, right:16, flexDirection:"row", alignItems:"center", borderRadius:14, padding:14, gap:10, zIndex:999, shadowColor:"#000", shadowOpacity:0.18, shadowRadius:12, shadowOffset:{width:0,height:4}, elevation:12 },
  iconBox: { width:26, height:26, borderRadius:13, backgroundColor:"rgba(255,255,255,0.2)", alignItems:"center", justifyContent:"center" },
  icon:    { color:"#fff", fontSize:13, fontWeight:"700" },
  msg:     { flex:1, color:"#fff", fontSize:14, fontWeight:"600", lineHeight:20 },
});

/* ─────────────────────────────────────────────────
   SEGMENTED TABS
───────────────────────────────────────────────── */
function SegmentedTabs({ tab, onChange }: { tab: "login"|"signup"; onChange: (t: "login"|"signup") => void }) {
  const pill = useSharedValue(tab === "login" ? 0 : 1);
  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(pill.value, [0,1], [2, (W - 40) / 2 - 2], Extrapolation.CLAMP) }],
  }));

  function press(t: "login"|"signup") {
    pill.value = withSpring(t === "login" ? 0 : 1, { damping: 20, stiffness: 260 });
    onChange(t);
  }

  return (
    <View style={seg.wrap}>
      <Animated.View style={[seg.pill, pillStyle]} />
      {(["login","signup"] as const).map(t => (
        <Pressable key={t} style={seg.btn} onPress={() => press(t)}>
          <Text style={[seg.label, tab === t && seg.labelActive]}>
            {t === "login" ? "Login" : "Sign Up"}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
const seg = StyleSheet.create({
  wrap:        { flexDirection:"row", backgroundColor:"#F3F4F6", borderRadius:14, padding:2, marginBottom:24, position:"relative" },
  pill:        { position:"absolute", top:2, bottom:2, width:"50%", borderRadius:12, backgroundColor:"#fff", shadowColor:"#000", shadowOpacity:0.08, shadowRadius:6, shadowOffset:{width:0,height:2}, elevation:3 },
  btn:         { flex:1, paddingVertical:11, alignItems:"center" },
  label:       { fontSize:14, fontWeight:"600", color:MUTED },
  labelActive: { color:TEXT },
});

/* ─────────────────────────────────────────────────
   FLOATING LABEL INPUT
───────────────────────────────────────────────── */
interface FloatInputProps {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  keyboardType?: "default"|"email-address"|"number-pad"|"phone-pad";
  returnKeyType?: "next"|"done"|"go";
  onSubmitEditing?: () => void;
  inputRef?: React.RefObject<TextInput | null>;
  autoCapitalize?: "none"|"words"|"sentences";
  error?: string;
  editable?: boolean;
  maxLength?: number;
}

function FloatInput(p: FloatInputProps) {
  const [focused, setFocused] = useState(false);
  const borderColor = p.error ? ERROR : focused ? GREEN : BORDER;
  return (
    <View style={fi.wrap}>
      <Text style={fi.label}>{p.label}</Text>
      <View style={[fi.box, { borderColor }]}>
        <TextInput
          ref={p.inputRef as React.RefObject<TextInput>}
          style={fi.input}
          value={p.value}
          onChangeText={p.onChangeText}
          keyboardType={p.keyboardType ?? "default"}
          returnKeyType={p.returnKeyType ?? "next"}
          onSubmitEditing={p.onSubmitEditing}
          autoCapitalize={p.autoCapitalize ?? "none"}
          editable={p.editable ?? true}
          maxLength={p.maxLength}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder=""
          placeholderTextColor="#9CA3AF"
          autoCorrect={false}
        />
      </View>
      {p.error ? <Text style={fi.err}>{p.error}</Text> : null}
    </View>
  );
}
const fi = StyleSheet.create({
  wrap:  { marginBottom:14 },
  label: { fontSize:13, fontWeight:"600", color:"#374151", marginBottom:6 },
  box:   { flexDirection:"row", alignItems:"center", borderWidth:1.5, borderRadius:14, backgroundColor:"#FAFAFA", overflow:"hidden" },
  input: { flex:1, paddingHorizontal:16, paddingVertical:15, fontSize:15, color:TEXT, fontWeight:"500" },
  err:   { fontSize:12, color:ERROR, marginTop:4, marginLeft:2 },
});

/* ─────────────────────────────────────────────────
   PHONE INPUT ROW
───────────────────────────────────────────────── */
function PhoneInput({ value, onChange, error, inputRef, onSubmit, editable = true }: {
  value: string; onChange: (t: string) => void; error?: string;
  inputRef?: React.RefObject<TextInput | null>; onSubmit?: () => void; editable?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? ERROR : focused ? GREEN : BORDER;
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={fi.label}>Mobile Number</Text>
      <View style={[fi.box, { borderColor }]}>
        <View style={ph.prefix}><Text style={ph.pfx}>🇮🇳  +91</Text></View>
        <View style={ph.div} />
        <TextInput
          ref={inputRef as React.RefObject<TextInput>}
          style={[fi.input, { flex:1 }]}
          value={value}
          onChangeText={t => onChange(t.replace(/\D/g,""))}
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
      {error ? <Text style={fi.err}>{error}</Text> : null}
    </View>
  );
}
const ph = StyleSheet.create({
  prefix: { paddingHorizontal:14, paddingVertical:15 },
  pfx:    { fontSize:14, fontWeight:"700", color:"#374151" },
  div:    { width:1, height:28, backgroundColor:BORDER },
});

/* ─────────────────────────────────────────────────
   OTP INPUT  (6 individual TextInput boxes)
   • immediate keyboard focus on first tap
   • auto-advance after each digit
   • backspace moves to previous box
   • paste / SMS autofill handled via onChangeText length > 1
───────────────────────────────────────────────── */
const OTP_LEN = 6;

function OtpInput({ value, onChange, autoFocus, disabled }: {
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  const inputRefs = useRef<(TextInput | null)[]>([]);

  useEffect(() => {
    if (autoFocus) {
      const timer = setTimeout(() => inputRefs.current[0]?.focus(), 120);
      return () => clearTimeout(timer);
    }
  }, [autoFocus]);

  function focusBox(i: number) {
    inputRefs.current[Math.min(Math.max(i, 0), OTP_LEN - 1)]?.focus();
  }

  function handleChange(text: string, idx: number) {
    const cleaned = text.replace(/\D/g, "");

    if (cleaned.length > 1) {
      // Paste or SMS autofill — fill all boxes
      const pasted = cleaned.slice(0, OTP_LEN);
      onChange(pasted);
      focusBox(Math.min(pasted.length, OTP_LEN - 1));
      return;
    }

    const arr = value.split("");
    arr[idx]  = cleaned.slice(-1); // keep last digit
    const next = arr.join("").slice(0, OTP_LEN);
    onChange(next);

    if (cleaned && idx < OTP_LEN - 1) {
      focusBox(idx + 1);
    }
  }

  function handleKeyPress(key: string, idx: number) {
    if (key === "Backspace") {
      const arr = value.split("");
      if (arr[idx]) {
        arr[idx] = "";
        onChange(arr.join("").slice(0, OTP_LEN));
      } else if (idx > 0) {
        const prev = arr;
        prev[idx - 1] = "";
        onChange(prev.join("").slice(0, OTP_LEN));
        focusBox(idx - 1);
      }
    }
  }

  const BOX_SIZE = Math.min(Math.floor((W - 88 - 8 * 5) / 6), 52);

  return (
    <View style={oi.row}>
      {Array.from({ length: OTP_LEN }, (_, i) => {
        const digit   = value[i] ?? "";
        const isFocus = value.length === i;
        return (
          <TextInput
            key={i}
            ref={el => { inputRefs.current[i] = el; }}
            style={[
              oi.box,
              { width: BOX_SIZE, height: BOX_SIZE + 6 },
              digit   && oi.boxFilled,
              isFocus && oi.boxActive,
            ]}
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
            onFocus={() => {
              if (i > value.length) focusBox(value.length);
            }}
          />
        );
      })}
    </View>
  );
}
const oi = StyleSheet.create({
  row:       { flexDirection:"row", justifyContent:"center", gap:8, marginVertical:10 },
  box:       { borderWidth:1.5, borderColor:BORDER, borderRadius:14, backgroundColor:"#FAFAFA", alignItems:"center", justifyContent:"center", textAlign:"center", fontSize:22, fontWeight:"800", color:TEXT },
  boxFilled: { borderColor:GREEN, backgroundColor:GREEN_LIGHT, color:GREEN_DARK },
  boxActive: { borderColor:GREEN, borderWidth:2 },
});

/* ─────────────────────────────────────────────────
   PRIMARY BUTTON
───────────────────────────────────────────────── */
function PrimaryBtn({ label, onPress, loading, disabled }: {
  label: string; onPress: () => void; loading?: boolean; disabled?: boolean;
}) {
  const sc     = useSharedValue(1);
  const anim   = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  const active = !disabled && !loading;
  return (
    <Pressable
      onPressIn={() => { if (active) sc.value = withSpring(0.97, { damping: 20 }); }}
      onPressOut={() => { sc.value = withSpring(1,    { damping: 20 }); }}
      onPress={() => { if (active) onPress(); }}
    >
      <Animated.View style={anim}>
        <LinearGradient
          colors={active ? [GREEN, GREEN_DARK] : ["#9CA3AF","#6B7280"]}
          start={{x:0,y:0}} end={{x:1,y:0}}
          style={pb.btn}
        >
          {loading
            ? <><ActivityIndicator color="#fff" size="small" /><Text style={[pb.txt,{marginLeft:10}]}>Please wait…</Text></>
            : <Text style={pb.txt}>{label}</Text>
          }
        </LinearGradient>
      </Animated.View>
    </Pressable>
  );
}
const pb = StyleSheet.create({
  btn: { height:56, borderRadius:18, flexDirection:"row", alignItems:"center", justifyContent:"center" },
  txt: { color:"#fff", fontSize:16, fontWeight:"800", letterSpacing:0.1 },
});

/* ─────────────────────────────────────────────────
   GOOGLE BUTTON
───────────────────────────────────────────────── */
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
  btn:     { height:54, borderRadius:16, borderWidth:1.5, borderColor:BORDER, backgroundColor:"#fff", flexDirection:"row", alignItems:"center", justifyContent:"center", gap:10, shadowColor:"#000", shadowOpacity:0.05, shadowRadius:8, shadowOffset:{width:0,height:2}, elevation:2 },
  iconBox: { width:30, height:30, borderRadius:8, backgroundColor:"#F8F9FA", alignItems:"center", justifyContent:"center", borderWidth:1, borderColor:"#E8EAED" },
  g:       { fontSize:17, fontWeight:"800", color:"#4285F4" },
  txt:     { fontSize:15, fontWeight:"700", color:"#3C4043" },
});

/* ─────────────────────────────────────────────────
   OR DIVIDER
───────────────────────────────────────────────── */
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
  row:  { flexDirection:"row", alignItems:"center", marginVertical:18, gap:12 },
  line: { flex:1, height:1, backgroundColor:"#F3F4F6" },
  txt:  { fontSize:13, fontWeight:"600", color:"#9CA3AF" },
});

/* ─────────────────────────────────────────────────
   DEV OTP BANNER  (shown only when SMS delivery fails)
───────────────────────────────────────────────── */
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

/* ─────────────────────────────────────────────────
   HELPERS
───────────────────────────────────────────────── */
type Tab  = "login" | "signup";
type Step = "form"  | "otp";

function validate(tab: Tab, name: string, email: string, phone: string) {
  const errs: Record<string,string> = {};
  if (tab === "signup") {
    if (!name.trim()) errs.name = "Full name is required";
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.email = "Enter a valid email";
  }
  if (phone.replace(/\D/g,"").length !== 10) errs.phone = "Enter a valid 10-digit mobile number";
  return errs;
}

/* ─────────────────────────────────────────────────
   MAIN SCREEN
───────────────────────────────────────────────── */
export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { sendOtp, verifyOtp, signInWithGoogle, isAuthenticated } = useAuth();

  const [tab,  setTab]  = useState<Tab>("login");
  const [step, setStep] = useState<Step>("form");

  /* fields */
  const [loginPhone,  setLoginPhone]  = useState("");
  const [signupName,  setSignupName]  = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPhone, setSignupPhone] = useState("");
  const [fieldErrs,   setFieldErrs]   = useState<Record<string,string>>({});

  /* OTP */
  const [otpVal,    setOtpVal]    = useState("");
  const [devOtp,    setDevOtp]    = useState<string | undefined>();
  const [countdown, setCountdown] = useState(0);
  const [otpReady,  setOtpReady]  = useState(false);

  /* loading */
  const [loading,  setLoading]  = useState(false);
  const [gLoading, setGLoading] = useState(false);

  /* toast */
  const [toastState, setToastState] = useState<ToastState>({ visible:false, msg:"", kind:"error" });

  /* refs */
  const emailRef = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
  const timerRef = useRef<ReturnType<typeof setInterval>|null>(null);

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

  /* countdown timer */
  useEffect(() => {
    if (countdown <= 0) { if (timerRef.current) clearInterval(timerRef.current); return; }
    timerRef.current = setInterval(() => {
      setCountdown(c => { if (c <= 1) { clearInterval(timerRef.current!); return 0; } return c - 1; });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [countdown]);

  function switchTab(t: Tab) {
    setTab(t); setStep("form"); setFieldErrs({});
    setOtpVal(""); setDevOtp(undefined); setCountdown(0); setOtpReady(false);
  }

  async function handleSendOtp() {
    const phone = tab === "login" ? loginPhone : signupPhone;
    const errs  = validate(tab, signupName, signupEmail, phone);
    if (Object.keys(errs).length) { setFieldErrs(errs); return; }
    setFieldErrs({});
    setLoading(true);
    try {
      const res = await sendOtp(phone);
      setDevOtp(res.devOtp);
      setStep("otp");
      setOtpReady(true);
      setCountdown(60);
    } catch (err: any) {
      showToast(err.message ?? "Failed to send OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp() {
    if (otpVal.length !== 6) { showToast("Please enter the 6-digit OTP"); return; }
    setLoading(true);
    const phone = tab === "login" ? loginPhone : signupPhone;
    const opts  = tab === "signup"
      ? { name: signupName.trim(), email: signupEmail.trim() }
      : undefined;
    try {
      await verifyOtp(phone, otpVal, opts);
      showToast("Verified successfully!", "success");
    } catch (err: any) {
      showToast(err.message ?? "Incorrect OTP. Please try again.");
      setOtpVal("");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (countdown > 0) return;
    setOtpVal(""); setDevOtp(undefined); setOtpReady(false);
    await handleSendOtp();
  }

  function handleGoogle() {
    setGLoading(true);
    try {
      signInWithGoogle();
      setTimeout(() => setGLoading(false), 10_000);
    } catch {
      showToast("Could not open Google Sign-In");
      setGLoading(false);
    }
  }

  const phone   = tab === "login" ? loginPhone : signupPhone;
  const anyBusy = loading || gLoading;

  return (
    <View style={s.root}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <ToastBar state={toastState} onDismiss={hideToast} />

      <KeyboardAvoidingView
        style={{ flex:1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 24}
      >
        <ScrollView
          contentContainerStyle={[s.scroll, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Branding */}
          <View style={s.brand}>
            <Image source={logo} style={s.wordmark} resizeMode="contain" />
            <Text style={s.tagline}>India's IPO Intelligence Platform</Text>
          </View>

          {/* Card */}
          <View style={s.card}>

            {/* ── FORM STEP ── */}
            {step === "form" && (
              <Animated.View key={`form-${tab}`} entering={FadeIn.duration(200)}>
                <SegmentedTabs tab={tab} onChange={switchTab} />

                {tab === "login" && (
                  <View>
                    <PhoneInput
                      value={loginPhone}
                      onChange={t => { setLoginPhone(t); setFieldErrs(e => ({...e, phone:""})); }}
                      error={fieldErrs.phone}
                      inputRef={phoneRef}
                      onSubmit={handleSendOtp}
                      editable={!anyBusy}
                    />
                    <View style={{ marginTop:6 }}>
                      <PrimaryBtn label="Continue  →" onPress={handleSendOtp} loading={loading} disabled={anyBusy} />
                    </View>
                    <OrDivider />
                    <GoogleBtn onPress={handleGoogle} loading={gLoading} />
                    <Text style={s.terms}>
                      By continuing you agree to our{" "}
                      <Text style={s.termsLink}>Terms</Text>{" & "}
                      <Text style={s.termsLink}>Privacy Policy</Text>
                    </Text>
                  </View>
                )}

                {tab === "signup" && (
                  <View>
                    <FloatInput
                      label="Full Name"
                      value={signupName}
                      onChangeText={t => { setSignupName(t); setFieldErrs(e => ({...e, name:""})); }}
                      autoCapitalize="words"
                      returnKeyType="next"
                      onSubmitEditing={() => emailRef.current?.focus()}
                      error={fieldErrs.name}
                      editable={!anyBusy}
                    />
                    <FloatInput
                      label="Email Address (optional)"
                      value={signupEmail}
                      onChangeText={t => { setSignupEmail(t); setFieldErrs(e => ({...e, email:""})); }}
                      keyboardType="email-address"
                      returnKeyType="next"
                      inputRef={emailRef}
                      onSubmitEditing={() => phoneRef.current?.focus()}
                      error={fieldErrs.email}
                      editable={!anyBusy}
                    />
                    <PhoneInput
                      value={signupPhone}
                      onChange={t => { setSignupPhone(t); setFieldErrs(e => ({...e, phone:""})); }}
                      error={fieldErrs.phone}
                      inputRef={phoneRef}
                      onSubmit={handleSendOtp}
                      editable={!anyBusy}
                    />
                    <View style={{ marginTop:6 }}>
                      <PrimaryBtn label="Create Account  →" onPress={handleSendOtp} loading={loading} disabled={anyBusy} />
                    </View>
                    <OrDivider />
                    <GoogleBtn onPress={handleGoogle} loading={gLoading} />
                    <TouchableOpacity onPress={() => switchTab("login")} style={{ marginTop:18, alignItems:"center" }}>
                      <Text style={s.switchTxt}>Already have an account? <Text style={s.termsLink}>Login</Text></Text>
                    </TouchableOpacity>
                  </View>
                )}
              </Animated.View>
            )}

            {/* ── OTP STEP ── */}
            {step === "otp" && (
              <Animated.View key="otp-step" entering={FadeIn.duration(200)}>

                {/* Back */}
                <TouchableOpacity style={s.back} onPress={() => { setStep("form"); setOtpVal(""); setOtpReady(false); }} disabled={loading}>
                  <Text style={s.backArr}>←</Text>
                  <Text style={s.backLbl}>Change number</Text>
                </TouchableOpacity>

                <Text style={s.otpTitle}>Enter OTP</Text>
                <Text style={s.otpSub}>
                  6-digit code sent to{" "}
                  <Text style={{ fontWeight:"700", color:GREEN }}>+91 {phone}</Text>
                </Text>

                {devOtp && <DevOtpBanner code={devOtp} />}

                <OtpInput
                  value={otpVal}
                  onChange={setOtpVal}
                  autoFocus={otpReady}
                  disabled={loading}
                />

                {/* Resend row */}
                <View style={s.resendRow}>
                  {countdown > 0
                    ? <Text style={s.countdown}>Resend in <Text style={{fontWeight:"700"}}>{countdown}s</Text></Text>
                    : <TouchableOpacity onPress={handleResend} disabled={loading}>
                        <Text style={s.resendLnk}>↺  Resend OTP</Text>
                      </TouchableOpacity>
                  }
                </View>

                <PrimaryBtn
                  label={tab === "signup" ? "Create Account  ✓" : "Verify & Login  ✓"}
                  onPress={handleVerifyOtp}
                  loading={loading}
                  disabled={otpVal.length !== 6 || loading}
                />

                <Text style={[s.terms, { marginTop:16 }]}>
                  OTP is valid for{" "}<Text style={{fontWeight:"700", color:TEXT}}>5 minutes</Text>
                </Text>
              </Animated.View>
            )}
          </View>

          <Text style={s.footer}>Secure sign-in  🔒  IPO Mint</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/* ─────────────────────────────────────────────────
   STYLES
───────────────────────────────────────────────── */
const s = StyleSheet.create({
  root:   { flex:1, backgroundColor:"#fff" },
  scroll: { paddingHorizontal:20, flexGrow:1 },

  brand:    { alignItems:"center", marginBottom:28 },
  wordmark: { width: Math.min(W * 0.55, 210), height: 40 },
  tagline:  { fontSize:13, color:MUTED, marginTop:6, letterSpacing:0.1 },

  card: {
    backgroundColor:"#fff",
    borderRadius:24,
    padding:24,
    borderWidth:1,
    borderColor:"#F3F4F6",
    shadowColor:"#000",
    shadowOpacity:0.06,
    shadowRadius:20,
    shadowOffset:{width:0,height:8},
    elevation:4,
  },

  terms:    { textAlign:"center", color:MUTED, fontSize:12, marginTop:18, lineHeight:18 },
  termsLink:{ color:GREEN, fontWeight:"700" },
  switchTxt:{ fontSize:14, color:MUTED },

  back:    { flexDirection:"row", alignItems:"center", gap:6, marginBottom:20 },
  backArr: { fontSize:20, color:"#374151", fontWeight:"700" },
  backLbl: { fontSize:14, color:MUTED, fontWeight:"500" },

  otpTitle: { fontSize:22, fontWeight:"800", color:TEXT, marginBottom:6 },
  otpSub:   { fontSize:14, color:MUTED, marginBottom:10, lineHeight:21 },

  resendRow: { alignItems:"center", marginVertical:14 },
  countdown: { color:MUTED, fontSize:13 },
  resendLnk: { color:GREEN, fontSize:14, fontWeight:"700" },

  footer: { textAlign:"center", color:"#9CA3AF", fontSize:12, marginTop:24 },
});
