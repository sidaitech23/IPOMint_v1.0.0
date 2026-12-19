import React from "react";
import { Alert, Linking, Platform, Pressable, ScrollView, Share, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { appLinks, publicHttps } from "@/constants/appLinks";

const pages: Record<string, { title: string; sections: [string, string][] }> = {
  about: { title: "About IPO Mint", sections: [
    ["IPO information in one place", "Explore Indian Mainboard and SME IPOs, offer details, subscription data, documents and available GMP observations."],
    ["Understanding the data", "Availability and freshness vary by source. Check the official offer documents before making decisions. Grey market premium is unofficial and is not a guaranteed listing price."],
  ] },
  faq: { title: "Frequently asked questions", sections: [
    ["What do Upcoming, Live and Closed mean?", "Upcoming offers have not opened. Live offers are within their application window. The Closed tab also includes listed issues. Exchange bidding hours may differ from the application window."],
    ["What is GMP?", "Grey market premium is an unofficial observation. It can change and does not guarantee profit or the listing price."],
    ["Why is a field unavailable?", "The app may not have received or verified it. An unavailable value does not mean zero, and a missing document does not mean no filing exists."],
    ["Why do some companies show initials?", "A usable logo is not available for every issuer. Some images come from data providers rather than the issuer."],
    ["Does one lot equal the minimum application?", "Not always. Check the offer-specific minimum bid quantity and investor category. The displayed one-lot value is a calculation, not an eligibility determination."],
    ["How do I report incorrect information?", "Use Contact Us and include the company name, field, observation time and official source link. Do not send passwords, OTPs or PAN details."],
  ] },
  notifications: { title: "Notification settings", sections: [["Device permissions", "Manage IPO Mint notification permission in your device settings. Allowing permission alone does not guarantee delivery of every alert."]] },
  upgrade: { title: "IPO Mint Pro", sections: [["Not available yet", "Paid plans are not available in this build. No purchase or subscription will be started from this page."]] },
  contact: { title: "Contact us", sections: [["Help us investigate", "Include your app version, device, IPO name and steps to reproduce the issue. Do not include OTPs, passwords, bank details or PAN numbers."]] },
  privacy: { title: "Privacy policy", sections: [["Privacy information", "Read the published policy to understand how your information is handled."]] },
  terms: { title: "Terms & conditions", sections: [["Terms of use", "Read the published terms before using the service."]] },
  share: { title: "Share IPO Mint", sections: [["Share the app", "Send the official app link using your device’s share menu."]] },
  rate: { title: "Rate IPO Mint", sections: [["Your feedback matters", "Open the app’s store listing to leave a review."]] },
  website: { title: "IPO Mint website", sections: [] },
};
export default function SupportPage() {
  const { page } = useLocalSearchParams<{ page: string }>();
  const key = typeof page === "string" ? page : "";
  const content = pages[key]; const c = useColors(); const insets = useSafeAreaInsets();
  const store = Platform.OS === "ios" ? appLinks.iosStore : Platform.OS === "android" ? appLinks.androidStore : appLinks.website;
  const link = key === "rate" ? store : key === "share" ? (store || appLinks.website) : key === "privacy" ? appLinks.privacy : key === "terms" ? appLinks.terms : appLinks.website;
  const configured = key === "notifications" ? Platform.OS !== "web" : key === "contact" ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(appLinks.supportEmail) : Boolean(publicHttps(link));
  const actionNeeded = ["notifications", "contact", "privacy", "terms", "share", "rate", "website"].includes(key);
  const action = async () => {
    try {
      if (key === "notifications") await Linking.openSettings();
      else if (key === "contact") await Linking.openURL(`mailto:${appLinks.supportEmail}?subject=${encodeURIComponent("IPO Mint support")}`);
      else if (key === "share") await Share.share({ message: `Explore IPO Mint: ${publicHttps(link)}` });
      else { const url = publicHttps(link); if (url) await Linking.openURL(url); }
    } catch { Alert.alert("Unable to open", "Please try again or check that a suitable app is installed."); }
  };
  return <View style={{ flex: 1, backgroundColor: c.background }}>
    <Stack.Screen options={{ title: content?.title || "Page not found", headerShown: true }} />
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24 }}>
      {(content?.sections || [["Page not found", "Return to the menu and choose an available page."]]).map(([title, body]) =>
        <View key={title} style={{ backgroundColor: c.card, padding: 18, borderRadius: 14, marginBottom: 14 }}>
          <Text accessibilityRole="header" style={{ color: c.foreground, fontSize: 18, fontWeight: "600", marginBottom: 8 }}>{title}</Text>
          <Text style={{ color: c.foreground, fontSize: 15, lineHeight: 23 }}>{body}</Text>
        </View>)}
      {actionNeeded && (configured ? <Pressable accessibilityRole="button" onPress={action} style={{ backgroundColor: c.primary, padding: 16, borderRadius: 12 }}>
        <Text style={{ color: "white", textAlign: "center", fontWeight: "600" }}>{key === "notifications" ? "Open device settings" : key === "contact" ? "Email support" : key === "share" ? "Share app" : key === "rate" ? "Open store listing" : "Open page"}</Text>
      </Pressable> : <Text style={{ color: c.mutedForeground, lineHeight: 22 }}>This option is not available in this build.</Text>)}
    </ScrollView>
  </View>;
}
