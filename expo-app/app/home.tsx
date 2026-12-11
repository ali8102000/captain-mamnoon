import { useState, useEffect, useCallback } from "react";
import Constants from "expo-constants";
import { useRef } from "react";
import { Animated, Easing, PanResponder } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import {
  View,
  Text,
  Dimensions,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Alert,
  Linking,
  Image,
  Vibration,
} from "react-native";
import { supabase } from "@/lib/supabase";
import { APP_VARIANT } from "@/lib/app-variant";
import { useAuth } from "@/lib/auth-context";
import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { getFreshProviderLocation, startProviderPresenceBackgroundLocation, stopProviderPresenceBackgroundLocation } from "@/lib/background-location";
import { ActiveCustomerRequestBanner } from "@/components/active-customer-request-banner";
import { palette, radius, space } from "@/styles/theme";
import { Image as ExpoImage } from "expo-image";
import { useCompanyBranding } from "@/lib/company-branding";
import { NotificationsBell } from "@/components/notifications-bell";
import { useThemePreference } from "@/lib/theme-preference";
import Svg, { Circle, Path } from "react-native-svg";
import { HomeCategoryCarousel } from "@/components/home-category-carousel";
import { ServiceIconPanorama } from "@/components/service-icon-panorama";
import { HomeCampaignPopups } from "@/components/home-campaign-popups";
import { ProviderMissions } from "@/components/provider-missions";
import MapView, { PROVIDER_GOOGLE } from "react-native-maps";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ProviderLocationMarker } from "@/components/provider-location-marker";
import { PowerStatusSwitch } from "@/components/power-status-switch";

const HOME_GRID_GAP = 12;

