import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';

import {
  AnalyticsChart,
  type ChartPresentation,
  type SeriesPoint,
} from '@/components/analytics-chart';
import {
  CASE_CATEGORIES,
  FloorHeatmapChart,
  type CaseCategory,
  type HeatmapMode,
  type HeatmapPoint,
} from '@/components/floor-heatmap-chart';
import { ApiError, getAnalyticsSummary, getAuthToken, type AnalyticsSummary } from '@/lib/api';
import {
  fetchFloorPlanBlob,
  listFloorPlans,
} from '@/lib/db';
import {
  caseMatchesFloor,
  DEFAULT_FLOOR_ID,
  FLOORS,
  getFloorById,
  isFloorId,
  type FloorId,
} from '@/lib/floors';

type DashboardStyleId = 'acme' | 'midnight' | 'contrast';
type HeatmapFloorFilter = 'all' | FloorId;

interface DashboardStyleTheme {
  id: DashboardStyleId;
  label: string;
  description: string;
  screenBg: string;
  surfaceBg: string;
  panelBg: string;
  borderColor: string;
  textPrimary: string;
  textSecondary: string;
  trackBg: string;
  defaultAccent: string;
  radius: number;
}

const STYLE_THEMES: Record<DashboardStyleId, DashboardStyleTheme> = {
  acme: {
    id: 'acme',
    label: 'Acme Clean',
    description: 'Light cards, soft shadows, crisp brand accent',
    screenBg: '#F5F7FA',
    surfaceBg: '#FFFFFF',
    panelBg: '#FFFFFF',
    borderColor: '#E5E7EB',
    textPrimary: '#111827',
    textSecondary: '#6B7280',
    trackBg: '#EEF2FF',
    defaultAccent: '#2563EB',
    radius: 16,
  },
  midnight: {
    id: 'midnight',
    label: 'Midnight Ops',
    description: 'Dark slate canvas with high-visibility telemetry cards',
    screenBg: '#0F172A',
    surfaceBg: '#1E293B',
    panelBg: '#1E293B',
    borderColor: '#334155',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    trackBg: '#0F172A',
    defaultAccent: '#38BDF8',
    radius: 12,
  },
  contrast: {
    id: 'contrast',
    label: 'High Contrast',
    description: 'Strong borders, sharp corners, maximum legibility',
    screenBg: '#FFFFFF',
    surfaceBg: '#FFFFFF',
    panelBg: '#F9FAFB',
    borderColor: '#111827',
    textPrimary: '#000000',
    textSecondary: '#1F2937',
    trackBg: '#E5E7EB',
    defaultAccent: '#1D4ED8',
    radius: 4,
  },
};

interface DashboardPrefs {
  styleId: DashboardStyleId;
  brandName: string;
  accentColor: string;
  compactMode: boolean;
  incidentChartType: Exclude<ChartPresentation, 'combo'>;
  responseChartType: Extract<ChartPresentation, 'line' | 'bar' | 'combo' | 'scatter'>;
  heatmapMode: HeatmapMode;
  heatmapFloor: HeatmapFloorFilter;
  heatmapCategories: Record<CaseCategory, boolean>;
  showOverview: boolean;
  showIncidents: boolean;
  showHotspots: boolean;
  showHeatmap: boolean;
  showResponseTime: boolean;
  showEmergencyServices: boolean;
  showAiAssistant: boolean;
}

const DEFAULT_PREFS: DashboardPrefs = {
  styleId: 'acme',
  brandName: 'Acme',
  accentColor: STYLE_THEMES.acme.defaultAccent,
  compactMode: false,
  incidentChartType: 'bar',
  responseChartType: 'line',
  heatmapMode: 'heat',
  heatmapFloor: 'all',
  heatmapCategories: {
    Fire: true,
    Intruder: true,
    Injury: true,
    Maintenance: true,
  },
  showOverview: true,
  showIncidents: true,
  showHotspots: true,
  showHeatmap: true,
  showResponseTime: true,
  showEmergencyServices: true,
  showAiAssistant: true,
};

const PREFS_STORAGE_KEY = 'analytics_screen_prefs_v3';
const ACCENT_PRESETS = ['#2563EB', '#0D9488', '#7C3AED', '#DC2626', '#D97706', '#38BDF8'];

