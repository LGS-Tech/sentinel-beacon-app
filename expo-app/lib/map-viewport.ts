import { MAP_HEIGHT, MAP_WIDTH, type MapPoint } from './map-rooms';

export type MapTransform = MapPoint & { scale: number };
type PointerId = number | string;
type Viewport = { width: number; height: number };

const TAP_SLOP = 6;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const midpoint = (a: MapPoint, b: MapPoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: MapPoint, b: MapPoint) => Math.hypot(a.x - b.x, a.y - b.y);

export function createMapViewport(onTransform: (transform: MapTransform) => void, onPin: (point: MapPoint) => void) {
  let size: Viewport = { width: 0, height: 0 };
  let fitScale = 0;
  let transform: MapTransform = { x: 0, y: 0, scale: 1 };
  const pointers = new Map<PointerId, MapPoint>();
  let tap: { id: PointerId; start: MapPoint } | null = null;

  function setTransform({ x, y, scale }: MapTransform) {
    const edgeX = size.width - MAP_WIDTH * scale;
    const edgeY = size.height - MAP_HEIGHT * scale;
    transform = {
      scale,
      x: edgeX >= 0 ? edgeX / 2 : clamp(x, edgeX, 0),
      y: edgeY >= 0 ? edgeY / 2 : clamp(y, edgeY, 0),
    };
    onTransform(transform);
  }

  function zoom(factor: number, to: MapPoint, from = to) {
    if (fitScale === 0) return;
    const scale = clamp(transform.scale * factor, fitScale, Math.max(3, fitScale));
    const ratio = scale / transform.scale;
    setTransform({
      scale,
      x: to.x - (from.x - transform.x) * ratio,
      y: to.y - (from.y - transform.y) * ratio,
    });
  }

  function center(): MapPoint {
    return { x: size.width / 2, y: size.height / 2 };
  }

  function reset() {
    if (fitScale > 0) setTransform({ x: 0, y: 0, scale: fitScale });
  }

  return {
    resize(next: Viewport) {
      if (next.width <= 0 || next.height <= 0 || (next.width === size.width && next.height === size.height)) return;
      size = next;
      fitScale = Math.min(size.width / MAP_WIDTH, size.height / MAP_HEIGHT) * 0.9;
      pointers.clear();
      tap = null;
      reset();
    },
    zoomAt: zoom,
    zoomBy(factor: number) {
      zoom(factor, center());
    },
    reset,
    down(id: PointerId, point: MapPoint) {
      if (!fitScale || pointers.has(id)) return;
      tap = pointers.size === 0 ? { id, start: point } : null;
      pointers.set(id, point);
    },
    move(updates: ReadonlyArray<readonly [PointerId, MapPoint]>) {
      const before = Array.from(pointers.values());
      for (const [id, point] of updates) {
        const old = pointers.get(id);
        if (!old) continue;
        if (tap && tap.id === id) {
          if (distance(tap.start, point) <= TAP_SLOP) continue;
          tap = null;
        }
        pointers.set(id, point);
      }
      const after = Array.from(pointers.values());
      if (after.length >= 2) {
        const oldSpan = distance(before[0], before[1]);
        const newSpan = distance(after[0], after[1]);
        zoom(oldSpan > 0 ? newSpan / oldSpan : 1, midpoint(after[0], after[1]), midpoint(before[0], before[1]));
      } else if (after.length === 1 && after[0] !== before[0]) {
        setTransform({ ...transform, x: transform.x + after[0].x - before[0].x, y: transform.y + after[0].y - before[0].y });
      }
    },
    up(id: PointerId, point: MapPoint, cancelled = false) {
      if (!pointers.delete(id)) return;
      const candidate = tap;
      tap = null;
      if (cancelled || !candidate || candidate.id !== id || distance(candidate.start, point) > TAP_SLOP) return;
      if (point.x < 0 || point.x > size.width || point.y < 0 || point.y > size.height) return;
      const x = (point.x - transform.x) / (transform.scale * MAP_WIDTH);
      const y = (point.y - transform.y) / (transform.scale * MAP_HEIGHT);
      if (x >= 0 && x <= 1 && y >= 0 && y <= 1) onPin({ x, y });
    },
    cancel() {
      pointers.clear();
      tap = null;
    },
  };
}
