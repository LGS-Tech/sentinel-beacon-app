import React, { useMemo } from 'react';
import {
    Image,
    StyleSheet,
    Text,
    View,
    type ImageSourcePropType,
} from 'react-native';
import Svg, {
    Circle,
    G,
    Rect,
    Text as SvgText,
} from 'react-native-svg';

export const CASE_CATEGORIES = [
  'Fire',
  'Intruder',
  'Injury',
  'Maintenance',
] as const;

export type CaseCategory = (typeof CASE_CATEGORIES)[number];

export interface HeatmapPoint {
  id: string | number;
  x: number;
  y: number;
  label?: string;
  floor?: string;
  category?: string;
}

export type HeatmapMode = 'heat' | 'scatter';

interface FloorHeatmapChartProps {
  mode: HeatmapMode;
  points: HeatmapPoint[];
  floorPlanSource?: ImageSourcePropType;
  accentColor: string;
  textColor: string;
  mutedColor: string;
  borderColor: string;
  surfaceColor: string;
  height?: number;
}

const CATEGORY_COLORS: Record<CaseCategory, string> = {
  Fire: '#EF4444',
  Intruder: '#7C3AED',
  Injury: '#F59E0B',
  Maintenance: '#0D9488',
};

function getPointColor(category: string | undefined, fallback: string): string {
  if (!category) return fallback;
  const matched = CASE_CATEGORIES.find(
    (c) => c.toLowerCase() === category.trim().toLowerCase()
  );
  return matched ? CATEGORY_COLORS[matched] : fallback;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Maps normalized density t in [0, 1] to an RGBA thermal color string.
 * Low -> cyan/blue, Mid -> amber/orange, High -> crimson/yellow.
 */
function densityToThermalColor(t: number): string {
  const stops: { pos: number; r: number; g: number; b: number; a: number }[] = [
    { pos: 0.0, r: 14, g: 165, b: 233, a: 0.0 },
    { pos: 0.12, r: 14, g: 165, b: 233, a: 0.36 },
    { pos: 0.38, r: 34, g: 197, b: 94, a: 0.52 },
    { pos: 0.65, r: 245, g: 158, b: 11, a: 0.72 },
    { pos: 0.88, r: 239, g: 68, b: 68, a: 0.86 },
    { pos: 1.0, r: 254, g: 240, b: 138, a: 0.94 },
  ];

  const clamped = clamp01(t);
  for (let i = 0; i < stops.length - 1; i++) {
    const s0 = stops[i];
    const s1 = stops[i + 1];
    if (clamped >= s0.pos && clamped <= s1.pos) {
      const span = Math.max(1e-6, s1.pos - s0.pos);
      const localT = (clamped - s0.pos) / span;
      const r = Math.round(lerp(s0.r, s1.r, localT));
      const g = Math.round(lerp(s0.g, s1.g, localT));
      const b = Math.round(lerp(s0.b, s1.b, localT));
      const a = Number(lerp(s0.a, s1.a, localT).toFixed(3));
      return `rgba(${r}, ${g}, ${b}, ${a})`;
    }
  }

  return 'rgba(239, 68, 68, 0.85)';
}

interface KdeCell {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
}

/**
 * Computes a 2D Gaussian Kernel Density Estimation (KDE) surface over a grid
 * in normalized coordinate space [0, 1] x [0, 1].
 */
function computeGaussianKdeGrid(
  points: { x: number; y: number }[],
  plotX: number,
  plotY: number,
  plotW: number,
  plotH: number,
  cols = 44,
  rows = 32,
  sigma = 0.05
): KdeCell[] {
  if (points.length === 0) return [];

  const invTwoSigmaSq = 1 / (2 * sigma * sigma);
  const cutoffSq = (3.0 * sigma) ** 2; // Trim kernels beyond 3 sigma for fast evaluation
  const cellW = plotW / cols;
  const cellH = plotH / rows;

  const density = new Float64Array(cols * rows);
  let maxDensity = 0;

  for (let r = 0; r < rows; r++) {
    const ny = (r + 0.5) / rows;
    for (let c = 0; c < cols; c++) {
      const nx = (c + 0.5) / cols;
      let sum = 0;

      for (let i = 0; i < points.length; i++) {
        const dx = nx - points[i].x;
        const dy = ny - points[i].y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= cutoffSq) {
          sum += Math.exp(-distSq * invTwoSigmaSq);
        }
      }

      const idx = r * cols + c;
      density[idx] = sum;
      if (sum > maxDensity) {
        maxDensity = sum;
      }
    }
  }

  if (maxDensity <= 0) return [];

  // Normalize against a slightly dampened peak so dense clusters saturate cleanly
  // while single points still register with moderate intensity
  const normScale = maxDensity * 0.85;
  const cells: KdeCell[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const raw = density[r * cols + c];
      const normalized = clamp01(raw / normScale);
      if (normalized < 0.08) continue;

      cells.push({
        key: `kde-${r}-${c}`,
        x: plotX + c * cellW,
        y: plotY + r * cellH,
        w: cellW + 0.6, // Slight overlap prevents hairline seams between grid cells
        h: cellH + 0.6,
        fill: densityToThermalColor(normalized),
      });
    }
  }

  return cells;
}