type IncomingRequest = {
  id: string;
  type: string;
  price_estimate: number | null;
  customer_price?: number | null;
  customer_payable?: number | null;
  vehicle_category?: string | null;
  vehicle_type?: string | null;
  pickup_text?: string | null;
  dest_text?: string | null;
  distance_km?: number | null;
  urgency_multiplier?: number | null;
  service_urgency_enabled?: boolean;
  large_vehicle_urgency_enabled?: boolean;
  taxi_urgency_enabled?: boolean;
  taxi_urgency_percent?: number;
  my_offer?: { expires_at: string; sent_at: string; distance_km: number | null };
};

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { user, profile, roles, activeRole, loading: authLoading } = useAuth();
  const selectedRole = activeRole && roles.includes(activeRole)
    ? activeRole
    : roles.includes(APP_VARIANT) ? APP_VARIANT : roles[0] || APP_VARIANT;
  const { resolved: resolvedTheme, setMode } = useThemePreference();
  const { companyName, logoUrl: companyLogoUrl, welcomeMessage, homeVisualUrl, homeVisualAnimated, homeVisualEnabled, homeVisualWidthPx, homeVisualHeightPx, homeVisualPosition, homeVisualLinkUrl } = useCompanyBranding();

  const [available, setAvailable] = useState(false);
  const [availabilitySaving, setAvailabilitySaving] = useState(false);
  const [verified, setVerified] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState("pending");
  const [providerVehicleType, setProviderVehicleType] = useState<"kia_cargo" | "kia_passenger" | "bus" | null>(null);
  const [incoming, setIncoming] = useState<IncomingRequest[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 5 || hour >= 18) return "مساء الخير";
    if (hour < 12) return "صباح الخير";
    return "نهارك سعيد";
  })();
  const roleTitle = selectedRole === "large_driver"
    ? "سائق سيارات كبيرة 🚚"
    : selectedRole === "driver"
      ? "كابتن تكسي 🚗"
      : selectedRole === "worker"
        ? "فني خدمات 🛠️"
        : "زبون 👤";

  // Deep links must not bypass the approval gate enforced at app startup.
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/auth");
      return;
    }
    const staff = roles.some((role) => ["admin", "super_admin", "support", "finance", "moderator"].includes(role));
    if (staff || APP_VARIANT === "customer") return;
    if (APP_VARIANT === "worker" && !roles.includes("worker")) {
      router.replace("/onboarding/worker");
    } else if (APP_VARIANT === "driver" && !roles.includes("driver")) {
      router.replace({ pathname: "/onboarding/driver", params: { providerType: "driver" } });
    } else if (APP_VARIANT === "large_driver" && !roles.includes("large_driver")) {
      router.replace({ pathname: "/onboarding/driver", params: { providerType: "large_driver" } });
    }
  }, [authLoading, user?.id, roles]);

  const loadIncoming = useCallback(async () => {
    if (!user || (selectedRole !== "driver" && selectedRole !== "large_driver" && selectedRole !== "worker")) {
      setIncoming((current) => current.length ? [] : current);
      return;
    }
    const isDriver = selectedRole === "driver" || selectedRole === "large_driver";
    let offerQuery = (supabase as any)
      .from("request_offers")
      .select("request_id, expires_at, sent_at, distance_km")
      .eq("provider_id", user.id)
      .eq("provider_role", selectedRole);
    // Large-vehicle requests remain visible while the customer request is
    // still open, even after dispatch marks the short offer timer as expired.
    // Providers can still accept the customer's fare or submit a fresh bid.
    if (selectedRole === "large_driver") {
      offerQuery = offerQuery.in("status", ["pending", "expired", "rejected"]);
    } else {
      offerQuery = offerQuery.eq("status", "pending").gt("expires_at", new Date().toISOString());
    }
    const { data: offerRows, error: offersError } = await offerQuery;
    if (offersError) {
      console.warn("[incoming-requests] Offer lookup failed:", offersError.message);
      setIncoming((current) => current.length ? [] : current);
      return;
    }
    const requestIds = [...new Set((offerRows ?? []).map((row: { request_id: string }) => row.request_id))];
    if (requestIds.length === 0) {
      setIncoming((current) => current.length ? [] : current);
      return;
    }
    const { data, error } = await (supabase as any)
      .from("service_requests")
      .select("id, type, pickup_text, dest_text, distance_km, price_estimate, customer_payable, customer_price, vehicle_category, vehicle_type, urgency_multiplier, service_urgency_enabled, large_vehicle_urgency_enabled, taxi_urgency_enabled, taxi_urgency_percent")
      .in("id", requestIds)
      .eq("type", isDriver ? "taxi" : "service")
      .eq("provider_role", selectedRole)
      .in("status", ["pending", "searching"])
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) {
      console.warn("[incoming-requests] Request lookup failed:", error.message);
      setIncoming((current) => current.length ? [] : current);
      return;
    }
    const offerByRequest = new Map((offerRows ?? []).map((offer: any) => [offer.request_id, offer]));
    const nextIncoming = (data ?? []).map((request: any) => ({
      ...request,
      my_offer: offerByRequest.get(request.id) ?? null,
    })) as IncomingRequest[];
    setIncoming((current) => JSON.stringify(current) === JSON.stringify(nextIncoming) ? current : nextIncoming);
  }, [selectedRole, user]);

  useEffect(() => {
    const isProvider = selectedRole === "driver" || selectedRole === "large_driver" || selectedRole === "worker";
    if (!user || !isProvider) {
      setIncoming((current) => current.length ? [] : current);
      return;
    }
    // Native Android fallback: poll only on provider dashboards. Customer
    // home screens do not need an offer timer or repeated empty-state updates.
    void loadIncoming();
    const refreshTimer = setInterval(() => { void loadIncoming(); }, 5_000);
    return () => clearInterval(refreshTimer);
  }, [loadIncoming, selectedRole, user]);

  useEffect(() => {
    if (!user || (selectedRole !== "driver" && selectedRole !== "large_driver" && selectedRole !== "worker")) {
      setAvailable(false);
      setVerified(false);
      setVerificationStatus("pending");
      setProviderVehicleType(null);
      return;
    }
    const table = selectedRole === "large_driver" ? "naqil_profiles" : selectedRole === "driver" ? "driver_profiles" : "worker_profiles";
    // worker_profiles does not contain vehicle_type; requesting that missing
    // column makes the whole profile query fail and leaves technicians offline.
    const profileColumns = selectedRole === "worker"
      ? "available, status"
      : "available, status, vehicle_type";
    // Verification is role-specific: an approved large-driver account must
    // not be blocked by a separate pending worker verification on the same user.
    // provider_verifications is the authoritative per-role review record; the
    // profile status remains a compatibility fallback for legacy accounts.
    Promise.all([
      (supabase as any)
        .from(table)
        .select(profileColumns)
        .eq("user_id", user.id)
        .maybeSingle(),
      (supabase as any)
        .from("provider_verifications")
        .select("status")
        .eq("user_id", user.id)
        .eq("provider_type", selectedRole)
        .maybeSingle(),
    ]).then(([profileResult, verificationResult]) => {
      if (profileResult.error && verificationResult.error) {
        console.warn("[provider-verification] Could not load role status:", profileResult.error, verificationResult.error);
        Alert.alert("تعذر تحميل الحالة", "تحقق من اتصال الإنترنت ثم حدّث الصفحة.");
        return;
      }
      if (profileResult.error) console.warn("[provider-verification] Profile status lookup failed:", profileResult.error);
      if (verificationResult.error) console.warn("[provider-verification] Role verification lookup failed:", verificationResult.error);
      const profileStatus = String(profileResult.data?.status ?? "");
      const roleVerificationStatus = String(verificationResult.data?.status ?? "");
      const status = roleVerificationStatus || profileStatus || "pending";
      const isApproved = roleVerificationStatus
        ? roleVerificationStatus === "approved"
        : profileStatus === "approved";
      setAvailable(Boolean(profileResult.data?.available));
      const savedVehicleType = selectedRole === "worker" ? null : profileResult.data?.vehicle_type;
      setProviderVehicleType(savedVehicleType === "kia_cargo" || savedVehicleType === "kia_passenger" || savedVehicleType === "bus" ? savedVehicleType : null);
      setVerified(isApproved);
      setVerificationStatus(status);
    });
  }, [selectedRole, user]);

  useEffect(() => {
    if (!user || !verified || !available || (selectedRole !== "driver" && selectedRole !== "large_driver" && selectedRole !== "worker")) {
      void stopProviderPresenceBackgroundLocation().catch((stopError) => {
        console.warn("[Mamnoon] could not stop inactive provider background location:", stopError);
      });
      return;
    }
    const userId = user.id;
    let mounted = true;
    let loadedIncoming = false;
    let presenceFailureHandled = false;
    let subscription: Location.LocationSubscription | null = null;
    const table = selectedRole === "large_driver" ? "naqil_profiles" : selectedRole === "driver" ? "driver_profiles" : "worker_profiles";

    async function publishPresence(location: Location.LocationObject) {
      if (!mounted || !user) return;
      const accuracy = location.coords.accuracy;
      // Keep the last good server position instead of replacing it with a weak GPS fix.
      if (!Number.isFinite(accuracy) || Number(accuracy) > 100) return;
      const presencePayload = {
        user_id: userId,
        role: selectedRole,
        lat: location.coords.latitude,
        lng: location.coords.longitude,
        heading:
          location.coords.heading != null &&
          Number.isFinite(location.coords.heading) &&
          location.coords.heading >= 0 &&
          location.coords.heading <= 360
            ? location.coords.heading
            : null,
        accuracy_m: accuracy,
        updated_at: new Date(location.timestamp).toISOString(),
      };
      // Preserve the database-owned in_trip state while refreshing GPS.
      const { data: currentPresence, error: presenceReadError } = await (supabase as any)
        .from("provider_presence_roles")
        .select("status")
        .eq("user_id", userId)
        .eq("role", selectedRole)
        .maybeSingle();
      if (presenceReadError) throw presenceReadError;
      let presenceStatus = currentPresence?.status as string | null;
      if (!presenceStatus) {
        const { data: activeRequest, error: activeRequestError } = await (supabase as any)
          .from("service_requests")
          .select("id")
          .eq("provider_id", userId)
          .eq("provider_role", selectedRole)
          .in("status", ["accepted", "in_progress"])
          .limit(1)
          .maybeSingle();
        if (activeRequestError) throw activeRequestError;
        let hasActiveTrip = Boolean(activeRequest);
        if (!hasActiveTrip && selectedRole === "worker") {
          const { data: memberships, error: membershipError } = await (supabase as any)
            .from("service_request_providers")
            .select("request_id")
            .eq("provider_id", userId)
            .limit(50);
          if (membershipError) throw membershipError;
          const requestIds = (memberships ?? []).map((item: { request_id: string }) => item.request_id);
          if (requestIds.length) {
            const { data: activeTeamRequest, error: teamRequestError } = await (supabase as any)
              .from("service_requests")
              .select("id")
              .in("id", requestIds)
              .in("status", ["accepted", "in_progress"])
              .limit(1)
              .maybeSingle();
            if (teamRequestError) throw teamRequestError;
            hasActiveTrip = Boolean(activeTeamRequest);
          }
        }
        presenceStatus = hasActiveTrip ? "in_trip" : "online";
      }
      const { error } = await (supabase as any).from("provider_presence_roles").upsert(
        { ...presencePayload, status: presenceStatus },
        { onConflict: "user_id,role" },
      );
      if (error) throw error;
      if (mounted && !loadedIncoming) {
        loadedIncoming = true;
        void loadIncoming();
      }
    }

    async function failPresence(presenceError: unknown) {
      if (!mounted || presenceFailureHandled) return;
      presenceFailureHandled = true;
      console.warn("[Mamnoon provider presence] startup/update failed:", presenceError);
      await stopProviderPresenceBackgroundLocation().catch(() => undefined);
      await (supabase as any).from(table).update({ available: false }).eq("user_id", userId);
      await (supabase as any).from("provider_presence_roles").update({ status: "offline" }).eq("user_id", userId).eq("role", selectedRole);
      if (!mounted) return;
      const code = presenceError instanceof Error ? presenceError.message : "";
      const message =
        code.includes("provider_wallet_debt_limit_reached")
          ? "وصل رصيد محفظتك إلى الحد الأدنى -5,000 د.ع. اشحن المحفظة حتى تفعّل استقبال الطلبات من جديد."
          : code === "foreground_location_denied"
          ? "اسمح لممنون باستخدام موقعك أثناء استعمال التطبيق حتى تستقبل الطلبات."
          : code === "background_location_denied"
            ? "حتى يستمر استقبال الطلبات إذا صغّرت التطبيق، فعّل إذن الموقع «السماح طوال الوقت» من إعدادات ممنون، ثم ارجع وشغّل الاستقبال."
            : code === "location_services_disabled"
            ? "خدمات الموقع مطفّية. شغّل GPS من إعدادات الهاتف وحاول مرة ثانية."
            : code === "location_fix_unavailable"
              ? "ما حصلنا إشارة موقع كافية. اطلع لمكان مفتوح وخلي GPS شغال ثم حاول مرة ثانية."
              : "تعذر حفظ موقعك أو تشغيل تحديثاته. تحقق من الإنترنت وأذونات الموقع وحاول مرة ثانية.";
      Alert.alert("مشاركة الموقع مطلوبة", message);
      setAvailable(false);
    }

    async function startPresence() {
      // Require a fresh GPS fix and a running Android background service
      // before publishing the provider as online and dispatchable.
      const first = await getFreshProviderLocation();
      const backgroundTrackingEnabled = await startProviderPresenceBackgroundLocation({
        userId,
        role: selectedRole as "driver" | "large_driver" | "worker",
      }).catch((error) => {
        console.warn("[Mamnoon] background presence could not start:", error);
        return false;
      });
      if (!backgroundTrackingEnabled) throw new Error("background_location_denied");

      await publishPresence(first);
      if (!mounted) return;

      try {
        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 15000, distanceInterval: 20 },
          (location) => {
            void publishPresence(location).catch((error) => void failPresence(error));
          },
        );
      } catch (watchError) {
        if (!backgroundTrackingEnabled) throw watchError;
        console.warn("[Mamnoon] foreground watcher unavailable; background task remains active:", watchError);
      }

      if (!backgroundTrackingEnabled && mounted) {
        Alert.alert(
          "الاستقبال يعمل والتطبيق مفتوح",
          "موقعك يتحدث ما دام ممنون مفتوحاً. للسماح باستمرار الاستقبال بعد تصغير التطبيق، فعّل إذن الموقع في الخلفية من إعدادات الهاتف.",
        );
      }
    }

    void startPresence().catch((presenceError) => void failPresence(presenceError));

    return () => {
      mounted = false;
      subscription?.remove();
    };
  }, [selectedRole, available, verified, user, loadIncoming]);

  async function toggleAvailable() {
    if (!user || availabilitySaving || (selectedRole !== "driver" && selectedRole !== "large_driver" && selectedRole !== "worker")) return;
    if (!verified) {
      Alert.alert("الحساب بانتظار التوثيق", "لن تستقبل طلبات حتى تراجع الإدارة بياناتك وتفعّل حسابك.");
      return;
    }
    const previous = available;
    const next = !previous;
    const table = selectedRole === "large_driver" ? "naqil_profiles" : selectedRole === "driver" ? "driver_profiles" : "worker_profiles";
    setAvailabilitySaving(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    Vibration.vibrate(35);
    try {
      if (next) {
        const { data: walletData, error: walletError } = await (supabase as any).rpc("get_my_account_wallet");
        if (walletError) {
          Alert.alert("تعذر التحقق من المحفظة", "ما نكدر نشغّل استقبال الطلبات قبل ما نتأكد من رصيدك. حاول مرة ثانية.");
          return;
        }
        const currentWalletBalance = Number(walletData?.wallet?.balance_iqd);
        if (!Number.isFinite(currentWalletBalance)) {
          Alert.alert("المحفظة غير متاحة", "تعذر قراءة رصيدك الحقيقي. حاول بعد قليل.");
          return;
        }
        if (currentWalletBalance <= -5000) {
          Alert.alert("استقبال الطلبات متوقف", "وصل رصيدك إلى -5,000 دينار. اشحن محفظتك حتى تقدر تستقبل طلبات جديدة.");
          return;
        }
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== "granted") {
          Alert.alert("إذن الموقع مطلوب", "اسمح لممنون باستخدام موقعك أثناء استعمال التطبيق قبل استقبال الطلبات.");
          return;
        }
        const location = await getFreshProviderLocation();
        const accuracy = location.coords.accuracy;
        const { error: presenceError } = await (supabase as any).from("provider_presence_roles").upsert(
          {
            user_id: user.id,
            role: selectedRole,
            status: "online",
            lat: location.coords.latitude,
            lng: location.coords.longitude,
            heading:
              location.coords.heading != null &&
              Number.isFinite(location.coords.heading) &&
              location.coords.heading >= 0 &&
              location.coords.heading <= 360
                ? location.coords.heading
                : null,
            accuracy_m: accuracy,
            updated_at: new Date(location.timestamp).toISOString(),
          },
          { onConflict: "user_id,role" },
        );
        if (presenceError) throw presenceError;
      }

      // Do not show the provider as available until a fresh location is saved successfully.
      const { error } = await (supabase as any).from(table).update({ available: next }).eq("user_id", user.id);
      if (error) throw error;
      setAvailable(next);
      await (supabase as any).from("provider_presence_roles").update({ status: next ? "online" : "offline" }).eq("user_id", user.id).eq("role", selectedRole);
      if (!next) {
        await stopProviderPresenceBackgroundLocation().catch((stopError) => {
          console.warn("[Mamnoon] could not stop provider background location:", stopError);
        });
      }
      void Haptics.notificationAsync(next ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    } catch (error) {
      setAvailable(previous);
      const code = error instanceof Error ? error.message : String((error as any)?.message ?? "");
      const message =
        code.includes("provider_wallet_debt_limit_reached")
          ? "وصل رصيد محفظتك إلى الحد الأدنى -5,000 د.ع. اشحن المحفظة حتى تفعّل استقبال الطلبات من جديد."
          : code.includes("provider_wallet_commission_unaffordable")
            ? "رصيد محفظتك ما يكفي لعمولة هذا الطلب. اشحن المحفظة حتى تستقبل طلبات أكثر."
            : code === "foreground_location_denied"
          ? "اسمح لممنون باستخدام موقعك أثناء استعمال التطبيق."
          : code === "location_services_disabled"
            ? "شغّل GPS وخدمات الموقع من إعدادات الهاتف ثم حاول مرة ثانية."
            : code === "location_fix_unavailable"
              ? "إشارة GPS ضعيفة حالياً. اطلع لمكان مفتوح وحاول مرة ثانية."
              : error instanceof Error && error.message
                ? error.message
                : "تعذر تحديث الحالة. تحقق من الإنترنت وحاول مرة ثانية.";
      Alert.alert("تعذر تشغيل استقبال الطلبات", message);
    } finally {
      setAvailabilitySaving(false);
    }
  }

  const onRefresh = async () => {
    setRefreshing(true);
    await loadIncoming();
    setRefreshing(false);
  };

  const isProviderRole = selectedRole === "driver" || selectedRole === "large_driver" || selectedRole === "worker";
  if (isProviderRole) {
    return (
      <ProviderHome
        role={selectedRole}
        vehicleType={providerVehicleType}
        profile={profile}
        userId={user?.id ?? null}
        available={available}
        availabilitySaving={availabilitySaving}
        verified={verified}
        toggleAvailable={toggleAvailable}
        incoming={incoming}
      />
    );
  }

  return (
    <View style={styles.container}>
      {roles.includes("super_admin") && (
        <TouchableOpacity onPress={() => router.push("/admin")} activeOpacity={0.88} accessibilityRole="button" accessibilityLabel="لوحة الإدارة">
          <LinearGradient
            colors={["#F4C95D", "#E9AB2B", "#C58B18"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ marginHorizontal: 18, marginBottom: 10, borderRadius: 18, padding: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#392707", fontSize: 12, fontWeight: "900", textAlign: "right", flexShrink: 1 }}>{`إدارة ${companyName}`}</Text>
              <Text style={{ color: "#513B13", fontSize: 10, fontWeight: "700", marginTop: 3, textAlign: "right" }}>اعتماد السائقين والفنيين · حظر الحسابات · توزيع الخصومات · الدعم</Text>
            </View>
            <View style={{ backgroundColor: "rgba(57,39,7,0.12)", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginLeft: 12 }}>
              <Text style={{ color: "#392707", fontSize: 11, fontWeight: "900" }}>لوحة الإدارة ←</Text>
            </View>
          </LinearGradient>
        </TouchableOpacity>
      )}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <View style={styles.headerGreetingRow}>
            <Text style={styles.headerEyebrow}>{greeting}</Text>
            <View style={styles.roleBadge}>
              <Text style={styles.roleBadgeText}>{roleTitle}</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {companyLogoUrl ? <Image source={{ uri: companyLogoUrl }} style={{ width: 34, height: 34, borderRadius: 9, backgroundColor: "#FFFFFF" }} resizeMode="contain" /> : null}
            <Text style={styles.greeting}>{profile?.full_name?.split(" ")[0] || "صديقنا"} 👋</Text>
          </View>
          <Text style={{ color: palette.muted, fontSize: 13, textAlign: "right", marginTop: 6, lineHeight: 22, flexWrap: "wrap", includeFontPadding: false }}>{welcomeMessage}</Text>
          
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={() => void setMode(resolvedTheme === "dark" ? "light" : "dark")} accessibilityRole="button" accessibilityLabel="تبديل الوضع" style={styles.themeToggle}>
            <HomeGlyph name={resolvedTheme === "dark" ? "sun" : "moon"} color={palette.ink} size={20} />
          </TouchableOpacity>
          <NotificationsBell />
        </View>
      </View>

      <ActiveCustomerRequestBanner />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: (selectedRole === "customer" ? 120 : 170) + insets.bottom }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {selectedRole === "customer" ? (
          <>
            <HomeCampaignPopups userId={user?.id ?? null} />
            <CustomerHome userId={user?.id ?? null} homeVisualUrl={homeVisualUrl} homeVisualAnimated={homeVisualAnimated} homeVisualEnabled={homeVisualEnabled} homeVisualWidthPx={homeVisualWidthPx} homeVisualHeightPx={homeVisualHeightPx} homeVisualPosition={homeVisualPosition} homeVisualLinkUrl={homeVisualLinkUrl} />
          </>
        ) : (
          <LegacyProviderHome
            available={available}
            availabilitySaving={availabilitySaving}
            verified={verified}
            verificationStatus={verificationStatus}
            companyName={companyName}
            toggleAvailable={toggleAvailable}
            incoming={incoming}
          />
        )}
      </ScrollView>
      {selectedRole !== "customer" && (
        <ProviderAvailabilityDock
          available={available}
          availabilitySaving={availabilitySaving}
          verified={verified}
          toggleAvailable={toggleAvailable}
        />
      )}
    </View>
  );
}

type HomeGlyphName = "car" | "wrench" | "clock" | "shield" | "zap" | "arrow" | "sun" | "moon";

function HomeGlyph({ name, color, size = 22 }: { name: HomeGlyphName; color: string; size?: number }) {
  const common = { stroke: color, strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" as const };
  if (name === "car") return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...common} d="M5 17h14l1.3-5.3a2 2 0 0 0-1.9-2.5H5.6a2 2 0 0 0-1.9 2.5L5 17Z" />
      <Path {...common} d="M5 12h14M7 17v2m10-2v2M7 9l1-3h8l1 3" />
      <Circle {...common} cx="7.5" cy="16.5" r="1.2" />
      <Circle {...common} cx="16.5" cy="16.5" r="1.2" />
    </Svg>
  );
  if (name === "wrench") return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...common} d="M14.7 6.3a5 5 0 0 0-6.6 6.6l-5.2 5.2a2 2 0 0 0 2.8 2.8l5.2-5.2a5 5 0 0 0 6.6-6.6l-3 3-3-3 3.2-2.8Z" />
    </Svg>
  );
  if (name === "sun") return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle {...common} cx="12" cy="12" r="4" />
      <Path {...common} d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
    </Svg>
  );
  if (name === "moon") return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...common} d="M20.985 12.486A9 9 0 1 1 11.514 3.015a7 7 0 0 0 9.471 9.471Z" />
    </Svg>
  );
  if (name === "clock") return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle {...common} cx="12" cy="12" r="9" />
      <Path {...common} d="M12 7v5l3.5 2" />
    </Svg>
  );
  if (name === "shield") return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...common} d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
      <Path {...common} d="m9 12 2 2 4-4" />
    </Svg>
  );
  if (name === "zap") return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...common} d="m13 2-3 8h7l-6 12 2-9H6l7-11Z" />
    </Svg>
  );
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...common} d="M17 17 7 7M7 7v10h10" />
    </Svg>
  );
}

