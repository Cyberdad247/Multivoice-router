import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Cpu,
  HardDrive,
  History,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Trash2,
  ArrowUpRight,
  Terminal,
  Users,
  Flag,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona } from '../../types/persona';
import {
  CrusadeMission,
  CrusadePriority,
  CrusadeStage,
  HermesTelemetrySample,
  TelemetryMetricKey,
  VpsConnectionProfile,
} from '../../types/ecosystem';
import { useHermesTelemetry } from '../../hooks/use-hermes-telemetry';
import { TelemetryHistoryModal } from './TelemetryHistoryModal';

interface CrusadeBoardViewProps {
  missions: CrusadeMission[];
  personas: Persona[];
  selectedPersona: Persona;
  vpsProfile: VpsConnectionProfile;
  hermesToken?: string;
  isAuthenticated: boolean;
  onSaveMission: (mission: CrusadeMission) => Promise<void>;
  onDeleteMission: (missionId: string) => Promise<void>;
  onDispatchToSwarm: (mission: CrusadeMission) => void;
  onDispatchToHermes: (mission: CrusadeMission) => void;
  onOpenHermesConfig?: () => void;
}

function formatUptime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0m';
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function TelemetrySparkline({
  samples,
  accessor,
  stroke = '#d0b27a',
}: {
  samples: HermesTelemetrySample[];
  accessor: (s: HermesTelemetrySample) => number;
  stroke?: string;
}) {
  if (samples.length < 2) {
    return <div className="h-7 w-full border-b border-white/10" />;
  }
  const values = samples.map(accessor);
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const span = Math.max(1, maxVal - minVal);
  const w = 160;
  const h = 28;
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - 3 - ((v - minVal) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-7 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
}

const STAGES: { id: CrusadeStage; label: string }[] = [
  { id: 'staging', label: 'Staging' },
  { id: 'active', label: 'Active' },
  { id: 'review', label: 'Review' },
  { id: 'completed', label: 'Completed' },
];

const PRIORITIES: { id: CrusadePriority; label: string; colorClass: string }[] = [
  { id: 'critical', label: 'Critical', colorClass: 'text-red-400' },
  { id: 'high', label: 'High', colorClass: 'text-[#efdaab]' },
  { id: 'standard', label: 'Standard', colorClass: 'text-[#939ba9]' },
];

export function CrusadeBoardView({
  missions,
  personas,
  selectedPersona,
  vpsProfile,
  hermesToken = '',
  isAuthenticated,
  onSaveMission,
  onDeleteMission,
  onDispatchToSwarm,
  onDispatchToHermes,
  onOpenHermesConfig,
}: CrusadeBoardViewProps) {
  const {
    telemetry,
    history: telemetryHistory,
    transport: telemetryTransport,
    isListening,
    isLoading: telemetryLoading,
    isPaused: telemetryPaused,
    intervalMs: telemetryIntervalMs,
    setIntervalMs: setTelemetryIntervalMs,
    togglePause: toggleTelemetryPause,
    refreshNow: refreshTelemetryNow,
  } = useHermesTelemetry({
    vpsProfile,
    hermesToken,
    initialIntervalMs: 5000,
    enabled: true,
    persistToFirestore: isAuthenticated,
    persistThrottleMs: 30000,
  });

  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyModalMetric, setHistoryModalMetric] = useState<TelemetryMetricKey>('latencyMs');

  const LATENCY_WARNING_THRESHOLD_MS = 200;
  const isLatencyWarning = Boolean(
    telemetry && telemetry.latencyMs > LATENCY_WARNING_THRESHOLD_MS
  );
  const isPollingActive = !telemetryPaused && isListening;

  const telemetryCardClass = isLatencyWarning
    ? 'rounded-md bg-[#0d1117] border border-red-500/80 telemetry-card-warning hover:bg-red-950/20 transition-colors p-4 space-y-2 text-left group'
    : `rounded-md bg-[#0d1117] border border-white/10 ${
        isPollingActive ? 'telemetry-card-nominal' : ''
      } hover:bg-white/[0.025] transition-colors p-4 space-y-2 text-left group`;

  const openHistoryModal = (metric: TelemetryMetricKey) => {
    setHistoryModalMetric(metric);
    setHistoryModalOpen(true);
  };

  const [stageFilter, setStageFilter] = useState<'all' | CrusadeStage>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(missions[0]?.id || '');
  const [isCreating, setIsCreating] = useState(false);

  // Create Mission form state
  const [newTitle, setNewTitle] = useState('');
  const [newCodename, setNewCodename] = useState('');
  const [newObjective, setNewObjective] = useState('');
  const [newPriority, setNewPriority] = useState<CrusadePriority>('high');
  const [newRoute, setNewRoute] = useState<'hermes-vps' | 'citadel-swarm'>('citadel-swarm');
  const [newKnightIds, setNewKnightIds] = useState<string[]>([selectedPersona.id]);
  const [newFirstMilestone, setNewFirstMilestone] = useState('');

  // Milestone inline composer for selected mission
  const [milestoneDraft, setMilestoneDraft] = useState('');

  const filteredMissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return missions.filter((m) => {
      if (stageFilter !== 'all' && m.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.codename.toLowerCase().includes(q) ||
        m.objective.toLowerCase().includes(q)
      );
    });
  }, [missions, stageFilter, searchQuery]);

  const activeMission = useMemo(() => {
    return (
      filteredMissions.find((m) => m.id === selectedId) ||
      missions.find((m) => m.id === selectedId) ||
      filteredMissions[0] ||
      null
    );
  }, [filteredMissions, missions, selectedId]);

  const stats = useMemo(() => {
    const total = missions.length;
    const active = missions.filter((m) => m.stage === 'active').length;
    const completed = missions.filter((m) => m.stage === 'completed').length;
    const allMilestones = missions.flatMap((m) => m.milestones);
    const doneMilestones = allMilestones.filter((ms) => ms.done).length;
    return {
      total,
      active,
      completed,
      doneMilestones,
      totalMilestones: allMilestones.length,
    };
  }, [missions]);

  const handleCreateMission = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = newTitle.trim();
    if (!trimmedTitle) {
      toast.error('Enter a mission title to create a campaign.');
      return;
    }

    const id = `crusade-${Date.now().toString(36)}`;
    const mission: CrusadeMission = {
      id,
      title: trimmedTitle.slice(0, 160),
      codename: (newCodename.trim() || `OP-${id.slice(-4).toUpperCase()}`).slice(0, 80),
      objective:
        newObjective.trim().slice(0, 1200) ||
        'Coordinate Knight squad execution and verify deliverables against Sentinel invariants.',
      stage: 'staging',
      priority: newPriority,
      targetRoute: newRoute,
      assignedKnightIds: newKnightIds.length > 0 ? newKnightIds : [selectedPersona.id],
      milestones: newFirstMilestone.trim()
        ? [{ id: `ms-${Date.now().toString(36)}`, title: newFirstMilestone.trim(), done: false }]
        : [{ id: `ms-${Date.now().toString(36)}`, title: 'Define initial execution checkpoint', done: false }],
    };

    await onSaveMission(mission);
    setSelectedId(mission.id);
    setNewTitle('');
    setNewCodename('');
    setNewObjective('');
    setNewFirstMilestone('');
    setIsCreating(false);
    toast.success(
      isAuthenticated
        ? `Mission "${mission.title}" saved to Firestore.`
        : `Mission "${mission.title}" created in session.`
    );
  };

  const handleUpdateStage = async (mission: CrusadeMission, stage: CrusadeStage) => {
    await onSaveMission({ ...mission, stage });
  };

  const handleUpdatePriority = async (mission: CrusadeMission, priority: CrusadePriority) => {
    await onSaveMission({ ...mission, priority });
  };

  const handleUpdateRoute = async (
    mission: CrusadeMission,
    targetRoute: 'hermes-vps' | 'citadel-swarm'
  ) => {
    await onSaveMission({ ...mission, targetRoute });
  };

  const handleToggleKnight = async (mission: CrusadeMission, knightId: string) => {
    const exists = mission.assignedKnightIds.includes(knightId);
    const nextIds = exists
      ? mission.assignedKnightIds.filter((id) => id !== knightId)
      : [...mission.assignedKnightIds, knightId];
    if (nextIds.length === 0) {
      toast.info('At least one Knight must remain assigned to a mission.');
      return;
    }
    await onSaveMission({ ...mission, assignedKnightIds: nextIds });
  };

  const handleToggleMilestone = async (mission: CrusadeMission, milestoneId: string) => {
    const nextMilestones = mission.milestones.map((ms) =>
      ms.id === milestoneId ? { ...ms, done: !ms.done } : ms
    );
    await onSaveMission({ ...mission, milestones: nextMilestones });
  };

  const handleAddMilestone = async (e: React.FormEvent, mission: CrusadeMission) => {
    e.preventDefault();
    const title = milestoneDraft.trim();
    if (!title) return;
    const nextMilestones = [
      ...mission.milestones,
      { id: `ms-${Date.now().toString(36)}`, title: title.slice(0, 200), done: false },
    ];
    await onSaveMission({ ...mission, milestones: nextMilestones });
    setMilestoneDraft('');
  };

  const handleRemoveMilestone = async (mission: CrusadeMission, milestoneId: string) => {
    const nextMilestones = mission.milestones.filter((ms) => ms.id !== milestoneId);
    await onSaveMission({ ...mission, milestones: nextMilestones });
  };

  const handleDelete = async (mission: CrusadeMission) => {
    await onDeleteMission(mission.id);
    toast.success(`Removed "${mission.title}".`);
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-white/10 border border-white/10 rounded-lg overflow-hidden">
        <div className="bg-[#0d1117] px-5 py-4">
          <div className="text-xs text-[#939ba9]">Total Campaigns</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-medium text-[#f0eee8]">
            {stats.total}
          </div>
        </div>
        <div className="bg-[#0d1117] px-5 py-4">
          <div className="text-xs text-[#939ba9]">Active Operations</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-medium text-[#efdaab]">
            {stats.active}
          </div>
        </div>
        <div className="bg-[#0d1117] px-5 py-4">
          <div className="text-xs text-[#939ba9]">Milestones Verified</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-medium text-[#f0eee8]">
            {stats.doneMilestones}
            <span className="text-sm text-[#939ba9]">/{stats.totalMilestones}</span>
          </div>
        </div>
        <div className="bg-[#0d1117] px-5 py-4">
          <div className="text-xs text-[#939ba9]">Completed Campaigns</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-medium text-emerald-400">
            {stats.completed}
          </div>
        </div>
      </div>

      {/* Real-Time Hermes VPS System Telemetry Cards */}
      <section
        aria-label="System Telemetry"
        data-latency-warning={isLatencyWarning ? 'true' : 'false'}
        className={`rounded-lg bg-[#0d1117] border overflow-hidden transition-colors ${
          isLatencyWarning
            ? 'border-red-500/80 telemetry-card-warning'
            : 'border-white/10'
        }`}
      >
        <div
          className={`px-5 py-3 border-b flex flex-wrap items-center justify-between gap-3 ${
            isLatencyWarning ? 'border-red-500/35 bg-red-950/15' : 'border-white/10'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {isLatencyWarning ? (
              <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
            ) : (
              <Activity className="w-3.5 h-3.5 text-[#d0b27a]" />
            )}
            <span className="font-medium text-[#f0eee8]">System Telemetry</span>
            <span aria-hidden="true" className="text-[#939ba9]">
              ·
            </span>
            <span className="font-mono text-[#939ba9]">
              {telemetry?.source === 'hermes-vps'
                ? 'Hermes VPS API'
                : 'Local Host Fallback'}
            </span>
            <span aria-hidden="true" className="text-[#939ba9]">
              ·
            </span>
            <span
              className={`font-mono ${
                isLatencyWarning
                  ? 'text-red-400 font-medium'
                  : telemetryPaused
                    ? 'text-[#939ba9]'
                    : isListening
                      ? 'text-emerald-400'
                      : 'text-amber-400'
              }`}
            >
              {isLatencyWarning
                ? `High Latency Warning (${telemetry?.latencyMs}ms > ${LATENCY_WARNING_THRESHOLD_MS}ms)`
                : telemetryPaused
                  ? 'Paused'
                  : isListening
                    ? `Live ${telemetryTransport.toUpperCase()} (${telemetryIntervalMs / 1000}s)`
                    : 'Reconnecting'}
            </span>
            {telemetry?.checkedAt && (
              <>
                <span aria-hidden="true" className="text-[#939ba9]">
                  ·
                </span>
                <span className="font-mono tabular-nums text-[#939ba9]">
                  Updated {new Date(telemetry.checkedAt).toLocaleTimeString()}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#080b10] border border-white/10">
              {[3000, 5000, 10000].map((ms) => (
                <button
                  key={ms}
                  type="button"
                  onClick={() => setTelemetryIntervalMs(ms)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums transition-colors ${
                    telemetryIntervalMs === ms
                      ? 'bg-[#d0b27a]/20 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  {ms / 1000}s
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleTelemetryPause}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs border border-white/10 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/25 whitespace-nowrap"
            >
              {telemetryPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
              <span>{telemetryPaused ? 'Resume' : 'Pause'}</span>
            </button>

            <button
              type="button"
              onClick={() => refreshTelemetryNow()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs border border-white/10 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/25 whitespace-nowrap"
            >
              <RefreshCw className={`w-3 h-3 ${telemetryLoading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>

            <button
              type="button"
              onClick={() => openHistoryModal('latencyMs')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs border border-[#d0b27a]/45 bg-[#d0b27a]/10 text-[#efdaab] hover:bg-[#d0b27a]/20 transition-colors whitespace-nowrap"
            >
              <History className="w-3 h-3" />
              <span>Telemetry History</span>
            </button>

            {onOpenHermesConfig && (
              <button
                type="button"
                onClick={onOpenHermesConfig}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs border border-white/15 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/30 whitespace-nowrap"
              >
                <span>Configure VPS</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3 bg-[#080b10]">
          {/* Card 1: Hermes Gateway Health & Latency */}
          <button
            type="button"
            onClick={() => openHistoryModal('latencyMs')}
            className={telemetryCardClass}
          >
            <div className="flex items-center justify-between text-xs text-[#939ba9]">
              <span className="inline-flex items-center gap-1.5 group-hover:text-[#efdaab] transition-colors">
                <Server
                  className={`w-3.5 h-3.5 ${
                    isLatencyWarning ? 'text-red-400' : 'text-[#d0b27a]'
                  }`}
                />
                <span>Hermes Gateway</span>
              </span>
              <span
                className={`font-mono text-[11px] capitalize ${
                  isLatencyWarning
                    ? 'text-red-400 font-medium'
                    : telemetry?.status === 'online'
                      ? 'text-emerald-400'
                      : telemetry?.status === 'local-fallback'
                        ? 'text-[#efdaab]'
                        : telemetry?.status === 'degraded'
                          ? 'text-amber-400'
                          : 'text-red-400'
                }`}
              >
                {isLatencyWarning
                  ? '> 200ms Alert'
                  : telemetry
                    ? telemetry.status === 'local-fallback'
                      ? 'Local Host'
                      : telemetry.status
                    : 'Polling…'}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div
                className={`text-xl font-mono tabular-nums font-medium ${
                  isLatencyWarning ? 'text-red-400' : 'text-[#f0eee8]'
                }`}
              >
                {telemetry ? `${telemetry.latencyMs} ms` : '—'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#939ba9]">
                {telemetry?.httpStatus ? `HTTP ${telemetry.httpStatus}` : 'No HTTP'}
              </div>
            </div>
            <TelemetrySparkline
              samples={telemetryHistory}
              accessor={(s) => s.latencyMs}
              stroke={isLatencyWarning ? '#f87171' : '#d0b27a'}
            />
            <div className="text-[11px] font-mono text-[#939ba9] truncate">
              {telemetry?.endpoint || 'Waiting for Hermes endpoint…'}
            </div>
          </button>

          {/* Card 2: Compute & CPU Load */}
          <button
            type="button"
            onClick={() => openHistoryModal('cpuLoadPct')}
            className={telemetryCardClass}
          >
            <div className="flex items-center justify-between text-xs text-[#939ba9]">
              <span className="inline-flex items-center gap-1.5 group-hover:text-[#efdaab] transition-colors">
                <Cpu
                  className={`w-3.5 h-3.5 ${
                    isLatencyWarning ? 'text-red-400' : 'text-[#d0b27a]'
                  }`}
                />
                <span>CPU &amp; Compute Load</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums">
                1m {telemetry ? telemetry.loadAvg1m.toFixed(2) : '—'}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-xl font-mono tabular-nums font-medium text-[#f0eee8]">
                {telemetry ? `${telemetry.cpuLoadPct}%` : '—'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#939ba9]">
                {telemetry ? `${telemetry.activeAgents} agents · Q:${telemetry.queueDepth}` : '—'}
              </div>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/5 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  (telemetry?.cpuLoadPct ?? 0) > 85 || isLatencyWarning
                    ? 'bg-red-400'
                    : 'bg-[#d0b27a]'
                }`}
                style={{ width: `${Math.min(100, telemetry?.cpuLoadPct ?? 0)}%` }}
              />
            </div>
            <TelemetrySparkline
              samples={telemetryHistory}
              accessor={(s) => s.cpuLoadPct}
              stroke={isLatencyWarning ? '#f87171' : '#38bdf8'}
            />
          </button>

          {/* Card 3: Memory Envelope (8GB Guard) */}
          <button
            type="button"
            onClick={() => openHistoryModal('memoryPct')}
            className={telemetryCardClass}
          >
            <div className="flex items-center justify-between text-xs text-[#939ba9]">
              <span className="inline-flex items-center gap-1.5 group-hover:text-[#efdaab] transition-colors">
                <HardDrive
                  className={`w-3.5 h-3.5 ${
                    isLatencyWarning ? 'text-red-400' : 'text-[#d0b27a]'
                  }`}
                />
                <span>Memory Envelope</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums">
                {telemetry ? `${telemetry.memoryPct}%` : '—'}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-xl font-mono tabular-nums font-medium text-[#f0eee8]">
                {telemetry ? `${telemetry.memoryUsedGb} GB` : '—'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#939ba9]">
                of {telemetry ? `${telemetry.memoryTotalGb} GB` : '8.0 GB'}
              </div>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/5 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  (telemetry?.memoryPct ?? 0) > 88 || isLatencyWarning
                    ? 'bg-red-400'
                    : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.min(100, telemetry?.memoryPct ?? 0)}%` }}
              />
            </div>
            <TelemetrySparkline
              samples={telemetryHistory}
              accessor={(s) => s.memoryPct}
              stroke={isLatencyWarning ? '#f87171' : '#34d399'}
            />
          </button>

          {/* Card 4: Runtime Uptime & Hermes Models */}
          <button
            type="button"
            onClick={() => openHistoryModal('activeAgents')}
            className={telemetryCardClass}
          >
            <div className="flex items-center justify-between text-xs text-[#939ba9]">
              <span className="inline-flex items-center gap-1.5 group-hover:text-[#efdaab] transition-colors">
                <Terminal
                  className={`w-3.5 h-3.5 ${
                    isLatencyWarning ? 'text-red-400' : 'text-[#d0b27a]'
                  }`}
                />
                <span>Uptime &amp; Models</span>
              </span>
              <span className="font-mono text-[11px] text-[#efdaab] truncate max-w-[110px]">
                {telemetry?.version || 'hermes'}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-xl font-mono tabular-nums font-medium text-[#f0eee8]">
                {telemetry ? formatUptime(telemetry.uptimeSec) : '—'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#939ba9]">
                {telemetry ? `${telemetry.modelsCount} models` : '—'}
              </div>
            </div>
            <div className="text-xs text-[#939ba9] pt-1 leading-snug line-clamp-2">
              {telemetry?.error
                ? telemetry.error
                : telemetry && telemetry.models.length > 0
                  ? `Active: ${telemetry.models.slice(0, 3).join(', ')}`
                  : telemetry?.source === 'local-host'
                    ? 'Set a public or Tailscale Hermes host to stream remote VPS metrics.'
                    : 'Hermes health telemetry stream nominal.'}
            </div>
          </button>
        </div>
      </section>

      <TelemetryHistoryModal
        isOpen={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        initialMetric={historyModalMetric}
        vpsProfile={vpsProfile}
        currentTelemetry={telemetry}
        sessionHistory={telemetryHistory}
        isAuthenticated={isAuthenticated}
      />

      {/* Filter & Actions Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#939ba9] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search campaigns, codenames, or objectives..."
              className="w-full h-9 pl-9 pr-3 rounded-md bg-[#0d1117] border border-white/10 text-sm text-[#f0eee8] placeholder:text-[#939ba9]/70 focus:outline-none focus:border-[#d0b27a]"
            />
          </div>

          <div className="inline-flex items-center p-0.5 rounded-md bg-[#0d1117] border border-white/10">
            <button
              type="button"
              onClick={() => setStageFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                stageFilter === 'all'
                  ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                  : 'text-[#939ba9] hover:text-[#f0eee8]'
              }`}
            >
              All
            </button>
            {STAGES.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStageFilter(st.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  stageFilter === st.id
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsCreating((prev) => !prev)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{isCreating ? 'Cancel New Mission' : 'Create Mission'}</span>
        </button>
      </div>

      {/* Inline Create Mission Drawer */}
      {isCreating && (
        <form
          onSubmit={handleCreateMission}
          className="p-5 rounded-lg bg-[#0d1117] border border-[#d0b27a]/40 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h3 className="font-serif text-lg font-medium text-[#f0eee8]">
              New Project Crusade Campaign
            </h3>
            <span className="text-xs text-[#939ba9]">
              {isAuthenticated ? 'Synced to Firestore' : 'Session storage (sign in to persist)'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs text-[#939ba9] mb-1.5">Mission Title</label>
              <input
                type="text"
                required
                maxLength={160}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Sovereign Telemetry Pipeline Verification"
                className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-sm text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#939ba9] mb-1.5">Codename</label>
              <input
                type="text"
                maxLength={80}
                value={newCodename}
                onChange={(e) => setNewCodename(e.target.value)}
                placeholder="OPERATION EXCALIBUR"
                className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-sm font-mono text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#939ba9] mb-1.5">Operational Objective</label>
            <textarea
              rows={2}
              maxLength={1200}
              value={newObjective}
              onChange={(e) => setNewObjective(e.target.value)}
              placeholder="Describe the concrete mission deliverable, target infrastructure, or verification criteria..."
              className="w-full p-3 rounded-md bg-[#080b10] border border-white/10 text-sm text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-[#939ba9] mb-1.5">Priority</label>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as CrusadePriority)}
                className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-sm text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="standard">Standard</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#939ba9] mb-1.5">Execution Route</label>
              <select
                value={newRoute}
                onChange={(e) => setNewRoute(e.target.value as 'hermes-vps' | 'citadel-swarm')}
                className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-sm text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              >
                <option value="citadel-swarm">Citadel Swarm (Gemini)</option>
                <option value="hermes-vps">Remote Hermes VPS</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#939ba9] mb-1.5">First Milestone</label>
              <input
                type="text"
                maxLength={200}
                value={newFirstMilestone}
                onChange={(e) => setNewFirstMilestone(e.target.value)}
                placeholder="Initial verification checkpoint"
                className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-sm text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#939ba9] mb-2">Assign Knight Squad</label>
            <div className="flex flex-wrap gap-2">
              {personas.map((p) => {
                const selected = newKnightIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      setNewKnightIds((prev) =>
                        prev.includes(p.id)
                          ? prev.length > 1
                            ? prev.filter((id) => id !== p.id)
                            : prev
                          : [...prev, p.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-md text-xs border transition-colors whitespace-nowrap shrink-0 ${
                      selected
                        ? 'bg-[#d0b27a]/15 border-[#d0b27a]/60 text-[#efdaab]'
                        : 'bg-[#080b10] border-white/10 text-[#939ba9] hover:text-[#f0eee8]'
                    }`}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="px-4 py-2 rounded-md text-xs text-[#939ba9] hover:text-[#f0eee8] border border-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab]"
            >
              Save Mission
            </button>
          </div>
        </form>
      )}

      {/* Main Split Workspace: Campaign List + Detail Inspector */}
      {filteredMissions.length === 0 ? (
        <div className="p-10 rounded-lg bg-[#0d1117] border border-white/10 text-center space-y-3">
          <Flag className="w-6 h-6 text-[#d0b27a] mx-auto" />
          <div className="text-sm font-medium text-[#f0eee8]">
            No campaigns match your current filter
          </div>
          <p className="text-xs text-[#939ba9] max-w-md mx-auto">
            Clear your search criteria or create a new Project Crusade mission to coordinate your
            Knights and Hermes VPS nodes.
          </p>
          <button
            type="button"
            onClick={() => {
              setStageFilter('all');
              setSearchQuery('');
              setIsCreating(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Mission</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Campaign Index */}
          <div className="lg:col-span-5 rounded-lg bg-[#0d1117] border border-white/10 divide-y divide-white/10 overflow-hidden">
            {filteredMissions.map((mission) => {
              const doneCount = mission.milestones.filter((m) => m.done).length;
              const totalCount = mission.milestones.length;
              const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
              const isSelected = activeMission?.id === mission.id;
              const priorityMeta = PRIORITIES.find((p) => p.id === mission.priority);

              return (
                <button
                  key={mission.id}
                  type="button"
                  onClick={() => setSelectedId(mission.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors block ${
                    isSelected ? 'bg-white/[0.05]' : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[#939ba9]">
                    <span className="font-mono text-[#d0b27a] truncate">{mission.codename}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {doneCount}/{totalCount} · {pct}%
                    </span>
                  </div>
                  <div
                    className={`mt-1 text-sm font-medium leading-snug ${
                      isSelected ? 'text-[#efdaab]' : 'text-[#f0eee8]'
                    }`}
                  >
                    {mission.title}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-[#939ba9]">
                    <span className="capitalize">{mission.stage}</span>
                    <span aria-hidden="true">·</span>
                    <span className={priorityMeta?.colorClass}>{priorityMeta?.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {mission.targetRoute === 'hermes-vps' ? 'Hermes VPS' : 'Citadel Swarm'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {mission.assignedKnightIds.length} Knights
                    </span>
                  </div>
                  <div className="mt-2.5 h-1 w-full rounded-full bg-white/5 overflow-hidden">
                    <div
                      className="h-full bg-[#d0b27a] transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Campaign Detail Inspector */}
          {activeMission && (
            <div className="lg:col-span-7 rounded-lg bg-[#0d1117] border border-white/10 p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs font-mono text-[#d0b27a]">
                    <span>{activeMission.codename}</span>
                    <span aria-hidden="true" className="text-[#939ba9]">
                      /
                    </span>
                    <span className="text-[#939ba9]">{activeMission.id}</span>
                  </div>
                  <h2 className="font-serif text-2xl font-medium text-[#f0eee8] leading-tight">
                    {activeMission.title}
                  </h2>
                  <p className="text-sm text-[#939ba9] leading-relaxed">
                    {activeMission.objective}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onDispatchToSwarm(activeMission)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] transition-colors whitespace-nowrap"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Launch Swarm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDispatchToHermes(activeMission)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60 hover:text-[#efdaab] transition-colors whitespace-nowrap"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    <span>Send to Hermes</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Stage, Priority & Execution Route Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="text-xs text-[#939ba9] mb-1.5">Campaign Stage</div>
                  <select
                    value={activeMission.stage}
                    onChange={(e) =>
                      handleUpdateStage(activeMission, e.target.value as CrusadeStage)
                    }
                    className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  >
                    {STAGES.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="text-xs text-[#939ba9] mb-1.5">Priority</div>
                  <select
                    value={activeMission.priority}
                    onChange={(e) =>
                      handleUpdatePriority(activeMission, e.target.value as CrusadePriority)
                    }
                    className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="text-xs text-[#939ba9] mb-1.5">Target Execution Lane</div>
                  <select
                    value={activeMission.targetRoute}
                    onChange={(e) =>
                      handleUpdateRoute(
                        activeMission,
                        e.target.value as 'hermes-vps' | 'citadel-swarm'
                      )
                    }
                    className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  >
                    <option value="citadel-swarm">Citadel Swarm (Gemini)</option>
                    <option value="hermes-vps">Remote Hermes VPS</option>
                  </select>
                </div>
              </div>

              {/* Assigned Knight Squad */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[#939ba9]">
                  <span>Assigned Knight Squad</span>
                  <span className="font-mono tabular-nums">
                    {activeMission.assignedKnightIds.length} active
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {personas.map((persona) => {
                    const assigned = activeMission.assignedKnightIds.includes(persona.id);
                    return (
                      <button
                        key={persona.id}
                        type="button"
                        onClick={() => handleToggleKnight(activeMission, persona.id)}
                        className={`px-3 py-1.5 rounded-md text-xs border transition-colors whitespace-nowrap shrink-0 ${
                          assigned
                            ? 'bg-[#d0b27a]/15 border-[#d0b27a]/60 text-[#efdaab]'
                            : 'bg-[#080b10] border-white/10 text-[#939ba9] hover:text-[#f0eee8]'
                        }`}
                      >
                        {persona.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tactical Milestones Checklist */}
              <div className="space-y-3 border-t border-white/10 pt-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium text-[#f0eee8]">Tactical Milestones</h3>
                  <span className="text-xs font-mono tabular-nums text-[#939ba9]">
                    {activeMission.milestones.filter((m) => m.done).length} of{' '}
                    {activeMission.milestones.length} complete
                  </span>
                </div>

                <div className="divide-y divide-white/10 border border-white/10 rounded-md bg-[#080b10]">
                  {activeMission.milestones.map((ms) => (
                    <div
                      key={ms.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleMilestone(activeMission, ms.id)}
                        className="flex items-center gap-3 text-left flex-1 min-w-0"
                      >
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            ms.done
                              ? 'bg-[#d0b27a] border-[#d0b27a] text-[#080b10]'
                              : 'border-white/25 bg-transparent'
                          }`}
                        >
                          {ms.done && <Check className="w-3 h-3" />}
                        </span>
                        <span
                          className={`text-xs leading-snug ${
                            ms.done ? 'line-through text-[#939ba9]' : 'text-[#f0eee8]'
                          }`}
                        >
                          {ms.title}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveMilestone(activeMission, ms.id)}
                        className="text-[#939ba9] hover:text-red-400 p-1 shrink-0"
                        title="Remove milestone"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={(e) => handleAddMilestone(e, activeMission)}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    maxLength={200}
                    value={milestoneDraft}
                    onChange={(e) => setMilestoneDraft(e.target.value)}
                    placeholder="Add a new verification milestone..."
                    className="flex-1 h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/70 focus:outline-none focus:border-[#d0b27a]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 h-9 rounded-md text-xs font-medium border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60 hover:text-[#efdaab] whitespace-nowrap shrink-0"
                  >
                    Add Milestone
                  </button>
                </form>
              </div>

              {/* Provenance Receipt & Danger Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10 text-xs">
                <div className="flex items-center gap-2 text-[#939ba9] min-w-0">
                  <ShieldCheck className="w-4 h-4 text-[#d0b27a] shrink-0" />
                  {activeMission.lastReceiptHash ? (
                    <span className="font-mono truncate">
                      Receipt: {activeMission.lastReceiptHash.slice(0, 24)}…
                    </span>
                  ) : (
                    <span>No swarm receipt recorded yet</span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleDelete(activeMission)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/30 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Campaign</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
