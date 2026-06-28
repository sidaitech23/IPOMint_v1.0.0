import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  Dimensions, StatusBar, ScrollView, Image, Modal,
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

/* ── IPO Mint brand tokens (mirrors constants/colors.ts) ── */
const GREEN         = "#16A34A";
const GREEN_DARK    = "#15803D";
const GREEN_LIGHT   = "#DCFCE7";   // app secondary
const NAVY          = "#0B1A2E";   // app text / gradientStart
const BG            = "#F4FAF6";   // app background
const BORDER        = "#D1EAD9";   // app border
const MUTED_BG      = "#EFF6F2";   // app muted
const MUTED         = "#6B7280";   // app mutedForeground
const TEXT          = "#0B1A2E";   // app foreground
const ERROR         = "#EF4444";   // app destructive

const logo = require("@/assets/images/ipo-mint-logo.png");

/* ═══════════════════════════════════════════════════
   TOAST (top-slide, auto-dismiss)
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
   PREMIUM MODAL DIALOG
═══════════════════════════════════════════════════ */
interface ModalCfg {
  visible:        boolean;
  emoji:          string;
  title:          string;
  body:           string;
  primaryLabel:   string;
  primaryAction:  () => void;
  secondaryLabel: string;
  secondaryAction:() => void;
  primaryColor?:  string;
}

function AlertModal({ cfg }: { cfg: ModalCfg }) {
  const sc = useSharedValue(0.82);
  const op = useSharedValue(0);

  useEffect(() => {
    if (cfg.visible) {
      sc.value = withSpring(1, { damping: 18, stiffness: 260 });
      op.value = withTiming(1, { duration: 180 });
    } else {
      sc.value = withTiming(0.88, { duration: 140 });
      op.value = withTiming(0,    { duration: 160 });
    }
  }, [cfg.visible]);

  const boxAnim = useAnimatedStyle(() => ({
    transform: [{ scale: sc.value }],
    opacity: op.value,
  }));

  const primary = cfg.primaryColor ?? GREEN;

  return (
    <Modal visible={cfg.visible} transparent animationType="none" statusBarTranslucent>
      <View style={am.overlay}>
        <Animated.View style={[am.box, boxAnim]}>
          <View style={am.emojiWrap}>
            <Text style={am.emoji}>{cfg.emoji}</Text>
          </View>
          <Text style={am.title}>{cfg.title}</Text>
          <Text style={am.body}>{cfg.body}</Text>
          <View style={am.btns}>
            <TouchableOpacity style={am.secBtn} onPress={cfg.secondaryAction} activeOpacity={0.7}>
              <Text style={am.secTxt}>{cfg.secondaryLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[am.priBtn, { backgroundColor: primary }]} onPress={cfg.primaryAction} activeOpacity={0.85}>
              <Text style={am.priTxt}>{cfg.primaryLabel}</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
const am = StyleSheet.create({
  overlay:   { flex:1, backgroundColor:"rgba(11,26,46,0.60)", alignItems:"center", justifyContent:"center", paddingHorizontal:28 },
  box:       { backgroundColor:"#fff", borderRadius:24, padding:28, width:"100%", alignItems:"center", shadowColor:NAVY, shadowOpacity:0.20, shadowRadius:32, shadowOffset:{width:0,height:10}, elevation:20 },
  emojiWrap: { width:64, height:64, borderRadius:32, backgroundColor:MUTED_BG, alignItems:"center", justifyContent:"center", marginBottom:16 },
  emoji:     { fontSize:30 },
  title:     { fontSize:19, fontWeight:"800", color:TEXT, textAlign:"center", marginBottom:8 },
  body:      { fontSize:14, color:MUTED, textAlign:"center", lineHeight:22, marginBottom:24 },
  btns:      { flexDirection:"row", gap:10, width:"100%" },
  secBtn:    { flex:1, paddingVertical:14, borderRadius:14, borderWidth:1.5, borderColor:BORDER, alignItems:"center" },
  secTxt:    { fontSize:14, fontWeight:"700", color:NAVY },
  priBtn:    { flex:1, paddingVertical:14, borderRadius:14, alignItems:"center" },
  priTxt:    { fontSize:14, fontWeight:"800", color:"#fff" },
});

/* ═══════════════════════════════════════════════════
   SEGMENTED TABS
═══════════════════════════════════════════════════ */
function SegmentedTabs({ tab, onChange }: { tab: "login"|"signup"; onChange: (t:"login"|"signup") => void }) {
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
  wrap:        { flexDirection:"row", backgroundColor:MUTED_BG, borderRadius:14, padding:2, marginBottom:24, position:"relative" },
  pill:        { position:"absolute", top:2, bottom:2, width:"50%", borderRadius:12, backgroundColor:"#fff", shadowColor:NAVY, shadowOpacity:0.08, shadowRadius:6, shadowOffset:{width:0,height:2}, elevation:3 },
  btn:         { flex:1, paddingVertical:11, alignItems:"center" },
  label:       { fontSize:14, fontWeight:"600", color:MUTED },
  labelActive: { color:TEXT },
});

/* ═══════════════════════════════════════════════════
   FLOATING LABEL INPUT
═══════════════════════════════════════════════════ */
interface FloatInputProps {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  keyboardType?: "default"|"email-address"|"number-pad";
  returnKeyType?: "next"|"done";
  onSubmitEditing?: () => void;
  inputRef?: React.RefObject<TextInput | null>;
  autoCapitalize?: "none"|"words"|"sentences";
  error?: string;
  editable?: boolean;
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
  label: { fontSize:13, fontWeight:"600", color:NAVY, marginBottom:6 },
  box:   { flexDirection:"row", alignItems:"center", borderWidth:1.5, borderRadius:14, backgroundColor:BG, overflow:"hidden" },
  input: { flex:1, paddingHorizontal:16, paddingVertical:15, fontSize:15, color:TEXT, fontWeight:"500" },
  err:   { fontSize:12, color:ERROR, marginTop:4, marginLeft:2 },
});

