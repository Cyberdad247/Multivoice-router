import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Camera,
  Cpu,
  Database,
  HardDrive,
  History,
  Loader2,
  RefreshCw,
  Server,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  HermesSystemTelemetry,
  HermesTelemetrySample,
  TelemetryMetricKey,
  VpsConnectionProfile,
  VpsTelemetryRecord,
} from '../../types/ecosystem';
import { telemetryHistoryService } from '../../lib/firestore';

interface TelemetryHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMetric: TelemetryMetricKey;
  vpsProfile: VpsConnectionProfile;
  currentTelemetry: HermesSystemTelemetry | null;
  sessionHistory: HermesTelemetrySample[];
  isAuthenticated: boolean;
}

interface MetricSpec {
  key: TelemetryMetricKey;
  label: string;
  unit: string;
  stroke: string;
  fill: string;
  icon: React.ComponentType<{ className?: string }>;
  accessor: (r: VpsTelemetryRecord) => number;
  formatValue: (v: number) => string;
}

const METRIC_SPECS: MetricSpec[] = [
  {
    key: 'latencyMs',
    label: 'Gateway Latency',
    unit: 'ms',
    stroke: '#d0b27a',
    fill: 'rgba(208, 178, 122, 0.16)',
    icon: Server,
    accessor: (r) => r.latencyMs,
    formatValue: (v) => `${Math.round(v)} ms`,
  },
  {
    key: 'cpuLoadPct',
    label: 'CPU Load',
    unit: '%',
    stroke: '#38bdf8',
    fill: 'rgba(56, 189, 248, 0.14)',
    icon: Cpu,
    accessor: (r) => r.cpuLoadPct,
    formatValue: (v) => `${v.toFixed(1)}%`,
  },
  {
    key: 'memoryPct',
    label: 'Memory Envelope',
    unit: '%',
    stroke: '#34d399',
    fill: 'rgba(52, 211, 153, 0.14)',
    icon: HardDrive,
    accessor: (r) => r.memoryPct,
    formatValue: (v) => `${v.toFixed(1)}%`,
  },
  {
    key: 'activeAgents',
    label: 'Active Agents',
    unit: '',
    stroke: '#c084fc',
    fill: 'rgba(192, 132, 252, 0.14)',
    icon: Users,
    accessor: (r) => r.activeAgents,
    formatValue: (v) => `${Math.round(v)}`,
  },
];

type RangeLimit = 15 | 40 | 120;

function MiniComparisonSparkline({
  records,
  accessor,
  stroke,
}: {
  records: VpsTelemetryRecord[];
  accessor: (r: VpsTelemetryRecord) => number;
  stroke: string;
}) {
  if (records.length < 2) {
    return <div className="h-8 w-full border-b border-white/10" />;
  }
  const values = records.map(accessor);
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const span = Math.max(1, maxVal - minVal);
  const w = 180;
  const h = 32;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - 3 - ((v - minVal) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-8 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={pts}
      />
    </svg>
  );
}

