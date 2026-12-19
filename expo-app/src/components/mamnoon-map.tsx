import React, { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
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
  onPanDrag?: () => void;
  onRegionChangeComplete?: (region: MamnoonRegion) => void;
  testID?: string;
  [key: string]: any;
};


type TreasureMagnifierProps = {
  initialCenter: MamnoonCoordinate;
  zoom: number;
  onCoordinateAtPoint: (point: { x: number; y: number }) => Promise<MamnoonCoordinate | undefined>;
};

function TreasureMagnifier({ initialCenter, zoom, onCoordinateAtPoint }: TreasureMagnifierProps) {
  const [enabled, setEnabled] = useState(false);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [position, setPosition] = useState({ x: 24, y: 180 });
  const [center, setCenter] = useState(initialCenter);
  const positionRef = useRef(position);
  const magnifierCamera = useRef<CameraRef>(null);
  const dragOrigin = useRef(position);
  const size = 156;
  const pointLookup = useRef(onCoordinateAtPoint);
  pointLookup.current = onCoordinateAtPoint;

  useEffect(() => {
    setCenter(initialCenter);
  }, [initialCenter.latitude, initialCenter.longitude]);

  useEffect(() => {
    if (!enabled) return;
    magnifierCamera.current?.easeTo({
      center: [center.longitude, center.latitude],
      zoom: Math.min(20, zoom + 2.25),
      duration: 100,
    });
  }, [center.latitude, center.longitude, enabled, zoom]);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: () => true,
    onPanResponderGrant: () => { dragOrigin.current = positionRef.current; },
    onPanResponderMove: async (_event, gesture) => {
      const maxX = Math.max(0, bounds.width - size);
      const maxY = Math.max(0, bounds.height - size);
      const x = Math.max(0, Math.min(maxX, dragOrigin.current.x + gesture.dx));
      const y = Math.max(0, Math.min(maxY, dragOrigin.current.y + gesture.dy));
      positionRef.current = { x, y };
      setPosition({ x, y });
      const coordinate = await pointLookup.current({ x: x + size / 2, y: y + size / 2 });
      if (coordinate) setCenter(coordinate);
    },
    onPanResponderTerminationRequest: () => false,
  }), [bounds.height, bounds.width]);

  return (
    <View
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setBounds({ width, height });
        setPosition((current) => {
          if (current.x !== 24 || current.y !== 180) return current;
          const next = { x: Math.max(0, (width - size) / 2), y: Math.max(0, (height - size) / 2) };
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
          style={[magnifierStyles.brassFrame, { left: position.x, top: position.y }]}
          testID="treasure-map-magnifier"
        >
          <View style={magnifierStyles.glass}>
            <NativeMap
              style={StyleSheet.absoluteFillObject}
              androidView="texture"
              mapStyle="https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json"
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
                  zoom: Math.min(20, zoom + 2.25),
                  bearing: 0,
                  pitch: 0,
                }}
              />
            </NativeMap>
          </View>
          <View pointerEvents="none" style={magnifierStyles.glassHighlight} />
        </View>
      )}
    </View>
  );
}

const magnifierStyles = StyleSheet.create({
  toggle: {
    position: "absolute",
    top: 18,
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
  brassFrame: {
    position: "absolute",
    width: 156,
    height: 156,
    zIndex: 25,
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
    onPanDrag,
    onRegionChangeComplete,
    testID,
  },
  forwardedRef,
) {
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const readyRef = useRef(false);
  const [mapZoom, setMapZoom] = useState(zoomFromDelta((initialRegion ?? region)?.longitudeDelta ?? 0.08));
  const start = initialRegion ?? region ?? {
    latitude: 33.3152, longitude: 44.3661, latitudeDelta: 0.08, longitudeDelta: 0.08,
  };
  const [mapCenter, setMapCenter] = useState({ latitude: start.latitude, longitude: start.longitude });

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
    <View style={style ?? StyleSheet.absoluteFillObject}>
    <NativeMap
      ref={mapRef}
      testID={testID}
      style={StyleSheet.absoluteFillObject}
      mapStyle="https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json"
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
      onRegionDidChange={(event) => {
        const state = event.nativeEvent;
        setMapZoom(state.zoom);
        setMapCenter({ latitude: state.center[1], longitude: state.center[0] });
        if (state.userInteraction) onPanDrag?.();
        if (onRegionChangeComplete) {
          const longitudeDelta = 360 / Math.pow(2, state.zoom);
          onRegionChangeComplete({
            latitude: state.center[1],
            longitude: state.center[0],
            latitudeDelta: longitudeDelta,
            longitudeDelta,
          });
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
    <TreasureMagnifier
      initialCenter={mapCenter}
      zoom={mapZoom}
      onCoordinateAtPoint={async (point) => {
        const result = await mapRef.current?.unproject([point.x, point.y]);
        return result ? { latitude: result[1], longitude: result[0] } : undefined;
      }}
    />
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
