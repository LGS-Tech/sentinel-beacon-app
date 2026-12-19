// Rectangles use the same normalized floor-plan canvas as saved case pins.
function validateRoomRegions(input) {
  if (!Array.isArray(input) || input.length > 200) return null;
  const regions = [];
  const validCoordinate = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
  for (const region of input) {
    const { name, left, top, right, bottom } = region || {};
    if (typeof name !== "string" || !name.trim() || name.trim().length > 100 ||
        ![left, top, right, bottom].every(validCoordinate) || left >= right || top >= bottom) {
      return null;
    }
    if (regions.some((r) => left < r.right && right > r.left && top < r.bottom && bottom > r.top)) {
      return null;
    }
    regions.push({ name: name.trim(), left, top, right, bottom });
  }
  return regions;
}

module.exports = { validateRoomRegions };