function CustomerHome({ userId, homeVisualUrl, homeVisualAnimated, homeVisualEnabled, homeVisualWidthPx, homeVisualHeightPx, homeVisualPosition, homeVisualLinkUrl }: { userId: string | null; homeVisualUrl: string | null; homeVisualAnimated: boolean; homeVisualEnabled: boolean; homeVisualWidthPx: number; homeVisualHeightPx: number; homeVisualPosition: string; homeVisualLinkUrl: string }) {
  const [visuals, setVisuals] = useState<Record<string, any>>({});
  const [topBanners, setTopBanners] = useState<any[]>([]);
  const [topBannerIndex, setTopBannerIndex] = useState(0);
  const [activeBannerCampaignId, setActiveBannerCampaignId] = useState<string | null>(null);
  const topBanner = topBanners[topBannerIndex] ?? null;
  const suppressTopBannerPress = useRef(false);
  const topBannerCount = useRef(0);
  topBannerCount.current = topBanners.length;
  const topBannerSwipeResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 24 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
    onPanResponderRelease: (_, gesture) => {
      if (topBannerCount.current < 2 || Math.abs(gesture.dx) < 38) return;
      suppressTopBannerPress.current = true;
      setTopBannerIndex((value) => (value + (gesture.dx < 0 ? 1 : -1) + topBannerCount.current) % topBannerCount.current);
      setTimeout(() => { suppressTopBannerPress.current = false; }, 350);
    },
  })).current;
  const gridLayout = visuals.home_customer_grid_layout || {};
  const gridGap = Math.max(4, Math.min(28, Number(gridLayout.grid_gap_px) || HOME_GRID_GAP));
  const firstRowHeight = Math.max(100, Math.min(260, Number(gridLayout.first_row_height_px) || 145));
  const secondRowHeight = Math.max(120, Math.min(300, Number(gridLayout.second_row_height_px) || 188));
  const carouselHeight = Math.max(120, Math.min(300, Number(gridLayout.carousel_height_px) || secondRowHeight));
  const wideRatio = Math.max(1.4, Math.min(2.8, Number(gridLayout.wide_column_ratio) || 2));
  const gridRadius = Math.max(8, Math.min(32, Number(gridLayout.card_radius_px) || 20));
  const availableGridWidth = Dimensions.get("window").width - 24;
  const wideCardWidth = (availableGridWidth - gridGap) * wideRatio / (wideRatio + 1);
  const narrowCardWidth = availableGridWidth - gridGap - wideCardWidth;
  const bannerMotion = useRef(new Animated.Value(0)).current;
  const [largeVehicleCardHeight, setLargeVehicleCardHeight] = useState(188);
  useEffect(() => {
    bannerMotion.setValue(0);
    const seconds = Math.max(1, Math.min(60, Number(topBanner?.scroll_speed) || 5));
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(bannerMotion, { toValue: 1, duration: seconds * 1000, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
      Animated.timing(bannerMotion, { toValue: 0, duration: seconds * 1000, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [bannerMotion, topBanner?.id, topBanner?.scroll_speed, topBanner?.motion_style, topBanner?.motion_direction]);
  useEffect(() => {
    let active = true;
    (supabase as any).from("app_ui_elements_public")
      .select("element_key,published_config,title,subtitle,sort_order")
      .then(({ data, error }: any) => {
        if (!active || error) return;
        const next: Record<string, any> = {};
        for (const item of data ?? []) next[item.element_key] = { ...(item.published_config ?? {}), title: item.title, subtitle: item.subtitle, sort_order: item.sort_order };
        setVisuals(next);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data, error } = await (supabase as any).from("home_carousel_banners")
        .select("id,image_url,banner_type,target_campaign_id,scroll_speed,motion_direction,motion_style,badge_text,banner_title,banner_description,display_config,is_active")
        .eq("is_active", true).in("banner_type", ["ad", "poll", "contest"]).order("display_order").order("created_at");
      if (active && !error) { setTopBanners(data ?? []); setTopBannerIndex(0); }
    };
    void load();
    // Native Android fallback: avoid Realtime channel lifecycle races while
    // keeping campaign/ad banner updates fresh.
    const refreshTimer = setInterval(() => { void load(); }, 30_000);
    return () => { active = false; clearInterval(refreshTimer); };
  }, []);

  useEffect(() => {
    if (topBanners.length < 2) return;
    const seconds = Math.max(1, Math.min(60, Number(topBanner?.scroll_speed) || 5));
    const timer = setInterval(() => {
      const reverse = topBanner?.motion_direction === "right" || topBanner?.motion_direction === "down";
      setTopBannerIndex((value) => (value + (reverse ? -1 : 1) + topBanners.length) % topBanners.length);
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [topBanners, topBanner?.scroll_speed, topBanner?.motion_direction]);

  const normalizedHomeVisualLink = homeVisualLinkUrl.trim();
  const safeHomeVisualLink = normalizedHomeVisualLink.startsWith("https://") || normalizedHomeVisualLink.startsWith("http://") ? normalizedHomeVisualLink : "";
  const renderHomeVisual = () => homeVisualEnabled && homeVisualUrl ? <View style={{ alignSelf: "center", width: Math.min(homeVisualWidthPx, Dimensions.get("window").width - 24), height: homeVisualHeightPx, borderRadius: 22, overflow: "hidden", marginTop: 2 }}><TouchableOpacity disabled={!safeHomeVisualLink} activeOpacity={0.85} onPress={() => { if (safeHomeVisualLink) void Linking.openURL(safeHomeVisualLink).catch(() => Alert.alert("تعذر فتح الرابط", "تحقق من الرابط وحاول مرة ثانية.")); }}><ExpoImage source={{ uri: homeVisualUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" autoplay={homeVisualAnimated} /></TouchableOpacity></View> : null;

  const tiles = [
    {
      key: "taxi",
      title: "طلب تكسي",
      subtitle: "خلال دقائق",
      emoji: "🚕",
      colors: ["#E9AB2B", "#F97316"] as const,
      width: wideCardWidth,
      type: "taxi" as const,
    },
    {
      key: "service",
      title: "طلب فني",
      subtitle: "١٦ خدمة",
      emoji: "🛠️",
      colors: ["#10B981", "#14B8A6"] as const,
      width: narrowCardWidth,
      type: "service" as const,
    },
    {
      key: "large",
      title: "طلب سيارة كبيرة",
      subtitle: "كيا حمل أو كيا ركاب أو باص",
      emoji: "🚚",
      colors: ["#F97316", "#D97706"] as const,
      width: narrowCardWidth,
      type: "taxi" as const,
      vehicle: "large" as const,
    },
  ];

  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 16, gap: gridGap }}>
      {homeVisualPosition === "above_banner" ? renderHomeVisual() : null}
      <View {...topBannerSwipeResponder.panHandlers} style={{ width: "100%" }}>
      <TouchableOpacity activeOpacity={0.94} onPress={() => { if (suppressTopBannerPress.current) { suppressTopBannerPress.current = false; return; } if (topBanner?.target_campaign_id) setActiveBannerCampaignId(topBanner.target_campaign_id); else router.push("/request/new"); }}>
      <LinearGradient
        colors={topBanner?.display_config?.background_color ? [topBanner.display_config.background_color, topBanner.display_config.background_color] : [palette.brand, palette.brandGlow, palette.gold]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          height: Math.max(100,Math.min(300,Number(topBanner?.display_config?.height_px)||Number(gridLayout.top_banner_height_px)||130)),
          borderRadius: Math.max(8,Math.min(40,Number(topBanner?.display_config?.border_radius_px)||20)),
          padding: Math.max(8,Math.min(32,Number(topBanner?.display_config?.padding_px)||12)),
          backgroundColor: topBanner?.display_config?.background_color || undefined,
          overflow: "hidden",
          elevation: 5,
        }}
      >
        {topBanner?.image_url ? (() => {
          const direction = topBanner.motion_direction || "left";
          const distance = 18;
          const translateX = direction === "left" || direction === "right"
            ? bannerMotion.interpolate({ inputRange: [0, 1], outputRange: [0, direction === "left" ? -distance : distance] })
            : 0;
          const translateY = direction === "up" || direction === "down"
            ? bannerMotion.interpolate({ inputRange: [0, 1], outputRange: [0, direction === "up" ? -distance : distance] })
            : 0;
          const scale = topBanner.motion_style === "drop"
            ? bannerMotion.interpolate({ inputRange: [0, 1], outputRange: [1.18, 1.24] })
            : 1.22;
          const opacity = topBanner.motion_style === "fade"
            ? bannerMotion.interpolate({ inputRange: [0, 1], outputRange: [0.28, 0.4] })
            : 0.4;
          return <Animated.Image source={{ uri: topBanner.image_url }} style={{ position: "absolute", top: "-10%", left: "-10%", width: "120%", height: "120%", opacity: Math.max(0.05,Math.min(1,Number(topBanner.display_config?.image_opacity)||0.4)), transform: [{ translateX }, { translateY }, { scale }] }} resizeMode="cover" />;
        })() : null}
        <LinearGradient
          pointerEvents="none"
          colors={["rgba(255,255,255,0.24)", "rgba(255,255,255,0.02)", "rgba(255,255,255,0.10)"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
        <View
          pointerEvents="none"
          style={{ position: "absolute", width: 150, height: 150, borderRadius: 75, backgroundColor: "rgba(255,255,255,0.12)", top: -55, left: -35 }}
        />
        <View
          style={{
            alignSelf: "flex-start",
            borderRadius: 999,
            paddingHorizontal: 8,
            paddingVertical: 2,
            backgroundColor: "rgba(255,255,255,0.20)",
            marginBottom: 4,
          }}
        >
          <Text style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "800" }}>✨ {topBanner?.badge_text || "مجاناً بلا عمولة"}</Text>
        </View>
        <Text style={{ fontSize: Math.max(12,Math.min(30,Number(topBanner?.display_config?.title_size_px)||20)), lineHeight: 25, fontWeight: "900", textAlign: topBanner?.display_config?.text_alignment || "right", color: topBanner?.display_config?.title_color || "#FFFFFF" }}>
          {topBanner?.banner_title || "اطلب الآن، ادفع للمزوّد مباشرة"}
        </Text>
        <Text style={{ fontSize: Math.max(8,Math.min(20,Number(topBanner?.display_config?.subtitle_size_px)||11)), lineHeight: 14, marginTop: 2, textAlign: topBanner?.display_config?.text_alignment || "right", color: topBanner?.display_config?.description_color || "rgba(255,255,255,0.92)" }}>
          {topBanner?.banner_description || topBanner?.badge_text || "ممنون منصّة مجانية وسريعة — بدون أي نسبة على طلبك"}
        </Text>
        {topBanner?.display_config?.cta_visible !== false ? <View pointerEvents="none" style={{ alignSelf: "flex-end", marginTop: 4, marginBottom: 2, borderRadius: 20, backgroundColor: topBanner?.display_config?.cta_background_color || "#FFFFFF", paddingHorizontal: 13, paddingVertical: 6 }}><Text style={{ color: topBanner?.display_config?.cta_text_color || palette.brand, fontSize: 11, fontWeight: "900" }}>{topBanner?.display_config?.cta_text || "اطلب الآن"} ←</Text></View> : null}
      </LinearGradient>
      </TouchableOpacity>
      </View>
      {activeBannerCampaignId ? <HomeCampaignPopups userId={userId} campaignId={activeBannerCampaignId} onClose={() => setActiveBannerCampaignId(null)} /> : null}

      {homeVisualPosition === "below_banner" ? renderHomeVisual() : null}

      <HomeCustomContent userId={userId} placementKey="home.customer.top" />
      {homeVisualPosition === "below_custom_content" ? renderHomeVisual() : null}

      <View style={{ flexDirection: "row", direction: "ltr", flexWrap: "wrap", justifyContent: "space-between", rowGap: gridGap, columnGap: gridGap }}>
        {[...tiles].sort((a,b) => {
          const keyA = a.key === "taxi" ? "home_customer_taxi" : a.key === "service" ? "home_customer_service" : "home_customer_large_vehicle";
          const keyB = b.key === "taxi" ? "home_customer_taxi" : b.key === "service" ? "home_customer_service" : "home_customer_large_vehicle";
          return (Number(visuals[keyA]?.sort_order) || 0) - (Number(visuals[keyB]?.sort_order) || 0);
        }).map((tile) => {
          const visualKey = tile.key === "taxi" ? "home_customer_taxi" : tile.key === "service" ? "home_customer_service" : "home_customer_large_vehicle";
          const visual = visuals[visualKey] || {};
          if (visual.is_hidden === true) return null;
          const tileHeight = Math.max(96, Math.min(360, Number(visual.card_height_px) || (tile.key === "large" ? secondRowHeight : firstRowHeight)));
          const tilePadding = Math.max(4, Math.min(32, Number(visual.card_padding_px) || 10));
          const tileRadius = Math.max(8, Math.min(40, Number(visual.border_radius_px) || gridRadius));
          const iconWidth = Math.max(24, Math.min(180, Number(visual.width_px) || (tile.key === "service" ? Number(gridLayout.service_icon_size_px) || 64 : tile.key === "taxi" ? Number(gridLayout.taxi_icon_size_px) || 56 : Number(gridLayout.large_icon_size_px) || 56)));
          const iconHeight = Math.max(24, Math.min(180, Number(visual.height_px) || (tile.key === "service" ? Number(gridLayout.service_icon_size_px) || 64 : tile.key === "taxi" ? Number(gridLayout.taxi_icon_size_px) || 56 : Number(gridLayout.large_icon_size_px) || 56)));
          const iconScale = Math.max(0.5, Math.min(2, Number(visual.icon_scale) || 1));
          const titleSize = Math.max(10, Math.min(28, Number(visual.title_size_px) || 16));
          const subtitleSize = Math.max(8, Math.min(20, Number(visual.subtitle_size_px) || 11));
          const alignment = visual.content_alignment || "right";
          return (
          <TouchableOpacity
            key={tile.key}
            accessibilityRole="button"
            accessibilityLabel={tile.title}
            activeOpacity={0.86}
            onLayout={tile.key === "large" ? (event) => {
              const nextHeight = Math.round(event.nativeEvent.layout.height);
              setLargeVehicleCardHeight((current) => current === nextHeight ? current : nextHeight);
            } : undefined}
            onPress={() => {
              if (tile.key === "taxi") {
                router.push("/request/taxi");
                return;
              }
              router.push({
                pathname: "/request/new",
                params: tile.vehicle ? { type: tile.type, vehicle: tile.vehicle } : { type: tile.type },
              });
            }}
            style={{
              direction: "rtl",
              width: tile.width,
              height: tileHeight,
              minHeight: tileHeight,
              borderRadius: tileRadius,
              padding: tilePadding,
              justifyContent: "space-between",
              backgroundColor: visual.background_color || palette.surface,
              borderWidth: 1,
              borderColor: palette.line,
              elevation: 2,
              transform: [
                { scale: Math.max(0.6, Math.min(1.6, Number(visual.element_scale) || 1)) },
                { translateX: Math.max(-140, Math.min(140, Number(visual.position_x_px) || 0)) },
                { translateY: Math.max(-180, Math.min(180, Number(visual.position_y_px) || 0)) },
              ],
            }}
          >
            <LinearGradient
              colors={tile.colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{
                width: iconWidth,
                height: iconHeight,
                transform: [{ scale: iconScale }],
                borderRadius: tile.key === "service" ? 18 : 14,
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
              }}
            >
              <View style={{ transform: [{ translateX: Math.max(-100, Math.min(100, Number(visual.content_position_x_px) || 0)) }, { translateY: Math.max(-100, Math.min(100, Number(visual.content_position_y_px) || 0)) }, { scale: Math.max(0.5, Math.min(2.5, Number(visual.content_scale) || 1)) }], alignItems: "center", justifyContent: "center", width: "100%", height: "100%" }}>
              {tile.key === "service" ? (
                <ServiceIconPanorama
                  imageUrl={visual.image_url || visual.panorama_image_url || null}
                  imageScale={Number(visual.image_scale) || 1}
                  imageFit={visual.image_fit}
                  imageShape={visual.image_shape}
                  imageRadius={Number(visual.image_border_radius_px ?? 18)}
                />
              ) : (
                visual.icon_name ? <Text style={{ fontSize: 30 }}>{visual.icon_name}</Text> : <Image source={visual.image_url ? { uri: visual.image_url } : { uri: tile.key === "taxi" ? "https://raw.githubusercontent.com/ali8102000/mamnoonChatGPT/main/src/assets/car-luxury.png" : "https://raw.githubusercontent.com/ali8102000/mamnoonChatGPT/main/src/assets/service-kia-driver.png" }} style={{ width: iconWidth, height: iconHeight, borderRadius: Math.max(0, Math.min(60, Number(visual.image_border_radius_px) || 0)), aspectRatio: visual.image_shape === "landscape" ? 4/3 : visual.image_shape === "portrait" ? 3/4 : 1 }} resizeMode={visual.image_fit === "cover" ? "cover" : "contain"} />
              )}
              </View>
            </LinearGradient>
            <View style={{ alignItems: alignment === "center" ? "center" : alignment === "left" ? "flex-start" : "flex-end", flexDirection: visual.content_direction === "row" ? "row" : "column", justifyContent: "space-between", flex: visual.content_direction === "row" ? 1 : undefined }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, justifyContent: alignment === "center" ? "center" : alignment === "left" ? "flex-start" : "flex-end" }}>
                <Text style={{ color: visual.title_color || palette.ink, fontSize: titleSize, fontWeight: "900", textAlign: alignment }}>{(tile.key === "taxi" && visual.title === "طلب سيارة") ? "طلب تكسي" : (visual.title || tile.title)}</Text>
                <HomeGlyph name="arrow" color={palette.muted} size={14} />
              </View>
              <Text style={{ color: visual.subtitle_color || palette.muted, fontSize: subtitleSize, fontWeight: "700", marginTop: 3, textAlign: alignment }}>{visual.subtitle || tile.subtitle}</Text>
            </View>
          </TouchableOpacity>
          );
        })}
        <View style={{ width: wideCardWidth, height: carouselHeight, direction: "rtl", borderRadius: gridRadius, overflow: "hidden" }}>
          <HomeCategoryCarousel height={carouselHeight} width={wideCardWidth} />
        </View>
      </View>

      <HomeCustomContent userId={userId} placementKey="home.customer.content" />

      <View style={{ marginTop: 18, gap: 10 }}>
        <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "900", textAlign: "right" }}>قسم المطاعم</Text>
        <HomeCategoryCarousel height={180} width={Dimensions.get("window").width - 40} placement="restaurant_section" />
        <HomeCustomContent userId={userId} placementKey="home.restaurant.content" />
      </View>

      <View style={{ borderRadius: 18, borderWidth: 1, borderColor: palette.brand + "33", backgroundColor: palette.brand + "0D", padding: 12 }}>
        <TouchableOpacity onPress={() => router.push("/ask-mamnoon")} activeOpacity={0.86} style={{ padding: 3, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}><Text style={{ color: palette.ink, fontSize: 14, fontWeight: "900", textAlign: "right" }}>🤖 اسأل ممنون</Text><Text style={{ color: palette.muted, fontSize: 11, marginTop: 4, textAlign: "right" }}>مساعد ذكي يجاوبك عن خدمات التطبيق</Text></View>
          <Text style={{ color: palette.brand, fontSize: 11, fontWeight: "900" }}>ابدأ المحادثة ←</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.push("/coupons")} activeOpacity={0.86} style={{ marginTop: 8, borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ color: palette.brand, fontSize: 11, fontWeight: "900" }}>عرض قسائمي ←</Text><Text style={{ color: palette.ink, fontSize: 13, fontWeight: "900", textAlign: "right" }}>🎁 القسائم والكوبونات</Text>
        </TouchableOpacity>
      </View>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1, borderRadius: 16, padding: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, justifyContent: "center", alignItems: "center" }}>
          <HomeGlyph name="clock" color={palette.brand} size={18} />
          <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "900", textAlign: "center", marginTop: 2 }}>٣ د</Text>
          <Text style={{ color: palette.muted, fontSize: 10, fontWeight: "700", textAlign: "center" }}>أقل من</Text>
        </View>
        <View style={{ flex: 1, borderRadius: 16, padding: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, justifyContent: "center", alignItems: "center" }}>
          <HomeGlyph name="shield" color={palette.brand} size={18} />
          <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "900", textAlign: "center", marginTop: 2 }}>موثق</Text>
          <Text style={{ color: palette.muted, fontSize: 10, fontWeight: "700", textAlign: "center" }}>مزودون</Text>
        </View>
      </View>

      <HomeCustomContent userId={userId} placementKey="home.customer.after_stats" />

      <View style={{ paddingTop: 2, paddingBottom: 20, marginTop: 8 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <Text style={{ color: palette.ink, fontSize: 15, fontWeight: "900" }}>لماذا ممنون؟</Text>
          <Text style={{ color: palette.muted, fontSize: 11, fontWeight: "700" }}>مميّزاتنا</Text>
        </View>
        <View style={{ gap: 9 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, padding: 14, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line }}>
            <LinearGradient colors={["#E9AB2B", "#F97316"]} style={{ width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" }}>
              <HomeGlyph name="zap" color="#FFFFFF" size={22} />
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "900", textAlign: "right" }}>سرعة في الاستجابة</Text>
              <Text style={{ color: palette.muted, fontSize: 11, lineHeight: 14, marginTop: 2, textAlign: "right" }}>نوصلك بأقرب سيارة أو فني في منطقتك</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, padding: 14, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line }}>
            <LinearGradient colors={["#10B981", "#14B8A6"]} style={{ width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" }}>
              <HomeGlyph name="shield" color="#FFFFFF" size={22} />
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "900", textAlign: "right" }}>أمان مضمون</Text>
              <Text style={{ color: palette.muted, fontSize: 11, lineHeight: 18, marginTop: 2, textAlign: "right" }}>جميع الكباتن والفنيين موثّقون رسمياً</Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}