/* ═══════════════════════════════════════════════════
   PHONE INPUT
═══════════════════════════════════════════════════ */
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
  pfx:    { fontSize:14, fontWeight:"700", color:NAVY },
  div:    { width:1, height:28, backgroundColor:BORDER },
});

/* ═══════════════════════════════════════════════════
   OTP INPUT  — 6 individual TextInput boxes
   • immediate keyboard, auto-advance, backspace, paste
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
   PRIMARY BUTTON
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
  iconBox: { width:30, height:30, borderRadius:8, backgroundColor:BG, alignItems:"center", justifyContent:"center", borderWidth:1, borderColor:BORDER },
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
  row:  { flexDirection:"row", alignItems:"center", marginVertical:18, gap:12 },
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
   HELPERS
═══════════════════════════════════════════════════ */
type Tab  = "login" | "signup";
type Step = "form"  | "otp";

function validate(tab: Tab, name: string, phone: string) {
  const errs: Record<string,string> = {};
  if (tab === "signup" && !name.trim()) errs.name = "Full name is required";
  if (phone.replace(/\D/g,"").length !== 10) errs.phone = "Enter a valid 10-digit mobile number";
  return errs;
}

const EMPTY_MODAL: ModalCfg = {
  visible: false,
  emoji: "", title: "", body: "",
  primaryLabel: "", primaryAction: () => {},
  secondaryLabel: "", secondaryAction: () => {},
};

