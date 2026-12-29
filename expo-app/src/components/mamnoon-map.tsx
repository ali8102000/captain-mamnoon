import React, { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View, useColorScheme, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { clampMagnifierOrigin, getMagnifierSamplePoint, getTreasureMagnifierZoom } from "../lib/treasure-map-geometry.js";
import Svg, { Circle as SvgCircle, Defs, Path, Pattern, Rect } from "react-native-svg";
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map as NativeMap,
  Marker as NativeMarker,
  NativeUserLocation,
  type CameraRef,
  type MapRef,
} from "@maplibre/maplibre-react-native";

export type MamnoonCoordinate = { latitude: number; longitude: number };
export type MamnoonRegion = MamnoonCoordinate & { latitudeDelta: number; longitudeDelta: number };
type EdgePadding = { top: number; right: number; bottom: number; left: number };

export interface MapViewHandle {
  animateToRegion(region: MamnoonRegion, duration?: number): void;
  animateCamera(camera: { center?: MamnoonCoordinate; zoom?: number; heading?: number; pitch?: number }, options?: { duration?: number }): void;
  fitToCoordinates(coordinates: MamnoonCoordinate[], options?: { edgePadding?: EdgePadding; animated?: boolean }): void;
  coordinateForPoint(point: { x: number; y: number }): Promise<MamnoonCoordinate | undefined>;
}

export const PROVIDER_GOOGLE = "maplibre-compat";

function zoomFromDelta(delta: number) {
  if (!Number.isFinite(delta) || delta <= 0) return 14;
  return Math.max(2, Math.min(20, Math.log2(360 / delta)));
}

type MapViewProps = {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  initialRegion?: MamnoonRegion;
  region?: MamnoonRegion;
  mapPadding?: EdgePadding;
  showsUserLocation?: boolean;
  showsCompass?: boolean;
  scrollEnabled?: boolean;
  zoomEnabled?: boolean;
  rotateEnabled?: boolean;
  onMapReady?: () => void;
  onPress?: (coordinate: MamnoonCoordinate) => void;
  onPanDrag?: () => void;
  onRegionChangeComplete?: (region: MamnoonRegion, details?: { isGesture?: boolean }) => void;
  testID?: string;
  enableTreasureMagnifier?: boolean;
  [key: string]: any;
};

