// Keep the canvas unchanged: saved pins already use this coordinate system.
export const MAP_WIDTH = 1525;
export const MAP_HEIGHT = 959;

export type MapPoint = { x: number; y: number };
export type RoomBounds = { left: number; top: number; right: number; bottom: number };
export type RoomRegion = RoomBounds & { name: string };

export function roomBounds(a: MapPoint, b: MapPoint): RoomBounds {
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    right: Math.max(a.x, b.x),
    bottom: Math.max(a.y, b.y),
  };
}

export function roomsOverlap(a: RoomBounds, b: RoomBounds): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function roomAtPoint(rooms: readonly RoomRegion[], { x, y }: MapPoint): string {
  // Shared edges belong to the rectangle beginning at that edge.
  return rooms.find((r) =>
    x >= r.left && (x < r.right || (x === 1 && r.right === 1)) &&
    y >= r.top && (y < r.bottom || (y === 1 && r.bottom === 1))
  )?.name ?? '';
}
