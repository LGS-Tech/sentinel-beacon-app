import React from 'react';
import { Text, View } from 'react-native';
import Svg, {
    Circle,
    G,
    Line,
    Path,
    Polyline,
    Rect,
    Text as SvgText,
} from 'react-native-svg';

export interface SeriesPoint {
  label: string;
  value: number;
  secondaryValue?: number; // Used by combo chart
}

interface AnalyticsChartProps {
  type: 'bar' | 'line' | 'pie' | 'histogram' | 'scatter' | 'combo';
  points: SeriesPoint[];
  accentColor: string;
  secondaryColor?: string;
  textColor: string;
  mutedColor: string;
  gridColor: string;
  height?: number;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describePieSlice(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return [
    `M ${cx} ${cy}`,
    `L ${start.x} ${start.y}`,
    `A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`,
    'Z',
  ].join(' ');
}

export function AnalyticsChart({
  type,
  points,
  accentColor,
  secondaryColor = '#F59E0B',
  textColor,
  mutedColor,
  gridColor,
  height = 220,
}: AnalyticsChartProps) {
  const width = 340;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const safePoints: SeriesPoint[] = points.length
    ? points.map((p) => ({
        label: p.label,
        value: Number(p.value) || 0,
        ...(p.secondaryValue !== undefined
          ? { secondaryValue: Number(p.secondaryValue) || 0 }
          : {}),
      }))
    : [{ label: 'None', value: 0 }];

  // Pie Chart
  if (type === 'pie') {
    const total = safePoints.reduce((sum, p) => sum + Math.max(0, p.value), 0);
    const cx = 95;
    const cy = height / 2;
    const radius = Math.min(cx - 16, height / 2 - 16);
    const palette = [accentColor, '#10B981', '#F59E0B', '#EC4899', '#6366F1', '#14B8A6'];

    let currentAngle = 0;

    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Svg width={190} height={height} viewBox={`0 0 190 ${height}`}>
          {total <= 0 ? (
            <Circle
              cx={cx}
              cy={cy}
              r={radius}
              fill={gridColor}
            />
          ) : (
            safePoints.map((pt, idx) => {
              const sliceVal = Math.max(0, pt.value);
              const sweep = (sliceVal / total) * 360;
              const start = currentAngle;
              const end = currentAngle + sweep;
              currentAngle = end;

              if (sweep >= 359.99) {
                return (
                  <Circle
                    key={pt.label + idx}
                    cx={cx}
                    cy={cy}
                    r={radius}
                    fill={palette[idx % palette.length]}
                  />
                );
              }

              return (
                <Path
                  key={pt.label + idx}
                  d={describePieSlice(cx, cy, radius, start, end)}
                  fill={palette[idx % palette.length]}
                />
              );
            })
          )}
        </Svg>

        <View style={{ flex: 1, gap: 6 }}>
          {safePoints.map((pt, idx) => (
            <View
              key={pt.label + idx}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: palette[idx % palette.length],
                }}
              />
              <Text style={{ color: textColor, fontSize: 12, flex: 1 }} numberOfLines={1}>
                {pt.label}
              </Text>
              <Text style={{ color: mutedColor, fontSize: 12, fontWeight: '700' }}>
                {pt.value}
              </Text>
            </View>
          ))}
        </View>
      </View>
    );
  }

  // Cartesian scales for bar, histogram, line, scatter, and combo
  const maxVal = Math.max(
    ...safePoints.map((p) => Math.max(p.value, p.secondaryValue ?? 0)),
    1
  );

  const stepX =
    safePoints.length > 1 ? plotW / (safePoints.length - 1) : plotW / 2;
  const colSlotW = plotW / safePoints.length;

  const getX = (i: number) =>
    type === 'line' || type === 'scatter'
      ? safePoints.length === 1
        ? padLeft + plotW / 2
        : padLeft + i * stepX
      : padLeft + i * colSlotW + colSlotW / 2;

  const getY = (val: number) =>
    padTop + plotH - (Math.max(0, val) / maxVal) * plotH;

  const isHistogram = type === 'histogram';
  const barWidth = isHistogram
    ? Math.max(8, colSlotW - 2) // Contiguous bins with minimal gap for histograms
    : Math.max(10, Math.min(28, colSlotW * 0.55));

  const lineCoords = safePoints.map((pt, i) => `${getX(i)},${getY(pt.value)}`).join(' ');
  const comboLineCoords = safePoints
    .map((pt, i) => `${getX(i)},${getY(pt.secondaryValue ?? pt.value)}`)
    .join(' ');

  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
      {/* Horizontal gridlines + Y-axis labels */}
      {[0, 0.5, 1].map((ratio) => {
        const y = padTop + plotH * (1 - ratio);
        const tickLabel = String(Math.round(maxVal * ratio));
        return (
          <G key={ratio}>
            <Line
              x1={padLeft}
              y1={y}
              x2={width - padRight}
              y2={y}
              stroke={gridColor}
              strokeWidth={1}
            />
            <SvgText
              x={padLeft - 6}
              y={y + 4}
              fontSize={9}
              fill={mutedColor}
              textAnchor="end"
            >
              {tickLabel}
            </SvgText>
          </G>
        );
      })}

      {/* Bars (Bar / Histogram / Combo base bars) */}
      {(type === 'bar' || type === 'histogram' || type === 'combo') &&
        safePoints.map((pt, i) => {
          const h = (Math.max(0, pt.value) / maxVal) * plotH;
          const x = getX(i) - barWidth / 2;
          const y = padTop + plotH - h;
          return (
            <Rect
              key={pt.label + i}
              x={x}
              y={y}
              width={barWidth}
              height={Math.max(0, h)}
              rx={isHistogram ? 1 : 4}
              fill={type === 'combo' ? `${accentColor}55` : accentColor}
            />
          );
        })}

      {/* 2D Line Chart */}
      {type === 'line' && (
        <>
          <Polyline
            fill="none"
            stroke={accentColor}
            strokeWidth={2.5}
            points={lineCoords}
          />
          {safePoints.map((pt, i) => (
            <Circle
              key={pt.label + i}
              cx={getX(i)}
              cy={getY(pt.value)}
              r={4}
              fill={accentColor}
            />
          ))}
        </>
      )}

      {/* Scatter Plot */}
      {type === 'scatter' &&
        safePoints.map((pt, i) => (
          <Circle
            key={pt.label + i}
            cx={getX(i)}
            cy={getY(pt.value)}
            r={5}
            fill={accentColor}
            fillOpacity={0.85}
          />
        ))}

      {/* Combination Chart (Bars + Overlay Line) */}
      {type === 'combo' && (
        <>
          <Polyline
            fill="none"
            stroke={secondaryColor}
            strokeWidth={2.5}
            points={comboLineCoords}
          />
          {safePoints.map((pt, i) => (
            <Circle
              key={pt.label + i}
              cx={getX(i)}
              cy={getY(pt.secondaryValue ?? pt.value)}
              r={3.5}
              fill={secondaryColor}
            />
          ))}
        </>
      )}

      {/* X-axis labels */}
      {safePoints.map((pt, i) => (
        <SvgText
          key={pt.label + i}
          x={getX(i)}
          y={height - 10}
          fontSize={9}
          fill={mutedColor}
          textAnchor="middle"
        >
          {pt.label}
        </SvgText>
      ))}
    </Svg>
  );
}