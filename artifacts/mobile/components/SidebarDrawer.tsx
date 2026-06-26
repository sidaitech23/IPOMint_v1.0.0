import { Feather, FontAwesome5 } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useEffect, useRef } from "react";
import {
  Alert,
  Animated,
  Dimensions,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useDrawer } from "@/context/DrawerContext";

const ipoMintLogo = require("@/assets/images/ipo-mint-logo.png");

const DRAWER_WIDTH = Math.min(Dimensions.get("window").width * 0.88, 340);
const APP_VERSION = "1.0.0 (1)";
const GREEN = "#16A34A";
const GREEN_DARK = "#14532D";
const GREEN_LIGHT = "#DCFCE7";

const SOCIAL_LINKS: { icon: string; color: string; url: string }[] = [
  { icon: "facebook", color: "#1877F2", url: "https://facebook.com" },
  { icon: "instagram", color: "#E1306C", url: "https://instagram.com" },
  { icon: "twitter", color: "#000000", url: "https://x.com" },
  { icon: "telegram", color: "#2AABEE", url: "https://telegram.org" },
  { icon: "whatsapp", color: "#25D366", url: "https://whatsapp.com" },
];

type MenuAction =
  | "home"
  | "upgrade"
  | "faq"
  | "settings"
  | "contact"
  | "share"
  | "privacy"
  | "terms"
  | "logout";

interface MenuItem {
  icon: string;
  label: string;
  action: MenuAction;
  danger?: boolean;
  highlight?: boolean;
}

interface Section {
  title: string;
  items: MenuItem[];
}

const SECTIONS: Section[] = [
  {
    title: "Share",
    items: [
      { icon: "share-2", label: "Share App", action: "share" },
    ],
  },
  {
    title: "Help & Support",
    items: [
      { icon: "message-square", label: "Contact Us", action: "contact" },
      { icon: "help-circle", label: "FAQs", action: "faq" },
      { icon: "file-text", label: "Terms & Conditions", action: "terms" },
      { icon: "shield", label: "Privacy Policy", action: "privacy" },
    ],
  },
  {
    title: "Account",
    items: [
      { icon: "settings", label: "Settings", action: "settings" },
      { icon: "log-out", label: "Logout", action: "logout", danger: true },
    ],
  },
];