export function FloorHeatmapChart({
  mode,
  points,
  floorPlanSource,
  accentColor,
  textColor,
  mutedColor,
  borderColor,
  surfaceColor,
  height = 260,
}: FloorHeatmapChartProps) {
  const width = 340;
  const pad = 12;
  const plotW = width - pad * 2;
  const plotH = height - pad * 2;

  const clampedPoints = useMemo(
    () =>
      points
        .filter(
          (pt) =>
            typeof pt.x === 'number' &&
            typeof pt.y === 'number' &&
            Number.isFinite(pt.x) &&
            Number.isFinite(pt.y)
        )
        .map((pt) => ({
          ...pt,
          x: clamp01(pt.x),
          y: clamp01(pt.y),
        })),
    [points]
  );

  const kdeCells = useMemo(() => {
    if (mode !== 'heat') return [];
    return computeGaussianKdeGrid(clampedPoints, pad, pad, plotW, plotH);
  }, [mode, clampedPoints, pad, plotW, plotH]);

  return (
    <View style={[styles.frame, { backgroundColor: surfaceColor, borderColor }]}>
      <View
        style={[
          styles.plotArea,
          {
            width: '100%',
            height,
            borderColor,
          },
        ]}
      >
        {floorPlanSource && (
          <Image
            source={floorPlanSource}
            style={styles.underlayImage}
            resizeMode="contain"
          />
        )}

        {floorPlanSource && (
          <View
            pointerEvents="none"
            style={[
              styles.underlayScrim,
              { backgroundColor: surfaceColor },
            ]}
          />
        )}

        <Svg
          width="100%"
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          style={styles.svgOverlay}
        >
          <Rect
            x={pad}
            y={pad}
            width={plotW}
            height={plotH}
            rx={8}
            fill="none"
            stroke={borderColor}
            strokeOpacity={0.5}
            strokeWidth={1}
          />

          {mode === 'heat' && (
            <G>
              {kdeCells.map((cell) => (
                <Rect
                  key={cell.key}
                  x={cell.x}
                  y={cell.y}
                  width={cell.w}
                  height={cell.h}
                  fill={cell.fill}
                />
              ))}
            </G>
          )}

          {mode === 'scatter' && (
            <G>
              {clampedPoints.map((pt) => {
                const cx = pad + pt.x * plotW;
                const cy = pad + pt.y * plotH;
                const color = getPointColor(pt.category, accentColor);
                return (
                  <G key={`scatter-${pt.id}`}>
                    <Circle
                      cx={cx}
                      cy={cy}
                      r={12}
                      fill={color}
                      fillOpacity={0.38}
                    />
                    <Circle
                      cx={cx}
                      cy={cy}
                      r={6.5}
                      fill={color}
                      fillOpacity={1}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    />
                  </G>
                );
              })}
            </G>
          )}

          {clampedPoints.length === 0 && (
            <SvgText
              x={width / 2}
              y={height / 2}
              fontSize={12}
              fill={mutedColor}
              textAnchor="middle"
            >
              No matching coordinates for this selection
            </SvgText>
          )}
        </Svg>
      </View>

      <View style={styles.legendRow}>
        <Text style={[styles.legendText, { color: mutedColor }]}>
          Mode:{' '}
          <Text style={{ color: textColor, fontWeight: '700' }}>
            {mode === 'heat' ? 'HEAT (2D KDE)' : 'SCATTER'}
          </Text>
        </Text>
        <Text style={[styles.legendText, { color: mutedColor }]}>
          Plotted points:{' '}
          <Text style={{ color: textColor, fontWeight: '700' }}>
            {clampedPoints.length}
          </Text>
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 8,
  },
  plotArea: {
    position: 'relative',
    borderWidth: 1,
    borderRadius: 8,
    overflow: 'hidden',
  },
  underlayImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    opacity: 0.45,
  },
  underlayScrim: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0,
  },
  svgOverlay: {
    backgroundColor: 'transparent',
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingTop: 6,
    paddingBottom: 2,
  },
  legendText: {
    fontSize: 12,
  },
});