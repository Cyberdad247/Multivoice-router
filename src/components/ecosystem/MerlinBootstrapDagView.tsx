import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  FastForward,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Loader2,
  Copy,
  Check,
  Download,
  FileText,
  GitFork,
  Terminal,
  XCircle,
  Code2,
  Globe,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  BioKineticLaneId,
  MerlinContractDocument,
  MerlinDagNode,
  MerlinDagNodeStatus,
  MerlinDagStatePayload,
  MerlinImplementedFile,
} from '../../types/ecosystem';

type InspectorTab =
  | 'code'
  | 'preview'
  | 'blueprint'
  | 'task'
  | 'verification'
  | 'bootstrap-dag'
  | 'checks'
  | 'logs';

interface LiveProbeResult {
  id: string;
  label: string;
  endpoint: string;
  passed: boolean;
  status: number;
  summary: string;
}

const WAVE_HEADERS: { wave: number; title: string; subtitle: string }[] = [
  { wave: 0, title: 'Wave 0', subtitle: 'Foundation Freeze' },
  { wave: 1, title: 'Wave 1', subtitle: 'Parallel Swarm (3 Lanes)' },
  { wave: 2, title: 'Wave 2', subtitle: 'Runtime Coherence' },
  { wave: 3, title: 'Wave 3', subtitle: 'Verify & HITL Gate' },
  { wave: 4, title: 'Wave 4', subtitle: 'Provenance Seal' },
];

const LANE_ROSTER: {
  id: BioKineticLaneId;
  name: string;
  specialty: string;
}[] = [
  { id: 'sir-boris', name: 'Sir Boris', specialty: 'SSR Shell & Offline Assets' },
  { id: 'sir-codex', name: 'Sir Codex', specialty: 'Go Security, XSS & DirFS' },
  { id: 'sir-helio', name: 'Sir Helio', specialty: 'SearchDispatcher & WebMCP' },
  { id: 'lady-mnemosyne', name: 'Lady Mnemosyne', specialty: 'Canonical Docs & Audits' },
];

function getStatusDisplay(status: MerlinDagNodeStatus): {
  label: string;
  textClass: string;
  borderClass: string;
} {
  switch (status) {
    case 'verified':
      return {
        label: 'Verified',
        textClass: 'text-emerald-400',
        borderClass: 'border-emerald-500/35',
      };
    case 'running':
      return {
        label: 'Running',
        textClass: 'text-[#efdaab]',
        borderClass: 'border-[#d0b27a]/60',
      };
    case 'awaiting_hitl':
      return {
        label: 'Awaiting Approval',
        textClass: 'text-amber-400',
        borderClass: 'border-amber-500/50',
      };
    case 'revision_requested':
      return {
        label: 'Revision Flagged',
        textClass: 'text-red-400',
        borderClass: 'border-red-500/45',
      };
    case 'failed':
      return {
        label: 'Failed',
        textClass: 'text-red-400',
        borderClass: 'border-red-500/50',
      };
    default:
      return {
        label: 'Queued',
        textClass: 'text-[#939ba9]',
        borderClass: 'border-white/10',
      };
  }
}