function HomeCustomContent({ userId, placementKey }: { userId: string | null; placementKey: string }) {
  const [sections, setSections] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, any[]>>({});
  const [voting, setVoting] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [sectionResult, campaignResult] = await Promise.all([
      (supabase as any).from("app_content_sections_public").select("id,title,section_type,placement_key,sort_order,published_config").eq("placement_key", placementKey).order("sort_order"),
      (supabase as any).from("app_campaigns").select("id,campaign_type,title,description,starts_at,ends_at,result_visibility,app_campaign_options(id,label,sort_order)").eq("status", "published").eq("placement_key", placementKey).order("sort_order").order("created_at", { ascending: false }),
    ]);
    if (!sectionResult.error) setSections(sectionResult.data ?? []);
    if (!campaignResult.error) {
      const now = Date.now();
      const active = (campaignResult.data ?? []).filter((item: any) =>
        (!item.starts_at || new Date(item.starts_at).getTime() <= now) &&
        (!item.ends_at || new Date(item.ends_at).getTime() > now || item.result_visibility === "public" || item.result_visibility === "after_end")
      );
      setCampaigns(active);
      if (userId && active.length) {
        const ids = active.map((item: any) => item.id);
        const { data: own } = await (supabase as any).from("app_campaign_responses").select("campaign_id,option_id").in("campaign_id", ids);
        const ownMap: Record<string, string> = {};
        for (const row of own ?? []) ownMap[row.campaign_id] = row.option_id;
        setResponses(ownMap);
        const resultPairs = await Promise.all(active.map(async (item: any) => {
          const { data } = await (supabase as any).from("app_campaign_option_results").select("option_id,vote_count").eq("campaign_id", item.id);
          return [item.id, data ?? []] as const;
        }));
        setResults(Object.fromEntries(resultPairs));
      }
    }
  }, [userId, placementKey]);

  useEffect(() => { void refresh(); }, [refresh]);

  const vote = async (campaign: any, optionId: string) => {
    const now = Date.now();
    const votingOpen = (!campaign.starts_at || new Date(campaign.starts_at).getTime() <= now) && (!campaign.ends_at || new Date(campaign.ends_at).getTime() > now);
    if (!votingOpen) return;
    if (!userId || responses[campaign.id] || voting) return;
    setVoting(campaign.id);
    const { error } = await (supabase as any).from("app_campaign_responses").insert({
      campaign_id: campaign.id, option_id: optionId, user_id: userId,
    });
    if (error) {
      Alert.alert("تعذر تسجيل المشاركة", error.code === "23505" ? "سبق وشاركت بهذا الاستطلاع." : error.message);
    } else {
      setResponses((current) => ({ ...current, [campaign.id]: optionId }));
      const { data } = await (supabase as any).from("app_campaign_option_results").select("option_id,vote_count").eq("campaign_id", campaign.id);
      setResults((current) => ({ ...current, [campaign.id]: data ?? [] }));
    }
    setVoting(null);
  };

  if (!sections.length && !campaigns.length) return null;
  return (
    <View style={{ gap: 12 }}>
      {sections.map((section) => {
        const config = section.published_config ?? {};
        if (section.section_type === "table") {
          const columns = Array.isArray(config.columns) ? config.columns : [];
          const rows = Array.isArray(config.rows) ? config.rows : [];
          return (
            <View key={section.id} style={{ borderRadius: 18, padding: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line }}>
              <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "900", textAlign: "right", marginBottom: 8 }}>{section.title}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator>
                <View>
                  {columns.length > 0 && <View style={{ flexDirection: "row", backgroundColor: palette.brand + "18", borderRadius: 8 }}>{columns.map((column: any, index: number) => <Text key={index} style={{ minWidth: 110, padding: 9, color: palette.ink, fontSize: 11, fontWeight: "900", textAlign: "center" }}>{String(column)}</Text>)}</View>}
                  {rows.map((row: any, rowIndex: number) => <View key={rowIndex} style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: palette.line }}>{(Array.isArray(row) ? row : []).map((cell: any, cellIndex: number) => <Text key={cellIndex} style={{ minWidth: 110, padding: 9, color: palette.ink, fontSize: 11, textAlign: "center" }}>{String(cell ?? "")}</Text>)}</View>)}
                </View>
              </ScrollView>
            </View>
          );
        }
        return (
          <View key={section.id} style={{ borderRadius: 18, padding: 14, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line }}>
            <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "900", textAlign: "right" }}>{config.title || section.title}</Text>
            {!!config.description && <Text style={{ color: palette.muted, fontSize: 12, textAlign: "right", marginTop: 4 }}>{config.description}</Text>}
            {!!config.image_url && <Image source={{ uri: config.image_url }} style={{ width: "100%", height: 130, marginTop: 8, borderRadius: 12 }} resizeMode="cover" />}
          </View>
        );
      })}
      {campaigns.map((campaign) => {
        const options = [...(campaign.app_campaign_options ?? [])].sort((a: any, b: any) => a.sort_order - b.sort_order);
        const selected = responses[campaign.id];
        const counts = results[campaign.id] ?? [];
        const votingOpen = (!campaign.starts_at || new Date(campaign.starts_at).getTime() <= Date.now()) && (!campaign.ends_at || new Date(campaign.ends_at).getTime() > Date.now());
        const showResults = campaign.result_visibility === "public" || (campaign.result_visibility === "after_end" && !!campaign.ends_at && new Date(campaign.ends_at).getTime() <= Date.now());
        const total = counts.reduce((sum: number, row: any) => sum + Number(row.vote_count ?? 0), 0);
        return (
          <View key={campaign.id} style={{ borderRadius: 18, padding: 14, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ color: palette.brand, fontSize: 10, fontWeight: "900" }}>{campaign.campaign_type === "contest" ? "مسابقة" : "استطلاع رأي"}</Text>
              <Text style={{ color: palette.muted, fontSize: 10 }}>{total} مشاركة</Text>
            </View>
            <Text style={{ color: palette.ink, fontSize: 15, fontWeight: "900", textAlign: "right", marginTop: 5 }}>{campaign.title}</Text>
            {!!campaign.description && <Text style={{ color: palette.muted, fontSize: 12, textAlign: "right", marginTop: 3 }}>{campaign.description}</Text>}
            <View style={{ gap: 7, marginTop: 10 }}>
              {options.map((option: any) => {
                const count = Number(counts.find((row: any) => row.option_id === option.id)?.vote_count ?? 0);
                const percent = total > 0 ? Math.round((count / total) * 100) : 0;
                return (
                  <TouchableOpacity key={option.id} disabled={!userId || !!selected || voting === campaign.id || !votingOpen} onPress={() => void vote(campaign, option.id)} style={{ borderWidth: 1, borderColor: selected === option.id ? palette.brand : palette.line, borderRadius: 12, padding: 10 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text style={{ color: palette.ink, fontSize: 12, fontWeight: "800" }}>{option.label}</Text>
                      {showResults && <Text style={{ color: palette.brand, fontSize: 11, fontWeight: "900" }}>{percent}% · {count}</Text>}
                    </View>
                    {showResults && <View style={{ height: 5, backgroundColor: palette.line, borderRadius: 9, marginTop: 7, overflow: "hidden" }}><View style={{ height: 5, width: `${percent}%` as `${number}%`, backgroundColor: palette.brand, borderRadius: 9 }} /></View>}
                  </TouchableOpacity>
                );
              })}
            </View>
            {!userId && <Text style={{ color: palette.muted, fontSize: 10, textAlign: "right", marginTop: 8 }}>سجّل الدخول حتى تشارك.</Text>}
            {selected && <Text style={{ color: palette.brand, fontSize: 11, fontWeight: "800", textAlign: "right", marginTop: 8 }}>تم تسجيل مشاركتك.</Text>}
          </View>
        );
      })}
    </View>
  );
}