const INCIDENT_MODES: { id: Exclude<ChartPresentation, 'combo'>; label: string }[] = [
  { id: 'bar', label: 'Bar' },
  { id: 'pie', label: 'Pie' },
  { id: 'line', label: 'Line' },
  { id: 'histogram', label: 'Histogram' },
  { id: 'scatter', label: 'Scatter' },
];

const RESPONSE_MODES: {
  id: Extract<ChartPresentation, 'line' | 'bar' | 'combo' | 'scatter'>;
  label: string;
}[] = [
  { id: 'line', label: 'Line' },
  { id: 'bar', label: 'Bar' },
  { id: 'combo', label: 'Combo' },
  { id: 'scatter', label: 'Scatter' },
];

// Placeholder response-time trend data until wired to a time-series endpoint
const responseTimes = [
  { month: 'Mar', pct: 72, secondary: 45 },
  { month: 'Apr', pct: 58, secondary: 62 },
  { month: 'May', pct: 64, secondary: 50 },
  { month: 'Jun', pct: 46, secondary: 70 },
  { month: 'Jul', pct: 52, secondary: 55 },
  { month: 'Aug', pct: 38, secondary: 80 },
];

function formatDuration(ms: number): string {
  if (!ms || ms <= 0) return '—';

  const totalMinutes = Math.round(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0) return `${hours}h ${minutes}m`;

  return `${minutes}m`;
}

function formatResolvedRate(closed: number, total: number): string {
  if (!total) return '—';

  return `${Math.round((closed / total) * 100)}%`;
}

export default function AnalyticsScreen() {
  const { width } = useWindowDimensions();
  const desktop = width >= 768;

  const [data, setData] = useState<(AnalyticsSummary & { heatmapPoints?: HeatmapPoint[] }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [restricted, setRestricted] = useState(false);

  const [prefs, setPrefs] = useState<DashboardPrefs>(DEFAULT_PREFS);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);

  

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(PREFS_STORAGE_KEY);
        if (active && raw) {
          const parsed = JSON.parse(raw);
          setPrefs({
            ...DEFAULT_PREFS,
            ...parsed,
            heatmapCategories: {
              ...DEFAULT_PREFS.heatmapCategories,
              ...(parsed.heatmapCategories ?? {}),
            },
          });
        }
      } catch {
        // Fallback to DEFAULT_PREFS if storage is unavailable
      } finally {
        if (active) setPrefsLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!prefsLoaded) return;
    AsyncStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs)).catch(() => {});
  }, [prefs, prefsLoaded]);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      (async () => {
        setLoading(true);
        setData(null);
        setRestricted(false);
        setError(null);

        try {
          const summary = await getAnalyticsSummary();

          if (active) {
            setData(summary);
          }
        } catch (e) {
          if (active) {
            setData(null);
            setRestricted(e instanceof ApiError && e.status === 403);
            setError(e instanceof Error ? e.message : 'Could not load analytics');
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      })();

      return () => {
        active = false;
      };
    }, [])
  );

  const theme = STYLE_THEMES[prefs.styleId] ?? STYLE_THEMES.acme;
  const accent = prefs.accentColor || theme.defaultAccent;
  const cardPad = prefs.compactMode ? 12 : 18;
  const sectionGap = prefs.compactMode ? 16 : 28;

  const selectStyle = (nextId: DashboardStyleId) => {
    const nextTheme = STYLE_THEMES[nextId];
    setPrefs((prev) => ({
      ...prev,
      styleId: nextId,
      accentColor: nextTheme.defaultAccent,
    }));
  };

  const togglePref = (key: keyof DashboardPrefs) => {
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const [uploadedFloorPlans, setUploadedFloorPlans] = useState<
  Partial<Record<FloorId, string>>
>({});
const floorPlanObjectUrls = useRef<string[]>([]);

useEffect(() => {
  let cancelled = false;

  async function loadFloorPlans() {
    try {
      if (!(await getAuthToken())) return;
      const plans = await listFloorPlans();
      if (cancelled) return;

      const next: Partial<Record<FloorId, string>> = {};
      const urls: string[] = [];

      for (const plan of plans) {
        if (!isFloorId(plan.floor)) continue;
        const blob = await fetchFloorPlanBlob(plan.floor);
        if (cancelled) {
          urls.forEach((u) => URL.revokeObjectURL(u));
          return;
        }
        if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          const uri = URL.createObjectURL(blob);
          urls.push(uri);
          next[plan.floor] = uri;
        }
      }

      if (cancelled) {
        urls.forEach((u) => URL.revokeObjectURL(u));
        return;
      }

      floorPlanObjectUrls.current.forEach((u) => URL.revokeObjectURL(u));
      floorPlanObjectUrls.current = urls;
      setUploadedFloorPlans(next);
    } catch {
      // Fall back to bundled floor plan assets if API fetch fails
    }
  }

  loadFloorPlans();

  return () => {
    cancelled = true;
    floorPlanObjectUrls.current.forEach((u) => URL.revokeObjectURL(u));
    floorPlanObjectUrls.current = [];
  };
}, []);

