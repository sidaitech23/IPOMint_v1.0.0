import { useListIpos } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useRef, useState, useMemo } from "react";
import { Linking } from "react-native";
import { WebView } from "react-native-webview";
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { AppHeader } from "@/components/AppHeader";

interface AllotmentResult {
  ipoName: string;
  pan: string;
  sharesApplied: number;
  sharesAllotted: number;
  lotSize: number;
  allotmentStatus: "allotted" | "not_allotted" | "pending";
  refundAmount?: number;
  listingGain?: number;
}

const STATUS_ORDER: Record<string, number> = { closed: 0, live: 1, upcoming: 2 };

function parseDateStr(dateStr: string): number {
  try { return new Date(dateStr).getTime(); } catch { return 0; }
}

export default function AllotmentScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();

  const { data: allIpos = [], isLoading: iposLoading } = useListIpos();

  const sortedIpos = useMemo(() => {
    return [...allIpos]
      .filter((ipo) => ipo.status === "closed" || ipo.status === "live" || ipo.status === "upcoming")
      .sort((a, b) => {
        const statusDiff = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
        if (statusDiff !== 0) return statusDiff;
        return parseDateStr(b.closeDate ?? "") - parseDateStr(a.closeDate ?? "");
      });
  }, [allIpos]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [dropSearch, setDropSearch] = useState("");

  const [panInput, setPanInput] = useState("");
  const [result, setResult] = useState<AllotmentResult | null>(null);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [webViewVisible, setWebViewVisible] = useState(false);
  const [webViewUrl, setWebViewUrl] = useState("");

  useFocusEffect(
    useCallback(() => {
      setSelectedId(null);
      setPanInput("");
      setResult(null);
      setSearched(false);
      setLoading(false);
      setErrorMsg(null);
      setWebViewVisible(false);
      setWebViewUrl("");
      setDropdownOpen(false);
      setDropSearch("");
    }, [])
  );

  const shakeAnim = useRef(new Animated.Value(0)).current;
  const fadeResult = useRef(new Animated.Value(0)).current;

  const selectedIPO = sortedIpos.find((i) => i.id === selectedId) ?? null;

  const filteredDropIpos = useMemo(() => {
    if (!dropSearch.trim()) return sortedIpos;
    const q = dropSearch.toLowerCase();
    return sortedIpos.filter((i) => i.name.toLowerCase().includes(q));
  }, [sortedIpos, dropSearch]);

  const shake = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  };

  const REGISTRAR_URLS: Record<string, string> = {
    "KFintech": "https://ipostatus.kfintech.com",
    "Link Intime": "https://linkintime.co.in/Initial_Offer/public-issues.html",
    "Bigshare": "https://ipo.bigshareonline.com/IPO_Status.html"
  };

  const handleCheck = () => {
    if (!selectedId) {
      setErrorMsg("Please select an IPO from the dropdown list.");
      shake();
      return;
    }
    const registrar = (selectedIPO as any)?.registrar || "KFintech";
    const url = REGISTRAR_URLS[registrar] || "https://ipostatus.kfintech.com";
    
    setErrorMsg(null);
    setResult(null);
    setSearched(false);

    if (Platform.OS === "web") {
      Linking.openURL(url);
    } else {
      setWebViewUrl(url);
      setWebViewVisible(true);
      Haptics.selectionAsync();
    }
  };

  const statusColor = (s: string) =>
    s === "closed" ? colors.mutedForeground : s === "live" ? colors.success : colors.warning;
  const statusBg = (s: string) =>
    s === "closed" ? colors.muted : s === "live" ? colors.successLight : colors.warningLight;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader />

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

          {/* Searchable Dropdown */}
          <Animated.View style={{ transform: [{ translateX: shakeAnim }] }}>
            <Pressable
              onPress={() => { setDropdownOpen(true); Haptics.selectionAsync(); }}
              style={[
                styles.dropdownTrigger,
                {
                  backgroundColor: colors.muted,
                  borderColor: selectedIPO ? colors.primary : colors.border,
                },
              ]}
            >
              {iposLoading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : selectedIPO ? (
                <View style={styles.dropdownSelectedInner}>
                  <View style={[styles.dropLetterBox, { backgroundColor: ((selectedIPO as any).logoColor ?? colors.primary) + "20" }]}>
                    <Text style={[styles.dropLetter, { color: (selectedIPO as any).logoColor ?? colors.primary }]}>
                      {selectedIPO.name[0]}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.dropSelectedName, { color: colors.foreground }]} numberOfLines={1}>
                      {selectedIPO.name}
                    </Text>
                  </View>
                  <View style={[styles.dropStatusChip, { backgroundColor: statusBg(selectedIPO.status) }]}>
                    <Text style={[styles.dropStatusText, { color: statusColor(selectedIPO.status) }]}>
                      {selectedIPO.status.toUpperCase()}
                    </Text>
                  </View>
                  <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
                </View>
              ) : (
                <View style={styles.dropdownSelectedInner}>
                  <Text style={[styles.dropPlaceholder, { color: colors.mutedForeground }]}>
                    Search & select IPO…
                  </Text>
                  <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
                </View>
              )}
            </Pressable>
          </Animated.View>

          {/* PAN Input */}
          <Pressable
            onPress={handleCheck}
            style={[styles.checkBtn, { backgroundColor: colors.primary }]}
          >
            <Feather name="external-link" size={16} color={colors.primaryForeground} />
            <Text style={[styles.checkBtnText, { color: colors.primaryForeground }]}>Open Allotment Portal</Text>
          </Pressable>
        </View>

        {errorMsg && (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              backgroundColor: colors.liveRedLight,
              borderColor: colors.liveRed,
              borderWidth: 1,
              borderRadius: 12,
              padding: 12,
            }}
          >
            <Feather name="alert-circle" size={18} color={colors.liveRed} />
            <Text style={{ flex: 1, fontSize: 13, fontWeight: "500", color: colors.liveRed }}>
              {errorMsg}
            </Text>
          </View>
        )}

        {/* Result Card */}
        {searched && result && (
          <Animated.View style={{ opacity: fadeResult }}>
            <View
              style={[
                styles.resultCard,
                {
                  backgroundColor: colors.card,
                  borderColor:
                    result.allotmentStatus === "allotted" ? colors.success
                    : result.allotmentStatus === "not_allotted" ? colors.liveRed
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
                        result.allotmentStatus === "allotted" ? colors.successLight
                        : result.allotmentStatus === "not_allotted" ? colors.liveRedLight
                        : colors.warningLight,
                    },
                  ]}
                >
                  <Feather
                    name={result.allotmentStatus === "allotted" ? "check-circle" : result.allotmentStatus === "not_allotted" ? "x-circle" : "clock"}
                    size={28}
                    color={result.allotmentStatus === "allotted" ? colors.success : result.allotmentStatus === "not_allotted" ? colors.liveRed : colors.warning}
                  />
                </View>
                <View style={styles.resultInfo}>
                  <Text style={[styles.resultIpoName, { color: colors.foreground }]}>{result.ipoName}</Text>
                  <Text
                    style={[
                      styles.resultStatus,
                      {
                        color: result.allotmentStatus === "allotted" ? colors.success
                          : result.allotmentStatus === "not_allotted" ? colors.liveRed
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
                    <Text style={[styles.resultStatLabel, { color: colors.mutedForeground }]}>{s.label}</Text>
                    <Text style={[styles.resultStatValue, { color: colors.foreground }]}>{s.val}</Text>
                  </View>
                ))}
              </View>

              {result.allotmentStatus === "allotted" && result.listingGain != null && result.listingGain > 0 && (
                <View style={[styles.gainBadge, { backgroundColor: colors.successLight }]}>
                  <Feather name="trending-up" size={14} color={colors.success} />
                  <Text style={[styles.gainText, { color: colors.success }]}>
                    Est. Listing Gain: +₹{result.listingGain.toLocaleString()}
                  </Text>
                </View>
              )}
              {result.allotmentStatus === "not_allotted" && result.refundAmount != null && (
                <View style={[styles.gainBadge, { backgroundColor: colors.muted }]}>
                  <Feather name="refresh-cw" size={14} color={colors.mutedForeground} />
                  <Text style={[styles.gainText, { color: colors.mutedForeground }]}>
                    Refund: ₹{result.refundAmount.toLocaleString()} (expected in 1–2 days)
                  </Text>
                </View>
              )}
            </View>
          </Animated.View>
        )}

        {/* How it works */}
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

      {/* Dropdown Modal */}
      <Modal
        visible={dropdownOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDropdownOpen(false)}
      >
        <TouchableWithoutFeedback onPress={() => { setDropdownOpen(false); setDropSearch(""); }}>
          <View style={styles.modalOverlay} />
        </TouchableWithoutFeedback>

        <View
          style={[
            styles.modalSheet,
            {
              backgroundColor: colors.card,
              paddingBottom: Platform.OS === "web" ? 24 : insets.bottom + 16,
            },
          ]}
        >
          {/* Sheet handle */}
          <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />

          <Text style={[styles.sheetTitle, { color: colors.foreground }]}>Select IPO</Text>

          {/* Search box */}
          <View style={[styles.sheetSearch, { backgroundColor: colors.muted, borderColor: colors.border }]}>
            <Feather name="search" size={16} color={colors.mutedForeground} />
            <TextInput
              style={[styles.sheetSearchInput, { color: colors.foreground }]}
              placeholder="Search IPO name…"
              placeholderTextColor={colors.mutedForeground}
              value={dropSearch}
              onChangeText={setDropSearch}
              autoFocus
            />
            {dropSearch.length > 0 && (
              <Pressable onPress={() => setDropSearch("")}>
                <Feather name="x" size={15} color={colors.mutedForeground} />
              </Pressable>
            )}
          </View>

          <FlatList
            data={filteredDropIpos}
            keyExtractor={(i) => i.id}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={{ maxHeight: 360 }}
            renderItem={({ item }) => {
              const selected = item.id === selectedId;
              return (
                <Pressable
                  onPress={() => {
                    setSelectedId(item.id);
                    setDropdownOpen(false);
                    setDropSearch("");
                    setSearched(false);
                    setResult(null);
                    Haptics.selectionAsync();
                  }}
                  style={[
                    styles.dropItem,
                    { borderBottomColor: colors.border },
                    selected && { backgroundColor: colors.secondary },
                  ]}
                >
                  <View style={[styles.dropItemLetter, { backgroundColor: ((item as any).logoColor ?? colors.primary) + "20" }]}>
                    <Text style={[styles.dropLetter, { color: (item as any).logoColor ?? colors.primary }]}>
                      {item.name[0]}
                    </Text>
                  </View>
                  <Text style={[styles.dropItemName, { color: colors.foreground }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <View style={[styles.dropStatusChip, { backgroundColor: statusBg(item.status) }]}>
                    <Text style={[styles.dropStatusText, { color: statusColor(item.status) }]}>
                      {item.status.toUpperCase()}
                    </Text>
                  </View>
                  {selected && <Feather name="check" size={15} color={colors.primary} />}
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <View style={styles.dropEmpty}>
                <Feather name="search" size={24} color={colors.mutedForeground} />
                <Text style={[styles.dropEmptyText, { color: colors.mutedForeground }]}>No IPOs found</Text>
              </View>
            }
          />
        </View>
      </Modal>

      {/* Registrar WebView Sheet Modal */}
      <Modal
        visible={webViewVisible}
        animationType="slide"
        onRequestClose={() => setWebViewVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          {/* Header Bar */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 16,
              paddingVertical: 14,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              backgroundColor: colors.card,
              paddingTop: Platform.OS === "ios" ? 54 : 14,
            }}
          >
            <Text style={{ fontSize: 16, fontWeight: "600", color: colors.foreground }}>
              {selectedIPO?.name} Lookup
            </Text>
            <Pressable
              onPress={() => setWebViewVisible(false)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: colors.muted,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: colors.foreground }}>Close</Text>
            </Pressable>
          </View>

          {/* Live WebView */}
          <WebView
            source={{ uri: webViewUrl }}
            style={{ flex: 1 }}
            startInLoadingState
            renderLoading={() => (
              <ActivityIndicator
                size="large"
                color={colors.primary}
                style={{
                  position: "absolute",
                  top: "50%",
                  left: "50%",
                  transform: [{ translateX: -12 }, { translateY: -12 }],
                }}
              />
            )}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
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

  /* Dropdown trigger */
  dropdownTrigger: {
    height: 52,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    justifyContent: "center",
    marginBottom: 16,
  },
  dropdownSelectedInner: { flexDirection: "row", alignItems: "center", gap: 10 },
  dropLetterBox: { width: 30, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  dropLetter: { fontSize: 14, fontFamily: "Inter_700Bold" },
  dropSelectedName: { fontSize: 14, fontFamily: "Inter_500Medium", flex: 1 },
  dropPlaceholder: { fontSize: 14, fontFamily: "Inter_400Regular", flex: 1 },
  dropStatusChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  dropStatusText: { fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.3 },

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
  checkBtn: { height: 50, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  checkBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  loadingDot: { width: 8, height: 8, borderRadius: 4 },

  /* Result */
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

  /* How it works */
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

  /* Modal / bottom sheet */
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  modalSheet: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 16,
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.15, shadowRadius: 20 },
      android: { elevation: 24 },
      web: { boxShadow: "0 -4px 20px rgba(0,0,0,0.15)" },
    }),
  },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 16 },
  sheetTitle: { fontSize: 16, fontFamily: "Inter_700Bold", marginBottom: 12 },
  sheetSearch: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 8,
  },
  sheetSearchInput: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular" },
  dropItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dropItemLetter: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  dropItemName: { flex: 1, fontSize: 14, fontFamily: "Inter_500Medium" },
  dropEmpty: { alignItems: "center", paddingVertical: 32, gap: 10 },
  dropEmptyText: { fontSize: 13, fontFamily: "Inter_400Regular" },
});