function IncomingRequestList({ incoming }: { incoming: IncomingRequest[] }) {
  const [dispatchClock, setDispatchClock] = useState(Date.now());
  useEffect(() => {
    if (incoming.length === 0) return;
    const timer = setInterval(() => setDispatchClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [incoming.length]);

  return (
    <View>
      <Text style={styles.sectionTitle}>الطلبات الواردة</Text>
      <Text style={styles.sectionSubTitle}>العروض الجديدة تظهر هنا أول ما توصلك</Text>
      {incoming.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>لا توجد طلبات حالياً</Text>
          <Text style={styles.emptySubtext}>سيظهر هنا عند وصول طلب جديد</Text>
        </View>
      ) : (
        incoming.map((req) => {
          const remaining = req.my_offer?.expires_at
            ? Math.max(0, Math.ceil((Date.parse(req.my_offer.expires_at) - dispatchClock) / 1000))
            : 0;
          const expired = remaining <= 0;
          const timeLabel = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
          const urgent = remaining <= 10 && !expired;
          const urgentFlash = urgent && Math.floor(dispatchClock / 1000) % 2 === 0;
          return (
            <TouchableOpacity
              key={req.id}
              style={styles.requestCard}
              onPress={() => router.push({ pathname: "/request/[id]", params: { id: req.id } })}
              activeOpacity={0.85}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.requestCustomer}>طلب جديد · {req.type === "taxi" ? "سائق" : "فني"}</Text>
                {(req.service_urgency_enabled || req.large_vehicle_urgency_enabled || req.taxi_urgency_enabled || Number(req.urgency_multiplier ?? 1) > 1) && <Text style={{ color: "#B45309", fontSize: 11, fontWeight: "900", textAlign: "right" }}>⚡ طلب عاجل{Number(req.urgency_multiplier ?? 1) > 1 ? ` ×${req.urgency_multiplier}` : ""}</Text>}
                <Text style={styles.requestType}>
                  {req.vehicle_category === "large" ? `🚚 سيارة كبيرة — ${req.vehicle_type === "kia_passenger" ? "كيا ركاب" : req.vehicle_type === "bus" ? "باص" : "كيا حمل"}` : req.type === "taxi" ? "🚕 طلب سيارة" : "🔧 طلب خدمة"}
                </Text>
                {(req.service_urgency_enabled || req.large_vehicle_urgency_enabled || req.taxi_urgency_enabled) && <Text style={{ color: "#D97706", fontSize: 11, fontWeight: "900", textAlign: "right" }}>⚡ طلب مستعجل</Text>}
                {!!req.pickup_text && <Text style={{ color: palette.ink, fontSize: 11, textAlign: "right" }}>من: {req.pickup_text}</Text>}
                {!!req.dest_text && <Text style={{ color: palette.muted, fontSize: 11, textAlign: "right" }}>إلى: {req.dest_text}</Text>}
                {req.my_offer?.distance_km != null && <Text style={{ color: palette.muted, fontSize: 11, textAlign: "right" }}>تبعد عنك {Number(req.my_offer.distance_km).toFixed(1)} كم</Text>}
                <Text style={styles.requestPrice}>
                  {(req.customer_price ?? req.customer_payable ?? req.price_estimate) != null ? `${Number(req.customer_price ?? req.customer_payable ?? req.price_estimate).toLocaleString("en")} د.ع` : req.vehicle_category === "large" ? "بانتظار عروض الأسعار" : "السعر قيد التحديد"}
                </Text>
                <Text style={{ color: urgentFlash ? "#dc2626" : palette.muted, fontSize: 10, fontWeight: "900", textAlign: "right" }}>
                  {expired ? "الطلب ما زال مفتوحاً — افتحه للقبول أو إرسال عرض" : urgent ? "انتبه، قرب ينتهي وقت التنبيه" : "ينتهي وقت التنبيه خلال"}
                </Text>
              </View>
              <View style={{ width: 62, height: 62, borderRadius: 31, borderWidth: 5, borderColor: urgentFlash ? "#dc2626" : palette.gold, alignItems: "center", justifyContent: "center", backgroundColor: palette.surface }}>
                <Text style={{ color: urgentFlash ? "#dc2626" : palette.ink, fontSize: expired ? 12 : 14, fontWeight: "900", fontVariant: ["tabular-nums"] }}>{expired ? "مفتوح" : timeLabel}</Text>
                <Text style={{ color: palette.muted, fontSize: 8, fontWeight: "800" }}>{expired ? "طلب متاح" : "قبول"}</Text>
              </View>
              <Text style={styles.requestArrow}>←</Text>
            </TouchableOpacity>
          );
        })
      )}
    </View>
  );
}

function scaleSize(size: number): number {
  const width = Dimensions.get("window").width;
  const ratio = Math.max(0.88, Math.min(1.15, width / 375));
  return Math.round(size * ratio);
}

const ROLE_CONFIG = {
  captain: { title: "الكابتن", short: "طلبات التكسي", emoji: "🚕", destination: "وجهة التكسي" },
  carrier: { title: "سائق السيارة الكبيرة", short: "النقل والحمولات", emoji: "🚚", destination: "وجهة النقل" },
  usta: { title: "الفني", short: "الخدمات المنزلية", emoji: "🛠️", destination: "وجهة الخدمة" },
  partner: { title: "الشريك", short: "طلبات الشريك", emoji: "🏪", destination: "إدارة الوجهة" },
} as const;

