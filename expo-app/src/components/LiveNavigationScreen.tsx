import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, Animated, Linking, PanResponder, Platform, Pressable,
  StyleSheet, Text, View, useWindowDimensions,
} from "react-native";
import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef } from "@maplibre/maplibre-react-native";
import Svg, { Circle, Defs, Ellipse, LinearGradient as SvgLinearGradient, Path, Rect, Stop } from "react-native-svg";
import { supabase } from "@/lib/supabase";
import { closestPointOnRoute, haversineMeters, LatLng, RouteResult, routeFromProxy } from "@/lib/live-navigation";

export type MamnoonRole = "customer" | "captain" | "naqil" | "usta";
type Props = {
  requestId: string;
  role: MamnoonRole;
  pickup: LatLng;
  destination: LatLng;
  liveLocation: LatLng | null;
  liveHeading?: number | null;
  customerName?: string;
  providerName?: string;
  phone?: string;
  initialPhase?: "to_pickup" | "to_destination" | "service_work" | "to_workshop";
  onMainAction?: () => void;
  onWorkshopDestination?: (point: LatLng) => void;
};

// أسماء المراحل موحدة؛ كل تطبيق يمرر role الخاص به ولا يخلط هويته مع التطبيقات الأخرى.
const ROLE_ICON: Record<MamnoonRole, string> = {
  customer: "📍", captain: "🚕", naqil: "🚚", usta: "🧰",
};
const ROLE_TITLE: Record<MamnoonRole, string> = {
  customer: "رحلتك", captain: "ملاحة الكابتن", naqil: "ملاحة الناقل", usta: "ملاحة الأسطة",
};
const TASK_NAME = "MAMNOON_LIVE_TRIP_LOCATION_V1";