function TreasurePaperOverlay() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 400 800" preserveAspectRatio="none">
        <Defs>
          <Pattern id="parchmentFibers" patternUnits="userSpaceOnUse" x="0" y="0" width="72" height="72">
            <Path d="M4 9 q7 -2 13 0 M28 5 q5 1 9 -1 M51 14 q6 -3 12 -1 M12 32 q8 1 14 -1 M39 28 q5 -2 10 0 M4 55 q7 -2 13 1 M31 49 q8 2 14 -1 M55 62 q4 -2 9 -1"
              stroke="#745532" strokeOpacity={0.15} strokeWidth={0.55} fill="none" />
            <Path d="M7 20 q2 3 4 0 M24 17 l4 -1 M47 40 q3 2 6 0 M17 65 l5 -1 M63 24 q-2 3 0 5 M36 7 l2 3 M5 43 q2 -2 4 -1"
              stroke="#FFF0CC" strokeOpacity={0.24} strokeWidth={0.8} fill="none" />
            <SvgCircle cx="19" cy="12" r="0.8" fill="#67482B" fillOpacity={0.20} />
            <SvgCircle cx="58" cy="9" r="1.0" fill="#67482B" fillOpacity={0.16} />
            <SvgCircle cx="33" cy="38" r="0.7" fill="#67482B" fillOpacity={0.18} />
            <SvgCircle cx="9" cy="62" r="1.1" fill="#67482B" fillOpacity={0.13} />
            <SvgCircle cx="62" cy="51" r="0.7" fill="#FFF0CC" fillOpacity={0.34} />
          </Pattern>
        </Defs>
        <Rect x="0" y="0" width="400" height="800" fill="#B78C4D" fillOpacity={0.055} />
        <Rect x="0" y="0" width="400" height="800" fill="url(#parchmentFibers)" opacity={0.68} />
        <Path d="M14 34 l16 1 m46 21 l9 -2 m38 61 l22 1 m-99 88 l15 -2 m178 -159 l17 1 m41 73 l11 -2 m-132 184 l14 1 m-52 64 l18 -2 m112 48 l13 2 m-185 91 l18 -2 m214 44 l15 2 m-104 83 l14 -2 m-65 42 l10 1 m142 52 l16 -2 M24 744 l13 1 m198 -18 l15 -2 m90 -114 l12 1 m-201 -43 l17 2"
          stroke="#70512D" strokeOpacity={0.14} strokeWidth={0.8} fill="none" />
        <Path d="M28 125 l6 1 m172 52 l4 -1 m-111 273 l7 1 m182 -101 l6 -1 m-207 238 l8 1 m165 116 l7 -1"
          stroke="#FFF1D0" strokeOpacity={0.24} strokeWidth={1.1} fill="none" />
        <Path d="M8 76 C16 54 33 45 48 52 C57 57 54 68 47 70 C39 72 34 64 39 59 M392 76 C384 54 367 45 352 52 C343 57 346 68 353 70 C361 72 366 64 361 59 M8 724 C16 746 33 755 48 748 C57 743 54 732 47 730 C39 728 34 736 39 741 M392 724 C384 746 367 755 352 748 C343 743 346 732 353 730 C361 728 366 736 361 741"
          stroke="#74512C" strokeOpacity={0.33} strokeWidth={1.35} fill="none" />
        <SvgCircle cx="52" cy="268" r="1.2" fill="#785A34" fillOpacity={0.18} />
        <SvgCircle cx="346" cy="186" r="1.5" fill="#785A34" fillOpacity={0.14} />
        <SvgCircle cx="272" cy="536" r="1.1" fill="#785A34" fillOpacity={0.18} />
        <SvgCircle cx="93" cy="672" r="1.5" fill="#785A34" fillOpacity={0.13} />
      </Svg>
      <LinearGradient colors={["rgba(89,54,21,0.20)", "rgba(89,54,21,0.03)", "transparent"]} locations={[0,0.42,1]} style={paperOverlayStyles.topEdge} />
      <LinearGradient colors={["transparent", "rgba(89,54,21,0.04)", "rgba(89,54,21,0.22)"]} locations={[0,0.48,1]} style={paperOverlayStyles.bottomEdge} />
      <LinearGradient colors={["rgba(89,54,21,0.18)", "transparent"]} style={paperOverlayStyles.leftEdge} />
      <LinearGradient colors={["transparent", "rgba(89,54,21,0.18)"]} style={paperOverlayStyles.rightEdge} />
      <View style={paperOverlayStyles.outerFrame} />
      <View style={paperOverlayStyles.innerFrame} />
      <View style={paperOverlayStyles.compassBadge}>
        <Text style={paperOverlayStyles.compassRose}>✥</Text>
        <Text style={paperOverlayStyles.compassNorth}>N</Text>
      </View>
    </View>
  );
}

const paperOverlayStyles = StyleSheet.create({
  topEdge: { position: "absolute", top: 0, left: 0, right: 0, height: 30 },
  bottomEdge: { position: "absolute", bottom: 0, left: 0, right: 0, height: 34 },
  leftEdge: { position: "absolute", top: 0, bottom: 0, left: 0, width: 18 },
  rightEdge: { position: "absolute", top: 0, bottom: 0, right: 0, width: 18 },
  outerFrame: { ...StyleSheet.absoluteFill, borderWidth: 2, borderColor: "rgba(113,78,37,0.52)" },
  innerFrame: { position: "absolute", top: 5, right: 5, bottom: 5, left: 5, borderWidth: 1, borderColor: "rgba(173,133,73,0.46)" },
  compassBadge: { position: "absolute", top: 16, left: 17, width: 35, height: 43, alignItems: "center", justifyContent: "center" },
  compassRose: { color: "#6E4D27", fontSize: 28, lineHeight: 30, fontWeight: "600" },
  compassNorth: { color: "#6E4D27", fontSize: 8, lineHeight: 10, fontWeight: "900", marginTop: -2 },
});

type TreasureMagnifierProps = {
  initialCenter: MamnoonCoordinate;
  zoom: number;
  onCoordinateAtPoint: (point: { x: number; y: number }) => Promise<MamnoonCoordinate | undefined>;
  mapChildren: React.ReactNode;
};