const activeUnderlayFloorId: FloorId =
  prefs.heatmapFloor === 'all' ? DEFAULT_FLOOR_ID : prefs.heatmapFloor;

const underlaySource = uploadedFloorPlans[activeUnderlayFloorId]
  ? { uri: uploadedFloorPlans[activeUnderlayFloorId]! }
  : getFloorById(activeUnderlayFloorId).image;

  const toggleHeatmapCategory = (category: CaseCategory) => {
    setPrefs((prev) => ({
      ...prev,
      heatmapCategories: {
        ...prev.heatmapCategories,
        [category]: !prev.heatmapCategories[category],
      },
    }));
  };

  const cardSurface = {
    backgroundColor: theme.surfaceBg,
    borderColor: theme.borderColor,
    borderWidth: theme.id === 'contrast' ? 2 : 1,
    borderRadius: theme.radius,
    padding: cardPad,
  };

  if (loading && !data) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor: theme.screenBg }]}>
        <ActivityIndicator size="large" color={accent} />
        <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
          Loading analytics…
        </Text>
      </View>
    );
  }

  if (restricted) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor: theme.screenBg }]}>
        <Text style={[styles.errorHint, { color: theme.textSecondary }]} accessibilityRole="text">
          You have restricted access. Contact admin.
        </Text>
      </View>
    );
  }

  if (error && !data) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor: theme.screenBg }]}>
        <Text style={[styles.errorTitle, { color: theme.textPrimary }]}>
          Analytics unavailable
        </Text>
        <Text style={styles.errorText}>{error}</Text>
        <Text style={[styles.errorHint, { color: theme.textSecondary }]}>
          Please try again shortly. If the problem continues, contact admin.
        </Text>
      </View>
    );
  }

  const summary = data!;

  const overview = [
    { number: String(summary.active), title: 'Active Cases' },
    { number: String(summary.closed), title: 'Closed Cases' },
    { number: formatDuration(summary.avgDurationMs), title: 'Avg Case Duration' },
    { number: formatResolvedRate(summary.closed, summary.total), title: 'Resolved' },
  ];

  const incidentData = summary.byCategory.length
    ? summary.byCategory.map((item) => ({
        name: item.category,
        number: item.count,
        text: `${item.count} Cases`,
      }))
    : [{ name: 'No data yet', number: 0, text: '0 Cases' }];

  const incidentSeriesPoints: SeriesPoint[] = incidentData.map((item) => ({
    label: item.name,
    value: item.number,
  }));

  const responseSeriesPoints: SeriesPoint[] = responseTimes.map((item) => ({
    label: item.month,
    value: item.pct,
    secondaryValue: item.secondary,
  }));

  const filteredHeatmapPoints: HeatmapPoint[] = (summary.heatmapPoints ?? []).filter(
    (pt) => {
      //console.log('pt', pt);
      const matchesFloor =
        prefs.heatmapFloor === 'all' ||
        caseMatchesFloor({ floor: pt.floor }, prefs.heatmapFloor);

      const normalizedCat = CASE_CATEGORIES.find(
        (cat) => cat.toLowerCase() === (pt.category ?? '').trim().toLowerCase()
      );
      const matchesCategory = normalizedCat
        ? Boolean(prefs.heatmapCategories[normalizedCat])
        : true;

      return matchesFloor && matchesCategory;
    }
  );

  const hotspots = summary.hotspots.length
    ? summary.hotspots.map((item) => ({
        name: item.label,
        incidents: `${item.count} incidents`,
      }))
    : [{ name: 'No locations yet', incidents: '0 incidents' }];

  const emergencyServices = [
    { name: 'Police Called', amount: `${summary.servicesContacted.police} Times` },
    { name: 'Fire Brigade Called', amount: `${summary.servicesContacted.fire} Times` },
    { name: 'Ambulance Called', amount: `${summary.servicesContacted.ambulance} Times` },
  ];

  const sectionToggles: { key: keyof DashboardPrefs; label: string }[] = [
    { key: 'showOverview', label: 'Overview KPIs' },
    { key: 'showIncidents', label: 'Number of Incidents' },
    { key: 'showHotspots', label: 'Incident Hotspots' },
    { key: 'showHeatmap', label: 'Floor Heatmap & Scatter' },
    { key: 'showResponseTime', label: 'Average Response Time' },
    { key: 'showEmergencyServices', label: 'Emergency Services' },
    { key: 'showAiAssistant', label: 'AI Assistant' },
  ];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.screenBg }]}
      contentContainerStyle={[styles.content, desktop && styles.desktopContent]}
      showsVerticalScrollIndicator={false}
    >
      {/* Header & Customization Trigger */}
      <View style={styles.headerRow}>
        <View>
          <View style={[styles.badge, { backgroundColor: accent }]}>
            <Text style={styles.badgeText}>
              {prefs.brandName || 'Workspace'} · {theme.label}
            </Text>
          </View>
          <Text style={[styles.screenTitle, { color: theme.textPrimary }]}>
            Analytics
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.customizeBtn,
            {
              backgroundColor: theme.surfaceBg,
              borderColor: customizeOpen ? accent : theme.borderColor,
              borderRadius: Math.min(theme.radius, 12),
            },
          ]}
          onPress={() => setCustomizeOpen((prev) => !prev)}
        >
          <Text style={[styles.customizeBtnText, { color: accent }]}>
            {customizeOpen ? 'Done' : 'Styles & Charts'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Customization Panel */}
      {customizeOpen && (
        <View
          style={[
            styles.customPanel,
            {
              backgroundColor: theme.panelBg,
              borderColor: accent,
              borderRadius: theme.radius,
            },
          ]}
        >
          <View style={styles.customPanelHeader}>
            <Text style={[styles.customPanelTitle, { color: theme.textPrimary }]}>
              Dashboard Style & Charts
            </Text>
            <TouchableOpacity onPress={() => setPrefs(DEFAULT_PREFS)}>
              <Text style={[styles.resetText, { color: accent }]}>Reset</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.styleOptionList}>
            {(Object.keys(STYLE_THEMES) as DashboardStyleId[]).map((id) => {
              const option = STYLE_THEMES[id];
              const activeStyle = prefs.styleId === id;
              return (
                <TouchableOpacity
                  key={id}
                  onPress={() => selectStyle(id)}
                  style={[
                    styles.styleOptionCard,
                    {
                      backgroundColor: theme.screenBg,
                      borderColor: activeStyle ? accent : theme.borderColor,
                      borderWidth: activeStyle ? 2 : 1,
                      borderRadius: Math.min(theme.radius, 12),
                    },
                  ]}
                >
                  <Text style={[styles.styleOptionTitle, { color: theme.textPrimary }]}>
                    {option.label}
                  </Text>
                  <Text style={[styles.styleOptionDesc, { color: theme.textSecondary }]}>
                    {option.description}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { color: theme.textPrimary }]}>
            Incident Chart Presentation
          </Text>
          <View style={styles.chipRow}>
            {INCIDENT_MODES.map((mode) => {
              const selected = prefs.incidentChartType === mode.id;
              return (
                <TouchableOpacity
                  key={mode.id}
                  onPress={() => setPrefs((p) => ({ ...p, incidentChartType: mode.id }))}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected ? accent : theme.screenBg,
                      borderColor: selected ? accent : theme.borderColor,
                      borderRadius: Math.min(theme.radius, 10),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? '#FFFFFF' : theme.textPrimary },
                    ]}
                  >
                    {mode.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { color: theme.textPrimary }]}>
            Response Time Presentation
          </Text>
          <View style={styles.chipRow}>
            {RESPONSE_MODES.map((mode) => {
              const selected = prefs.responseChartType === mode.id;
              return (
                <TouchableOpacity
                  key={mode.id}
                  onPress={() => setPrefs((p) => ({ ...p, responseChartType: mode.id }))}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected ? accent : theme.screenBg,
                      borderColor: selected ? accent : theme.borderColor,
                      borderRadius: Math.min(theme.radius, 10),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? '#FFFFFF' : theme.textPrimary },
                    ]}
                  >
                    {mode.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { color: theme.textPrimary }]}>
            Organization Label
          </Text>
          <TextInput
            style={[
              styles.textInput,
              {
                backgroundColor: theme.screenBg,
                borderColor: theme.borderColor,
                color: theme.textPrimary,
                borderRadius: Math.min(theme.radius, 10),
              },
            ]}
            value={prefs.brandName}
            onChangeText={(text) => setPrefs((p) => ({ ...p, brandName: text }))}
            placeholder="e.g. Acme"
            placeholderTextColor={theme.textSecondary}
          />

          <Text style={[styles.fieldLabel, { color: theme.textPrimary }]}>
            Accent Color
          </Text>
          <View style={styles.swatchRow}>
            {ACCENT_PRESETS.map((hex) => {
              const selected = accent.toLowerCase() === hex.toLowerCase();
              return (
                <TouchableOpacity
                  key={hex}
                  onPress={() => setPrefs((p) => ({ ...p, accentColor: hex }))}
                  style={[
                    styles.swatch,
                    { backgroundColor: hex },
                    selected && { borderWidth: 3, borderColor: theme.textPrimary },
                  ]}
                />
              );
            })}
          </View>

          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
              Compact Density
            </Text>
            <Switch
              value={prefs.compactMode}
              onValueChange={() => togglePref('compactMode')}
              trackColor={{ false: theme.borderColor, true: accent }}
            />
          </View>

          <Text style={[styles.fieldLabel, { color: theme.textPrimary, marginTop: 12 }]}>
            Visible Sections
          </Text>
          {sectionToggles.map((item) => (
            <View key={item.key} style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                {item.label}
              </Text>
              <Switch
                value={Boolean(prefs[item.key])}
                onValueChange={() => togglePref(item.key)}
                trackColor={{ false: theme.borderColor, true: accent }}
              />
            </View>
          ))}
        </View>
      )}

      {/* Overview */}
      {prefs.showOverview && (
        <View style={[styles.section, { marginBottom: sectionGap }]}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Overview
          </Text>

          <View style={[styles.stats, desktop && styles.statsDesktop]}>
            {overview.map((item) => (
              <View
                key={item.title}
                style={[
                  styles.statCard,
                  cardSurface,
                  { borderTopWidth: 3, borderTopColor: accent },
                  desktop && styles.statCardDesktop,
                ]}
              >
                <Text style={[styles.statNumber, { color: accent }]}>
                  {item.number}
                </Text>
                <Text style={[styles.statTitle, { color: theme.textSecondary }]}>
                  {item.title}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Incidents, Hotspots, and Response Time */}
      {(prefs.showIncidents || prefs.showHotspots || prefs.showResponseTime) && (
        <View style={[styles.largeRow, desktop && styles.largeRowDesktop]}>
          {prefs.showIncidents && (
            <View style={[styles.leftSide, desktop && styles.desktopColumn]}>
              <View style={[styles.section, { marginBottom: sectionGap }]}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  Number of incidents
                </Text>

                <View style={[styles.chartCard, cardSurface]}>
                  <AnalyticsChart
                    type={prefs.incidentChartType}
                    points={incidentSeriesPoints}
                    accentColor={accent}
                    textColor={theme.textPrimary}
                    mutedColor={theme.textSecondary}
                    gridColor={theme.borderColor}
                  />
                </View>

                {incidentData.map((item) => (
                  <View key={item.name} style={[styles.listItem, cardSurface]}>
                    <Text style={[styles.listTitle, { color: theme.textPrimary }]}>
                      {item.name}
                    </Text>
                    <Text style={[styles.listValue, { color: accent }]}>
                      {item.text}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {(prefs.showHotspots || prefs.showResponseTime) && (
            <View style={[styles.rightSide, desktop && styles.desktopColumn]}>
              {prefs.showHotspots && (
                <View style={[styles.section, { marginBottom: sectionGap }]}>
                  <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                    Incident Hotspots
                  </Text>

                  {hotspots.map((item) => (
                    <View key={item.name} style={[styles.listItem, cardSurface]}>
                      <Text style={[styles.listTitle, { color: theme.textPrimary }]}>
                        {item.name}
                      </Text>
                      <Text style={[styles.listValue, { color: accent }]}>
                        {item.incidents}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {prefs.showResponseTime && (
                <View style={[styles.section, { marginBottom: sectionGap }]}>
                  <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                    Average Response Time
                  </Text>

                  <View style={[styles.chartCard, cardSurface]}>
                    <AnalyticsChart
                      type={prefs.responseChartType}
                      points={responseSeriesPoints}
                      accentColor={accent}
                      secondaryColor="#F59E0B"
                      textColor={theme.textPrimary}
                      mutedColor={theme.textSecondary}
                      gridColor={theme.borderColor}
                    />

                    <Text style={[styles.chartText, { color: theme.textSecondary }]}>
                      Average response time: {formatDuration(summary.avgDurationMs)}
                    </Text>
                  </View>
                </View>
              )}
            </View>
          )}
        </View>
      )}

      {/* Floor Heatmap & Scatter Section */}
      {prefs.showHeatmap && (
        <View style={[styles.section, { marginBottom: sectionGap }]}>
          <View style={styles.heatmapHeader}>
            <Text
              style={[
                styles.sectionTitle,
                { color: theme.textPrimary, marginTop: 0, marginBottom: 0 },
              ]}
            >
              Floor Heatmap & Scatter
            </Text>

            <View style={styles.chipRow}>
              {(['heat', 'scatter'] as HeatmapMode[]).map((mode) => {
                const active = prefs.heatmapMode === mode;
                return (
                  <TouchableOpacity
                    key={mode}
                    onPress={() => setPrefs((p) => ({ ...p, heatmapMode: mode }))}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? accent : theme.screenBg,
                        borderColor: active ? accent : theme.borderColor,
                        borderRadius: Math.min(theme.radius, 10),
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? '#FFFFFF' : theme.textPrimary },
                      ]}
                    >
                      {mode === 'heat' ? 'Heatmap' : 'Scatter'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            <TouchableOpacity
              onPress={() => setPrefs((p) => ({ ...p, heatmapFloor: 'all' }))}
              style={[
                styles.chip,
                {
                  backgroundColor: prefs.heatmapFloor === 'all' ? accent : theme.surfaceBg,
                  borderColor: prefs.heatmapFloor === 'all' ? accent : theme.borderColor,
                  borderRadius: Math.min(theme.radius, 10),
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: prefs.heatmapFloor === 'all' ? '#FFFFFF' : theme.textPrimary },
                ]}
              >
                All Floors
              </Text>
            </TouchableOpacity>

            {FLOORS.map((floor) => {
              const active = prefs.heatmapFloor === floor.id;
              return (
                <TouchableOpacity
                  key={floor.id}
                  onPress={() => setPrefs((p) => ({ ...p, heatmapFloor: floor.id }))}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? accent : theme.surfaceBg,
                      borderColor: active ? accent : theme.borderColor,
                      borderRadius: Math.min(theme.radius, 10),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: active ? '#FFFFFF' : theme.textPrimary },
                    ]}
                  >
                    {floor.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.chipRow}>
            {CASE_CATEGORIES.map((category) => {
              const included = Boolean(prefs.heatmapCategories[category]);
              return (
                <TouchableOpacity
                  key={category}
                  onPress={() => toggleHeatmapCategory(category)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: included ? accent : theme.screenBg,
                      borderColor: included ? accent : theme.borderColor,
                      borderRadius: Math.min(theme.radius, 10),
                      opacity: included ? 1 : 0.65,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: included ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {included ? `✓ ${category}` : `+ ${category}`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.chartCard, cardSurface]}>
            <FloorHeatmapChart
              mode={prefs.heatmapMode}
              points={filteredHeatmapPoints}
              floorPlanSource={underlaySource}
              accentColor={accent}
              textColor={theme.textPrimary}
              mutedColor={theme.textSecondary}
              borderColor={theme.borderColor}
              surfaceColor={theme.screenBg}
            />
          </View>
        </View>
      )}

      {/* Emergency Services and AI */}
      {(prefs.showEmergencyServices || prefs.showAiAssistant) && (
        <View style={[styles.bottomRow, desktop && styles.bottomRowDesktop]}>
          {prefs.showEmergencyServices && (
            <View style={[styles.emergencySection, desktop && styles.emergencyDesktop]}>
              <View style={[styles.section, { marginBottom: sectionGap }]}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  Emergency Services
                </Text>

                <View style={[styles.emergencyCards, desktop && styles.emergencyCardsDesktop]}>
                  {emergencyServices.map((item) => (
                    <View
                      key={item.name}
                      style={[
                        styles.metricCard,
                        cardSurface,
                        desktop && styles.metricCardDesktop,
                      ]}
                    >
                      <Text style={[styles.metricTitle, { color: theme.textSecondary }]}>
                        {item.name}
                      </Text>
                      <Text style={[styles.metricNumber, { color: theme.textPrimary }]}>
                        {item.amount}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          )}

          {prefs.showAiAssistant && (
            <View style={[styles.aiSection, desktop && styles.aiDesktop]}>
              <View style={[styles.section, { marginBottom: sectionGap }]}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  AI Assistant
                </Text>
                <View style={[styles.metricCard, cardSurface]}>
                  <Text style={[styles.metricTitle, { color: theme.textSecondary }]}>
                    Coming soon
                  </Text>
                </View>
              </View>
            </View>
          )}
        </View>
      )}

      <View style={styles.bottomSpace} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  errorText: {
    color: '#DC2626',
    textAlign: 'center',
    marginBottom: 8,
  },
  errorHint: {
    textAlign: 'center',
    fontSize: 13,
  },
  content: {
    padding: 18,
  },
  desktopContent: {
    maxWidth: 960,
    alignSelf: 'center',
    width: '100%',
    paddingHorizontal: 32,
    paddingTop: 24,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 6,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  screenTitle: {
    fontSize: 26,
    fontWeight: '800',
  },
  customizeBtn: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  customizeBtnText: {
    fontWeight: '700',
    fontSize: 14,
  },
  customPanel: {
    borderWidth: 1.5,
    padding: 16,
    marginTop: 10,
    marginBottom: 12,
  },
  customPanelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  customPanelTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  resetText: {
    fontSize: 13,
    fontWeight: '700',
  },
  styleOptionList: {
    gap: 8,
    marginBottom: 14,
  },
  styleOptionCard: {
    padding: 12,
  },
  styleOptionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  styleOptionDesc: {
    fontSize: 12,
    marginTop: 2,
  },
  heatmapHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 16,
    marginBottom: 10,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  chip: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  textInput: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    marginBottom: 12,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  switchLabel: {
    fontSize: 14,
  },
  section: {
    marginBottom: 28,
  },
  sectionTitle: {
    fontSize: 21,
    fontWeight: '700',
    marginBottom: 14,
    marginTop: 16,
  },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  statsDesktop: {
    flexWrap: 'nowrap',
  },
  statCard: {
    width: '47%',
  },
  statCardDesktop: {
    width: 'auto',
    flex: 1,
  },
  statNumber: {
    fontSize: 28,
    fontWeight: '700',
  },
  statTitle: {
    marginTop: 6,
    fontSize: 14,
  },
  largeRow: {
    width: '100%',
  },
  largeRowDesktop: {
    flexDirection: 'row',
    gap: 20,
  },
  leftSide: {
    width: '100%',
  },
  rightSide: {
    width: '100%',
  },
  desktopColumn: {
    flex: 1,
  },
  chartCard: {
    marginBottom: 14,
  },
  listItem: {
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  listTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  listValue: {
    fontSize: 16,
    fontWeight: '700',
  },
  chartText: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: '600',
  },
  bottomRow: {
    width: '100%',
  },
  bottomRowDesktop: {
    flexDirection: 'row',
    gap: 20,
  },
  emergencySection: {
    width: '100%',
  },
  emergencyDesktop: {
    flex: 2,
  },
  aiSection: {
    width: '100%',
  },
  aiDesktop: {
    flex: 1,
  },
  emergencyCards: {
    width: '100%',
  },
  emergencyCardsDesktop: {
    flexDirection: 'row',
    gap: 12,
  },
  metricCard: {
    marginBottom: 12,
  },
  metricCardDesktop: {
    flex: 1,
    marginBottom: 0,
  },
  metricTitle: {
    fontSize: 15,
  },
  metricNumber: {
    marginTop: 8,
    fontSize: 24,
    fontWeight: '700',
  },
  bottomSpace: {
    height: 40,
  },
});