export function TelemetryHistoryModal({
  isOpen,
  onClose,
  initialMetric,
  vpsProfile,
  currentTelemetry,
  sessionHistory,
  isAuthenticated,
}: TelemetryHistoryModalProps) {
  const [activeMetric, setActiveMetric] = useState<TelemetryMetricKey>(initialMetric);
  const [rangeLimit, setRangeLimit] = useState<RangeLimit>(40);
  const [dbRecords, setDbRecords] = useState<VpsTelemetryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveMetric(initialMetric);
      setHoveredIdx(null);
      setConfirmClear(false);
    }
  }, [isOpen, initialMetric]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Subscribe to Firestore vps_telemetry_history while modal is open & user is authenticated
  useEffect(() => {
    if (!isOpen) return;
    if (!isAuthenticated) {
      setDbRecords([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = telemetryHistoryService.subscribeHistory(
      (records) => {
        setDbRecords(records);
        setLoading(false);
      },
      (err) => {
        setError(err.message || 'Unable to load VPS telemetry history from database.');
        setLoading(false);
      },
      undefined,
      120
    );

    return () => unsubscribe();
  }, [isOpen, isAuthenticated]);

  const handleRefreshDb = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await telemetryHistoryService.listHistory(undefined, 120);
      setDbRecords(rows);
    } catch (err: any) {
      setError(err?.message || 'Failed to query Firestore telemetry history.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  const handleCaptureSnapshot = useCallback(async () => {
    if (!isAuthenticated) {
      toast.info('Sign in to persist VPS telemetry snapshots to Firestore.');
      return;
    }
    if (!currentTelemetry) {
      toast.info('Waiting for an active Hermes telemetry reading first.');
      return;
    }
    setSaving(true);
    try {
      await telemetryHistoryService.recordSnapshot(vpsProfile.id, currentTelemetry);
      toast.success('Captured VPS health snapshot into Firestore.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not record telemetry snapshot.');
    } finally {
      setSaving(false);
    }
  }, [isAuthenticated, currentTelemetry, vpsProfile.id]);

  const handleClearHistory = useCallback(async () => {
    if (!isAuthenticated || dbRecords.length === 0) return;
    setClearing(true);
    try {
      await telemetryHistoryService.clearHistory(dbRecords);
      setDbRecords([]);
      setConfirmClear(false);
      toast.success('Cleared stored VPS telemetry history from Firestore.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to clear telemetry history.');
    } finally {
      setClearing(false);
    }
  }, [isAuthenticated, dbRecords]);

  // Convert live session samples into VpsTelemetryRecord fallback when signed out or before first DB write
  const sessionFallbackRecords = useMemo<VpsTelemetryRecord[]>(() => {
    return sessionHistory.map((s, idx) => ({
      id: `session_${idx}`,
      nodeId: vpsProfile.id,
      endpoint: currentTelemetry?.endpoint || 'local-host',
      source: currentTelemetry?.source || 'local-host',
      status: currentTelemetry?.status || 'local-fallback',
      latencyMs: s.latencyMs,
      cpuLoadPct: s.cpuLoadPct,
      loadAvg1m: currentTelemetry?.loadAvg1m ?? 0,
      memoryPct: s.memoryPct,
      memoryUsedGb: currentTelemetry?.memoryUsedGb ?? 0,
      memoryTotalGb: currentTelemetry?.memoryTotalGb ?? 8,
      uptimeSec: currentTelemetry?.uptimeSec ?? 0,
      modelsCount: currentTelemetry?.modelsCount ?? 0,
      activeAgents: currentTelemetry?.activeAgents ?? 1,
      queueDepth: currentTelemetry?.queueDepth ?? 0,
      httpStatus: currentTelemetry?.httpStatus ?? null,
      recordedAt: s.timestamp,
    }));
  }, [sessionHistory, vpsProfile.id, currentTelemetry]);

  const usingDatabase = isAuthenticated && dbRecords.length > 0;
  const allRecords = usingDatabase ? dbRecords : sessionFallbackRecords;
  const visibleRecords = useMemo(
    () => allRecords.slice(-rangeLimit),
    [allRecords, rangeLimit]
  );

  const metricSpec = useMemo(
    () => METRIC_SPECS.find((m) => m.key === activeMetric) || METRIC_SPECS[0],
    [activeMetric]
  );

  const stats = useMemo(() => {
    if (visibleRecords.length === 0) {
      return { min: 0, max: 0, avg: 0, latest: 0 };
    }
    const vals = visibleRecords.map(metricSpec.accessor);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const avg = vals.reduce((sum, v) => sum + v, 0) / vals.length;
    const latest = vals[vals.length - 1];
    return { min, max, avg, latest };
  }, [visibleRecords, metricSpec]);

  // Precompute SVG sparkline coordinates
  const chartGeometry = useMemo(() => {
    const width = 760;
    const height = 196;
    const padX = 14;
    const padTop = 18;
    const padBottom = 22;
    const plotW = width - padX * 2;
    const plotH = height - padTop - padBottom;

    if (visibleRecords.length === 0) {
      return { width, height, padX, padTop, padBottom, plotW, plotH, points: [], polyline: '', areaPath: '', yMin: 0, yMax: 100 };
    }

    const vals = visibleRecords.map(metricSpec.accessor);
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const yMin = metricSpec.unit === '%' ? Math.max(0, Math.floor(rawMin - 5)) : Math.max(0, Math.floor(rawMin * 0.85));
    const yMax =
      metricSpec.unit === '%'
        ? Math.min(100, Math.max(rawMax + 5, yMin + 10))
        : Math.max(rawMax * 1.15, yMin + 5);
    const span = Math.max(1, yMax - yMin);

    const points = visibleRecords.map((rec, idx) => {
      const value = metricSpec.accessor(rec);
      const x =
        visibleRecords.length === 1
          ? padX + plotW / 2
          : padX + (idx / (visibleRecords.length - 1)) * plotW;
      const y = padTop + plotH - ((value - yMin) / span) * plotH;
      return { x, y, value, record: rec };
    });

    const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const baselineY = padTop + plotH;
    const areaPath =
      points.length > 1
        ? `M${points[0].x.toFixed(1)},${baselineY} L${points
            .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(' L')} L${points[points.length - 1].x.toFixed(1)},${baselineY} Z`
        : '';

    return { width, height, padX, padTop, padBottom, plotW, plotH, points, polyline, areaPath, yMin, yMax };
  }, [visibleRecords, metricSpec]);

  if (!isOpen) return null;

  const focusedPoint =
    hoveredIdx !== null && chartGeometry.points[hoveredIdx]
      ? chartGeometry.points[hoveredIdx]
      : chartGeometry.points[chartGeometry.points.length - 1] || null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="VPS Telemetry History"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[90vh] rounded-xl bg-[#0d1117] border border-white/15 shadow-2xl overflow-hidden flex flex-col text-[#f0eee8]">
        {/* Modal Header */}
        <header className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono text-[#d0b27a]">
              <History className="w-3.5 h-3.5" />
              <span>
                {usingDatabase
                  ? `Firestore · vps_telemetry_history (${dbRecords.length} stored)`
                  : isAuthenticated
                    ? 'Firestore Connected · Showing Live Session Buffer'
                    : 'Session Buffer · Sign in to Query Firestore History'}
              </span>
            </div>
            <h3 className="mt-0.5 font-serif text-xl font-medium text-[#f0eee8]">
              VPS Telemetry History &amp; Health Sparkline
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCaptureSnapshot}
              disabled={saving || !currentTelemetry}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              <span>Capture Snapshot</span>
            </button>

            {isAuthenticated && (
              <button
                type="button"
                onClick={handleRefreshDb}
                disabled={loading}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs border border-white/15 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/30 disabled:opacity-45 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh DB</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[#939ba9] hover:text-[#f0eee8] border border-white/10 hover:border-white/25"
              aria-label="Close Telemetry History Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#080b10]">
          {/* Controls: Metric Switcher + Sample Window */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-md bg-[#0d1117] border border-white/10">
              {METRIC_SPECS.map((m) => {
                const Icon = m.icon;
                const active = activeMetric === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => {
                      setActiveMetric(m.key);
                      setHoveredIdx(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#d0b27a]/18 text-[#efdaab]'
                        : 'text-[#939ba9] hover:text-[#f0eee8]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0d1117] border border-white/10">
              {([15, 40, 120] as RangeLimit[]).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRangeLimit(n)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono tabular-nums transition-colors ${
                    rangeLimit === n
                      ? 'bg-[#d0b27a]/18 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  {n === 120 ? 'All (120)' : `Last ${n}`}
                </button>
              ))}
            </div>
          </div>

          {/* Summary KPIs (Tabular Numerals) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-white/10 border border-white/10 rounded-lg overflow-hidden">
            <div className="bg-[#0d1117] px-4 py-3">
              <div className="text-[11px] text-[#939ba9]">Latest Reading</div>
              <div className="mt-0.5 text-lg font-mono tabular-nums text-[#efdaab]">
                {visibleRecords.length > 0 ? metricSpec.formatValue(stats.latest) : '—'}
              </div>
            </div>
            <div className="bg-[#0d1117] px-4 py-3">
              <div className="text-[11px] text-[#939ba9]">Window Average</div>
              <div className="mt-0.5 text-lg font-mono tabular-nums text-[#f0eee8]">
                {visibleRecords.length > 0 ? metricSpec.formatValue(stats.avg) : '—'}
              </div>
            </div>
            <div className="bg-[#0d1117] px-4 py-3">
              <div className="text-[11px] text-[#939ba9]">Peak / Low</div>
              <div className="mt-0.5 text-lg font-mono tabular-nums text-[#f0eee8]">
                {visibleRecords.length > 0
                  ? `${metricSpec.formatValue(stats.max)} / ${metricSpec.formatValue(stats.min)}`
                  : '—'}
              </div>
            </div>
            <div className="bg-[#0d1117] px-4 py-3">
              <div className="text-[11px] text-[#939ba9]">Samples Plotted</div>
              <div className="mt-0.5 text-lg font-mono tabular-nums text-emerald-400">
                {visibleRecords.length}
                <span className="text-xs text-[#939ba9] ml-1.5">
                  {usingDatabase ? 'DB' : 'Live'}
                </span>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-md border border-red-500/30 bg-red-950/30 px-4 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          {/* Primary Interactive Sparkline Graph */}
          <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Activity className="w-3.5 h-3.5 text-[#d0b27a]" />
                <span className="font-medium text-[#f0eee8]">
                  {metricSpec.label} Trend
                </span>
                <span className="font-mono text-[11px] text-[#939ba9]">
                  · {vpsProfile.name}
                </span>
              </div>

              {focusedPoint && (
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
                  <span className="text-[#efdaab]">
                    {metricSpec.formatValue(focusedPoint.value)}
                  </span>
                  <span className="text-[#939ba9]">
                    {new Date(focusedPoint.record.recordedAt).toLocaleString()}
                  </span>
                  <span
                    className={
                      focusedPoint.record.status === 'online'
                        ? 'text-emerald-400'
                        : focusedPoint.record.status === 'local-fallback'
                          ? 'text-[#efdaab]'
                          : 'text-amber-400'
                    }
                  >
                    [{focusedPoint.record.status}]
                  </span>
                </div>
              )}
            </div>

            <div className="p-4">
              {loading && visibleRecords.length === 0 ? (
                <div className="h-48 flex flex-col items-center justify-center gap-2 text-xs text-[#939ba9]">
                  <Loader2 className="w-5 h-5 animate-spin text-[#d0b27a]" />
                  <span>Querying VPS telemetry snapshots from Firestore…</span>
                </div>
              ) : visibleRecords.length < 2 ? (
                <div className="h-48 flex flex-col items-center justify-center gap-2 text-center text-xs text-[#939ba9]">
                  <Database className="w-5 h-5 text-[#d0b27a]" />
                  <p className="max-w-md">
                    {visibleRecords.length === 0
                      ? 'No telemetry readings recorded yet. Click "Capture Snapshot" above or wait for the next Hermes poll cycle.'
                      : '1 reading recorded. Capture one more snapshot or wait a few seconds for the sparkline trajectory to render.'}
                  </p>
                </div>
              ) : (
                <svg
                  viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                  className="w-full h-52 block select-none"
                  role="img"
                  aria-label={`${metricSpec.label} historical sparkline`}
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  {/* Horizontal reference gridlines */}
                  {[0, 0.5, 1].map((ratio) => {
                    const y = chartGeometry.padTop + chartGeometry.plotH * ratio;
                    const labelVal =
                      chartGeometry.yMax -
                      (chartGeometry.yMax - chartGeometry.yMin) * ratio;
                    return (
                      <g key={ratio}>
                        <line
                          x1={chartGeometry.padX}
                          y1={y}
                          x2={chartGeometry.width - chartGeometry.padX}
                          y2={y}
                          stroke="rgba(255,255,255,0.07)"
                          strokeDasharray="3 4"
                        />
                        <text
                          x={chartGeometry.width - chartGeometry.padX}
                          y={y - 4}
                          textAnchor="end"
                          fill="rgba(147,155,169,0.72)"
                          fontSize="10"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {metricSpec.formatValue(labelVal)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Area Fill */}
                  {chartGeometry.areaPath && (
                    <path d={chartGeometry.areaPath} fill={metricSpec.fill} />
                  )}

                  {/* Sparkline Stroke */}
                  <polyline
                    fill="none"
                    stroke={metricSpec.stroke}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={chartGeometry.polyline}
                  />

                  {/* Active Crosshair */}
                  {focusedPoint && (
                    <>
                      <line
                        x1={focusedPoint.x}
                        y1={chartGeometry.padTop}
                        x2={focusedPoint.x}
                        y2={chartGeometry.padTop + chartGeometry.plotH}
                        stroke="rgba(239, 218, 171, 0.35)"
                        strokeDasharray="2 3"
                      />
                      <circle
                        cx={focusedPoint.x}
                        cy={focusedPoint.y}
                        r="4.5"
                        fill="#080b10"
                        stroke={metricSpec.stroke}
                        strokeWidth="2.2"
                      />
                    </>
                  )}

                  {/* Hover Hit Targets */}
                  {chartGeometry.points.map((pt, idx) => {
                    const sliceW = Math.max(
                      12,
                      chartGeometry.plotW / Math.max(1, chartGeometry.points.length)
                    );
                    return (
                      <rect
                        key={pt.record.id}
                        x={pt.x - sliceW / 2}
                        y={chartGeometry.padTop}
                        width={sliceW}
                        height={chartGeometry.plotH}
                        fill="transparent"
                        className="cursor-crosshair"
                        onMouseEnter={() => setHoveredIdx(idx)}
                      />
                    );
                  })}

                  {/* X-Axis Start & End Timestamps */}
                  <text
                    x={chartGeometry.padX}
                    y={chartGeometry.height - 4}
                    fill="rgba(147,155,169,0.75)"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {new Date(visibleRecords[0].recordedAt).toLocaleTimeString()}
                  </text>
                  <text
                    x={chartGeometry.width - chartGeometry.padX}
                    y={chartGeometry.height - 4}
                    textAnchor="end"
                    fill="rgba(147,155,169,0.75)"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {new Date(
                      visibleRecords[visibleRecords.length - 1].recordedAt
                    ).toLocaleTimeString()}
                  </text>
                </svg>
              )}
            </div>
          </div>

          {/* Multi-Metric Mini Comparison Row */}
          {visibleRecords.length >= 2 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {METRIC_SPECS.slice(0, 3).map((m) => {
                const latestVal = m.accessor(visibleRecords[visibleRecords.length - 1]);
                const isSelected = activeMetric === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setActiveMetric(m.key)}
                    className={`text-left rounded-lg p-3.5 border transition-colors ${
                      isSelected
                        ? 'bg-[#0d1117] border-[#d0b27a]/60'
                        : 'bg-[#0d1117] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#939ba9]">{m.label}</span>
                      <span className="font-mono tabular-nums text-[#f0eee8]">
                        {m.formatValue(latestVal)}
                      </span>
                    </div>
                    <MiniComparisonSparkline
                      records={visibleRecords}
                      accessor={m.accessor}
                      stroke={m.stroke}
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* Recorded Database Snapshots Audit Table */}
          <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#f0eee8]">
                Historical VPS Health Readings
              </span>
              {usingDatabase && (
                <div className="flex items-center gap-2">
                  {confirmClear ? (
                    <>
                      <span className="text-[11px] text-amber-300">Delete {dbRecords.length} rows?</span>
                      <button
                        type="button"
                        disabled={clearing}
                        onClick={handleClearHistory}
                        className="px-2 py-0.5 rounded text-[11px] bg-red-500/20 text-red-300 border border-red-500/40 hover:bg-red-500/30"
                      >
                        {clearing ? 'Clearing…' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="px-2 py-0.5 rounded text-[11px] text-[#939ba9] hover:text-[#f0eee8]"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#939ba9] hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear DB History</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {visibleRecords.length === 0 ? (
              <div className="p-4 text-xs text-[#939ba9]">
                No readings available in the selected window.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#0d1117] border-b border-white/10 text-[11px] text-[#939ba9] font-mono">
                    <tr>
                      <th className="py-2 px-3 font-medium">Recorded</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 px-3 font-medium text-right">Latency</th>
                      <th className="py-2 px-3 font-medium text-right">CPU</th>
                      <th className="py-2 px-3 font-medium text-right">Memory</th>
                      <th className="py-2 px-3 font-medium text-right">Agents</th>
                      <th className="py-2 px-3 font-medium">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono text-[11px] tabular-nums">
                    {[...visibleRecords].reverse().slice(0, 30).map((rec) => (
                      <tr key={rec.id} className="hover:bg-white/[0.03]">
                        <td className="py-2 px-3 text-[#f0eee8] whitespace-nowrap">
                          {new Date(rec.recordedAt).toLocaleTimeString()}
                        </td>
                        <td
                          className={`py-2 px-3 capitalize whitespace-nowrap ${
                            rec.status === 'online'
                              ? 'text-emerald-400'
                              : rec.status === 'local-fallback'
                                ? 'text-[#efdaab]'
                                : rec.status === 'degraded'
                                  ? 'text-amber-400'
                                  : 'text-red-400'
                          }`}
                        >
                          {rec.status}
                        </td>
                        <td className="py-2 px-3 text-right text-[#efdaab]">
                          {rec.latencyMs} ms
                        </td>
                        <td className="py-2 px-3 text-right text-sky-400">
                          {rec.cpuLoadPct}%
                        </td>
                        <td className="py-2 px-3 text-right text-emerald-400">
                          {rec.memoryPct}%
                        </td>
                        <td className="py-2 px-3 text-right text-[#f0eee8]">
                          {rec.activeAgents}
                        </td>
                        <td className="py-2 px-3 text-[#939ba9] truncate max-w-[160px]">
                          {rec.endpoint || rec.source}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