function TreasureMagnifier({ initialCenter, zoom, onCoordinateAtPoint, mapChildren }: TreasureMagnifierProps) {
  const colorScheme = useColorScheme();
  const [enabled, setEnabled] = useState(false);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [position, setPosition] = useState({ x: 24, y: 180 });
  const [center, setCenter] = useState(initialCenter);
  const positionRef = useRef(position);
  const magnifierCamera = useRef<CameraRef>(null);
  const dragOrigin = useRef(position);
  const size = 156;
  const dragArea = 224;
  const lookupSequence = useRef(0);
  const lookupFrame = useRef<number | null>(null);
  const pendingPoint = useRef({ x: 0, y: 0 });
  const pointLookup = useRef(onCoordinateAtPoint);
  pointLookup.current = onCoordinateAtPoint;

  const scheduleCoordinateLookup = useCallback((point: { x: number; y: number }) => {
    pendingPoint.current = point;
    lookupSequence.current += 1;
    if (lookupFrame.current != null) return;
    lookupFrame.current = requestAnimationFrame(() => {
      lookupFrame.current = null;
      const sequence = lookupSequence.current;
      void pointLookup.current(pendingPoint.current).then((coordinate) => {
        if (sequence === lookupSequence.current && coordinate) setCenter(coordinate);
      }).catch(() => undefined);
    });
  }, []);

  useEffect(() => {
    if (!enabled || bounds.width <= 0 || bounds.height <= 0) return;
    scheduleCoordinateLookup(getMagnifierSamplePoint(positionRef.current, size));
  }, [initialCenter.latitude, initialCenter.longitude, zoom, enabled, bounds.width, bounds.height, scheduleCoordinateLookup]);

  useEffect(() => {
    if (!enabled) return;
    magnifierCamera.current?.easeTo({
      center: [center.longitude, center.latitude],
      zoom: getTreasureMagnifierZoom(zoom),
      duration: 65,
    });
  }, [center.latitude, center.longitude, enabled, zoom]);

  useEffect(() => () => {
    lookupSequence.current += 1;
    if (lookupFrame.current != null) cancelAnimationFrame(lookupFrame.current);
  }, []);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: () => true,
    onPanResponderGrant: () => { dragOrigin.current = positionRef.current; },
    onPanResponderMove: (_event, gesture) => {
      const nextPosition = clampMagnifierOrigin(
        { x: dragOrigin.current.x + gesture.dx, y: dragOrigin.current.y + gesture.dy },
        bounds,
        dragArea,
      );
      positionRef.current = nextPosition;
      setPosition(nextPosition);
      scheduleCoordinateLookup(getMagnifierSamplePoint(nextPosition, size));
    },
    onPanResponderTerminationRequest: () => false,
  }), [bounds.height, bounds.width, scheduleCoordinateLookup]);

  return (
    <View
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setBounds({ width, height });
        setPosition((current) => {
          if (current.x !== 24 || current.y !== 180) return current;
          const next = clampMagnifierOrigin(
            { x: (width - dragArea) / 2, y: (height - dragArea) / 2 },
            { width, height },
            dragArea,
          );
          positionRef.current = next;
          return next;
        });
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={enabled ? "إخفاء المكبرة" : "تشغيل المكبرة"}
        onPress={() => setEnabled((value) => !value)}
        style={magnifierStyles.toggle}
      >
        <Text style={magnifierStyles.toggleText}>{enabled ? "إخفاء العدسة" : "عدسة الكنز"}</Text>
      </Pressable>
      {enabled && (
        <View
          {...panResponder.panHandlers}
          style={[magnifierStyles.dragArea, { left: position.x, top: position.y }]}
          testID="treasure-map-magnifier"
        >
          <View pointerEvents="none" style={magnifierStyles.handleNeck} />
          <View pointerEvents="none" style={magnifierStyles.handleGrip} />
          <View style={magnifierStyles.brassFrame}>
          <View style={magnifierStyles.glass}>
            <NativeMap
              style={StyleSheet.absoluteFill}
              androidView="texture"
              mapStyle={colorScheme === "dark" ? "https://tiles.openfreemap.org/styles/dark" : "https://tiles.openfreemap.org/styles/liberty"}
              attribution={false}
              logo={false}
              compass={false}
              dragPan={false}
              touchZoom={false}
              doubleTapZoom={false}
              touchRotate={false}
            >
              <Camera
                ref={magnifierCamera}
                initialViewState={{
                  center: [initialCenter.longitude, initialCenter.latitude],
                  zoom: getTreasureMagnifierZoom(zoom),
                  bearing: 0,
                  pitch: 0,
                }}
              />
              {mapChildren}
            </NativeMap>
          </View>
          <View pointerEvents="none" style={magnifierStyles.glassHighlight} />
          <View pointerEvents="none" style={magnifierStyles.lensScale}><Text style={magnifierStyles.lensScaleText}>3×</Text></View>
          </View>
        </View>
      )}
    </View>
  );
}

