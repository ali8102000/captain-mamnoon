import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type Coords = { id?: number; lat: number; lng: number; heading?: number | null; updatedAt?: string; accuracy?: number };

const MIN_DISTANCE_M = 15;
const MAX_INTERVAL_MS = 4000;
const ROUTE_POINT_MIN_DISTANCE_M = 30;
const ROUTE_POINT_MAX_INTERVAL_MS = 10000;

function distanceMeters(a: Coords, b: Coords): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function useLiveTracking(opts: {
  requestId: string | null;
  myUserId: string | null;
  otherUserId: string | null;
  myRole: "customer" | "provider";
  active: boolean;
}) {
  const { requestId, myUserId, otherUserId, myRole, active } = opts;
  const [me, setMe] = useState<Coords | null>(null);
  const [other, setOther] = useState<Coords | null>(null);
  const [routePoints, setRoutePoints] = useState<Coords[]>([]);
  const watchRef = useRef<number | null>(null);
  const lastPushRef = useRef<Coords | null>(null);
  const lastPushTimeRef = useRef<number>(0);
  const lastRoutePointRef = useRef<Coords | null>(null);
  const channelRef = useRef<string>("");

  useEffect(() => {
    setMe(null);
    setOther(null);
    setRoutePoints([]);
    lastPushRef.current = null;
    lastPushTimeRef.current = 0;
    lastRoutePointRef.current = null;
  }, [requestId, myUserId, otherUserId]);

  const push = useCallback((lat: number, lng: number, heading: number | null, accuracy: number) => {
    if (!requestId || !myUserId) return;
    if (!Number.isFinite(accuracy) || accuracy > 100) return;
    const now = Date.now();
    const coords: Coords = { lat, lng, heading, accuracy, updatedAt: new Date(now).toISOString() };
    if (lastPushRef.current) {
      const dist = distanceMeters(lastPushRef.current, coords);
      const elapsed = now - lastPushTimeRef.current;
      if (dist < MIN_DISTANCE_M && elapsed < MAX_INTERVAL_MS) return;
    }
    lastPushRef.current = coords;
    lastPushTimeRef.current = now;
    supabase
      .from("live_locations")
      .upsert(
        {
          request_id: requestId,
          user_id: myUserId,
          role: myRole,
          lat,
          lng,
          heading,
          updated_at: coords.updatedAt,
        } as any,
        { onConflict: "request_id,user_id" } as any,
      )
      .then(({ error }: any) => {
        if (error) console.warn("[live-tracking] upsert error:", error.message);
      });

    if (myRole === "provider") {
      const lastRoutePoint = lastRoutePointRef.current;
      const routeElapsed = lastRoutePoint?.updatedAt ? now - Date.parse(lastRoutePoint.updatedAt) : Infinity;
      const routeDistance = lastRoutePoint ? distanceMeters(lastRoutePoint, coords) : Infinity;
      if (!lastRoutePoint || routeDistance >= ROUTE_POINT_MIN_DISTANCE_M || routeElapsed >= ROUTE_POINT_MAX_INTERVAL_MS) {
        lastRoutePointRef.current = coords;
        void supabase.from("trip_location_points").insert({
          request_id: requestId,
          user_id: myUserId,
          role: myRole,
          lat,
          lng,
          heading,
          accuracy_m: accuracy,
          recorded_at: coords.updatedAt,
        } as any).then(({ error }: any) => {
          if (error) console.warn("[live-tracking] route point insert error:", error.message);
        });
      }
    }
  }, [requestId, myUserId, myRole]);

  useEffect(() => {
    if (!active || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const c = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: pos.coords.heading,
          accuracy: pos.coords.accuracy,
        };
        if (c.accuracy <= 100) {
          setMe({ ...c, updatedAt: new Date().toISOString() });
          push(c.lat, c.lng, c.heading ?? null, c.accuracy);
        }
      },
      (err) => {
        console.warn("[live-tracking] geolocation error:", err.message);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 },
    );
    watchRef.current = id;
    return () => {
      if (watchRef.current != null) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
    };
  }, [active, requestId, myUserId, myRole, push]);

  useEffect(() => {
    if (!active || !requestId || !otherUserId) return;
    const chName = `live-${requestId}-${Math.random().toString(36).slice(2, 8)}`;
    channelRef.current = chName;
    let stillCurrent = true;
    const ch = supabase
      .channel(chName)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "live_locations",
          filter: `request_id=eq.${requestId}`,
        },
        (payload: any) => {
          const row = payload.new;
          if (stillCurrent && row && row.user_id === otherUserId) {
            setOther({ lat: row.lat, lng: row.lng, heading: row.heading, updatedAt: row.updated_at });
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "trip_location_points",
          filter: `request_id=eq.${requestId}`,
        },
        (payload: any) => {
          const row = payload.new;
          if (stillCurrent && row?.role === "provider") {
            setRoutePoints((previous) => {
              if (previous.some((point) => point.id === row.id)) return previous;
              return [...previous, {
                id: row.id,
                lat: row.lat,
                lng: row.lng,
                heading: row.heading,
                accuracy: row.accuracy_m,
                updatedAt: row.recorded_at,
              }].sort((a, b) => Date.parse(a.updatedAt || "") - Date.parse(b.updatedAt || "")).slice(-1200);
            });
          }
        },
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR") console.warn("[live-tracking] channel error");
      });

    supabase
      .from("trip_location_points")
      .select("id,lat,lng,heading,accuracy_m,recorded_at")
      .eq("request_id", requestId)
      .eq("role", "provider")
      .order("recorded_at", { ascending: true })
      .limit(1200)
      .then(({ data, error }: any) => {
        if (error) {
          console.warn("[live-tracking] route history read error:", error.message);
          return;
        }
        if (stillCurrent && data) {
          setRoutePoints(data.map((row: any) => ({
            id: row.id,
            lat: row.lat,
            lng: row.lng,
            heading: row.heading,
            accuracy: row.accuracy_m,
            updatedAt: row.recorded_at,
          })));
        }
      });

    supabase
      .from("live_locations")
      .select("lat,lng,heading,updated_at")
      .eq("request_id", requestId)
      .eq("user_id", otherUserId)
      .maybeSingle()
      .then(({ data }: any) => {
        if (stillCurrent && data) setOther({ lat: data.lat, lng: data.lng, heading: data.heading, updatedAt: data.updated_at });
      });

    return () => {
      stillCurrent = false;
      supabase.removeChannel(ch);
    };
  }, [active, requestId, otherUserId]);

  return { me, other, routePoints };
}