function UstaProviderDashboard({
  profile, available, availabilitySaving, verified, walletBalance, walletLoading, incoming, toggleAvailable,
}: {
  profile: { full_name?: string | null; avatar_url?: string | null } | null;
  available: boolean; availabilitySaving: boolean; verified: boolean;
  walletBalance: number | null; walletLoading: boolean; incoming: IncomingRequest[];
  toggleAvailable: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: "#F5F7F6" }}>
      <LinearGradient colors={["#063B26", "#087A43", "#07552E"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={{ paddingTop: Math.max(insets.top, 24) + 10, paddingHorizontal: 16, paddingBottom: 28, borderBottomLeftRadius: 48, borderBottomRightRadius: 48 }}>
        <View style={{ minHeight: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <NotificationsBell />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Svg width={48} height={52} viewBox="0 0 64 68">
              <Path d="M32 2 C15 2 5 14 5 29 C5 45 20 59 32 66 C44 59 59 45 59 29 C59 14 49 2 32 2 Z" fill="#FFFFFF" />
              <Path d="M19 38 V19 L31 31 L44 18 V39" fill="none" stroke="#087A43" strokeWidth="6" strokeLinecap="square" />
              <Path d="M1 23 H10 M0 31 H8 M2 39 H11" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
            </Svg>
            <View><Text style={{ color: "#FFFFFF", fontSize: 22, fontWeight: "900" }}>ممنون</Text><Text style={{ color: "#E8F4EC", fontSize: 11, fontWeight: "700" }}>تطبيق الأسطة</Text></View>
          </View>
          <TouchableOpacity onPress={() => router.push("/profile")} accessibilityRole="button" accessibilityLabel="حسابي">
            {profile?.avatar_url ? <ExpoImage source={{ uri: profile.avatar_url }} style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: "#FFFFFF" }} contentFit="cover" /> :
              <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: "#E8F4EC", alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 22 }}>🛠️</Text></View>}
          </TouchableOpacity>
        </View>
        <Text style={{ color: "#FFFFFF", fontSize: 21, fontWeight: "900", textAlign: "center", marginTop: 12 }}>تطبيق الأسطى - ممنون</Text>
        <View style={{ marginTop: 16, minHeight: 58, paddingHorizontal: 14, borderRadius: 16, backgroundColor: "#F5F8F6", borderWidth: 1, borderColor: "#D8AD45", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <TouchableOpacity onPress={toggleAvailable} disabled={!verified || availabilitySaving} accessibilityRole="switch" accessibilityState={{ checked: available, disabled: !verified || availabilitySaving }} style={{ minWidth: 112, minHeight: 40, borderRadius: 22, paddingHorizontal: 14, backgroundColor: available ? "#0B9654" : "#DCE5DF", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: available ? "#FFFFFF" : "#33443A", fontWeight: "900" }}>{availabilitySaving ? "جارٍ التحديث…" : available ? "متاح" : "غير متاح"}</Text>
          </TouchableOpacity>
          <Text style={{ color: "#102A1D", fontSize: 14, fontWeight: "900", textAlign: "right", flex: 1, marginRight: 12 }}>{verified ? "أنت متاح لتلقي الطلبات" : "حسابك بانتظار التوثيق"}</Text>
        </View>
      </LinearGradient>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: Math.max(insets.bottom, 12) + 96, gap: 14 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1, minHeight: 88, borderRadius: 16, backgroundColor: "#FFFDF6", borderColor: "#D8C58C", borderWidth: 1, padding: 12, justifyContent: "center", alignItems: "center" }}>
            <Text style={{ color: "#6D6250", fontSize: 11, fontWeight: "800" }}>رصيد المحفظة</Text>
            <Text style={{ color: "#07552E", fontSize: 18, fontWeight: "900", marginTop: 4 }}>{walletBalance === null ? (walletLoading ? "…" : "غير متاح") : walletBalance.toLocaleString("ar-IQ") + " د.ع"}</Text>
          </View>
          <View style={{ flex: 1, minHeight: 88, borderRadius: 16, backgroundColor: "#FFFFFF", borderColor: "#DCE5DF", borderWidth: 1, padding: 12, justifyContent: "center", alignItems: "center" }}>
            <Text style={{ color: "#6D6250", fontSize: 11, fontWeight: "800" }}>الطلبات الواردة</Text><Text style={{ color: "#07552E", fontSize: 22, fontWeight: "900", marginTop: 4 }}>{incoming.length}</Text>
          </View>
          <View style={{ flex: 1, minHeight: 88, borderRadius: 16, backgroundColor: "#FFFFFF", borderColor: "#DCE5DF", borderWidth: 1, padding: 12, justifyContent: "center", alignItems: "center" }}>
            <Text style={{ color: "#6D6250", fontSize: 11, fontWeight: "800" }}>التوثيق</Text><Text style={{ color: verified ? "#087A43" : "#B45309", fontSize: 15, fontWeight: "900", marginTop: 6 }}>{verified ? "مكتمل" : "قيد المراجعة"}</Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: "#102A1D", fontSize: 18, fontWeight: "900" }}>طلبات الصيانة الجديدة</Text>
          <View style={{ backgroundColor: "#E2F2E9", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 }}><Text style={{ color: "#07552E", fontSize: 11, fontWeight: "900" }}>{incoming.length} طلب</Text></View>
        </View>
        <IncomingRequestList incoming={incoming} />
      </ScrollView>
      <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, paddingBottom: Math.max(insets.bottom, 8), minHeight: 78 + Math.max(insets.bottom, 8), backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#DCE5DF", flexDirection: "row", alignItems: "center", justifyContent: "space-around", elevation: 14 }}>
        <TouchableOpacity onPress={() => router.push("/profile")} style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 3 }}><Text style={{ color: "#82918A", fontSize: 21 }}>●</Text><Text style={{ color: "#65746A", fontSize: 11, fontWeight: "800" }}>حسابي</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => router.push("/provider-rewards")} style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 3 }}><Text style={{ color: "#82918A", fontSize: 21 }}>▣</Text><Text style={{ color: "#65746A", fontSize: 11, fontWeight: "800" }}>المحفظة</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => router.push("/history")} style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 3 }}><Text style={{ color: "#82918A", fontSize: 21 }}>▤</Text><Text style={{ color: "#65746A", fontSize: 11, fontWeight: "800" }}>طلباتي</Text></TouchableOpacity>
        <View style={{ flex: 1, minHeight: 70, borderTopWidth: 3, borderTopColor: "#0B9654", backgroundColor: "#E6F4EC", alignItems: "center", justifyContent: "center", gap: 3 }}><Text style={{ color: "#087A43", fontSize: 21 }}>◆</Text><Text style={{ color: "#07552E", fontSize: 11, fontWeight: "900" }}>الرئيسية</Text></View>
      </View>
    </View>
  );
}