const magnifierStyles = StyleSheet.create({
  toggle: {
    position: "absolute",
    top: 76,
    right: 18,
    zIndex: 30,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: "#073F32",
    borderWidth: 1,
    borderColor: "#C49A52",
    elevation: 5,
  },
  toggleText: { color: "#FFF7E8", fontWeight: "700", fontSize: 13 },
  dragArea: { position: "absolute", width: 224, height: 224, zIndex: 25 },
  brassFrame: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 156,
    height: 156,
    zIndex: 26,
    borderRadius: 78,
    padding: 9,
    backgroundColor: "#8A642E",
    borderWidth: 3,
    borderColor: "#D6B36D",
    shadowColor: "#241506",
    shadowOpacity: 0.48,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 12,
  },
  glass: {
    flex: 1,
    overflow: "hidden",
    borderRadius: 64,
    borderWidth: 2,
    borderColor: "#E9D6A8",
    backgroundColor: "#E9D6A8",
  },
  glassHighlight: {
    position: "absolute",
    left: 20,
    top: 16,
    width: 42,
    height: 10,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.24)",
    transform: [{ rotate: "-32deg" }],
  },
  handleNeck: {
    position: "absolute", left: 123, top: 125, width: 20, height: 80,
    borderRadius: 10, backgroundColor: "#5B3E20", borderWidth: 2, borderColor: "#D2B06B",
    transform: [{ rotate: "-42deg" }], elevation: 8,
  },
  handleGrip: {
    position: "absolute", left: 142, top: 188, width: 24, height: 27,
    borderRadius: 9, backgroundColor: "#79532C", borderWidth: 2, borderColor: "#C59B56",
    transform: [{ rotate: "-42deg" }], elevation: 9,
  },
  lensScale: { position: "absolute", right: 13, bottom: 11, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, backgroundColor: "rgba(53,35,16,0.72)" },
  lensScaleText: { color: "#F5E8C8", fontSize: 9, fontWeight: "800" },
});


