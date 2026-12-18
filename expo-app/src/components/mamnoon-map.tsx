import React, { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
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
  const start = initialRegion ?? region ?? {
    latitude: 33.3152, longitude: 44.3661, latitudeDelta: 0.08, longitudeDelta: 0.08,
  };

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
    <NativeMap
      ref={mapRef}
      testID={testID}
      style={style ?? StyleSheet.absoluteFillObject}
      mapStyle="https://basemaps.cartocdn.com/gl/positron-gl-style/style.json"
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
