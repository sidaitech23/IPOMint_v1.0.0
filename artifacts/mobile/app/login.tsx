import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  Dimensions, StatusBar, ScrollView, Image,
} from "react-native";
import Animated, {
  useSharedValue, useAnimatedStyle, withSpring, withTiming,
  withSequence, FadeIn, FadeOut, SlideInRight, SlideOutLeft,
  interpolate, Extrapolation, runOnJS,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useAuth } from "@/context/AuthContext";

const { width: W, height: H } = Dimensions.get("window");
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
      const t = setTimeout(onDismiss, 3200);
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

  const bg = state.kind === "success" ? "#166534" : state.kind === "info" ? "#1D4ED8" : "#991B1B";
  const icon = state.kind === "success" ? "✓" : state.kind === "info" ? "ℹ" : "✕";

  return (
    <Animated.View style={[toast.bar, { backgroundColor: bg }, anim]} pointerEvents="none">
      <View style={toast.iconBox}><Text style={toast.icon}>{icon}</Text></View>
      <Text style={toast.msg} numberOfLines={2}>{state.msg}</Text>
    </Animated.View>
  );
}

const toast = StyleSheet.create({
  bar:    { position:"absolute", top:0, left:16, right:16, flexDirection:"row", alignItems:"center", borderRadius:14, padding:14, gap:10, zIndex:999, shadowColor:"#000", shadowOpacity:0.18, shadowRadius:12, shadowOffset:{width:0,height:4}, elevation:12 },
  iconBox:{ width:26, height:26, borderRadius:13, backgroundColor:"rgba(255,255,255,0.2)", alignItems:"center", justifyContent:"center" },
  icon:   { color:"#fff", fontSize:13, fontWeight:"700" },
  msg:    { flex:1, color:"#fff", fontSize:14, fontWeight:"600", lineHeight:20 },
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
  rightEl?: React.ReactNode;
  maxLength?: number;
  secureTextEntry?: boolean;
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
          secureTextEntry={p.secureTextEntry}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder=""
          placeholderTextColor="#9CA3AF"
          autoCorrect={false}
        />
        {p.rightEl && <View style={fi.right}>{p.rightEl}</View>}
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
  right: { paddingRight:14 },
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
        <View style={ph.prefix}>
          <Text style={ph.prefixTxt}>🇮🇳  +91</Text>
        </View>
        <View style={ph.divider} />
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
  prefix:    { paddingHorizontal:14, paddingVertical:15 },
  prefixTxt: { fontSize:14, fontWeight:"700", color:"#374151" },
  divider:   { width:1, height:28, backgroundColor:BORDER },
});

/* ─────────────────────────────────────────────────
   OTP ROW
───────────────────────────────────────────────── */
function OtpRow({ value, inputRef, onChange, disabled }: {
  value: string; onChange: (t: string) => void;
  inputRef: React.RefObject<TextInput | null>; disabled?: boolean;
}) {
  const digits = value.padEnd(6, " ").split("").slice(0, 6);
  return (
    <View style={otp.wrap}>
      <Pressable style={otp.boxes} onPress={() => inputRef.current?.focus()}>
        {digits.map((d, i) => {
          const filled = d.trim() !== "";
          const cursor = value.length === i;
          return (
            <View key={i} style={[otp.box, filled && otp.boxFilled, cursor && otp.boxCursor]}>
              {filled
                ? <Text style={otp.digit}>{d}</Text>
                : cursor
                  ? <View style={otp.caret} />
                  : <View style={otp.dot} />
              }
            </View>
          );
        })}
      </Pressable>
      <TextInput
        ref={inputRef as React.RefObject<TextInput>}
        style={otp.hidden}
        value={value}
        onChangeText={t => onChange(t.replace(/\D/g,"").slice(0,6))}
        keyboardType="number-pad"
        maxLength={6}
        editable={!disabled}
        caretHidden
      />
    </View>
  );
}
const otp = StyleSheet.create({
  wrap:      { alignItems:"center", marginVertical:8 },
  boxes:     { flexDirection:"row", gap:10 },
  box:       { width:46, height:58, borderRadius:14, borderWidth:1.5, borderColor:BORDER, backgroundColor:"#FAFAFA", alignItems:"center", justifyContent:"center" },
  boxFilled: { borderColor:GREEN, backgroundColor:GREEN_LIGHT },
  boxCursor: { borderColor:GREEN, borderWidth:2 },
  digit:     { fontSize:24, fontWeight:"800", color:TEXT },
  caret:     { width:2, height:26, borderRadius:1, backgroundColor:GREEN },
  dot:       { width:6, height:2, borderRadius:1, backgroundColor:"#D1D5DB" },
  hidden:    { position:"absolute", opacity:0, width:1, height:1 },
});

