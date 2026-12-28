import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { palette, radius, space } from "@/styles/theme";

type ProviderRole = "driver" | "large_driver" | "worker";
type ActiveRequest = {
  id: string;
  status: string;
  type: string;
  pickup_text: string | null;
  dest_text: string | null;
  provider_arrived_at: string | null;
  updated_at: string | null;
};

const ACTIVE_REQUEST_COLUMNS =
  "id,status,type,pickup_text,dest_text,provider_arrived_at,updated_at";

async function fetchActiveProviderRequest(
  userId: string,
  role: ProviderRole,
): Promise<ActiveRequest | null> {
  const statuses = role === "worker"
    ? ["searching", "accepted", "in_progress"]
    : ["accepted", "in_progress"];

  if (role === "worker") {
    const { data: memberships, error: membershipError } = await (supabase as any)
      .from("service_request_providers")
      .select("request_id,accepted_at")
      .eq("provider_id", userId)
      .order("accepted_at", { ascending: false })
      .limit(50);

    if (membershipError) throw membershipError;

    const requestIds = [...new Set(
      (memberships ?? [])
        .map((row: { request_id: string }) => row.request_id)
        .filter(Boolean),
    )] as string[];

    if (requestIds.length === 0) return null;

    const { data, error } = await supabase
      .from("service_requests")
      .select(ACTIVE_REQUEST_COLUMNS)
      .in("id", requestIds)
      .in("status", statuses)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return (data as ActiveRequest | null) ?? null;
  }

  const { data, error } = await supabase
    .from("service_requests")
    .select(ACTIVE_REQUEST_COLUMNS)
    .eq("provider_id", userId)
    .eq("provider_role", role)
    .in("status", statuses)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return (data as ActiveRequest | null) ?? null;
}

export function ActiveProviderRequestBanner({ role }: { role: string | null }) {
  const { user } = useAuth();
  const [request, setRequest] = useState<ActiveRequest | null>(null);

  useEffect(() => {
    let isMounted = true;

    const refresh = async () => {
      if (!user?.id || (role !== "driver" && role !== "large_driver" && role !== "worker")) {
        if (isMounted) setRequest(null);
        return;
      }

      try {
        const nextRequest = await fetchActiveProviderRequest(user.id, role);
        if (isMounted) setRequest(nextRequest);
      } catch (error) {
        if (__DEV__) {
          console.warn("[Mamnoon] active request recovery refresh failed:", error);
        }
      }
    };

    void refresh();
    const timer = setInterval(() => void refresh(), 10000);

    return () => {
      isMounted = false;
      clearInterval(timer);
    };
  }, [user?.id, role]);

  if (!request) return null;

  const title = role === "worker"
    ? "لديك عمل نشط"
    : role === "large_driver"
      ? "لديك طلب نقل نشط"
      : "لديك رحلة نشطة";
  const statusLabel = request.status === "in_progress"
    ? "قيد التنفيذ"
    : request.status === "searching"
      ? "بانتظار اكتمال فريق العمل"
      : request.provider_arrived_at
        ? "وصلت إلى موقع الطلب"
        : "تم قبول الطلب";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="متابعة الطلب النشط"
      onPress={() => router.push({ pathname: "/request/[id]", params: { id: request.id } })}
      style={styles.card}
    >
      <View style={styles.headingRow}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.status}>{statusLabel}</Text>
      </View>
      {!!request.pickup_text && (
        <Text numberOfLines={1} style={styles.location}>من: {request.pickup_text}</Text>
      )}
      {!!request.dest_text && (
        <Text numberOfLines={1} style={styles.location}>إلى: {request.dest_text}</Text>
      )}
      <Text style={styles.action}>متابعة الطلب ←</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: palette.brandSoft,
    borderColor: palette.brand,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.md,
  },
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm,
  },
  title: { color: palette.ink, fontSize: 15, fontWeight: "900" },
  status: { color: palette.brand, fontSize: 12, fontWeight: "800" },
  location: { color: palette.muted, fontSize: 13, marginTop: 7 },
  action: { color: palette.brand, fontSize: 13, fontWeight: "900", marginTop: 11 },
});