export function SidebarDrawer() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isOpen, closeDrawer } = useDrawer();

  const translateX = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const visible = useRef(false);
  const [mounted, setMounted] = React.useState(false);

  useEffect(() => {
    if (isOpen && !visible.current) {
      visible.current = true;
      setMounted(true);
      Animated.parallel([
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
          damping: 22,
          stiffness: 220,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (!isOpen && visible.current) {
      Animated.parallel([
        Animated.timing(translateX, {
          toValue: -DRAWER_WIDTH,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start(() => {
        visible.current = false;
        setMounted(false);
      });
    }
  }, [isOpen]);

  const handleAction = (action: MenuAction) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    closeDrawer();
    switch (action) {
      case "home":
        setTimeout(() => router.push("/(tabs)"), 250);
        break;
      case "upgrade":
        Alert.alert("IPO Mint Pro", "Premium features coming soon!", [{ text: "OK" }]);
        break;
      case "share":
        Share.share({
          message: "Track Indian IPOs with IPO Mint: https://ipomint.app",
          url: "https://ipomint.app",
        }).catch(() => {});
        break;
      case "privacy":
        Linking.openURL("https://ipomint.app/privacy").catch(() => {});
        break;
      case "terms":
        Linking.openURL("https://ipomint.app/terms").catch(() => {});
        break;
      case "contact":
        Linking.openURL("mailto:support@ipomint.app").catch(() => {});
        break;
      default:
        Alert.alert("Coming Soon", "This feature will be available in the next update.", [
          { text: "OK" },
        ]);
    }
  };

  if (!mounted) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <TouchableWithoutFeedback onPress={closeDrawer}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]} />
      </TouchableWithoutFeedback>

      <Animated.View
        style={[
          styles.drawer,
          {
            width: DRAWER_WIDTH,
            backgroundColor: colors.background,
            paddingBottom: insets.bottom,
            transform: [{ translateX }],
          },
        ]}
      >
        {/* Green premium header */}
        <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
          <View style={styles.headerLogoBox}>
            <Image source={ipoMintLogo} style={styles.headerLogo} resizeMode="contain" />
          </View>
          <Text style={styles.headerTagline}>India's IPO Intelligence Platform</Text>
          <Pressable
            style={styles.upgradePill}
            onPress={() => {
              closeDrawer();
              Alert.alert("IPO Mint Pro", "Premium features coming soon!", [{ text: "OK" }]);
            }}
          >
            <Feather name="star" size={13} color={GREEN} />
            <Text style={styles.upgradePillText}>Upgrade to Pro 👑</Text>
          </Pressable>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          {/* Mainboard shortcut — single pill row */}
          <Pressable
            style={({ pressed }) => [
              styles.homeRow,
              { backgroundColor: pressed ? GREEN_LIGHT : "#fff" },
            ]}
            onPress={() => handleAction("home")}
          >
            <View style={[styles.iconCircle, { backgroundColor: GREEN_LIGHT }]}>
              <Feather name="home" size={18} color={GREEN} />
            </View>
            <Text style={[styles.homeLabel, { color: GREEN_DARK }]}>Mainboard</Text>
            <Feather name="chevron-right" size={18} color={GREEN} />
          </Pressable>

          {/* Sectioned cards */}
          {SECTIONS.map((section) => (
            <View key={section.title} style={styles.sectionBlock}>
              {/* Section header with green left border */}
              <View style={styles.sectionHeader}>
                <View style={styles.sectionAccent} />
                <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                  {section.title}
                </Text>
              </View>

              {/* White card */}
              <View style={[styles.card, { backgroundColor: "#fff", borderColor: colors.border }]}>
                {section.items.map((item, idx) => (
                  <React.Fragment key={item.action}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.row,
                        { backgroundColor: pressed ? colors.muted : "transparent" },
                      ]}
                      onPress={() => handleAction(item.action)}
                    >
                      <View
                        style={[
                          styles.iconCircle,
                          {
                            backgroundColor: item.danger
                              ? "#FEF2F2"
                              : colors.muted,
                          },
                        ]}
                      >
                        <Feather
                          name={item.icon as never}
                          size={17}
                          color={item.danger ? "#EF4444" : colors.mutedForeground}
                        />
                      </View>
                      <Text
                        style={[
                          styles.rowLabel,
                          {
                            color: item.danger ? "#EF4444" : colors.foreground,
                            fontFamily: item.danger
                              ? "Inter_500Medium"
                              : "Inter_400Regular",
                          },
                        ]}
                      >
                        {item.label}
                      </Text>
                      <Feather
                        name="chevron-right"
                        size={17}
                        color={item.danger ? "#EF4444" : colors.mutedForeground}
                      />
                    </Pressable>
                    {idx < section.items.length - 1 && (
                      <View style={[styles.divider, { backgroundColor: colors.border }]} />
                    )}
                  </React.Fragment>
                ))}
              </View>
            </View>
          ))}

          {/* Social links */}
          <View style={styles.socialRow}>
            {SOCIAL_LINKS.map((s) => (
              <Pressable
                key={s.icon}
                onPress={() => Linking.openURL(s.url).catch(() => {})}
                style={[styles.socialBtn, { backgroundColor: s.color }]}
              >
                <FontAwesome5 name={s.icon} size={15} color="#fff" />
              </Pressable>
            ))}
          </View>

          <Text style={[styles.version, { color: colors.mutedForeground }]}>
            App Ver: {APP_VERSION}
          </Text>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  drawer: {
    position: "absolute",
    top: 0,
    left: 0,
    bottom: 0,
    shadowColor: "#000",
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 20,
  },
  header: {
    backgroundColor: GREEN,
    paddingHorizontal: 20,
    paddingBottom: 20,
    gap: 8,
  },
  headerLogoBox: {
    backgroundColor: "rgba(255,255,255,0.18)",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignSelf: "flex-start",
  },
  headerLogo: {
    height: 30,
    width: 104,
  },
  headerTagline: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.85)",
  },
  upgradePill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fff",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginTop: 2,
  },
  upgradePillText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: GREEN_DARK,
  },
  scroll: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 28,
    gap: 0,
  },
  homeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: GREEN_LIGHT,
  },
  homeLabel: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  sectionBlock: {
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  sectionAccent: {
    width: 4,
    height: 20,
    borderRadius: 2,
    backgroundColor: GREEN,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  rowLabel: {
    flex: 1,
    fontSize: 14,
  },
  divider: {
    height: 1,
    marginLeft: 62,
  },
  socialRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
    marginBottom: 12,
    justifyContent: "center",
  },
  socialBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  version: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
  },
});