/* ─────────────────────────────────────────────────
   PRIMARY BUTTON
───────────────────────────────────────────────── */
function PrimaryBtn({ label, onPress, loading, disabled }: {
  label: string; onPress: () => void; loading?: boolean; disabled?: boolean;
}) {
  const sc = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  const active = !disabled && !loading;
  return (
    <Pressable
      onPressIn={() => { if (active) sc.value = withSpring(0.97, { damping: 20 }); }}
      onPressOut={() => { sc.value = withSpring(1, { damping: 20 }); }}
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
  const sc = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  return (
    <Pressable
      onPressIn={() => { sc.value = withSpring(0.97, { damping: 20 }); }}
      onPressOut={() => { sc.value = withSpring(1, { damping: 20 }); }}
      onPress={onPress}
      disabled={loading}
    >
      <Animated.View style={[gb.btn, loading && { opacity:0.65 }]}>
        {loading
          ? <><ActivityIndicator color={MUTED} size="small" /><Text style={[gb.txt,{marginLeft:10}]}>Opening Google…</Text></>
          : <>
              <View style={gb.iconBox}>
                <Text style={gb.g}>G</Text>
              </View>
              <Text style={gb.txt}>Continue with Google</Text>
            </>
        }
      </Animated.View>
    </Pressable>
  );
}
const gb = StyleSheet.create({
  btn:    { height:54, borderRadius:16, borderWidth:1.5, borderColor:BORDER, backgroundColor:"#fff", flexDirection:"row", alignItems:"center", justifyContent:"center", gap:10, shadowColor:"#000", shadowOpacity:0.05, shadowRadius:8, shadowOffset:{width:0,height:2}, elevation:2 },
  iconBox:{ width:30, height:30, borderRadius:8, backgroundColor:"#F8F9FA", alignItems:"center", justifyContent:"center", borderWidth:1, borderColor:"#E8EAED" },
  g:      { fontSize:17, fontWeight:"800", color:"#4285F4" },
  txt:    { fontSize:15, fontWeight:"700", color:"#3C4043" },
});

/* ─────────────────────────────────────────────────
   OR DIVIDER
───────────────────────────────────────────────── */
function OrDivider() {
  return (
    <View style={div.row}>
      <View style={div.line} />
      <Text style={div.txt}>or</Text>
      <View style={div.line} />
    </View>
  );
}
const div = StyleSheet.create({
  row:  { flexDirection:"row", alignItems:"center", marginVertical:18, gap:12 },
  line: { flex:1, height:1, backgroundColor:"#F3F4F6" },
  txt:  { fontSize:13, fontWeight:"600", color:"#9CA3AF" },
});

/* ─────────────────────────────────────────────────
   DEV OTP HINT
───────────────────────────────────────────────── */
function DevOtpBanner({ code }: { code: string }) {
  return (
    <Animated.View entering={FadeIn.duration(200)} style={dev.box}>
      <Text style={dev.icon}>🛠</Text>
      <View>
        <Text style={dev.label}>Dev Mode — OTP Code</Text>
        <Text style={dev.code}>{code}</Text>
      </View>
    </Animated.View>
  );
}
const dev = StyleSheet.create({
  box:   { flexDirection:"row", alignItems:"center", backgroundColor:"#FEFCE8", borderRadius:14, padding:14, marginBottom:16, borderWidth:1.5, borderColor:"#FDE047", gap:12 },
  icon:  { fontSize:22 },
  label: { fontSize:12, fontWeight:"600", color:"#92400E", marginBottom:4 },
  code:  { fontSize:26, fontWeight:"800", color:"#78350F", letterSpacing:8 },
});

/* ─────────────────────────────────────────────────
   MAIN SCREEN
───────────────────────────────────────────────── */
type Tab  = "login" | "signup";
type Step = "form"  | "otp";

function validate(tab: Tab, name: string, email: string, phone: string) {
  const errs: Record<string,string> = {};
  if (tab === "signup") {
    if (!name.trim()) errs.name = "Full name is required";
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.email = "Enter a valid email address";
  }
  if (phone.replace(/\D/g,"").length !== 10) errs.phone = "Enter a valid 10-digit mobile number";
  return errs;
}

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { sendOtp, verifyOtp, signInWithGoogle, isAuthenticated } = useAuth();

  const [tab,  setTab]  = useState<Tab>("login");
  const [step, setStep] = useState<Step>("form");

  /* form fields */
  const [loginPhone,   setLoginPhone]   = useState("");
  const [signupName,   setSignupName]   = useState("");
  const [signupEmail,  setSignupEmail]  = useState("");
  const [signupPhone,  setSignupPhone]  = useState("");
  const [fieldErrs,    setFieldErrs]    = useState<Record<string,string>>({});

  /* OTP */
  const [otpVal,     setOtpVal]     = useState("");
  const [devOtp,     setDevOtp]     = useState<string|undefined>();
  const [countdown,  setCountdown]  = useState(0);

  /* loading */
  const [loading,  setLoading]  = useState(false);
  const [gLoading, setGLoading] = useState(false);

  /* toast */
  const [toastState, setToastState] = useState<ToastState>({ visible:false, msg:"", kind:"error" });

  /* refs */
  const emailRef  = useRef<TextInput>(null);
  const phoneRef  = useRef<TextInput>(null);
  const otpRef    = useRef<TextInput>(null);
  const timerRef  = useRef<ReturnType<typeof setInterval>|null>(null);

  const showToast = useCallback((msg: string, kind: ToastKind = "error") => {
    Haptics.notificationAsync(
      kind === "success"
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Error,
    ).catch(()=>{});
    setToastState({ visible:true, msg, kind });
  }, []);

  const hideToast = useCallback(() => setToastState(s => ({ ...s, visible:false })), []);

  useEffect(() => { if (isAuthenticated) router.replace("/(tabs)"); }, [isAuthenticated]);

  useEffect(() => {
    if (countdown <= 0) return;
    timerRef.current = setInterval(() => {
      setCountdown(c => { if (c <= 1) { clearInterval(timerRef.current!); return 0; } return c - 1; });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [countdown]);

  /* ── Switch tab ── */
  function switchTab(t: Tab) {
    setTab(t); setStep("form"); setFieldErrs({});
    setOtpVal(""); setDevOtp(undefined); setCountdown(0);
  }

  /* ── Send OTP ── */
  async function handleSendOtp() {
    const phone = tab === "login" ? loginPhone : signupPhone;
    const name  = tab === "signup" ? signupName  : "";
    const email = tab === "signup" ? signupEmail : "";
    const errs  = validate(tab, name, email, phone);
    if (Object.keys(errs).length) { setFieldErrs(errs); return; }
    setFieldErrs({});
    setLoading(true);
    try {
      const res = await sendOtp(phone);
      setDevOtp(res.devOtp);
      setStep("otp");
      setCountdown(60);
      setTimeout(() => otpRef.current?.focus(), 350);
    } catch (err: any) {
      showToast(err.message ?? "Failed to send OTP");
    } finally { setLoading(false); }
  }

  /* ── Verify OTP ── */
  async function handleVerifyOtp() {
    if (otpVal.length !== 6) { showToast("Enter the 6-digit OTP"); return; }
    setLoading(true);
    const phone = tab === "login" ? loginPhone : signupPhone;
    const opts  = tab === "signup"
      ? { name: signupName.trim(), email: signupEmail.trim() }
      : undefined;
    try {
      await verifyOtp(phone, otpVal, opts);
    } catch (err: any) {
      showToast(err.message ?? "Incorrect OTP. Please try again.");
      setOtpVal("");
    } finally { setLoading(false); }
  }

  /* ── Resend ── */
  async function handleResend() {
    if (countdown > 0) return;
    setOtpVal(""); setDevOtp(undefined);
    await handleSendOtp();
  }

  /* ── Google ── */
  function handleGoogle() {
    setGLoading(true);
    try {
      signInWithGoogle();
      setTimeout(() => setGLoading(false), 10_000);
    } catch (err: any) {
      showToast("Could not open Google Sign-In");
      setGLoading(false);
    }
  }

  const phone = tab === "login" ? loginPhone : signupPhone;
  const isAny = loading || gLoading;

  return (
    <View style={s.root}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Toast */}
      <ToastBar
        state={toastState}
        onDismiss={hideToast}
      />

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
          {/* ── Branding ── */}
          <View style={s.brand}>
            <Image source={logo} style={s.wordmark} resizeMode="contain" />
            <Text style={s.tagline}>India's IPO Intelligence Platform</Text>
          </View>

          {/* ── Card ── */}
          <View style={s.card}>

            {step === "form" && (
              <Animated.View key={`form-${tab}`} entering={FadeIn.duration(200)}>
                <SegmentedTabs tab={tab} onChange={switchTab} />

                {/* ── Login form ── */}
                {tab === "login" && (
                  <View>
                    <PhoneInput
                      value={loginPhone}
                      onChange={t => { setLoginPhone(t); setFieldErrs(e => ({...e, phone: ""})); }}
                      error={fieldErrs.phone}
                      inputRef={phoneRef}
                      onSubmit={handleSendOtp}
                      editable={!isAny}
                    />
                    <View style={{ marginTop:6 }}>
                      <PrimaryBtn label="Continue  →" onPress={handleSendOtp} loading={loading} disabled={isAny} />
                    </View>
                    <OrDivider />
                    <GoogleBtn onPress={handleGoogle} loading={gLoading} />
                    <Text style={s.terms}>
                      <Text>By continuing you agree to our </Text>
                      <Text style={s.termsLink}>Terms</Text>
                      <Text> & </Text>
                      <Text style={s.termsLink}>Privacy Policy</Text>
                    </Text>
                  </View>
                )}

                {/* ── Signup form ── */}
                {tab === "signup" && (
                  <View>
                    <FloatInput
                      label="Full Name"
                      value={signupName}
                      onChangeText={t => { setSignupName(t); setFieldErrs(e => ({...e, name: ""})); }}
                      autoCapitalize="words"
                      returnKeyType="next"
                      onSubmitEditing={() => emailRef.current?.focus()}
                      error={fieldErrs.name}
                      editable={!isAny}
                    />
                    <FloatInput
                      label="Email Address (optional)"
                      value={signupEmail}
                      onChangeText={t => { setSignupEmail(t); setFieldErrs(e => ({...e, email: ""})); }}
                      keyboardType="email-address"
                      returnKeyType="next"
                      inputRef={emailRef}
                      onSubmitEditing={() => phoneRef.current?.focus()}
                      error={fieldErrs.email}
                      editable={!isAny}
                    />
                    <PhoneInput
                      value={signupPhone}
                      onChange={t => { setSignupPhone(t); setFieldErrs(e => ({...e, phone: ""})); }}
                      error={fieldErrs.phone}
                      inputRef={phoneRef}
                      onSubmit={handleSendOtp}
                      editable={!isAny}
                    />
                    <View style={{ marginTop:6 }}>
                      <PrimaryBtn label="Create Account  →" onPress={handleSendOtp} loading={loading} disabled={isAny} />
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

            {/* ── OTP step ── */}
            {step === "otp" && (
              <Animated.View key="otp-step" entering={FadeIn.duration(200)}>
                {/* Back */}
                <TouchableOpacity style={s.back} onPress={() => { setStep("form"); setOtpVal(""); setDevOtp(undefined); }} disabled={loading}>
                  <Text style={s.backArr}>←</Text>
                  <Text style={s.backLbl}>Change number</Text>
                </TouchableOpacity>

                <Text style={s.otpTitle}>Enter OTP</Text>
                <Text style={s.otpSub}>
                  6-digit code sent to{" "}
                  <Text style={{ fontWeight:"700", color:GREEN }}>+91 {phone}</Text>
                </Text>

                {devOtp && <DevOtpBanner code={devOtp} />}

                <OtpRow value={otpVal} onChange={setOtpVal} inputRef={otpRef} disabled={loading} />

                {/* Resend */}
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
              </Animated.View>
            )}
          </View>

          {/* Footer */}
          <Text style={s.footer}>Secure sign-in powered by IPO Mint  🔒</Text>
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
  otpSub:   { fontSize:14, color:MUTED, marginBottom:20, lineHeight:21 },

  resendRow:  { alignItems:"center", marginVertical:16 },
  countdown:  { color:MUTED, fontSize:13 },
  resendLnk:  { color:GREEN, fontSize:14, fontWeight:"700" },

  footer: { textAlign:"center", color:"#9CA3AF", fontSize:12, marginTop:24 },
});