const MapView = forwardRef<MapViewHandle, MapViewProps>(function MamnoonMapView(
  {
    children,
    style,
    initialRegion,
    region,
    mapPadding,
    showsUserLocation = false,
    showsCompass = false,
    scrollEnabled = true,
    zoomEnabled = true,
    onMapReady,
    onPress,
    onPanDrag,
    onRegionChangeComplete,
    testID,
    enableTreasureMagnifier = false,
  },
  forwardedRef,
) {
  const colorScheme = useColorScheme();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const readyRef = useRef(false);
  const start = initialRegion ?? region ?? {
    latitude: 33.3152, longitude: 44.3661, latitudeDelta: 0.08, longitudeDelta: 0.08,
  };
  const [mapZoom, setMapZoom] = useState(zoomFromDelta(start.longitudeDelta));
  const [mapCenter, setMapCenter] = useState({ latitude: start.latitude, longitude: start.longitude });
  const pendingViewportRef = useRef<{ zoom: number; center: MamnoonCoordinate } | null>(null);
  const viewportFrameRef = useRef<number | null>(null);
  const lastLensViewportUpdateRef = useRef(0);
  const userGestureActiveRef = useRef(false);

  const handleViewportIsChanging = useCallback((event: any) => {
    const state = event.nativeEvent;
    pendingViewportRef.current = {
      zoom: state.zoom,
      center: { latitude: state.center[1], longitude: state.center[0] },
    };
    if (state.userInteraction && !userGestureActiveRef.current) {
      userGestureActiveRef.current = true;
      onPanDrag?.();
    }
    if (viewportFrameRef.current == null) {
      viewportFrameRef.current = requestAnimationFrame(() => {
        viewportFrameRef.current = null;
        const now = Date.now();
        if (now - lastLensViewportUpdateRef.current < 48) return;
        lastLensViewportUpdateRef.current = now;
        const latest = pendingViewportRef.current;
        if (!latest) return;
        setMapZoom(latest.zoom);
        setMapCenter(latest.center);
      });
    }
  }, [onPanDrag]);

  useEffect(() => () => {
    if (viewportFrameRef.current != null) cancelAnimationFrame(viewportFrameRef.current);
  }, []);

  useImperativeHandle(forwardedRef, () => ({
    animateToRegion(next, duration = 500) {
      void cameraRef.current?.easeTo({
        center: [next.longitude, next.latitude],
        zoom: zoomFromDelta(next.longitudeDelta),
        bearing: 0,
        pitch: 0,
        duration,
      });
    },
    animateCamera(camera, options) {
      const center = camera.center;
      if (!center) return;
      void cameraRef.current?.easeTo({
        center: [center.longitude, center.latitude],
        ...(camera.zoom != null ? { zoom: camera.zoom } : {}),
        bearing: camera.heading ?? 0,
        pitch: camera.pitch ?? 0,
        duration: options?.duration ?? 500,
      });
    },
    fitToCoordinates(coordinates, options) {
      if (coordinates.length < 2) return;
      const latitudes = coordinates.map((point) => point.latitude);
      const longitudes = coordinates.map((point) => point.longitude);
      void cameraRef.current?.fitBounds(
        [Math.min(...longitudes), Math.min(...latitudes), Math.max(...longitudes), Math.max(...latitudes)],
        { padding: options?.edgePadding ?? { top: 32, right: 32, bottom: 32, left: 32 } },
      );
    },
    async coordinateForPoint(point) {
      const result = await mapRef.current?.unproject([point.x, point.y]);
      return result ? { latitude: result[1], longitude: result[0] } : undefined;
    },
  }), []);

  useEffect(() => {
    if (!readyRef.current || !region) return;
    void cameraRef.current?.easeTo({
      center: [region.longitude, region.latitude],
      zoom: zoomFromDelta(region.longitudeDelta),
      bearing: 0,
      pitch: 0,
      duration: 300,
    });
  }, [region?.latitude, region?.longitude, region?.longitudeDelta]);

  return (
    <View style={style ?? StyleSheet.absoluteFill}>
    <NativeMap
      ref={mapRef}
      testID={testID}
      style={StyleSheet.absoluteFill}
      mapStyle={colorScheme === "dark" ? "https://tiles.openfreemap.org/styles/dark" : "https://tiles.openfreemap.org/styles/liberty"}
      androidView="texture"
      contentInset={mapPadding}
      attribution
      logo
      compass={showsCompass}
      compassPosition={{ top: 16, right: 16 }}
      dragPan={scrollEnabled}
      touchZoom={zoomEnabled}
      doubleTapZoom={zoomEnabled}
      touchRotate={false}
      onPress={onPress ? (event: any) => {
        const coordinates = event.nativeEvent?.geometry?.coordinates;
        if (Array.isArray(coordinates) && Number.isFinite(coordinates[0]) && Number.isFinite(coordinates[1])) {
          onPress({ latitude: Number(coordinates[1]), longitude: Number(coordinates[0]) });
        }
      } : undefined}
      onRegionIsChanging={handleViewportIsChanging}
      onRegionDidChange={(event) => {
        const state = event.nativeEvent;
        setMapZoom(state.zoom);
        setMapCenter({ latitude: state.center[1], longitude: state.center[0] });
        userGestureActiveRef.current = false;
        if (state.userInteraction) onPanDrag?.();
        if (onRegionChangeComplete) {
          const longitudeDelta = 360 / Math.pow(2, state.zoom);
          onRegionChangeComplete({
            latitude: state.center[1],
            longitude: state.center[0],
            latitudeDelta: longitudeDelta,
            longitudeDelta,
          }, { isGesture: Boolean(state.userInteraction) });
        }
      }}
      onDidFinishLoadingMap={() => {
        readyRef.current = true;
        onMapReady?.();
      }}
    >
      <Camera
        ref={cameraRef}
        initialViewState={{
          center: [start.longitude, start.latitude],
          zoom: zoomFromDelta(start.longitudeDelta),
          bearing: 0,
          pitch: 0,
        }}
      />
      {showsUserLocation && <NativeUserLocation />}
      {children}
    </NativeMap>
    {enableTreasureMagnifier && <TreasurePaperOverlay />}
    {enableTreasureMagnifier && <TreasureMagnifier
      initialCenter={mapCenter}
      zoom={mapZoom}
      mapChildren={children}
      onCoordinateAtPoint={async (point) => {
        const result = await mapRef.current?.unproject([point.x, point.y]);
        return result ? { latitude: result[1], longitude: result[0] } : undefined;
      }}
    />}
    </View>
  );
});

export default MapView;

type MarkerProps = {
  coordinate: MamnoonCoordinate;
  title?: string;
  description?: string;
  anchor?: { x: number; y: number } | "center" | "top" | "bottom" | "left" | "right";
  pinColor?: string;
  rotation?: number;
  flat?: boolean;
  tracksViewChanges?: boolean;
  animated?: boolean;
  children?: React.ReactNode;
  [key: string]: any;
};