/* ═══════════════════════════════════════════════════
   MAIN SCREEN
═══════════════════════════════════════════════════ */
export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { sendOtp, verifyOtp, signInWithGoogle, isAuthenticated } = useAuth();

  const [tab,  setTab]  = useState<Tab>("login");
  const [step, setStep] = useState<Step>("form");

  /* fields */
  const [loginPhone,  setLoginPhone]  = useState("");
  const [signupName,  setSignupName]  = useState("");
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

  /* modal */
  const [modalCfg, setModalCfg] = useState<ModalCfg>(EMPTY_MODAL);

  /* refs */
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

  const hideToast  = useCallback(() => setToastState(s => ({ ...s, visible:false })), []);
  const closeModal = useCallback(() => setModalCfg(EMPTY_MODAL), []);

  useEffect(() => { if (isAuthenticated) router.replace("/(tabs)"); }, [isAuthenticated]);

  /* countdown */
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
    closeModal();
  }

  async function handleSendOtp() {
    const phone = tab === "login" ? loginPhone : signupPhone;
    const name  = tab === "signup" ? signupName : "";
    const errs  = validate(tab, name, phone);
    if (Object.keys(errs).length) { setFieldErrs(errs); return; }
    setFieldErrs({});
    setLoading(true);
    try {
      const res = await sendOtp(phone, tab);
      setDevOtp(res.devOtp);
      setStep("otp");
      setOtpReady(true);
      setCountdown(60);
    } catch (err: any) {
      const code = (err as any).code as string | undefined;

      if (code === "not_registered") {
        setModalCfg({
          visible:        true,
          emoji:          "🔍",
          title:          "No Account Found",
          body:           "No account is linked to this mobile number.\nWould you like to create one?",
          primaryLabel:   "Create Account",
          primaryAction:  () => { closeModal(); switchTab("signup"); setSignupPhone(loginPhone); },
          secondaryLabel: "Cancel",
          secondaryAction: closeModal,
        });
        return;
      }

      if (code === "already_registered") {
        setModalCfg({
          visible:        true,
          emoji:          "👤",
          title:          "Account Already Exists",
          body:           "An account is already linked to this mobile number.\nPlease login instead.",
          primaryLabel:   "Login",
          primaryAction:  () => { closeModal(); switchTab("login"); setLoginPhone(signupPhone); },
          secondaryLabel: "Cancel",
          secondaryAction: closeModal,
        });
        return;
      }

      showToast(err.message ?? "Failed to send OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp() {
    if (otpVal.length !== 6) { showToast("Please enter the 6-digit OTP"); return; }
    setLoading(true);
    const phone = tab === "login" ? loginPhone : signupPhone;
    const opts  = tab === "signup" ? { name: signupName.trim() } : undefined;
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
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      {/* IPO Mint brand background gradient */}
      <LinearGradient
        colors={[BG, "#ECFDF5", BG]}
        style={StyleSheet.absoluteFill}
        start={{x:0, y:0}} end={{x:0.4, y:1}}
      />

      {/* Soft brand-colour decorative circles */}
      <View style={[s.deco, s.decoTopRight]} />
      <View style={[s.deco, s.decoMidLeft]} />
      <View style={[s.deco, s.decoBotRight]} />
      <View style={[s.deco, s.decoTopLeft]} />

      {/* Toast (above everything) */}
      <ToastBar state={toastState} onDismiss={hideToast} />

      {/* Alert modal */}
      <AlertModal cfg={modalCfg} />

      <KeyboardAvoidingView
        style={{ flex:1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 24}
      >
        <ScrollView
          contentContainerStyle={[
            s.scroll,
            { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 40 },
          ]}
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

            {/* FORM STEP */}
            {step === "form" && (
              <Animated.View key={`form-${tab}`} entering={FadeIn.duration(200)}>
                <SegmentedTabs tab={tab} onChange={switchTab} />

                {/* Login */}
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
                      <Text style={s.link}>Terms</Text>{" & "}
                      <Text style={s.link}>Privacy Policy</Text>
                    </Text>
                  </View>
                )}

                {/* Sign Up */}
                {tab === "signup" && (
                  <View>
                    <FloatInput
                      label="Full Name"
                      value={signupName}
                      onChangeText={t => { setSignupName(t); setFieldErrs(e => ({...e, name:""})); }}
                      autoCapitalize="words"
                      returnKeyType="next"
                      onSubmitEditing={() => phoneRef.current?.focus()}
                      error={fieldErrs.name}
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
                      <Text style={s.switchTxt}>Already have an account? <Text style={s.link}>Login</Text></Text>
                    </TouchableOpacity>
                  </View>
                )}
              </Animated.View>
            )}

            {/* OTP STEP */}
            {step === "otp" && (
              <Animated.View key="otp-step" entering={FadeIn.duration(200)}>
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

                <OtpInput value={otpVal} onChange={setOtpVal} autoFocus={otpReady} disabled={loading} />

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
                  OTP valid for{" "}<Text style={{fontWeight:"700", color:TEXT}}>5 minutes</Text>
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

/* ═══════════════════════════════════════════════════
   STYLES
═══════════════════════════════════════════════════ */
const s = StyleSheet.create({
  root:  { flex:1 },
  scroll:{ paddingHorizontal:20, flexGrow:1 },

  /* IPO Mint brand decorative circles — very low opacity */
  deco:         { position:"absolute", borderRadius:9999 },
  decoTopRight: { width:240, height:240, top:-55,   right:-65,  backgroundColor:GREEN, opacity:0.06 },
  decoTopLeft:  { width:160, height:160, top:-30,   left:-50,   backgroundColor:NAVY,  opacity:0.05 },
  decoMidLeft:  { width:180, height:180, top:300,   left:-70,   backgroundColor:GREEN, opacity:0.07 },
  decoBotRight: { width:300, height:300, bottom:-80, right:-80,  backgroundColor:NAVY,  opacity:0.05 },

  brand:    { alignItems:"center", marginBottom:32 },
  wordmark: { width: Math.min(W * 0.58, 220), height: 44 },
  tagline:  { fontSize:13, color:MUTED, marginTop:8, letterSpacing:0.2 },

  card: {
    backgroundColor:"rgba(255,255,255,0.96)",
    borderRadius:22,
    padding:24,
    borderWidth:1.5,
    borderColor:BORDER,
    shadowColor:NAVY,
    shadowOpacity:0.10,
    shadowRadius:24,
    shadowOffset:{width:0,height:8},
    elevation:6,
  },

  terms:    { textAlign:"center", color:MUTED, fontSize:12, marginTop:18, lineHeight:18 },
  link:     { color:GREEN, fontWeight:"700" },
  switchTxt:{ fontSize:14, color:MUTED },

  back:    { flexDirection:"row", alignItems:"center", gap:6, marginBottom:20 },
  backArr: { fontSize:20, color:NAVY, fontWeight:"700" },
  backLbl: { fontSize:14, color:MUTED, fontWeight:"500" },

  otpTitle: { fontSize:22, fontWeight:"800", color:TEXT, marginBottom:6 },
  otpSub:   { fontSize:14, color:MUTED, marginBottom:10, lineHeight:21 },

  resendRow: { alignItems:"center", marginVertical:14 },
  countdown: { color:MUTED, fontSize:13 },
  resendLnk: { color:GREEN, fontSize:14, fontWeight:"700" },

  footer: { textAlign:"center", color:MUTED, fontSize:12, marginTop:28 },
});
