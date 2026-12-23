import { MAP_HEIGHT, MAP_WIDTH, type MapPoint } from '@/lib/map-rooms';
import { createMapViewport, type MapTransform } from '@/lib/map-viewport';
import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  type ImageSourcePropType,
  type NativeTouchEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

const MARKER_SIZE = 25;

type Props = {
  floorPlan: ImageSourcePropType;
  updateMode: boolean;
  showMarker: boolean;
  selectedCoords: MapPoint;
  onMapPress: (coords: MapPoint) => void;
  overlay?: React.ReactNode;
};

export default function IntruderMap({ floorPlan, updateMode, showMarker, selectedCoords, onMapPress, overlay }: Props) {
  const surface = useRef<View>(null);
  const [transform, setTransform] = useState<MapTransform | null>(null);
  const nativeOrigin = useRef({ x: 0, y: 0 });
  const mode = useRef(updateMode);
  const onPick = useRef(onMapPress);
  useEffect(() => {
    mode.current = updateMode;
    onPick.current = onMapPress;
  }, [updateMode, onMapPress]);
  const [viewport] = useState(() => createMapViewport(setTransform, (point) => {
    if (mode.current) onPick.current(point);
  }));

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = surface.current as unknown as HTMLDivElement | null;
    if (!el) return;
    const local = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      viewport.down(e.pointerId, local(e));
    };
    const move = (e: PointerEvent) => viewport.move([[e.pointerId, local(e)]]);
    const up = (e: PointerEvent) => viewport.up(e.pointerId, local(e));
    const cancel = (e: PointerEvent) => viewport.up(e.pointerId, local(e), true);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      viewport.zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, local(e));
    };
    el.style.touchAction = 'none';
    el.style.userSelect = 'none';
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('lostpointercapture', cancel);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      viewport.cancel();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('lostpointercapture', cancel);
      el.removeEventListener('wheel', wheel);
    };
  }, [viewport]);

  useEffect(() => {
    if (Platform.OS === 'web' && surface.current) {
      (surface.current as unknown as HTMLDivElement).style.cursor = updateMode ? 'crosshair' : 'grab';
    }
  }, [updateMode]);

  const nativePoint = (touch: NativeTouchEvent) => ({
    x: touch.pageX - nativeOrigin.current.x,
    y: touch.pageY - nativeOrigin.current.y,
  });

  const markerSize = Math.max(16, Math.min(28, MARKER_SIZE * (transform?.scale ?? 1))) / (transform?.scale ?? 1);

  return (
    <View style={styles.container}>
      <View
        ref={surface}
        testID="floor-map-viewport"
        style={styles.container}
        onLayout={({ nativeEvent: { layout } }) => viewport.resize(layout)}
        {...(Platform.OS !== 'web' ? {
          onStartShouldSetResponder: () => true,
          onResponderTerminationRequest: () => false,
          onResponderGrant: ({ nativeEvent: touch }) => {
            // Children ignore touches, so locationX/Y are relative to this viewport.
            nativeOrigin.current = { x: touch.pageX - touch.locationX, y: touch.pageY - touch.locationY };
            // Keep the surrounding native form from taking over a map drag.
            return true;
          },
          onResponderStart: ({ nativeEvent: event }) => {
            for (const touch of event.changedTouches) viewport.down(touch.identifier, nativePoint(touch));
          },
          onResponderMove: ({ nativeEvent: event }) => {
            viewport.move(event.touches.map((touch) => [touch.identifier, nativePoint(touch)] as const));
          },
          onResponderEnd: ({ nativeEvent: event }) => {
            for (const touch of event.changedTouches) viewport.up(touch.identifier, nativePoint(touch));
          },
          onResponderTerminate: viewport.cancel,
        } satisfies React.ComponentProps<typeof View> : {})}
      >
        {transform && (
          <View
            pointerEvents="none"
            testID="floor-map-canvas"
            style={[styles.canvas, {
              left: transform.x,
              top: transform.y,
              transform: [{ scale: transform.scale }],
              transformOrigin: 'top left',
            }]}
          >
            <Image source={floorPlan} style={styles.image} resizeMode="contain" />
            {overlay}
            {showMarker && (
              <View
                testID="floor-map-pin"
                style={[styles.marker, {
                  left: `${selectedCoords.x * 100}%`,
                  top: `${selectedCoords.y * 100}%`,
                  width: markerSize,
                  height: markerSize,
                  borderRadius: markerSize / 2,
                  borderWidth: 2 / transform.scale,
                  transform: [{ translateX: -markerSize / 2 }, { translateY: -markerSize / 2 }],
                }]}
              />
            )}
          </View>
        )}
      </View>
      <View style={styles.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" style={styles.control} onPress={() => viewport.zoomBy(1.5)}>
          <Text style={styles.symbol}>+</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" style={styles.control} onPress={() => viewport.zoomBy(1 / 1.5)}>
          <Text style={styles.symbol}>−</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Fit floor plan" style={styles.control} onPress={viewport.reset}>
          <Text style={styles.fit}>Fit</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  canvas: { position: 'absolute', width: MAP_WIDTH, height: MAP_HEIGHT },
  image: { width: MAP_WIDTH, height: MAP_HEIGHT },
  marker: {
    position: 'absolute',
    backgroundColor: 'red',
    borderColor: '#faa4a4',
  },
  controls: { position: 'absolute', right: 8, bottom: 8, flexDirection: 'row', gap: 4 },
  control: {
    minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center',
    backgroundColor: 'white', borderColor: '#9CA3AF', borderWidth: 1, borderRadius: 8,
  },
  symbol: { color: '#111827', fontSize: 22, fontWeight: '600' },
  fit: { color: '#111827', fontSize: 14, fontWeight: '600' },
});