function Provider3DVehicle({ role }: { role: MamnoonRole }) {
  if (role === "usta") return (
    <Svg width={54} height={64} viewBox="0 0 54 64">
      <Defs><SvgLinearGradient id="usta3d" x1="0%" y1="0%" x2="100%" y2="100%"><Stop offset="0%" stopColor="#6EE7B7"/><Stop offset="100%" stopColor="#047857"/></SvgLinearGradient></Defs>
      <Ellipse cx="27" cy="59" rx="17" ry="4" fill="#0F172A" opacity={0.22}/><Circle cx="27" cy="27" r="22" fill="url(#usta3d)" stroke="#FFFFFF" strokeWidth={3}/>
      <Circle cx="27" cy="19" r="7" fill="#F4C6A4"/><Path d="M14 43C15 32 20 28 27 28C34 28 39 32 40 43Z" fill="#F8FAFC"/><Path d="M18 42L23 34L27 39L31 34L36 42" fill="#065F46"/>
    </Svg>
  );
  const isTruck = role === "naqil";
  return (
    <Svg width={isTruck ? 66 : 58} height={isTruck ? 48 : 52} viewBox={isTruck ? "0 0 66 48" : "0 0 58 52"}>
      <Defs><SvgLinearGradient id={isTruck ? "naql3d" : "captain3d"} x1="0%" y1="0%" x2="100%" y2="100%"><Stop offset="0%" stopColor="#FFFFFF"/><Stop offset="48%" stopColor="#DCE9E5"/><Stop offset="100%" stopColor="#829A92"/></SvgLinearGradient></Defs>
      <Ellipse cx={isTruck ? 33 : 29} cy="43" rx={isTruck ? 27 : 23} ry="4" fill="#0F172A" opacity={0.24}/>
      {isTruck ? <><Rect x="5" y="7" width="42" height="30" rx="5" fill="url(#naql3d)" stroke="#526A66" strokeWidth={1.4}/><Path d="M47 15H57L63 24V36H47Z" fill="#0F766E" stroke="#365B55" strokeWidth={1.2}/><Path d="M50 17H56L60 24H50Z" fill="#BDE9E5"/><Circle cx="17" cy="37" r="5" fill="#263238" stroke="#E2E8F0" strokeWidth={1.5}/><Circle cx="53" cy="37" r="5" fill="#263238" stroke="#E2E8F0" strokeWidth={1.5}/></> : <><Path d="M17 4Q29 -1 41 4L48 15L49 35Q29 43 9 35L10 15Z" fill="url(#captain3d)" stroke="#526A66" strokeWidth={1.4}/><Path d="M17 8Q29 3 41 8L44 17H14Z" fill="#315D64" stroke="#FFFFFF" strokeWidth={1}/><Path d="M13 20H45L44 32Q29 38 14 32Z" fill="#D8E7E3" stroke="#829A95" strokeWidth={1}/><Path d="M16 21H42L40 29H18Z" fill="#42666A"/><Circle cx="15" cy="35" r="4" fill="#263238" stroke="#E2E8F0" strokeWidth={1}/><Circle cx="43" cy="35" r="4" fill="#263238" stroke="#E2E8F0" strokeWidth={1}/></>}
    </Svg>
  );
}
function Customer3DMapPin() {
  return (
    <Svg width={62} height={82} viewBox="0 0 72 96">
      <Defs>
        <SvgLinearGradient id="mamnoonPinOuter" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#38D99B" />
          <Stop offset="48%" stopColor="#079568" />
          <Stop offset="100%" stopColor="#034B38" />
        </SvgLinearGradient>
        <SvgLinearGradient id="mamnoonPinInner" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#FFFFFF" />
          <Stop offset="100%" stopColor="#B7F5D8" />
        </SvgLinearGradient>
        <SvgLinearGradient id="mamnoonFace" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#FFD6B0" />
          <Stop offset="100%" stopColor="#D98B61" />
        </SvgLinearGradient>
        <SvgLinearGradient id="mamnoonJacket" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#16A879" />
          <Stop offset="100%" stopColor="#064E3B" />
        </SvgLinearGradient>
      </Defs>
      <Ellipse cx="36" cy="88" rx="15" ry="4" fill="#062F24" opacity={0.22} />
      <Path d="M36 94C28 82 5 58 5 34C5 16.9 18.9 3 36 3S67 16.9 67 34C67 58 44 82 36 94Z" fill="url(#mamnoonPinOuter)" stroke="#E7FFF4" strokeWidth={2.2} />
      <Path d="M36 78C29 68 13 51 13 34C13 21.3 23.3 11 36 11S59 21.3 59 34C59 51 43 68 36 78Z" fill="url(#mamnoonPinInner)" stroke="#6CE8B4" strokeWidth={1.5} />
      <Path d="M16 55C17 48 22 43 29 42H43C50 43 55 48 56 55L51 66H21Z" fill="url(#mamnoonJacket)" />
      <Path d="M29 39H43V49C43 53 39.9 56 36 56S29 53 29 49Z" fill="#C77B55" />
      <Ellipse cx="36" cy="30" rx="15" ry="18" fill="url(#mamnoonFace)" />
      <Path d="M21 29C19 15 28 9 38 10C49 10 54 18 51 30C48 24 44 22 39 21C33 24 27 24 21 29Z" fill="#35231D" />
      <Path d="M22 29C22 20 26 15 31 13C27 20 29 24 27 29Z" fill="#503126" />
      <Circle cx="30.5" cy="31" r="1.7" fill="#3A251F" />
      <Circle cx="42" cy="31" r="1.7" fill="#3A251F" />
      <Path d="M30 39C33.5 42 39 42 42.5 38.5" fill="none" stroke="#8C4938" strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M28 26C30 24.5 32 24.5 34 25.5M39 25.5C41 24.5 43 24.5 45 26" fill="none" stroke="#503126" strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M31 49L36 56L41 49" fill="#F8FAFC" opacity={0.92} />
      <Path d="M17 31C17 18 25 7 36 7" fill="none" stroke="#FFFFFF" strokeWidth={2} opacity={0.55} strokeLinecap="round" />
    </Svg>
  );
}

