import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useRef, useState } from "react";
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { IPOS } from "@/data/ipoData";

interface AllotmentResult {
  ipoName: string;
  pan: string;
  applicationNo: string;
  sharesApplied: number;
  sharesAllotted: number;
  lotSize: number;
  allotmentStatus: "allotted" | "not_allotted" | "pending";
  refundAmount?: number;
  listingGain?: number;
}

const MOCK_RESULTS: AllotmentResult[] = [
  {
    ipoName: "Swiggy Ltd",
    pan: "ABCDE1234F",
    applicationNo: "2024123456",
    sharesApplied: 38,
    sharesAllotted: 38,
    lotSize: 38,
    allotmentStatus: "allotted",
    listingGain: 42 * 38,
  },
  {
    ipoName: "Ola Electric",
    pan: "ABCDE1234F",
    applicationNo: "2024789012",
    sharesApplied: 197,
    sharesAllotted: 0,
    lotSize: 197,
    allotmentStatus: "not_allotted",
    refundAmount: 76 * 197,
  },
];

const CLOSED_IPOS = IPOS.filter((i) => i.status === "closed");

export default function AllotmentScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [panInput, setPanInput] = useState("");
  const [selectedIPO, setSelectedIPO] = useState(IPOS[4].id);
  const [result, setResult] = useState<AllotmentResult | null>(null);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const fadeResult = useRef(new Animated.Value(0)).current;

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const handleCheck = () => {
    if (!panInput || panInput.length < 5) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Animated.sequence([
        Animated.timing(shakeAnim, { toValue: 10, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -10, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 6, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
      ]).start();
      return;
    }
    setLoading(true);
    fadeResult.setValue(0);
    setTimeout(() => {
      const r = MOCK_RESULTS[Math.floor(Math.random() * MOCK_RESULTS.length)];
      setResult(r);
      setSearched(true);
      setLoading(false);
      Haptics.notificationAsync(
        r.allotmentStatus === "allotted"
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Warning
      );
      Animated.timing(fadeResult, { toValue: 1, duration: 400, useNativeDriver: true }).start();
    }, 1500);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          { backgroundColor: colors.card, paddingTop: topPad + 12 },
        ]}
      >
        <Text style={[styles.title, { color: colors.foreground }]}>Allotment Status</Text>
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
          Check your IPO allotment result
        </Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 },
        ]}
      >
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.cardTitle, { color: colors.foreground }]}>Select IPO</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.ipoSelector}
          >
            {IPOS.filter((i) => i.status === "closed" || i.status === "live").map((ipo) => (
              <Pressable
                key={ipo.id}
                onPress={() => {
                  setSelectedIPO(ipo.id);
                  setSearched(false);
                  setResult(null);
                  Haptics.selectionAsync();
                }}
                style={[
                  styles.ipoChip,
                  selectedIPO === ipo.id
                    ? { backgroundColor: colors.primary }
                    : { backgroundColor: colors.muted },
                ]}
              >
                <Text
                  style={[
                    styles.ipoChipText,
                    {
                      color:
                        selectedIPO === ipo.id
                          ? colors.primaryForeground
                          : colors.mutedForeground,
                    },
                  ]}
                >
                  {ipo.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>
            PAN / Application Number
          </Text>
          <Animated.View style={{ transform: [{ translateX: shakeAnim }] }}>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.muted,
                  color: colors.foreground,
                  borderColor: colors.border,
                },
              ]}
              placeholder="e.g. ABCDE1234F"
              placeholderTextColor={colors.mutedForeground}
              value={panInput}
              onChangeText={(t) => setPanInput(t.toUpperCase())}
              autoCapitalize="characters"
              maxLength={12}
            />
          </Animated.View>

          <Pressable
            onPress={handleCheck}
            style={[
              styles.checkBtn,
              { backgroundColor: loading ? colors.secondary : colors.primary },
            ]}
          >
            {loading ? (
              <View style={styles.loadingRow}>
                <View style={[styles.loadingDot, { backgroundColor: colors.primaryForeground }]} />
                <Text style={[styles.checkBtnText, { color: colors.primaryForeground }]}>
                  Checking...
                </Text>
              </View>
            ) : (
              <>
                <Feather name="search" size={16} color={colors.primaryForeground} />
                <Text style={[styles.checkBtnText, { color: colors.primaryForeground }]}>
                  Check Allotment
                </Text>
              </>
            )}
          </Pressable>
        </View>

        {searched && result && (
          <Animated.View style={{ opacity: fadeResult }}>
            <View
              style={[
                styles.resultCard,
                {
                  backgroundColor: colors.card,
                  borderColor:
                    result.allotmentStatus === "allotted"
                      ? colors.success
                      : result.allotmentStatus === "not_allotted"
                      ? colors.liveRed
                      : colors.warning,
                  borderWidth: 2,
                },
              ]}
            >
              <View style={styles.resultHeader}>
                <View
                  style={[
                    styles.resultIcon,
                    {
                      backgroundColor:
                        result.allotmentStatus === "allotted"
                          ? colors.successLight
                          : result.allotmentStatus === "not_allotted"
                          ? colors.liveRedLight
                          : colors.warningLight,
                    },
                  ]}
                >
                  <Feather
                    name={
                      result.allotmentStatus === "allotted"
                        ? "check-circle"
                        : result.allotmentStatus === "not_allotted"
                        ? "x-circle"
                        : "clock"
                    }
                    size={28}
                    color={
                      result.allotmentStatus === "allotted"
                        ? colors.success
                        : result.allotmentStatus === "not_allotted"
                        ? colors.liveRed
                        : colors.warning
                    }
                  />
                </View>
                <View style={styles.resultInfo}>
                  <Text style={[styles.resultIpoName, { color: colors.foreground }]}>
                    {result.ipoName}
                  </Text>
                  <Text
                    style={[
                      styles.resultStatus,
                      {
                        color:
                          result.allotmentStatus === "allotted"
                            ? colors.success
                            : result.allotmentStatus === "not_allotted"
                            ? colors.liveRed
                            : colors.warning,
                      },
                    ]}
                  >
                    {result.allotmentStatus === "allotted"
                      ? "Congratulations! Shares Allotted"
                      : result.allotmentStatus === "not_allotted"
                      ? "Not Allotted"
                      : "Pending Allotment"}
                  </Text>
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <View style={styles.resultStats}>
                {[
                  { label: "Applied", val: `${result.sharesApplied} Shares` },
                  { label: "Allotted", val: `${result.sharesAllotted} Shares` },
                  { label: "Lot Size", val: `${result.lotSize}` },
                ].map((s) => (
                  <View key={s.label} style={styles.resultStat}>
                    <Text style={[styles.resultStatLabel, { color: colors.mutedForeground }]}>
                      {s.label}
                    </Text>
                    <Text style={[styles.resultStatValue, { color: colors.foreground }]}>
                      {s.val}
                    </Text>
                  </View>
                ))}
              </View>

              {result.allotmentStatus === "allotted" && result.listingGain && (
                <View
                  style={[styles.gainBadge, { backgroundColor: colors.successLight }]}
                >
                  <Feather name="trending-up" size={14} color={colors.success} />
                  <Text style={[styles.gainText, { color: colors.success }]}>
                    Est. Listing Gain: +₹{result.listingGain.toLocaleString()}
                  </Text>
                </View>
              )}

              {result.allotmentStatus === "not_allotted" && result.refundAmount && (
                <View style={[styles.gainBadge, { backgroundColor: colors.muted }]}>
                  <Feather name="refresh-cw" size={14} color={colors.mutedForeground} />
                  <Text style={[styles.gainText, { color: colors.mutedForeground }]}>
                    Refund: ₹{result.refundAmount.toLocaleString()} (expected in 1-2 days)
                  </Text>
                </View>
              )}
            </View>
          </Animated.View>
        )}

        <View style={[styles.infoCard, { backgroundColor: colors.card }]}>
          <Text style={[styles.infoTitle, { color: colors.foreground }]}>How it works</Text>
          {[
            { icon: "1", text: "Select the IPO you applied for" },
            { icon: "2", text: "Enter your PAN or Application Number" },
            { icon: "3", text: "View your allotment status instantly" },
          ].map((step) => (
            <View key={step.icon} style={styles.infoStep}>
              <View style={[styles.stepNum, { backgroundColor: colors.secondary }]}>
                <Text style={[styles.stepNumText, { color: colors.primary }]}>{step.icon}</Text>
              </View>
              <Text style={[styles.stepText, { color: colors.mutedForeground }]}>{step.text}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 3 },
      web: { boxShadow: "0 2px 8px rgba(26,26,46,0.06)" },
    }),
  },
  title: { fontSize: 22, fontFamily: "Inter_700Bold", marginBottom: 2 },
  subtitle: { fontSize: 13, fontFamily: "Inter_400Regular" },
  content: { padding: 16, gap: 16 },
  card: {
    borderRadius: 16,
    padding: 16,
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 2 },
      web: { boxShadow: "0 2px 10px rgba(26,26,46,0.06)" },
    }),
  },
  cardTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold", marginBottom: 12 },
  ipoSelector: { gap: 8, marginBottom: 16 },
  ipoChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20 },
  ipoChipText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  inputLabel: { fontSize: 12, fontFamily: "Inter_400Regular", marginBottom: 8 },
  input: {
    height: 48,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 15,
    fontFamily: "Inter_500Medium",
    borderWidth: 1,
    marginBottom: 16,
    letterSpacing: 1,
  },
  checkBtn: {
    height: 50,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  checkBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  loadingDot: { width: 8, height: 8, borderRadius: 4 },
  resultCard: {
    borderRadius: 16,
    padding: 16,
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 12 },
      android: { elevation: 3 },
      web: { boxShadow: "0 2px 12px rgba(26,26,46,0.08)" },
    }),
  },
  resultHeader: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 14 },
  resultIcon: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  resultInfo: { flex: 1 },
  resultIpoName: { fontSize: 16, fontFamily: "Inter_600SemiBold", marginBottom: 4 },
  resultStatus: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  divider: { height: 1, marginBottom: 14 },
  resultStats: { flexDirection: "row", justifyContent: "space-around", marginBottom: 12 },
  resultStat: { alignItems: "center" },
  resultStatLabel: { fontSize: 11, fontFamily: "Inter_400Regular", marginBottom: 4 },
  resultStatValue: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  gainBadge: { flexDirection: "row", alignItems: "center", borderRadius: 10, padding: 10, gap: 8 },
  gainText: { fontSize: 12, fontFamily: "Inter_500Medium", flex: 1 },
  infoCard: {
    borderRadius: 16,
    padding: 16,
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 2 },
      web: { boxShadow: "0 2px 10px rgba(26,26,46,0.06)" },
    }),
  },
  infoTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold", marginBottom: 14 },
  infoStep: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 10 },
  stepNum: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  stepNumText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  stepText: { fontSize: 13, fontFamily: "Inter_400Regular", flex: 1 },
});