function ProviderHome({
  role,
  vehicleType,
  profile,
  userId,
  available,
  availabilitySaving,
  verified,
  toggleAvailable,
  incoming,
}: {
  role: "driver" | "large_driver" | "worker";
  vehicleType: "kia_cargo" | "kia_passenger" | "bus" | null;
  profile: { full_name?: string | null; avatar_url?: string | null } | null;
  userId: string | null;
  available: boolean;
  availabilitySaving: boolean;
  verified: boolean;
  toggleAvailable: () => void;
  incoming: IncomingRequest[];
}) {
  const googleMapsConfigured = Boolean(process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY) || Constants.expoConfig?.extra?.googleMapsConfigured === true;
  const insets = useSafeAreaInsets();
  const topOffset = Math.max(insets.top, 28);
  const bottomOffset = Math.max(insets.bottom, 8);
  const mapRef = useRef<MapView | null>(null);
  const [mapReady, setMapReady] = useState(!googleMapsConfigured);
  const [followUser, setFollowUser] = useState(true);
  const [currentCoords, setCurrentCoords] = useState<{ latitude: number; longitude: number; heading?: number | null } | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const roleConfig = ROLE_CONFIG[role === "driver" ? "captain" : role === "large_driver" ? "carrier" : "usta"];
  const featuredRequest = incoming[0] ?? null;

  useEffect(() => {
    let active = true;
    const loadWallet = async () => {
      if (!userId) {
        if (active) { setWalletBalance(null); setWalletLoading(false); }
        return;
      }
      try {
        const { data, error } = await (supabase as any).rpc("get_my_account_wallet");
        if (error) throw error;
        const balance = Number(data?.wallet?.balance_iqd);
        if (!Number.isFinite(balance)) throw new Error("wallet_balance_unavailable");
        if (!active) return;
        setWalletBalance(balance);
      } catch (error) {
        console.warn("[provider-home] authoritative wallet unavailable:", error);
        if (!active) return;
        setWalletBalance(null);
      } finally {
        if (active) setWalletLoading(false);
      }
    };
    void loadWallet();
    const refreshTimer = setInterval(() => { void loadWallet(); }, 15000);
    return () => { active = false; clearInterval(refreshTimer); };
  }, [userId]);

  useEffect(() => {
    let active = true;
    let subscription: Location.LocationSubscription | null = null;
    const start = async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (permission.status !== "granted") return;
        const first = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!active) return;
        setCurrentCoords({ latitude: first.coords.latitude, longitude: first.coords.longitude, heading: first.coords.heading });
        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1500, distanceInterval: 3 },
          (point) => {
            if (!active) return;
            setCurrentCoords({ latitude: point.coords.latitude, longitude: point.coords.longitude, heading: point.coords.heading });
          },
        );
      } catch (error) {
        console.warn("[provider-map] live location unavailable:", error);
      }
    };
    void start();
    return () => { active = false; subscription?.remove(); };
  }, []);

  // When availability is enabled, perform the same fresh GPS locate action
  // as the locate-me button, then let the camera-follow effect center the map.
  // Do not rely on the map's potentially stale last watched coordinate.
  useEffect(() => {
    if (!available) return;
    let active = true;
    setFollowUser(true);
    void (async () => {
      try {
        const point = await getFreshProviderLocation();
        if (!active) return;
        setCurrentCoords({
          latitude: point.coords.latitude,
          longitude: point.coords.longitude,
          heading: point.coords.heading,
        });
      } catch (error) {
        console.warn("[provider-map] fresh location on availability activation failed:", error);
      }
    })();
    return () => { active = false; };
  }, [available]);

  useEffect(() => {
    if (!mapReady || !currentCoords || !followUser) return;
    mapRef.current?.animateCamera({
      center: { latitude: currentCoords.latitude, longitude: currentCoords.longitude },
      heading: 0,
      pitch: 0,
      zoom: 18,
    }, { duration: 850 });
  }, [mapReady, currentCoords, followUser]);

  const walletBlocked = walletBalance !== null && walletBalance <= -5000;
  const isOnline = available && verified && !walletBlocked;
  const recenter = async () => {
    setFollowUser(true);
    if (currentCoords) {
      mapRef.current?.animateCamera({
        center: { latitude: currentCoords.latitude, longitude: currentCoords.longitude },
        heading: 0,
        pitch: 0,
        zoom: 17,
      }, { duration: 500 });
      return;
    }
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert("إذن الموقع مطلوب", "اسمح لممنون باستخدام موقعك حتى نحدد موقعك على الخريطة.");
        return;
      }
      const point = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setCurrentCoords({ latitude: point.coords.latitude, longitude: point.coords.longitude, heading: point.coords.heading });
      mapRef.current?.animateToRegion({
        latitude: point.coords.latitude,
        longitude: point.coords.longitude,
        latitudeDelta: 0.012,
        longitudeDelta: 0.012,
      }, 500);
    } catch {
      Alert.alert("تعذر تحديد الموقع", "تأكد من تشغيل GPS وحاول مرة ثانية.");
    }
  };

  if (APP_VARIANT === "worker" && role === "worker") {
    return <UstaProviderDashboard profile={profile} available={available} availabilitySaving={availabilitySaving} verified={verified} walletBalance={walletBalance} walletLoading={walletLoading} incoming={incoming} toggleAvailable={toggleAvailable} />;
  }

  return (
    <View style={providerMapStyles.screen}>
      {googleMapsConfigured ? (
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        initialRegion={{ latitude: 32.0, longitude: 44.0, latitudeDelta: 1.8, longitudeDelta: 1.8 }}
        showsUserLocation={false}
        showsCompass={false}
        onMapReady={() => setMapReady(true)}
        onPanDrag={() => setFollowUser(false)}
        toolbarEnabled={false}
        loadingEnabled
        moveOnMarkerPress={false}
      >
        {currentCoords ? (
          <ProviderLocationMarker
            role={role === "driver" ? "captain" : role === "large_driver" ? "carrier" : "usta"}
            vehicleType={role === "large_driver" ? vehicleType : null}
            coordinate={{ latitude: currentCoords.latitude, longitude: currentCoords.longitude }}
            heading={currentCoords.heading}
            title={roleConfig.title}
          />
        ) : null}
      </MapView>
      ) : (
        <View style={[StyleSheet.absoluteFill, providerMapStyles.mapFallback]}>
          <Text style={providerMapStyles.mapFallbackText}>الخريطة غير متاحة حالياً، سيتم تفعيلها بعد إعداد خدمة الخرائط</Text>
        </View>
      )}

      {!mapReady && (
        <View pointerEvents="none" style={providerMapStyles.mapLoading}>
          <Text style={providerMapStyles.mapLoadingText}>جارٍ تحميل الخريطة…</Text>
        </View>
      )}

      <View style={[providerMapStyles.brandHeader, { paddingTop: topOffset + 8 }]}>
        <LinearGradient
          colors={["#063B26", "#087A43", "#07552E"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={providerMapStyles.brandHeaderGradient}
        >
          <View style={providerMapStyles.brandTopRow}>
            <TouchableOpacity onPress={() => router.push("/profile")} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="الملف الشخصي">
              {profile?.avatar_url
                ? <ExpoImage source={{ uri: profile.avatar_url }} style={providerMapStyles.avatar} contentFit="cover" />
                : <View style={providerMapStyles.avatarFallback}><Text style={{ fontSize: 21 }}>{roleConfig.emoji}</Text></View>}
            </TouchableOpacity>
            <View style={providerMapStyles.headerIconButton}><NotificationsBell /></View>
            <View style={providerMapStyles.brandWordmark}>
              <Svg width={54} height={58} viewBox="0 0 64 68">
                <Path d="M32 2 C15 2 5 14 5 29 C5 45 20 59 32 66 C44 59 59 45 59 29 C59 14 49 2 32 2 Z" fill="#FFFFFF" />
                <Path d="M19 38 V19 L31 31 L44 18 V39" fill="none" stroke="#087A43" strokeWidth="6" strokeLinecap="square" strokeLinejoin="miter" />
                <Path d="M1 23 H10 M0 31 H8 M2 39 H11" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
              </Svg>
              <View>
                <Text style={providerMapStyles.brandArabic}>ممنون</Text>
                <Text style={providerMapStyles.brandEnglish}>Mamnoon</Text>
              </View>
            </View>
            <TouchableOpacity onPress={() => router.push("/profile")} style={providerMapStyles.menuButton} accessibilityRole="button" accessibilityLabel="القائمة">
              <Text style={providerMapStyles.menuGlyph}>☰</Text>
            </TouchableOpacity>
          </View>
          <Text style={providerMapStyles.roleHeading}>{roleConfig.title} - ممنون</Text>
          <View style={providerMapStyles.headerStatusRow}>
            <PowerStatusSwitch
              isOnline={isOnline}
              offlineText={availabilitySaving ? "جارٍ التحديث..." : "متاح لاستقبال الطلبات"}
              onlineText="متاح لاستقبال الطلبات"
              activeColor="#13A86B"
              scaleFn={scaleSize}
              disabled={!verified || availabilitySaving || (walletBlocked && !available)}
              onToggle={toggleAvailable}
            />
            <View style={providerMapStyles.walletPill}>
              <Text style={providerMapStyles.walletPillText}>
                المحفظة: {walletBalance === null ? (walletLoading ? "..." : "—") : walletBalance.toLocaleString("ar-IQ")} د.ع
              </Text>
            </View>
          </View>
        </LinearGradient>
        <Svg pointerEvents="none" width="100%" height={32} viewBox="0 0 400 32" style={providerMapStyles.headerCurve}>
          <Path d="M0 0 H400 V2 Q200 58 0 2 Z" fill="#D8AD45" />
          <Path d="M0 0 H400 V0 Q200 50 0 0 Z" fill="#07552E" />
        </Svg>
      </View>

      <TouchableOpacity
        onPress={() => void recenter()}
        activeOpacity={0.85}
        style={[providerMapStyles.recenterButton, { bottom: bottomOffset + (isOnline ? 88 : 146) }]}
        accessibilityRole="button"
        accessibilityLabel="إعادة التمركز على موقعي"
      >
        <Text style={{ color: "#17324D", fontSize: 22 }}>◎</Text>
      </TouchableOpacity>

      <View style={[providerMapStyles.destinationButton, { bottom: bottomOffset + (available ? 88 : 146) }]}>
        <Text style={providerMapStyles.destinationStar}>★</Text>
        <Text numberOfLines={1} style={providerMapStyles.destinationText}>{roleConfig.destination}</Text>
      </View>

      {featuredRequest ? (
        <TouchableOpacity
          onPress={() => router.push({ pathname: "/request/[id]", params: { id: featuredRequest.id } })}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityLabel="فتح تفاصيل الطلب الوارد"
          style={{ position: "absolute", left: 14, right: 14, bottom: bottomOffset + 164, minHeight: 104, borderRadius: 20, padding: 14, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D8AD45", elevation: 12, shadowColor: "#063B26", shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 5 } }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ color: "#087A43", fontSize: 11, fontWeight: "900" }}>{role === "large_driver" ? "طلب نقل جديد" : "طلب تكسي جديد"}</Text>
            <Text style={{ color: "#102A1D", fontSize: 15, fontWeight: "900" }}>{(featuredRequest.customer_price ?? featuredRequest.customer_payable ?? featuredRequest.price_estimate) != null ? Number(featuredRequest.customer_price ?? featuredRequest.customer_payable ?? featuredRequest.price_estimate).toLocaleString("ar-IQ") + " د.ع" : "السعر قيد التحديد"}</Text>
          </View>
          {!!featuredRequest.pickup_text && <Text numberOfLines={1} style={{ color: "#263B30", fontSize: 12, fontWeight: "800", textAlign: "right", marginTop: 7 }}>نقطة الانطلاق: {featuredRequest.pickup_text}</Text>}
          {!!featuredRequest.dest_text && <Text numberOfLines={1} style={{ color: "#66736B", fontSize: 11, textAlign: "right", marginTop: 3 }}>الوجهة: {featuredRequest.dest_text}</Text>}
          <Text style={{ color: "#087A43", fontSize: 11, fontWeight: "900", textAlign: "left", marginTop: 6 }}>عرض التفاصيل والقبول ←</Text>
        </TouchableOpacity>
      ) : null}
      <Text pointerEvents="none" style={[providerMapStyles.mapAttribution, { bottom: bottomOffset + 70 }]}>© Google</Text>

      {!isOnline && (
        <View style={[providerMapStyles.offlineNotice, { bottom: bottomOffset + 12 }]}>
          <Text numberOfLines={1} style={providerMapStyles.offlineNoticeText}>
            {walletBlocked ? "اشحن رصيدك حتى تعود لاستقبال الطلبات" : !verified ? "أكمل توثيق حسابك لتفعيل استقبال الطلبات" : "فعّل حالتك حتى تصلك الطلبات القريبة"}
          </Text>
        </View>
      )}

      <View style={[providerMapStyles.bottomBar, { bottom: Math.max(insets.bottom, 8) }]}>
        <TouchableOpacity onPress={() => router.push("/profile")} style={providerMapStyles.navItem} accessibilityRole="button">
          <Text style={providerMapStyles.navIcon}>●</Text><Text style={providerMapStyles.navLabel}>حسابي</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.push("/provider-rewards")} style={providerMapStyles.navItem} accessibilityRole="button">
          <Text style={providerMapStyles.navIcon}>◉</Text><Text style={providerMapStyles.navLabel}>الأرباح</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.push("/history")} style={providerMapStyles.navItem} accessibilityRole="button">
          <Text style={providerMapStyles.navIcon}>⌁</Text><Text style={providerMapStyles.navLabel}>رحلاتي</Text>
        </TouchableOpacity>
        <View style={[providerMapStyles.navItem, providerMapStyles.navItemActive]}>
          <Text style={[providerMapStyles.navIcon, providerMapStyles.navIconActive]}>◆</Text><Text style={[providerMapStyles.navLabel, providerMapStyles.navLabelActive]}>الرئيسية</Text>
        </View>
      </View>
    </View>
  );
}
const providerMapStyles = StyleSheet.create({
  screen: { flex: 1, width: "100%", backgroundColor: "#E8EEF3" },
  brandHeader: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 12, overflow: "visible" },
  brandHeaderGradient: { minHeight: 246, paddingHorizontal: 16, paddingBottom: 16, borderBottomLeftRadius: 92, borderBottomRightRadius: 92, overflow: "hidden", elevation: 8 },
  brandTopRow: { minHeight: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  brandWordmark: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  brandLogo: { width: 48, height: 48 },
  brandArabic: { color: "#FFFFFF", fontSize: 22, fontWeight: "900", textAlign: "right" },
  brandEnglish: { color: "#E8F4EC", fontSize: 11, fontWeight: "700", textAlign: "right" },
  roleHeading: { color: "#FFFFFF", fontSize: 19, lineHeight: 28, fontWeight: "900", textAlign: "center", marginTop: 10, marginBottom: 10 },
  headerStatusRow: { flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 0 },
  walletPill: { minHeight: 28, paddingHorizontal: 14, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.14)", borderWidth: 1, borderColor: "rgba(255,255,255,0.28)", alignItems: "center", justifyContent: "center", marginTop: -5 },
  walletPillText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  headerIconButton: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  headerCount: { position: "absolute", top: 0, right: 0, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: "#D8AD45", alignItems: "center", justifyContent: "center" },
  headerCountText: { color: "#063B26", fontSize: 10, fontWeight: "900" },
  menuGlyph: { color: "#FFFFFF", fontSize: 23, fontWeight: "900" },
  headerCurve: { position: "absolute", bottom: -20, left: 0, zIndex: 1 },
  navItem: { flex: 1, height: 68, alignItems: "center", justifyContent: "center", gap: 2 },
  navItemActive: { borderTopWidth: 3, borderTopColor: "#0B9654", backgroundColor: "#E6F4EC", borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  navIcon: { color: "#82918A", fontSize: 23, fontWeight: "900" },
  navIconActive: { color: "#087A43" },
  navLabel: { color: "#65746A", fontSize: 11, fontWeight: "800" },
  navLabelActive: { color: "#07552E" },
  mapFallback: { alignItems: "center", justifyContent: "center", paddingHorizontal: 28, backgroundColor: "#E8EEF3" },
  mapFallbackText: { color: "#334155", fontSize: 14, fontWeight: "800", textAlign: "center", lineHeight: 24 },
  mapLoading: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(238,243,247,0.65)", zIndex: 2 },
  mapLoadingText: { color: "#334155", fontSize: 13, fontWeight: "800" },
  vehicleMarker: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#FFFFFF", borderWidth: 3, borderColor: "#1D4ED8", alignItems: "center", justifyContent: "center", elevation: 8 },
  vehicleMarkerText: { fontSize: 23 },
  topOverlay: { position: "absolute", left: 12, right: 12, flexDirection: "row", direction: "ltr", alignItems: "flex-start", gap: 8, zIndex: 10 },
  profileColumn: { width: 54, alignItems: "center", gap: 4 },
  avatar: { width: 50, height: 50, borderRadius: 25, backgroundColor: "#E2E8F0", borderWidth: 2, borderColor: "#FFFFFF" },
  avatarFallback: { width: 50, height: 50, borderRadius: 25, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", elevation: 4 },
  requestCount: { width: 38, height: 20, borderRadius: 10, backgroundColor: "#1D4ED8", alignItems: "center", justifyContent: "center" },
  requestCountNumber: { color: "#FFFFFF", fontSize: 10, lineHeight: 14, fontWeight: "900" },
  topCenter: { flex: 1, alignItems: "center", gap: 6 },
  walletBalance: { height: 56, minWidth: 205, maxWidth: "100%", paddingHorizontal: 16, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E7EDF5", alignItems: "center", justifyContent: "center", elevation: 8, shadowColor: "#0F172A", shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  walletBalanceText: { color: "#17324D", fontSize: 15, fontWeight: "900" },
  menuButton: { width: 50, height: 50, borderRadius: 25, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#EEF2F7", alignItems: "center", justifyContent: "center", elevation: 8, shadowColor: "#0F172A", shadowOpacity: 0.14, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  messagesBanner: { height: 48, width: "100%", borderRadius: 26, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E7EDF5", paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, elevation: 8, shadowColor: "#0F172A", shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  messagesIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#EAF2FF", borderWidth: 1, borderColor: "#D8E7FF", alignItems: "center", justifyContent: "center" },
  messagesTitle: { color: "#102F59", fontSize: 12, fontWeight: "900", flexShrink: 1 },
  notificationBadge: { width: 17, height: 17, borderRadius: 9, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center" },
  notificationBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" },
  recenterButton: { position: "absolute", left: 14, width: 50, height: 50, borderRadius: 25, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E7EDF5", alignItems: "center", justifyContent: "center", elevation: 9, shadowColor: "#0F172A", shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  destinationButton: { position: "absolute", right: 14, height: 50, maxWidth: "66%", minWidth: 170, paddingHorizontal: 16, borderRadius: 25, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E7EDF5", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, elevation: 9, shadowColor: "#0F172A", shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 5 } },
  destinationStar: { color: "#F4B400", fontSize: 18, fontWeight: "900" },
  destinationText: { color: "#123B70", fontSize: 13, fontWeight: "900", flexShrink: 1 },
  mapAttribution: { position: "absolute", left: 8, color: "#334155", backgroundColor: "rgba(255,255,255,0.82)", paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, fontSize: 9, fontWeight: "800", zIndex: 3 },
  offlineNotice: { position: "absolute", left: 12, right: 12, height: 44, borderRadius: 22, backgroundColor: "#1D4ED8", alignItems: "center", justifyContent: "center", paddingHorizontal: 14, elevation: 5 },
  offlineNoticeText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900", textAlign: "center" },
  bottomBar: { position: "absolute", left: 0, right: 0, height: 76, direction: "ltr", backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#DCE7DF", paddingHorizontal: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-around", elevation: 14, shadowColor: "#063B26", shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: -3 } },
  footerAction: { width: 76, height: 48, alignItems: "center", justifyContent: "center" },
  footerActionText: { color: "#17324D", fontSize: 11, fontWeight: "900" },
  powerButton: { width: 180, height: 52, borderRadius: 26, borderWidth: 1, borderColor: "#E1E7EF", alignItems: "center", justifyContent: "center", elevation: 2 },
  powerButtonOn: { backgroundColor: "#DCFCE7" },
  powerButtonOff: { backgroundColor: "#F1F5F9" },
  powerButtonText: { color: "#047857", fontSize: 13, fontWeight: "900" },
  powerButtonTextOff: { color: "#64748B" },
});

function LegacyProviderHome({
  available,
  availabilitySaving,
  verified,
  verificationStatus,
  companyName,
  toggleAvailable,
  incoming,
}: {
  available: boolean;
  availabilitySaving: boolean;
  verified: boolean;
  verificationStatus: string;
  companyName: string;
  toggleAvailable: () => void;
  incoming: IncomingRequest[];
}) {
  const mapRef = useRef<MapView | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [currentCoords, setCurrentCoords] = useState<{ latitude: number; longitude: number; heading?: number | null } | null>(null);
  useEffect(() => {
    let active = true;
    let subscription: Location.LocationSubscription | null = null;
    const start = async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (permission.status !== "granted") return;
        const first = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!active) return;
        setCurrentCoords({ latitude: first.coords.latitude, longitude: first.coords.longitude, heading: first.coords.heading });
        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 3000, distanceInterval: 5 },
          (point) => {
            if (!active) return;
            setCurrentCoords({ latitude: point.coords.latitude, longitude: point.coords.longitude, heading: point.coords.heading });
          },
        );
      } catch (error) {
        console.warn("[provider-map] live location unavailable:", error);
      }
    };
    void start();
    return () => { active = false; subscription?.remove(); };
  }, []);
  useEffect(() => {
    if (!mapReady || !currentCoords) return;
    mapRef.current?.animateCamera({
      center: { latitude: currentCoords.latitude, longitude: currentCoords.longitude },
      heading: currentCoords.heading ?? undefined,
      pitch: 35,
      zoom: 16,
    }, { duration: 900 });
  }, [mapReady, currentCoords]);
  const statusLabel = !verified ? "الحساب بانتظار التوثيق" : availabilitySaving ? "جارٍ تحديث الحالة والموقع" : available ? "أنت متصل وتستقبل الطلبات" : "أنت غير متصل حالياً";
  return (
    <View style={legacyProviderMapStyles.screen}>
      <View style={legacyProviderMapStyles.mapWrap}>
        <MapView
          ref={mapRef}
          provider={PROVIDER_GOOGLE}
          style={StyleSheet.absoluteFill}
          initialRegion={{ latitude: 32.0, longitude: 44.0, latitudeDelta: 1.8, longitudeDelta: 1.8 }}
          showsUserLocation
          showsMyLocationButton
          showsCompass
          onMapReady={() => setMapReady(true)}
          toolbarEnabled={false}
          loadingEnabled
        />
        {!mapReady && <View pointerEvents="none" style={legacyProviderMapStyles.mapLoading}><Text style={legacyProviderMapStyles.mapLoadingText}>جارٍ تحميل الخريطة وموقعك…</Text></View>}
        <View style={legacyProviderMapStyles.mapTopChip}>
          <View style={[legacyProviderMapStyles.statusDot, { backgroundColor: available && verified ? "#10B981" : "#F59E0B" }]} />
          <Text style={legacyProviderMapStyles.mapTopText}>{statusLabel}</Text>
        </View>
      </View>
      <View style={legacyProviderMapStyles.details}>
        <ProviderMissions />
        <View style={{ paddingHorizontal: 20 }}>
          <IncomingRequestList incoming={incoming} />
        </View>
      </View>
    </View>
  );
}

const legacyProviderMapStyles = StyleSheet.create({
  screen: { width: "100%", paddingTop: 0 },
  mapWrap: { height: Math.max(430, Dimensions.get("window").height * 0.66), width: "100%", overflow: "hidden", backgroundColor: "#E7EDF2" },
  mapLoading: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(238,243,247,0.7)" },
  mapLoadingText: { color: "#334155", fontSize: 13, fontWeight: "800" },
  mapTopChip: { position: "absolute", top: 14, left: 14, right: 14, minHeight: 42, borderRadius: 15, backgroundColor: "rgba(255,255,255,0.95)", borderWidth: 1, borderColor: "rgba(15,23,42,0.08)", paddingHorizontal: 13, flexDirection: "row", alignItems: "center", gap: 9, elevation: 4 },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  mapTopText: { color: "#17324D", fontSize: 12, fontWeight: "900", textAlign: "right", flex: 1 },
  details: { paddingTop: 16, paddingBottom: 18 },
  fixedDock: { position: "absolute", left: 14, right: 14, bottom: 104, zIndex: 40, minHeight: 82, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.98)", borderWidth: 1, borderColor: "rgba(15,23,42,0.10)", paddingHorizontal: 14, paddingVertical: 11, flexDirection: "row", alignItems: "center", gap: 12, elevation: 12, shadowColor: "#0F172A", shadowOpacity: 0.20, shadowRadius: 18, shadowOffset: { width: 0, height: 7 } },
  actionTitle: { color: "#17324D", fontSize: 13, fontWeight: "900", textAlign: "right" },
  actionSubtitle: { color: "#64748B", fontSize: 10, fontWeight: "700", textAlign: "right", marginTop: 4 },
  powerButton: { minWidth: 76, height: 48, borderRadius: 15, alignItems: "center", justifyContent: "center", paddingHorizontal: 15 },
  powerButtonOn: { backgroundColor: "#059669" },
  powerButtonOff: { backgroundColor: "#17324D" },
  powerButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
});
 
function ProviderAvailabilityDock({
  available,
  availabilitySaving,
  verified,
  toggleAvailable,
}: {
  available: boolean;
  availabilitySaving: boolean;
  verified: boolean;
  toggleAvailable: () => void;
}) {
  return (
    <View style={legacyProviderMapStyles.fixedDock}>
      <View style={{ flex: 1 }}>
        <Text style={legacyProviderMapStyles.actionTitle}>{available ? "استقبال الطلبات مفعّل" : "جاهز تستقبل طلبات؟"}</Text>
        <Text style={legacyProviderMapStyles.actionSubtitle}>{available ? "موقعك يتحدث على الخريطة" : verified ? "فعّل حالتك حتى تظهر للزبائن القريبين" : "أكمل توثيق حسابك أولاً"}</Text>
      </View>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={available ? "إيقاف استقبال الطلبات" : "تفعيل استقبال الطلبات"}
        accessibilityState={{ disabled: !verified || availabilitySaving }}
        disabled={!verified || availabilitySaving}
        onPress={toggleAvailable}
        activeOpacity={0.86}
        style={[legacyProviderMapStyles.powerButton, available ? legacyProviderMapStyles.powerButtonOn : legacyProviderMapStyles.powerButtonOff, (!verified || availabilitySaving) && { opacity: 0.55 }]}
      >
        <Text style={legacyProviderMapStyles.powerButtonText}>{availabilitySaving ? "..." : available ? "متصل" : "ابدأ"}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.pageCanvas },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: space.xl, paddingTop: 52, paddingBottom: 14, zIndex: 30, elevation: 12 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8, zIndex: 40 },
  headerGreetingRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  roleBadge: { borderRadius: 999, backgroundColor: palette.brand + "1A", paddingHorizontal: 10, paddingVertical: 2 },
  roleBadgeText: { color: palette.brand, fontSize: 10, fontWeight: "700" },
  themeToggle: { width: 44, height: 44, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, alignItems: "center", justifyContent: "center" },
  themeToggleText: { color: palette.ink, fontSize: 22, fontWeight: "700" },
  roleSettingsLink: { alignSelf: "flex-start", marginHorizontal: space.xl, marginBottom: 12, borderRadius: 12, borderWidth: 1, borderColor: palette.brand + "33", backgroundColor: palette.brand + "0D", paddingHorizontal: 12, paddingVertical: 8 },
  roleSettingsText: { color: palette.brand, fontSize: 12, fontWeight: "800" },
  headerEyebrow: { color: palette.brand, fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
  greeting: { fontSize: 24, lineHeight: 29, fontWeight: "900", color: palette.ink },
  roleText: { fontSize: 12, color: palette.muted, marginTop: 3, fontWeight: "600" },
  avatar: { width: 48, height: 48, borderRadius: 17, backgroundColor: palette.brand, borderWidth: 1, borderColor: palette.gold, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 19, fontWeight: "900", color: palette.white },
  roleSwitcherWrap: { paddingBottom: 12 },
  roleSwitcher: { paddingHorizontal: space.xl, gap: 8, flexDirection: "row" },
  roleChip: { paddingHorizontal: 17, paddingVertical: 10, borderRadius: radius.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  roleChipActive: { backgroundColor: palette.brand, borderColor: palette.brand },
  roleChipText: { color: palette.muted, fontSize: 12, fontWeight: "800" },
  roleChipTextActive: { color: palette.white },
  sectionTitle: { fontSize: 19, fontWeight: "900", color: palette.ink, marginBottom: 4 },
  sectionSubTitle: { fontSize: 12, color: palette.muted, marginBottom: 16, lineHeight: 19 },
  tilesGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: "48%", minHeight: 126, borderRadius: radius.lg, alignItems: "flex-start", justifyContent: "center", padding: 15, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  tileIconWrap: { width: 46, height: 46, borderRadius: 15, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  tileEmoji: { fontSize: 24, fontWeight: "700" },
  tileLabel: { fontSize: 13, fontWeight: "900", color: palette.ink },
  availCard: { minHeight: 238, borderRadius: 28, padding: 18, marginBottom: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, shadowColor: "#08101A", shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 7 }, elevation: 5 },
  availCardActive: { borderColor: "rgba(16,185,129,0.65)", backgroundColor: "#F0FDF8" },
  availShine: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(255,255,255,0.08)" },
  availContent: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  availEyebrow: { color: palette.muted, fontSize: 13, lineHeight: 19, fontWeight: "800", textAlign: "center" },
  availTitle: { fontSize: 18, lineHeight: 25, fontWeight: "900", color: palette.ink, marginTop: 2, textAlign: "center" },
  availPowerButton: { width: 148, height: 148, borderRadius: 74, alignItems: "center", justifyContent: "center", borderWidth: 4 },
  availPowerButtonActive: { backgroundColor: "#059669", borderColor: "#A7F3D0", shadowColor: "#10B981", shadowOpacity: 0.72, shadowRadius: 20, shadowOffset: { width: 0, height: 0 }, elevation: 14 },
  availPowerButtonClosed: { backgroundColor: "#334155", borderColor: "#CBD5E1", shadowColor: "#64748B", shadowOpacity: 0.34, shadowRadius: 15, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  availPowerButtonText: { color: "#FFFFFF", fontSize: 19, fontWeight: "900", letterSpacing: 0.2, textAlign: "center" },
  availHint: { color: palette.muted, fontSize: 11, fontWeight: "800", textAlign: "center", lineHeight: 18 },
  emptyBox: { alignItems: "center", paddingVertical: 36, backgroundColor: palette.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: palette.line },
  emptyText: { fontSize: 15, fontWeight: "800", color: palette.ink },
  emptySubtext: { fontSize: 12, color: palette.muted, marginTop: 6 },
  requestCard: { flexDirection: "row", alignItems: "center", backgroundColor: palette.surface, borderRadius: radius.lg, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: palette.line },
  requestCustomer: { fontSize: 15, fontWeight: "900", color: palette.ink },
  requestType: { fontSize: 12, color: palette.muted, marginTop: 5 },
  requestPrice: { fontSize: 14, fontWeight: "900", color: palette.brand, marginTop: 7 },
  requestArrow: { fontSize: 23, color: palette.gold },
});