export default function LiveNavigationScreen(props: Props) {
  const { width, height } = useWindowDimensions();
  const cameraRef = useRef<CameraRef>(null);
  const providerMode = props.role !== "customer";
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [followMode, setFollowMode] = useState(providerMode);
  const [phase, setPhase] = useState<"to_pickup" | "to_destination" | "service_work" | "to_workshop" | "completed">(props.initialPhase ?? "to_pickup");
  const [live, setLive] = useState<LatLng | null>(null);
  const [heading, setHeading] = useState(0);
  const [street, setStreet] = useState("");
  const [maneuver, setManeuver] = useState("تابع السير");
  const [eta, setEta] = useState(0);
  const [distance, setDistance] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const routeRequestInFlight = useRef(false);
  const lastRoutePoint = useRef<LatLng | null>(null);
  const lastRouteAt = useRef(0);
  const lastCameraAt = useRef(0);
  const offRouteSamples = useRef(0);
  const lastOffRoutePoint = useRef<LatLng | null>(null);
  const lastMatchedProgress = useRef(0);
  const lastBroadcastAt = useRef(0);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const target = useMemo(() => {
    // الأسطة لا يواصل إلى وجهة افتراضية بعد الوصول؛ ينتقل لوضع تنفيذ الخدمة.
    return phase === "to_destination" || phase === "to_workshop"
      ? props.destination
      : props.pickup;
  }, [phase, props.destination, props.pickup]);

  const fetchRoadRoute = useCallback(async (from: LatLng, to: LatLng) => {
    if (routeRequestInFlight.current) return;
    routeRequestInFlight.current = true;
    try {
    const { data, error: invokeError } = await supabase.functions.invoke("maps-proxy", {
      body: {
        action: "route",
        from: { lat: from.latitude, lng: from.longitude },
        to: { lat: to.latitude, lng: to.longitude },
        includeGeometry: true,
      },
    });
    if (invokeError) throw invokeError;
    const parsed = routeFromProxy(data);
    if (parsed.routePoints.length < 2) throw new Error("لم يصل مسار صالح من خدمة الخرائط");
    setRoute(parsed);
    lastMatchedProgress.current = 0;
    offRouteSamples.current = 0;
    lastOffRoutePoint.current = null;
    setEta(Math.ceil(parsed.durationMin));
    setDistance(Math.round(parsed.distanceKm * 1000));
    lastRoutePoint.current = from;
    lastRouteAt.current = Date.now();

    // يحفظ المزود بيانات الطريق في الجدول المنفصل؛ الزبون يقرأها فقط.
    if (providerMode) {
      const { data: authData } = await supabase.auth.getUser();
      await supabase.from("request_navigation").upsert({
        request_id: props.requestId,
        route_phase: phase,
        route_polyline: JSON.stringify(parsed.routePoints),
        route_points: parsed.routePoints,
        route_steps: parsed.routeSteps,
        eta_minutes: parsed.durationMin,
        distance_meters: Math.round(parsed.distanceKm * 1000),
        next_maneuver: parsed.routeSteps[0]?.instruction ?? null,
        updated_by: authData.user?.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: "request_id" });
    }
    } finally {
      routeRequestInFlight.current = false;
    }
  }, [phase, props.requestId, providerMode]);

  // استقبال بث المركبة وبيانات الطريق عند الزبون، من دون استدعاء Google من جهازه.
  useEffect(() => {
    const channel = supabase.channel(`trip_tracking:${props.requestId}`, {
      config: { private: true, broadcast: { self: false } },
    });
    channelRef.current = channel;
    channel.on("broadcast", { event: "location" }, ({ payload }) => {
      if (providerMode) return;
      const point = { latitude: Number(payload.lat), longitude: Number(payload.lng) };
      if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) return;
      setLive(point);
      setHeading(Number(payload.heading ?? 0));
      setEta(Number(payload.eta_minutes ?? 0));
      setDistance(Number(payload.distance_meters ?? 0));
      setStreet(String(payload.current_street ?? ""));
      setManeuver(String(payload.next_maneuver ?? ""));
      
    });
    channel.on("postgres_changes", {
      event: "*", schema: "public", table: "request_navigation",
      filter: `request_id=eq.${props.requestId}`,
    }, ({ new: row }) => {
      if (providerMode || !row) return;
      const data = row as any;
      const points = Array.isArray(data.route_points) ? data.route_points : [];
      setRoute({
        routePoints: points.map((p: any) => ({ latitude: Number(p.latitude ?? p.lat), longitude: Number(p.longitude ?? p.lng) })),
        routeSteps: Array.isArray(data.route_steps) ? data.route_steps : [],
        distanceKm: Number(data.distance_meters ?? 0) / 1000,
        durationMin: Number(data.eta_minutes ?? 0),
      });
      setEta(Number(data.eta_minutes ?? 0));
      setDistance(Number(data.distance_meters ?? 0));
      setManeuver(String(data.next_maneuver ?? ""));
      setStreet(String(data.current_street ?? ""));
    });
    channel.subscribe();
    return () => {
      void supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [props.requestId, providerMode]);

  // تحميل المسار المحفوظ للزبون، أو حسابه للمزود عبر maps-proxy.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (providerMode) {
          // مصدر GPS الوحيد هو صفحة الطلب الحالية؛ لا ننشئ مراقب موقع ثانياً.
          const point = props.liveLocation;
          if (!point) {
            if (active) setBusy(false);
            return;
          }
          if (!active) return;
          setLive(point);
          setHeading(Number(props.liveHeading ?? 0));
        } else {
          const { data, error: readError } = await supabase.from("request_navigation")
            .select("route_phase,route_points,route_steps,eta_minutes,distance_meters,current_street,next_maneuver")
            .eq("request_id", props.requestId).maybeSingle();
          if (readError) throw readError;
          if (data) {
            const points = Array.isArray(data.route_points) ? data.route_points : [];
            setRoute({
              routePoints: points.map((p: any) => ({ latitude: Number(p.latitude ?? p.lat), longitude: Number(p.longitude ?? p.lng) })),
              routeSteps: Array.isArray(data.route_steps) ? data.route_steps : [],
              distanceKm: Number(data.distance_meters ?? 0) / 1000,
              durationMin: Number(data.eta_minutes ?? 0),
            });
            setEta(Number(data.eta_minutes ?? 0));
            setDistance(Number(data.distance_meters ?? 0));
            setManeuver(String(data.next_maneuver ?? ""));
            setStreet(String(data.current_street ?? ""));
          }
        }
      } catch (e: any) {
        if (active) setError(e?.message ?? "تعذّر تشغيل الملاحة");
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => { active = false; };
  }, [props.requestId, providerMode, fetchRoadRoute, target]);

  // يستقبل الموقع من صفحة الطلب التي تملك GPS وlive_locations؛ لا يكتب هنا أي موقع.
  // هذا يمنع تكرار watchPositionAsync أو تضارب upsert بين شاشتين.
  useEffect(() => {
    if (!providerMode || !props.liveLocation || phase === "service_work" || phase === "completed") return;
    const point = props.liveLocation;
    const course = Number(props.liveHeading ?? 0);
    setLive(point);
    setHeading(course);
    

    const now = Date.now();
    if (now - lastBroadcastAt.current >= 3000) {
      lastBroadcastAt.current = now;
      void channelRef.current?.send({
        type: "broadcast", event: "location",
        payload: {
          lat: point.latitude, lng: point.longitude, heading: course,
          eta_minutes: eta, distance_meters: distance,
          current_street: street, next_maneuver: maneuver,
        },
      });
    }

    const points = route?.routePoints ?? [];
    const progress = closestPointOnRoute(point, points, lastMatchedProgress.current);
    if (progress) lastMatchedProgress.current = Math.max(lastMatchedProgress.current, progress.progressMeters);
    const offRoute = progress ? progress.distanceMeters > 65 : true;
    const isDistinctGpsFix = !lastOffRoutePoint.current || haversineMeters(lastOffRoutePoint.current, point) >= 5;
    if (isDistinctGpsFix) {
      lastOffRoutePoint.current = point;
      offRouteSamples.current = offRoute ? offRouteSamples.current + 1 : 0;
    }
    const movedSinceRoute = lastRoutePoint.current
      ? haversineMeters(lastRoutePoint.current, point)
      : Number.POSITIVE_INFINITY;
    const needsInitialRoute = points.length < 2;
    const confirmedDeviation = offRouteSamples.current >= 2 && now - lastRouteAt.current >= 25000;
    const trafficRefreshDue = movedSinceRoute >= 250 && now - lastRouteAt.current >= 90000;
    if (needsInitialRoute || confirmedDeviation || trafficRefreshDue) {
      void fetchRoadRoute(point, target).catch((e) => console.warn("[mamnoon-navigation] reroute", e));
    }
  }, [
    providerMode, phase, props.liveLocation?.latitude, props.liveLocation?.longitude,
    props.liveHeading, target, fetchRoadRoute, route,
  ]);

  // مزامنة معلومات الانعطاف مع أول خطوة متبقية.
  useEffect(() => {
    if (route?.routeSteps?.length) {
      setManeuver(route.routeSteps[0].instruction || "تابع السير");
    }
  }, [route]);

  // عند انتقال الأسطة لوضع العمل لا تبقى كاميرا الملاحة ولا طلبات الموقع فعالة.
  const onArrived = () => {
    if (props.role === "usta") {
      setPhase("service_work");
      void supabase.auth.getUser().then(({ data }) => supabase.from("request_navigation").upsert({
        request_id: props.requestId, route_phase: "service_work", updated_by: data.user?.id,
        route_points: [], route_steps: [], eta_minutes: 0, distance_meters: 0,
        updated_at: new Date().toISOString(),
      }, { onConflict: "request_id" }));
    } else if ((props.role === "captain" || props.role === "naqil") && phase === "to_pickup") {
      setPhase("to_destination");
      lastRoutePoint.current = null;
      void fetchRoadRoute(live ?? props.pickup, props.destination);
    } else if (props.role === "captain" || props.role === "naqil") {
      setPhase("completed");
      void supabase.auth.getUser().then(({ data }) => supabase.from("request_navigation").upsert({
        request_id: props.requestId, route_phase: "completed", route_points: [],
        route_steps: [], eta_minutes: 0, distance_meters: 0, updated_by: data.user?.id,
      }, { onConflict: "request_id" }));
    }
    props.onMainAction?.();
  };

  const recenter = () => {
    if (!live || !cameraRef.current) return;
    setFollowMode(true);
    lastCameraAt.current = Date.now();
    cameraRef.current?.setStop({ center: [live.longitude, live.latitude], bearing: providerMode ? heading : 0, pitch: providerMode ? 52 : 32, zoom: providerMode ? 17.2 : 16, duration: 850 });
  };

  useEffect(() => {
    if (!followMode || !live || !cameraRef.current) return;
    const now = Date.now();
    if (now - lastCameraAt.current < 900) return;
    lastCameraAt.current = now;
    cameraRef.current.setStop({
      center: [live.longitude, live.latitude],
      bearing: providerMode ? heading : 0,
      pitch: providerMode ? 52 : 32,
      zoom: providerMode ? 17.2 : 16,
      duration: 850,
    });
  }, [followMode, live?.latitude, live?.longitude, heading, providerMode]);

  const fitRoute = () => {
    if (route?.routePoints && route.routePoints.length > 1) {
      const latitudes = route.routePoints.map((point) => point.latitude);
      const longitudes = route.routePoints.map((point) => point.longitude);
      cameraRef.current?.fitBounds([Math.min(...longitudes), Math.min(...latitudes), Math.max(...longitudes), Math.max(...latitudes)], { padding: { top: 130, right: 45, bottom: expanded ? 300 : 190, left: 45 } });
    }
  };

  const pan = useRef(new Animated.Value(0)).current;
  const panResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 8,
    onPanResponderMove: (_, g) => pan.setValue(g.dy),
    onPanResponderRelease: (_, g) => {
      const open = g.dy < -45;
      setExpanded(open);
      Animated.spring(pan, { toValue: 0, useNativeDriver: true }).start();
    },
  })).current;

  const icon = ROLE_ICON[props.role];
  const serviceWork = props.role === "usta" && phase === "service_work";
  const sheetHeight = serviceWork ? height * 0.30 : expanded ? height * 0.55 : height * 0.28;
  const routeProgress = useMemo(() => {
    if (!live || !route?.routePoints || route.routePoints.length < 2) return null;
    const matched = closestPointOnRoute(live, route.routePoints, lastMatchedProgress.current);
    if (matched) lastMatchedProgress.current = Math.max(lastMatchedProgress.current, matched.progressMeters);
    return matched;
  }, [live?.latitude, live?.longitude, route]);

  useEffect(() => {
    if (!route || !routeProgress) return;
    const totalMeters = Math.max(1, route.distanceKm * 1000);
    const remainingMeters = Math.max(0, totalMeters - routeProgress.progressMeters);
    setDistance(Math.round(remainingMeters));
    setEta(Math.ceil(route.durationMin * Math.min(1, remainingMeters / totalMeters)));

    if (route.routeSteps.length) {
      let covered = 0;
      let activeIndex = route.routeSteps.length - 1;
      for (let index = 0; index < route.routeSteps.length; index += 1) {
        const stepEnd = covered + Math.max(0, route.routeSteps[index].distanceMeters);
        if (routeProgress.progressMeters <= stepEnd + 20) {
          activeIndex = index;
          break;
        }
        covered = stepEnd;
      }
      setManeuver(route.routeSteps[activeIndex]?.instruction || "تابع السير");
    }
  }, [route, routeProgress]);

  const progressGeoJson = useMemo(() => {
    if (!route?.routePoints || !routeProgress) return { type: "FeatureCollection" as const, features: [] };
    const travelled = [
      ...route.routePoints.slice(0, routeProgress.segmentIndex + 1),
      routeProgress.point,
    ];
    if (travelled.length < 2) return { type: "FeatureCollection" as const, features: [] };
    return {
      type: "FeatureCollection" as const,
      features: [{
        type: "Feature" as const,
        properties: {},
        geometry: { type: "LineString" as const, coordinates: travelled.map((point) => [point.longitude, point.latitude]) },
      }],
    };
  }, [route, routeProgress]);

  const routeGeoJson = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: route?.routePoints && route.routePoints.length > 1 ? [{
      type: "Feature" as const, properties: {},
      geometry: { type: "LineString" as const, coordinates: route.routePoints.map((point) => [point.longitude, point.latitude]) },
    }] : [],
  }), [route]);

  const trafficGeoJson = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: (route?.trafficSegments ?? []).flatMap((segment) => {
      const points = route?.routePoints?.slice(segment.startIndex, segment.endIndex + 1) ?? [];
      if (points.length < 2) return [];
      return [{
        type: "Feature" as const,
        properties: { speed: segment.speed },
        geometry: { type: "LineString" as const, coordinates: points.map((point) => [point.longitude, point.latitude]) },
      }];
    }),
  }), [route]);

  useEffect(() => { if (!providerMode && !followMode && route?.routePoints && route.routePoints.length > 1) fitRoute(); }, [route, expanded, providerMode, followMode]);

  const openWaze = () => {
    const coords = `${target.latitude},${target.longitude}`;
    void Linking.openURL(`https://waze.com/ul?ll=${encodeURIComponent(coords)}&navigate=yes`)
      .catch(() => setError("تعذّر فتح Waze. تأكد من تثبيت التطبيق أو اتصال الإنترنت."));
  };

  return (
    <View style={styles.root}>
      <Map style={StyleSheet.absoluteFill} mapStyle={providerMode ? "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json" : "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json"} attribution logo compass compassPosition={{ top: 115, right: 18 }} onRegionDidChange={(event: any) => { if (event?.nativeEvent?.userInteraction) setFollowMode(false); }}>
        <Camera ref={cameraRef} initialViewState={{ center: [props.pickup.longitude, props.pickup.latitude], zoom: 14, pitch: 0 }} />
        {progressGeoJson.features.length > 0 && (<GeoJSONSource id="mamnoon-route-completed" data={progressGeoJson as any}><Layer id="mamnoon-route-completed-line" type="line" style={{ lineColor: "#8AA69B", lineWidth: 5, lineCap: "round", lineJoin: "round" }} /></GeoJSONSource>)}
        {routeGeoJson.features.length > 0 && (
          <GeoJSONSource id="mamnoon-route" data={routeGeoJson as any}>
            <Layer id="mamnoon-route-halo" type="line" style={{ lineColor: providerMode ? "#2563EB" : "#064E3B", lineWidth: 16, lineOpacity: providerMode ? 0.24 : 0.16, lineCap: "round", lineJoin: "round" }} />
            <Layer id="mamnoon-route-outline" type="line" style={{ lineColor: providerMode ? "#111827" : "#FFFFFF", lineWidth: 11, lineCap: "round", lineJoin: "round" }} />
            <Layer id="mamnoon-route-line" type="line" style={{ lineColor: providerMode ? "#3B82F6" : "#16865D", lineWidth: 7, lineCap: "round", lineJoin: "round" }} />
          </GeoJSONSource>
        )}
        {trafficGeoJson.features.length > 0 && (
          <GeoJSONSource id="mamnoon-route-traffic" data={trafficGeoJson as any}>
            <Layer id="mamnoon-route-traffic-line" type="line" style={{
              lineColor: ["match", ["get", "speed"], "SLOW", "#F59E0B", "TRAFFIC_JAM", "#DC2626", "NORMAL", "#16A34A", "UNKNOWN", "#64748B", "#16A34A"],
              lineWidth: 7.5, lineOpacity: 0.96, lineCap: "round", lineJoin: "round",
            }} />
          </GeoJSONSource>
        )}
        <Marker lngLat={[props.pickup.longitude, props.pickup.latitude]} anchor="bottom"><Customer3DMapPin /></Marker>
        <Marker lngLat={[props.destination.longitude, props.destination.latitude]} anchor="bottom"><View style={styles.pin}><Text>🏁</Text></View></Marker>
        {live && <Marker lngLat={[live.longitude, live.latitude]} anchor="center"><View style={[styles.vehicle, { transform: [{ rotate: String(heading) + "deg" }] }]}><Provider3DVehicle role={props.role} /></View></Marker>}
      </Map>

      <View style={[styles.topPill, providerMode && styles.providerTopPill]}>
        <Text style={[styles.topMain, providerMode && styles.providerTopMain]}>{serviceWork ? "الخدمة قيد التنفيذ" : `${eta} دقيقة`}</Text>
        <Text style={[styles.topSub, providerMode && styles.providerTopSub]}>{serviceWork ? "الملاحة متوقفة" : `${(distance / 1000).toFixed(1)} كم • ${maneuver || street || "جاري تحديد الطريق"}`}</Text>
      </View>
      <Pressable style={[styles.backButton, providerMode && styles.providerControl]}  onPress={() => Linking.openURL("mamnoon://")}>
        <Text style={styles.buttonText}>‹</Text>
      </Pressable>
      <Pressable style={[styles.recenter, providerMode && styles.providerControl, { bottom: sheetHeight + 16 }]}  onPress={recenter}><Text style={styles.buttonText}>{followMode ? "◎" : "⌖"}</Text></Pressable>

      <Animated.View
        {...panResponder.panHandlers}
        style={[styles.sheet, providerMode && styles.providerSheet, { height: sheetHeight, transform: [{ translateY: pan }] }]}
      >
        <View style={[styles.handle, providerMode && styles.providerHandle]} />
        <Text style={[styles.sheetTitle, providerMode && styles.providerSheetTitle]}>{ROLE_TITLE[props.role]}</Text>
        <Text style={[styles.status, providerMode && styles.providerStatus]}>{serviceWork ? "وصل الأسطة — جاري تنفيذ الخدمة" : phase === "to_destination" ? "بدأت مرحلة التوصيل" : "بالطريق إلى موقع الزبون"}</Text>
        <Text style={[styles.detail, providerMode && styles.providerDetail]}>{props.role === "customer" ? (props.providerName ?? "المزود") : (props.customerName ?? "الزبون")}</Text>
        {!!street && <Text style={[styles.detail, providerMode && styles.providerDetail]}>الشارع الحالي: {street}</Text>}
        <View style={styles.actions}>
          {!!props.phone && <Pressable style={[styles.secondary, providerMode && styles.providerSecondary]} onPress={() => Linking.openURL(`tel:${props.phone}`)}><Text style={styles.actionText}>اتصال</Text></Pressable>}
          <Pressable style={[styles.secondary, providerMode && styles.providerSecondary]} onPress={() => setExpanded(v => !v)}><Text style={styles.actionText}>{expanded ? "تصغير" : "التفاصيل"}</Text></Pressable>
          {providerMode && <Pressable style={[styles.secondary, providerMode && styles.providerSecondary]} onPress={openWaze}><Text style={styles.actionText}>افتح الاتجاهات في Waze</Text></Pressable>}
          {providerMode && !serviceWork && <Pressable style={[styles.primary, providerMode && styles.providerPrimary]} onPress={onArrived}><Text style={styles.actionText}>{props.role === "usta" ? "وصلت — بدء التنفيذ" : phase === "to_destination" ? "إنهاء الرحلة" : "وصلت لموقع الاستلام"}</Text></Pressable>}
          {serviceWork && <Pressable style={[styles.primary, providerMode && styles.providerPrimary]} onPress={() => props.onWorkshopDestination?.(props.destination)}><Text style={styles.actionText}>التوجه لوجهة ثانية / ورشة</Text></Pressable>}
        </View>
        {!!error && <Text style={[styles.error, providerMode && styles.providerError]}>{error}</Text>}
        {busy && <ActivityIndicator />}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: "#eef2f7" },
  topPill: { position: "absolute", top: Platform.OS === "ios" ? 58 : 28, alignSelf: "center", width: "82%", backgroundColor: "#fff", borderRadius: 24, paddingVertical: 12, paddingHorizontal: 18, elevation: 7, alignItems: "center" },
  topMain: { color: "#111827", fontSize: 20, fontWeight: "800" },
  topSub: { color: "#475569", fontSize: 12, marginTop: 3, textAlign: "center" },
  backButton: { position: "absolute", top: Platform.OS === "ios" ? 58 : 28, left: 18, width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", elevation: 6 },
  recenter: { position: "absolute", right: 18, bottom: 230, width: 48, height: 48, borderRadius: 24, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", elevation: 6 },
  buttonText: { fontSize: 25, color: "#111827", fontWeight: "800" },
  sheet: { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10, elevation: 18 },
  handle: { width: 42, height: 5, borderRadius: 4, backgroundColor: "#cbd5e1", alignSelf: "center", marginBottom: 12 },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: "#111827", textAlign: "right" },
  status: { fontSize: 14, color: "#2563eb", marginTop: 8, textAlign: "right", fontWeight: "700" },
  detail: { fontSize: 13, color: "#475569", marginTop: 7, textAlign: "right" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16, justifyContent: "flex-end" },
  primary: { backgroundColor: "#166534", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  providerTopPill: { backgroundColor: "#111827", borderColor: "#334155", borderWidth: 1 },
  providerTopMain: { color: "#F8FAFC" },
  providerTopSub: { color: "#CBD5E1" },
  providerControl: { backgroundColor: "#111827", borderWidth: 1, borderColor: "#334155" },
  providerSheet: { backgroundColor: "#111827", borderTopColor: "#334155", borderTopWidth: 1 },
  providerHandle: { backgroundColor: "#64748B" },
  providerSheetTitle: { color: "#F8FAFC" },
  providerStatus: { color: "#60A5FA" },
  providerDetail: { color: "#CBD5E1" },
  providerSecondary: { backgroundColor: "#263244", borderWidth: 1, borderColor: "#3B4B61" },
  providerPrimary: { backgroundColor: "#2563EB" },
  providerError: { color: "#FCA5A5" },
  secondary: { backgroundColor: "#e2e8f0", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  actionText: { color: "#fff", fontWeight: "700" },
  pin: { backgroundColor: "#fff", borderRadius: 18, padding: 6, elevation: 4 },
  vehicle: { backgroundColor: "#fff", borderRadius: 24, padding: 7, borderWidth: 2, borderColor: "#2563eb", elevation: 5 },
  error: { color: "#b91c1c", marginTop: 8, textAlign: "right" },
});