function MarkerBase({ coordinate, anchor, pinColor = "#2563EB", rotation = 0, animated = true, children }: MarkerProps) {
  const [displayCoordinate, setDisplayCoordinate] = useState(coordinate);
  const currentCoordinate = useRef(coordinate);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    if (!animated) {
      currentCoordinate.current = coordinate;
      setDisplayCoordinate(coordinate);
      return;
    }
    const start = currentCoordinate.current;
    const end = coordinate;
    const startedAt = Date.now();
    const duration = 520;
    const tick = () => {
      const progress = Math.min(1, (Date.now() - startedAt) / duration);
      const next = {
        latitude: start.latitude + (end.latitude - start.latitude) * progress,
        longitude: start.longitude + (end.longitude - start.longitude) * progress,
      };
      currentCoordinate.current = next;
      setDisplayCoordinate(next);
      if (progress < 1) frameRef.current = requestAnimationFrame(tick);
      else frameRef.current = null;
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [coordinate.latitude, coordinate.longitude, animated]);

  const markerAnchor = typeof anchor === "string"
    ? anchor
    : anchor?.y != null && anchor.y >= 0.8
      ? "bottom"
      : anchor?.y != null && anchor.y <= 0.2
        ? "top"
        : "center";
  return (
    <NativeMarker lngLat={[displayCoordinate.longitude, displayCoordinate.latitude]} anchor={markerAnchor as any}>
      <View style={rotation ? { transform: [{ rotate: `${rotation}deg` }] } : undefined}>
        {children ?? <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: pinColor, borderWidth: 3, borderColor: "#FFFFFF" }} />}
      </View>
    </NativeMarker>
  );
}

export const Marker = Object.assign(MarkerBase, { Animated: MarkerBase });

type PolylineProps = {
  coordinates: MamnoonCoordinate[];
  strokeColor?: string;
  strokeWidth?: number;
  lineCap?: "butt" | "round" | "square";
  lineJoin?: "bevel" | "round" | "miter";
  [key: string]: any;
};

export function Polyline({ coordinates, strokeColor = "#2563EB", strokeWidth = 5, lineCap = "round", lineJoin = "round" }: PolylineProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const data = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: coordinates.length > 1 ? [{
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: coordinates.map((point) => [point.longitude, point.latitude]) },
    }] : [],
  }), [coordinates]);
  if (coordinates.length < 2) return null;
  return (
    <GeoJSONSource id={`mamnoon-line-source-${id}`} data={data as any}>
      <Layer
        id={`mamnoon-line-${id}`}
        type="line"
        paint={{
          "line-color": strokeColor,
          "line-width": strokeWidth,
        }}
        layout={{ "line-cap": lineCap, "line-join": lineJoin }}
      />
    </GeoJSONSource>
  );
}

type CircleProps = {
  center: MamnoonCoordinate;
  radius: number;
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  [key: string]: any;
};

export function Circle({ center, radius, fillColor = "#2563EB22", strokeColor = "#2563EB", strokeWidth = 2 }: CircleProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const data = useMemo(() => {
    const points: number[][] = [];
    const earth = 6371008.8;
    const angular = radius / earth;
    const lat = center.latitude * Math.PI / 180;
    const lng = center.longitude * Math.PI / 180;
    for (let i = 0; i <= 64; i++) {
      const bearing = (i / 64) * Math.PI * 2;
      const nextLat = Math.asin(Math.sin(lat) * Math.cos(angular) + Math.cos(lat) * Math.sin(angular) * Math.cos(bearing));
      const nextLng = lng + Math.atan2(Math.sin(bearing) * Math.sin(angular) * Math.cos(lat), Math.cos(angular) - Math.sin(lat) * Math.sin(nextLat));
      points.push([nextLng * 180 / Math.PI, nextLat * 180 / Math.PI]);
    }
    return {
      type: "FeatureCollection" as const,
      features: [{
        type: "Feature" as const,
        properties: {},
        geometry: { type: "Polygon" as const, coordinates: [points] },
      }],
    };
  }, [center.latitude, center.longitude, radius]);
  return (
    <GeoJSONSource id={`mamnoon-circle-source-${id}`} data={data as any}>
      <Layer id={`mamnoon-circle-fill-${id}`} type="fill" paint={{ "fill-color": fillColor }} />
      <Layer id={`mamnoon-circle-outline-${id}`} type="line" paint={{ "line-color": strokeColor, "line-width": strokeWidth }} />
    </GeoJSONSource>
  );
}