export function MerlinBootstrapDagView() {
  const [dagState, setDagState] = useState<MerlinDagStatePayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('T1-1');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('code');
  const [selectedCodePath, setSelectedCodePath] = useState<string>(
    'tools/htmx-docs/pkg/htmxdocs/handlers.go'
  );
  const [previewPath, setPreviewPath] = useState<string>('/htmx-docs/');
  const [previewNonce, setPreviewNonce] = useState<number>(0);
  const [liveProbes, setLiveProbes] = useState<LiveProbeResult[]>([]);
  const [isProbing, setIsProbing] = useState(false);
  const [highlightCriticalPath, setHighlightCriticalPath] = useState(true);
  const [isActionBusy, setIsActionBusy] = useState(false);
  const [hitlNote, setHitlNote] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/merlin/dag/state');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: MerlinDagStatePayload = await res.json();
      setDagState(data);
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load Merlin Bootstrap DAG state.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchState();

    const es = new EventSource('/api/merlin/dag/stream');
    eventSourceRef.current = es;

    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    es.addEventListener('state', (ev) => {
      try {
        const next: MerlinDagStatePayload = JSON.parse((ev as MessageEvent).data);
        setDagState(next);
        setLoadError(null);
        setIsLoading(false);
      } catch {
        // ignore malformed frame
      }
    });

    es.addEventListener('node', (ev) => {
      try {
        const updatedNode: MerlinDagNode = JSON.parse((ev as MessageEvent).data);
        setDagState((prev) =>
          prev
            ? {
                ...prev,
                nodes: prev.nodes.map((n) => (n.id === updatedNode.id ? updatedNode : n)),
              }
            : prev
        );
      } catch {
        // ignore
      }
    });

    es.addEventListener('log', (ev) => {
      try {
        const entry = JSON.parse((ev as MessageEvent).data);
        setDagState((prev) => {
          if (!prev) return prev;
          if (prev.logs.some((l) => l.id === entry.id)) return prev;
          return { ...prev, logs: [...prev.logs.slice(-79), entry] };
        });
      } catch {
        // ignore
      }
    });

    es.addEventListener('verification', (ev) => {
      try {
        const checks = JSON.parse((ev as MessageEvent).data);
        setDagState((prev) => (prev ? { ...prev, verificationChecks: checks } : prev));
      } catch {
        // ignore
      }
    });

    return () => {
      es.close();
      eventSourceRef.current = null;
    };
  }, [fetchState]);

  const criticalSet = useMemo(
    () => new Set(dagState?.criticalPath || []),
    [dagState?.criticalPath]
  );

  const selectedNode = useMemo(() => {
    if (!dagState) return null;
    return dagState.nodes.find((n) => n.id === selectedNodeId) || dagState.nodes[0] || null;
  }, [dagState, selectedNodeId]);

  const downstreamIds = useMemo(() => {
    if (!dagState || !selectedNode) return [];
    return dagState.edges.filter((e) => e.from === selectedNode.id).map((e) => e.to);
  }, [dagState, selectedNode]);

  const activeContract: MerlinContractDocument | null = useMemo(() => {
    if (!dagState) return null;
    if (
      inspectorTab === 'blueprint' ||
      inspectorTab === 'task' ||
      inspectorTab === 'verification' ||
      inspectorTab === 'bootstrap-dag'
    ) {
      return dagState.contracts.find((c) => c.id === inspectorTab) || null;
    }
    return null;
  }, [dagState, inspectorTab]);

  const activeImplementedFile: MerlinImplementedFile | null = useMemo(() => {
    const files = dagState?.implementedFiles || [];
    if (files.length === 0) return null;
    return files.find((f) => f.path === selectedCodePath) || files[0] || null;
  }, [dagState?.implementedFiles, selectedCodePath]);

  const verifiedCount = useMemo(
    () => (dagState ? dagState.nodes.filter((n) => n.status === 'verified').length : 0),
    [dagState]
  );

  const passedChecksCount = useMemo(
    () => (dagState ? dagState.verificationChecks.filter((c) => c.passed).length : 0),
    [dagState]
  );

  const runLiveRuntimeProbes = useCallback(async () => {
    setIsProbing(true);
    const results: LiveProbeResult[] = [];
    try {
      // 1. Direct SSR vs HTMX Negotiation + Vary: HX-Request
      const ssrRes = await fetch('/htmx-docs/docs/architecture');
      const ssrText = await ssrRes.text();
      const vary = ssrRes.headers.get('vary') || '';
      const hxRes = await fetch('/htmx-docs/docs/architecture', {
        headers: { 'HX-Request': 'true' },
      });
      const hxText = await hxRes.text();
      const ssrOk =
        ssrRes.ok &&
        ssrText.includes('<!DOCTYPE html>') &&
        vary.toLowerCase().includes('hx-request') &&
        hxRes.ok &&
        !hxText.includes('<!DOCTYPE html>') &&
        hxText.includes('doc-fragment');
      results.push({
        id: 'probe-ssr',
        label: 'Dual SSR / HTMX Negotiation',
        endpoint: 'GET /htmx-docs/docs/architecture',
        passed: ssrOk,
        status: ssrRes.status,
        summary: ssrOk
          ? `Direct GET returned full shell with Vary: ${vary}; HX-Request returned <article class="doc-fragment">.`
          : 'SSR/HTMX negotiation mismatch.',
      });

      // 2. Embedded wave-0.md Resolution
      const waveRes = await fetch('/htmx-docs/docs/wave-0', {
        headers: { 'HX-Request': 'true' },
      });
      const waveText = await waveRes.text();
      const waveOk = waveRes.ok && waveText.includes('DOC-WAVE-0');
      results.push({
        id: 'probe-wave0',
        label: 'Wave 0 Document Route',
        endpoint: 'GET /htmx-docs/docs/wave-0',
        passed: waveOk,
        status: waveRes.status,
        summary: waveOk
          ? 'Resolved HTTP 200 with N002 DOC-WAVE-0 metadata header.'
          : 'Failed to resolve /docs/wave-0.',
      });

      // 3. XSS Escaping on /api/mcp
      const xssRes = await fetch('/htmx-docs/api/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'cmd=' + encodeURIComponent('<img src=x onerror=alert(1)>'),
      });
      const xssText = await xssRes.text();
      const xssOk = xssRes.ok && xssText.includes('&lt;img') && !xssText.includes('<img');
      results.push({
        id: 'probe-xss',
        label: 'XSS Input Escaping',
        endpoint: 'POST /htmx-docs/api/mcp',
        passed: xssOk,
        status: xssRes.status,
        summary: xssOk
          ? 'Injected HTML tag escaped safely to &lt;img without raw script/tag execution.'
          : 'Unescaped HTML detected.',
      });

      // 4. WebMCP JSON-RPC 2.0 + Honest Degraded CloudBrain Status
      const rpcRes = await fetch('/htmx-docs/api/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'verify_doc_hash', arguments: { slug: 'wave-0' } },
        }),
      });
      const rpcData = await rpcRes.json();
      const cbRes = await fetch('/htmx-docs/api/cloudbrain/status');
      const cbData = await cbRes.json();
      const rpcOk =
        rpcRes.ok &&
        rpcData?.result?.verified === true &&
        typeof rpcData?.result?.sha256 === 'string' &&
        cbData?.synthetic_stubs === false;
      results.push({
        id: 'probe-mcp',
        label: 'WebMCP JSON-RPC 2.0 & CloudBrain Status',
        endpoint: 'POST /htmx-docs/api/mcp',
        passed: rpcOk,
        status: rpcRes.status,
        summary: rpcOk
          ? `verify_doc_hash verified wave-0 (${String(rpcData.result.sha256).slice(0, 12)}) · CloudBrain: ${cbData.cloudbrain}.`
          : 'WebMCP JSON-RPC or CloudBrain status check failed.',
      });

      setLiveProbes(results);
      const passed = results.filter((r) => r.passed).length;
      toast.success(`Live runtime probes complete: ${passed}/${results.length} passed.`);
    } catch (err: any) {
      toast.error(err?.message || 'Live runtime probe failed.');
    } finally {
      setIsProbing(false);
    }
  }, []);

  const handleAction = async (
    endpoint: string,
    successMessage: string,
    body?: Record<string, unknown>
  ) => {
    setIsActionBusy(true);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data?.error || `Request failed (${res.status})`);
        return;
      }
      if (data?.state) {
        setDagState(data.state);
      } else if (data?.dagId) {
        setDagState(data);
      }
      toast.success(successMessage);
    } catch (err: any) {
      toast.error(err?.message || 'Orchestration request failed.');
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleHitlDecision = async (decision: 'approve' | 'revise') => {
    await handleAction(
      '/api/merlin/dag/hitl',
      decision === 'approve'
        ? 'HITL gate approved — Wave 4 provenance seal complete.'
        : 'HITL gate flagged for revision.',
      { decision, note: hitlNote.trim() }
    );
    if (decision === 'approve') {
      setHitlNote('');
    }
  };

  const handleCopyText = (text: string, id: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    toast.success(`Copied ${label} to clipboard.`);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleDownloadContract = (doc: MerlinContractDocument) => {
    const blob = new Blob([doc.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = doc.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${doc.filename}.`);
  };

  const handleExportBundle = () => {
    const link = document.createElement('a');
    link.href = '/api/merlin/dag/export';
    link.download = 'merlin-htmx-docs-remediation-bundle.md';
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success('Exporting complete remediation contract & diff bundle.');
  };

  if (isLoading) {
    return (
      <div className="p-10 rounded-lg bg-[#0d1117] border border-white/10 flex items-center justify-center gap-3 text-sm text-[#939ba9]">
        <Loader2 className="w-4 h-4 animate-spin text-[#d0b27a]" />
        <span>Loading Merlin Bootstrap DAG and workspace governance contracts...</span>
      </div>
    );
  }

  if (loadError || !dagState) {
    return (
      <div className="p-8 rounded-lg bg-[#0d1117] border border-red-500/30 text-center space-y-3">
        <AlertTriangle className="w-6 h-6 text-red-400 mx-auto" />
        <div className="text-sm font-medium text-[#f0eee8]">
          Unable to Load Merlin Bootstrap DAG
        </div>
        <p className="text-xs text-[#939ba9] max-w-md mx-auto">{loadError}</p>
        <button
          type="button"
          onClick={fetchState}
          className="px-4 py-2 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab]"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Action & Summary Surface */}
      <div className="p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h2 className="font-serif text-xl font-medium text-[#f0eee8]">
              Merlin Bootstrap DAG & Parallel Swarm
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#939ba9]">
              <span className="font-mono text-[#f0eee8]/85">{dagState.targetRepo}</span>
              <span aria-hidden="true">·</span>
              <span>Baseline: {dagState.canonicalBaseline}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={
                isActionBusy ||
                dagState.runStatus === 'paused_hitl' ||
                dagState.runStatus === 'completed'
              }
              onClick={() =>
                handleAction('/api/merlin/dag/run-wave', 'Executed next parallel frontier wave.')
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              {isActionBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              <span>Run Next Wave</span>
            </button>

            <button
              type="button"
              disabled={
                isActionBusy ||
                dagState.runStatus === 'paused_hitl' ||
                dagState.runStatus === 'completed'
              }
              onClick={() =>
                handleAction(
                  '/api/merlin/dag/run-all',
                  'Orchestrated waves up to approval checkpoint.'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60 hover:text-[#efdaab] disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Run All Waves</span>
            </button>

            <button
              type="button"
              disabled={isActionBusy}
              onClick={() =>
                handleAction('/api/merlin/dag/verify', 'Contract verification suite executed.')
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60 hover:text-[#efdaab] disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Verify Contracts</span>
            </button>

            <button
              type="button"
              onClick={handleExportBundle}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60 hover:text-[#efdaab] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Bundle</span>
            </button>

            <button
              type="button"
              disabled={isActionBusy}
              onClick={() => handleAction('/api/merlin/dag/reset', 'Reset DAG to Wave 0.')}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md text-xs text-[#939ba9] border border-white/10 hover:text-[#f0eee8] hover:border-white/25 disabled:opacity-45 transition-colors whitespace-nowrap"
              title="Reset DAG run state"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Clean Unboxed Telemetry & Topology Line */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10 text-xs">
          <div className="flex flex-wrap items-center gap-2.5 font-mono text-[#939ba9]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  sseConnected ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span className={sseConnected ? 'text-emerald-400' : 'text-amber-400'}>
                {sseConnected ? 'SSE Live' : 'Reconnecting'}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-[#f0eee8]">
              Nodes {verifiedCount}/{dagState.nodes.length}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-[#f0eee8]">
              Checks {passedChecksCount}/{dagState.verificationChecks.length}
            </span>
            <span aria-hidden="true">·</span>
            <span className={dagState.cycleFree ? 'text-emerald-400' : 'text-red-400'}>
              {dagState.cycleFree ? "Kahn's DAG: Acyclic" : 'Cycle Detected'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[200px]" title={dagState.aggregateReceiptHash}>
              SHA-256 {dagState.aggregateReceiptHash.slice(0, 12)}
            </span>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#939ba9] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={highlightCriticalPath}
              onChange={(e) => setHighlightCriticalPath(e.target.checked)}
              className="accent-[#d0b27a]"
            />
            <span>Highlight Critical Path ({dagState.criticalPath.length} hops)</span>
          </label>
        </div>
      </div>

      {/* Wave 3 Human-in-the-Loop (HITL) Governance Gate */}
      {dagState.runStatus === 'paused_hitl' && (
        <div className="p-5 rounded-lg bg-[#0d1117] border border-amber-500/45 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-400">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="text-sm font-medium">
                Human-in-the-Loop Approval Required (Gate T3-2)
              </span>
            </div>
            <span className="text-xs font-mono text-[#939ba9]">
              Security (BP-D) &amp; SSR Routing (BP-A) Boundary
            </span>
          </div>
          <p className="text-xs text-[#f0eee8]/85 leading-relaxed">
            Waves 0 through 3 automated verification checks have completed ({passedChecksCount}/
            {dagState.verificationChecks.length} passed). Inspect the Go escaping, rate-limiter, and
            SSR deep-link patches before approving Wave 4 provenance sealing.
          </p>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
            <input
              type="text"
              value={hitlNote}
              onChange={(e) => setHitlNote(e.target.value)}
              placeholder="Optional operator sign-off or revision note..."
              className="flex-1 h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isActionBusy}
                onClick={() => handleHitlDecision('approve')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approve &amp; Continue</span>
              </button>
              <button
                type="button"
                disabled={isActionBusy}
                onClick={() => handleHitlDecision('revise')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium border border-red-500/40 text-red-300 hover:bg-red-500/10 disabled:opacity-50 whitespace-nowrap"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Flag for Revision</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Workspace Grid: 5-Wave Topological DAG + Selected Node & Swarm Lanes */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* 5-Wave Topological DAG Columns */}
        <div className="xl:col-span-8 p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitFork className="w-4 h-4 text-[#d0b27a]" />
              <h3 className="text-sm font-medium text-[#f0eee8]">
                Topological 5-Wave Execution DAG
              </h3>
            </div>
            <span className="text-xs font-mono text-[#939ba9]">
              Order: {dagState.topologicalOrder.join(' → ')}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {WAVE_HEADERS.map((wh) => {
              const waveNodes = dagState.nodes.filter((n) => n.wave === wh.wave);
              const waveDone =
                waveNodes.length > 0 && waveNodes.every((n) => n.status === 'verified');
              const waveRunning = waveNodes.some((n) => n.status === 'running');

              return (
                <div
                  key={wh.wave}
                  className="p-3 rounded-md bg-[#080b10] border border-white/10 flex flex-col gap-2.5"
                >
                  <div className="pb-2 border-b border-white/10">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#efdaab]">{wh.title}</span>
                      <span
                        className={`text-[11px] font-mono ${
                          waveDone
                            ? 'text-emerald-400'
                            : waveRunning
                            ? 'text-[#efdaab]'
                            : 'text-[#939ba9]'
                        }`}
                      >
                        {waveDone ? 'Done' : waveRunning ? 'Active' : `${waveNodes.length} tasks`}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#939ba9] mt-0.5 truncate">{wh.subtitle}</div>
                  </div>

                  <div className="space-y-2.5">
                    {waveNodes.map((node) => {
                      const st = getStatusDisplay(node.status);
                      const isSelected = selectedNode?.id === node.id;
                      const isCritical = highlightCriticalPath && criticalSet.has(node.id);

                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          className={`w-full text-left p-2.5 rounded-md bg-[#0d1117] border transition-colors space-y-1.5 ${
                            isSelected
                              ? 'border-[#d0b27a] ring-1 ring-[#d0b27a]/30'
                              : isCritical
                              ? 'border-[#d0b27a]/35 hover:border-[#d0b27a]/65'
                              : `${st.borderClass} hover:border-white/25`
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-[11px] font-mono">
                            <span className="text-[#efdaab] font-semibold">{node.id}</span>
                            <span className={st.textClass}>{st.label}</span>
                          </div>

                          <div className="text-xs font-medium text-[#f0eee8] leading-snug">
                            {node.title}
                          </div>

                          <div className="text-[11px] text-[#939ba9] flex flex-wrap items-center gap-1">
                            <span>{node.ownerName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{node.pillar}</span>
                          </div>

                          {node.dependencies.length > 0 && (
                            <div className="text-[10.5px] font-mono text-[#939ba9]/80 truncate">
                              Needs: {node.dependencies.join(', ')}
                            </div>
                          )}

                          {node.durationMs !== undefined && (
                            <div className="text-[10.5px] font-mono tabular-nums text-emerald-400/90">
                              {node.durationMs} ms · {node.receiptHash}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Panel: Selected Node Details + Bio-Kinetic Developer Lanes */}
        <div className="xl:col-span-4 space-y-6">
          {selectedNode && (
            <div className="p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-mono text-[#efdaab]">
                    {selectedNode.id} · {selectedNode.pillar} · Wave {selectedNode.wave}
                  </div>
                  <h3 className="text-sm font-semibold text-[#f0eee8] mt-0.5">
                    {selectedNode.title}
                  </h3>
                </div>
                <span className={`text-xs font-mono shrink-0 ${getStatusDisplay(selectedNode.status).textClass}`}>
                  {getStatusDisplay(selectedNode.status).label}
                </span>
              </div>

              <p className="text-xs text-[#939ba9] leading-relaxed">{selectedNode.summary}</p>

              <div className="divide-y divide-white/10 border-t border-b border-white/10 text-xs">
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-[#939ba9]">Assigned Developer</span>
                  <span className="text-[#f0eee8] font-medium text-right">
                    {selectedNode.ownerName}
                  </span>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-[#939ba9]">Upstream Dependencies</span>
                  <div className="flex flex-wrap justify-end gap-1.5 font-mono">
                    {selectedNode.dependencies.length === 0 ? (
                      <span className="text-[#939ba9]">None (Root)</span>
                    ) : (
                      selectedNode.dependencies.map((depId) => (
                        <button
                          key={depId}
                          type="button"
                          onClick={() => setSelectedNodeId(depId)}
                          className="text-[#efdaab] hover:underline"
                        >
                          {depId}
                        </button>
                      ))
                    )}
                  </div>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-[#939ba9]">Unblocks</span>
                  <div className="flex flex-wrap justify-end gap-1.5 font-mono">
                    {downstreamIds.length === 0 ? (
                      <span className="text-[#939ba9]">Terminal Node</span>
                    ) : (
                      downstreamIds.map((nextId) => (
                        <button
                          key={nextId}
                          type="button"
                          onClick={() => setSelectedNodeId(nextId)}
                          className="text-[#efdaab] hover:underline"
                        >
                          {nextId}
                        </button>
                      ))
                    )}
                  </div>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-[#939ba9]">Invariants</span>
                  <span className="font-mono text-[#f0eee8]/85 text-right">
                    {selectedNode.invariants.join(', ')}
                  </span>
                </div>
              </div>

              {/* Remediation Diff / Spec Preview */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#939ba9]">Remediation Patch Specification</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        selectedNode.patchPreview,
                        `patch-${selectedNode.id}`,
                        `${selectedNode.id} patch spec`
                      )
                    }
                    className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#efdaab]"
                  >
                    {copiedId === `patch-${selectedNode.id}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copy</span>
                  </button>
                </div>
                <pre className="p-3 rounded-md bg-[#06080c] border border-white/10 text-[11px] font-mono text-[#f0eee8]/90 overflow-x-auto max-h-52 leading-relaxed">
                  {selectedNode.patchPreview}
                </pre>
              </div>

              {selectedNode.verificationNotes && selectedNode.verificationNotes.length > 0 && (
                <div className="space-y-1 pt-1">
                  <div className="text-xs text-[#939ba9]">Verification Evidence</div>
                  <ul className="space-y-1 text-xs font-mono text-emerald-400/90">
                    {selectedNode.verificationNotes.map((note, idx) => (
                      <li key={idx}>• {note}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Bio-Kinetic Developer Lanes Telemetry */}
          <div className="p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-3">
            <h3 className="text-sm font-medium text-[#f0eee8]">Bio-Kinetic Developer Lanes</h3>
            <div className="divide-y divide-white/10 border-t border-white/10 text-xs">
              {LANE_ROSTER.map((lane) => {
                const laneNodes = dagState.nodes.filter((n) => n.laneId === lane.id);
                const done = laneNodes.filter((n) => n.status === 'verified').length;
                const running = laneNodes.some((n) => n.status === 'running');
                return (
                  <div key={lane.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-[#f0eee8]">{lane.name}</div>
                      <div className="text-[11px] text-[#939ba9] truncate">{lane.specialty}</div>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div
                        className={
                          running
                            ? 'text-[#efdaab]'
                            : done === laneNodes.length && laneNodes.length > 0
                            ? 'text-emerald-400'
                            : 'text-[#f0eee8]'
                        }
                      >
                        {done}/{laneNodes.length}
                      </div>
                      <div className="text-[10.5px] text-[#939ba9]">
                        {running
                          ? 'Executing'
                          : done === laneNodes.length
                          ? 'Complete'
                          : 'Standby'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Workspace: Live Governance Markdown Contracts, Verification Suite & Stream Logs */}
      <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10 bg-[#080b10]/70 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-md bg-[#080b10] border border-white/10">
            {(
              [
                {
                  id: 'code',
                  label: `Implemented Code (${dagState.implementedFiles?.length || 0})`,
                },
                { id: 'preview', label: 'Live Preview (/htmx-docs)' },
                { id: 'blueprint', label: 'blueprint.md' },
                { id: 'task', label: 'task.md' },
                { id: 'verification', label: 'verification.md' },
                { id: 'bootstrap-dag', label: 'bootstrap-dag.md' },
                {
                  id: 'checks',
                  label: `Verification Suite (${passedChecksCount}/${dagState.verificationChecks.length})`,
                },
                { id: 'logs', label: `Execution Log (${dagState.logs.length})` },
              ] as { id: InspectorTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInspectorTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  inspectorTab === tab.id
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeContract && (
            <div className="flex items-center gap-2 shrink-0 text-xs">
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    activeContract.content,
                    `doc-${activeContract.id}`,
                    activeContract.filename
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/25 transition-colors whitespace-nowrap"
              >
                {copiedId === `doc-${activeContract.id}` ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>Copy Markdown</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadContract(activeContract)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-white/10 text-[#939ba9] hover:text-[#efdaab] hover:border-[#d0b27a]/40 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .md</span>
              </button>
            </div>
          )}

          {inspectorTab === 'code' && activeImplementedFile && (
            <div className="flex items-center gap-2 shrink-0 text-xs">
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    activeImplementedFile.content,
                    `impl-${activeImplementedFile.path}`,
                    activeImplementedFile.path
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/25 transition-colors whitespace-nowrap"
              >
                {copiedId === `impl-${activeImplementedFile.path}` ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>Copy Source</span>
              </button>
            </div>
          )}

          {inspectorTab === 'preview' && (
            <div className="flex items-center gap-2 shrink-0 text-xs">
              <button
                type="button"
                disabled={isProbing}
                onClick={runLiveRuntimeProbes}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#d0b27a] text-[#080b10] font-semibold hover:bg-[#efdaab] disabled:opacity-50 whitespace-nowrap"
              >
                {isProbing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>Run Live HTTP Probes</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewNonce((n) => n + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8] whitespace-nowrap"
                title="Reload preview frame"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reload</span>
              </button>
            </div>
          )}
        </div>

        {/* Tab Panel: Implemented Go 1.23 & Profile C Source Browser */}
        {inspectorTab === 'code' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
            <div className="lg:col-span-4 max-h-[460px] overflow-y-auto divide-y divide-white/5 bg-[#080b10]/50">
              {(dagState.implementedFiles || []).map((file) => {
                const isSelected = activeImplementedFile?.path === file.path;
                const shortPath = file.path.replace(/^tools\/htmx-docs\//, '');
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedCodePath(file.path)}
                    className={`w-full text-left px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-[#d0b27a]/12 text-[#efdaab]'
                        : 'text-[#f0eee8]/85 hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <Code2 className="w-3.5 h-3.5 text-[#d0b27a] shrink-0" />
                      <span className="font-mono text-xs truncate">{shortPath}</span>
                    </div>
                    <span className="font-mono text-[11px] text-[#939ba9] shrink-0 tabular-nums">
                      {file.pillar} · {file.lineCount}L
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8 p-4 space-y-3">
              {activeImplementedFile ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#939ba9]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[#f0eee8]">{activeImplementedFile.path}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#efdaab]">{activeImplementedFile.pillar}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {(activeImplementedFile.byteSize / 1024).toFixed(1)} KB
                      </span>
                    </div>
                    <span title={activeImplementedFile.sha256}>
                      SHA-256: {activeImplementedFile.sha256.slice(0, 16)}
                    </span>
                  </div>
                  <pre className="p-4 rounded-md bg-[#06080c] border border-white/10 text-xs font-mono text-[#f0eee8]/90 overflow-x-auto max-h-[395px] leading-relaxed">
                    {activeImplementedFile.content}
                  </pre>
                </>
              ) : (
                <div className="py-10 text-center text-xs text-[#939ba9]">
                  No implemented source files detected yet.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab Panel: Live Remediated /htmx-docs Runtime Preview & HTTP Probes */}
        {inspectorTab === 'preview' && (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Globe className="w-4 h-4 text-[#d0b27a]" />
                <span className="text-[#939ba9]">Route:</span>
                {[
                  { label: 'Home Shell', path: '/htmx-docs/' },
                  { label: '/docs/architecture (SSR)', path: '/htmx-docs/docs/architecture' },
                  { label: '/docs/wave-0 (SSR)', path: '/htmx-docs/docs/wave-0' },
                  { label: '/docs/getting-started', path: '/htmx-docs/docs/getting-started' },
                ].map((route) => (
                  <button
                    key={route.path}
                    type="button"
                    onClick={() => setPreviewPath(route.path)}
                    className={`px-2.5 py-1 rounded font-mono border transition-colors ${
                      previewPath === route.path
                        ? 'border-[#d0b27a] text-[#efdaab] bg-[#d0b27a]/10'
                        : 'border-white/10 text-[#939ba9] hover:text-[#f0eee8]'
                    }`}
                  >
                    {route.label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[#939ba9]">
                Serving live files from tools/htmx-docs/pkg/htmxdocs/
              </span>
            </div>

            {liveProbes.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {liveProbes.map((probe) => (
                  <div
                    key={probe.id}
                    className={`p-3 rounded-md bg-[#080b10] border text-xs space-y-1 ${
                      probe.passed ? 'border-emerald-500/35' : 'border-red-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#f0eee8]">{probe.label}</span>
                      <span
                        className={`font-mono ${
                          probe.passed ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        HTTP {probe.status} · {probe.passed ? 'Pass' : 'Fail'}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-[#efdaab]/85">{probe.endpoint}</div>
                    <div className="text-[#939ba9] leading-relaxed">{probe.summary}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-md overflow-hidden border border-white/15 bg-[#06080c]">
              <iframe
                key={`${previewPath}-${previewNonce}`}
                src={previewPath}
                title="Live Remediated Camelot htmx-docs Runtime"
                className="w-full h-[520px] bg-[#0B0C0E]"
              />
            </div>
          </div>
        )}

        {/* Tab Panel: Markdown Contract Viewer */}
        {activeContract && (
          <div className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#939ba9]">
              <div className="flex flex-wrap items-center gap-2">
                <FileText className="w-3.5 h-3.5 text-[#d0b27a]" />
                <span className="text-[#f0eee8]">{activeContract.filename}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{activeContract.lineCount} lines</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {(activeContract.byteSize / 1024).toFixed(1)} KB
                </span>
              </div>
              <span className="truncate max-w-sm" title={activeContract.sha256}>
                SHA-256: {activeContract.sha256}
              </span>
            </div>

            <pre className="p-4 rounded-md bg-[#06080c] border border-white/10 text-xs font-mono text-[#f0eee8]/90 overflow-x-auto max-h-[420px] leading-relaxed whitespace-pre-wrap">
              {activeContract.content}
            </pre>
          </div>
        )}

        {/* Tab Panel: Automated Verification Suite */}
        {inspectorTab === 'checks' && (
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#939ba9]">
                Live server assertions evaluated directly against workspace contracts and Kahn&apos;s
                DAG topology.
              </span>
              <button
                type="button"
                disabled={isActionBusy}
                onClick={() =>
                  handleAction('/api/merlin/dag/verify', 'Re-ran verification contract suite.')
                }
                className="text-[#efdaab] hover:underline disabled:opacity-50"
              >
                Re-Run Checks
              </button>
            </div>

            <div className="overflow-x-auto border border-white/10 rounded-md">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-white/10 bg-[#080b10] text-[#939ba9]">
                    <th className="py-2.5 px-3 font-medium">Check ID</th>
                    <th className="py-2.5 px-3 font-medium">Assertion</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium">Evidence</th>
                    <th className="py-2.5 px-3 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {dagState.verificationChecks.map((chk) => (
                    <tr key={chk.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 px-3 font-mono text-[#efdaab] whitespace-nowrap">
                        {chk.id}
                      </td>
                      <td className="py-2.5 px-3 text-[#f0eee8] font-medium whitespace-nowrap">
                        {chk.label}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-mono ${
                            chk.passed ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {chk.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          <span>{chk.passed ? 'Pass' : 'Fail'}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#939ba9]">{chk.detail}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-[#939ba9] whitespace-nowrap">
                        {chk.durationMs} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab Panel: Server SSE Execution Log */}
        {inspectorTab === 'logs' && (
          <div className="p-5">
            {dagState.logs.length === 0 ? (
              <div className="py-8 text-center space-y-2 text-xs text-[#939ba9]">
                <Terminal className="w-5 h-5 mx-auto text-[#d0b27a]" />
                <div>No wave execution events recorded yet.</div>
                <div>Click Run Next Wave or Verify Contracts above to stream live server logs.</div>
              </div>
            ) : (
              <div className="p-3.5 rounded-md bg-[#06080c] border border-white/10 max-h-[360px] overflow-y-auto space-y-1.5 font-mono text-xs">
                {dagState.logs.map((entry) => (
                  <div key={entry.id} className="flex flex-wrap items-baseline gap-2 leading-relaxed">
                    <span className="text-[#939ba9] tabular-nums shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                    <span className="text-[#efdaab] shrink-0">W{entry.wave}</span>
                    <span className="text-[#f0eee8]/80 shrink-0">{entry.laneName}</span>
                    <span
                      className={
                        entry.level === 'success'
                          ? 'text-emerald-400'
                          : entry.level === 'warning'
                          ? 'text-amber-400'
                          : entry.level === 'error'
                          ? 'text-red-400'
                          : 'text-[#f0eee8]/85'
                      }
                    >
                      {entry.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
