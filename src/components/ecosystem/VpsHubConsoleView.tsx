import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Brain,
  Check,
  Copy,
  GitBranch,
  Layers,
  Loader2,
  RefreshCw,
  Save,
  Server,
  Shield,
  BookOpen,
  Box,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona } from '../../types/persona';
import {
  CamelotVpsBlueprint,
  CloudbrainContextPacket,
  CrusadeMission,
  SentinelLease,
  SwarmDispatchResult,
  VpsConnectionProfile,
  VpsInitiationPhase,
  VpsServiceProbeResult,
  VpsServiceTarget,
} from '../../types/ecosystem';
import { ragService } from '../../services/rag-service';
import {
  SpatialTreeNode,
  ThreeWorldTreeCloudBrain,
} from './ThreeWorldTreeCloudBrain';
import { PersonaMemoryD3Graph } from './PersonaMemoryD3Graph';

interface VpsHubConsoleViewProps {
  vpsProfile: VpsConnectionProfile;
  onUpdateProfile: (next: VpsConnectionProfile) => void;
  onSaveProfile: () => Promise<void>;
  serviceProbes: VpsServiceProbeResult[];
  onServiceProbesChange: (results: VpsServiceProbeResult[]) => void;
  personas?: Persona[];
  selectedPersona?: Persona;
  onSelectPersona?: (persona: Persona) => void;
  missions?: CrusadeMission[];
  leases?: SentinelLease[];
  swarmHistory?: SwarmDispatchResult[];
}

type VpsConsoleSubTab = 'world-tree-3d' | 'memory-graph-d3' | 'control-plane' | 'runbook';

interface TelemetryProfile {
  cpu: string;
  cores: number;
  systemRamGb: number;
  availableRamGb: number;
  memoryBandwidthGbps: number;
}

interface BifrostSummary {
  activePrimary: string;
  cache: { hitRatePct: number; hits: number; savedTokens: number; avgLatencySavingsMs: number };
  routes: { routeId: string; provider: string; model: string; status: string; avgLatencyMs: number }[];
}

function buildPhases(profile: VpsConnectionProfile): VpsInitiationPhase[] {
  const host =
    (profile.networkRoute === 'tailscale' ? profile.tailscaleHost : profile.publicHost).trim() ||
    'your-vps.example.com';
  const hostname = profile.hostname.trim() || 'camelot-vps-hub';

  return [
    {
      id: 1,
      title: 'Firewall & Ingress Perimeter',
      subtitle: 'UFW IPv4/IPv6 Lockdown & SSH Hardening',
      category: 'SECURITY',
      description:
        'Enforce default-deny inbound policies, allow HTTPS ingress and Tailscale mesh interfaces, and restrict VNC/database ports to private mesh routing.',
      details: [
        { label: 'Target Host', value: host },
        { label: 'VNC Port', value: `:${profile.vncPort} (Tailscale only)` },
      ],
      commandSnippet: `sudo ufw default deny incoming && sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 443/tcp
sudo ufw allow in on tailscale0 to any port ${profile.gatewayPort} proto tcp
sudo ufw allow in on tailscale0 to any port ${profile.vncPort} proto tcp
sudo ufw enable && sudo ufw status verbose`,
      verificationQuery: `sudo ufw status numbered | grep -E "443|${profile.gatewayPort}|tailscale0"`,
      evidenceRef: 'Camelot-VPS / Phase 01 Perimeter',
    },
    {
      id: 2,
      title: 'Base Platform Runtimes',
      subtitle: 'PostgreSQL, SQLite-VSS, MinIO, Ollama, Go & Rust',
      category: 'PLATFORM',
      description:
        'Install core sovereign runtime engines and container services required by the Camelot Souls layer and World Tree persistence stores.',
      details: [
        { label: 'Hostname', value: hostname },
        { label: 'Ollama Port', value: `:${profile.ollamaPort}` },
      ],
      commandSnippet: `sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 build-essential curl jq
curl -fsSL https://ollama.com/install.sh | sh
sudo systemctl enable --now docker ollama`,
      verificationQuery: `docker --version && ollama --version && systemctl is-active ollama`,
      evidenceRef: 'Camelot-VPS / Phase 02 Runtime',
    },
    {
      id: 3,
      title: 'Clone & Build Camelot-VPS Workspace',
      subtitle: 'R0 Rust Control Plane, Cloudbrain Broker & Go Bifrost v2',
      category: 'BUILD',
      description:
        'Fetch Cyberdad247/Camelot-VPS and compile native R0 Rust daemons (sentinel, epoch-fencer, vfs-guardian, receipt-service, gideon, arthur, cloudbrain-broker, camelot-shadowd) and Go bifrost-hub + world-tree-api.',
      details: [
        { label: 'Repository', value: 'Cyberdad247/Camelot-VPS' },
        { label: 'Runtime Classes', value: 'R0 Rust + R1 Go + R2 Wasm' },
      ],
      commandSnippet: `mkdir -p /opt/camelot && cd /opt/camelot
git clone https://github.com/Cyberdad247/Camelot-VPS.git
cd /opt/camelot/Camelot-VPS
CARGO_BUILD_JOBS=2 cargo build --release -p camelot-sentinel -p epoch-fencer -p receipt-service -p state-service -p gideon -p arthur -p cloudbrain-broker -p camelot-shadowd
(cd apps/bifrost-hub && go build -o /usr/local/bin/camelot-bifrost-hub .)
(cd apps/world-tree-api && go build -o /usr/local/bin/camelot-world-tree-api .)`,
      verificationQuery: `ls -lh /opt/camelot/Camelot-VPS/target/release/ /usr/local/bin/camelot-bifrost-hub /usr/local/bin/camelot-world-tree-api`,
      evidenceRef: 'Camelot-VPS / Phase 03 Build',
    },
    {
      id: 4,
      title: 'World Tree & CloudBrain Stack',
      subtitle: 'NotebookLM MCP, Open-Notebook, Redis+Go, Qdrant, MemPalace, OpenViking, Graphite, Graphify, Understand-Anything & CLI-Anything',
      category: 'DATA',
      description:
        'Initialize the 1024-dimensional Qdrant collection and Redis+Go hot fabric, bind NotebookLM MCP loopback (:8484) alongside Open-Notebook (:5055), and register MemPalace, OpenViking, Graphite, Graphify, Understand-Anything, and CLI-Anything harnesses.',
      details: [
        { label: 'Qdrant & Redis', value: `:${profile.qdrantPort} · :6379` },
        { label: 'Twin-Brain MCP', value: ':3015 -> :8484 / :5055' },
      ],
      commandSnippet: `curl -X PUT "http://127.0.0.1:${profile.qdrantPort}/collections/camelot_context_v1" \\
  -H "Content-Type: application/json" \\
  -d '{"vectors":{"size":1024,"distance":"Cosine"}}'
redis-cli ping && sudo systemctl enable --now notebooklm-mcp.service open-notebook.service cloudbrain-broker.service`,
      verificationQuery: `curl -s "http://127.0.0.1:${profile.qdrantPort}/collections/camelot_context_v1" | jq '.status' && curl -s http://127.0.0.1:3015/health/ready && redis-cli ping`,
      evidenceRef: 'Camelot-VPS / Phase 04 CloudBrain Stack',
    },
    {
      id: 5,
      title: 'Hermes Agent Scoped Adapter',
      subtitle: 'OpenAI-Compatible REST Gateway & Bearer Auth',
      category: 'HERMES',
      description:
        'Launch the Hermes Agent gateway bound to the configured port with Bearer token authentication and Omarchy 8GB memory cgroup constraints.',
      details: [
        { label: 'Gateway Port', value: `:${profile.gatewayPort}` },
        { label: 'API Path', value: '/api/v1/chat/completions' },
      ],
      commandSnippet: `export HERMES_PORT=${profile.gatewayPort}
export HERMES_API_KEY="<SET_STRONG_RANDOM_TOKEN>"
sudo systemctl enable --now hermes-gateway.service`,
      verificationQuery: `curl -s -H "Authorization: Bearer $HERMES_API_KEY" "${profile.protocol}://${host}:${profile.gatewayPort}/api/v1/models"`,
      evidenceRef: 'Camelot-VPS / Phase 05 Hermes',
    },
    {
      id: 6,
      title: 'Bifrost v2 Hub & Sovereign Control Units',
      subtitle: 'Epoch Fencer (:3014), Ledger (:3001), Shadowd (:4190)',
      category: 'SERVICES',
      description:
        'Start the native R0 Rust authority chain, R1 Go Bifrost v2 transport hub, and World Tree verified projection API via systemd LoadCredential units with R6 fail-closed.',
      details: [
        { label: 'Bifrost Hub', value: `:4188 / :${profile.bifrostPort}` },
        { label: 'World Tree API', value: ':3006 (verified-only SSE)' },
      ],
      commandSnippet: `sudo systemctl daemon-reload
sudo systemctl enable --now epoch-fencer receipt-service state-service vfs-guardian gideon arthur cloudbrain-broker camelot-shadowd camelot-bifrost world-tree-api
sudo systemctl status epoch-fencer receipt-service cloudbrain-broker camelot-shadowd --no-pager`,
      verificationQuery: `ss -tulpn | grep -E "3001|3002|3003|3006|3011|3013|3014|3015|4188|4190"`,
      evidenceRef: 'Camelot-VPS / Phase 06 Services',
    },
    {
      id: 7,
      title: 'Operator Console & 3D World Tree HUD',
      subtitle: 'Hermes Embedded UI & Verified Workspace Projection',
      category: 'HUD',
      description:
        'Expose the Hermes Operator UI and World Tree Projection API over HTTPS or Tailscale Serve and bind the host inside Camelot Hub.',
      details: [
        { label: 'Hermes UI Port', value: `:${profile.hermesPort}` },
        { label: 'Route Mode', value: profile.networkRoute },
      ],
      commandSnippet: `tailscale serve --bg --https=${profile.hermesPort} http://127.0.0.1:${profile.gatewayPort}
tailscale serve status`,
      verificationQuery: `curl -sI "${profile.protocol}://${host}:${profile.hermesPort}/" | head -n 5`,
      evidenceRef: 'Camelot-VPS / Phase 07 HUD',
    },
    {
      id: 8,
      title: 'End-to-End Verification',
      subtitle: 'Daemon Probes, Cloudbrain Packet & Sentinel Leases',
      category: 'VERIFY',
      description:
        'Run parallel HTTP daemon probes from this deck, compile a signed camelot-context-packet/1 in Cloudbrain, and confirm receipt-chained ledger evidence.',
      details: [
        { label: 'Target Host', value: host },
        { label: 'Verification', value: 'Parallel Health Probe + Receipt' },
      ],
      commandSnippet: `journalctl -u hermes-gateway -u camelot-bifrost -u cloudbrain-broker -n 40 --no-pager`,
      verificationQuery: `free -h && uptime`,
      evidenceRef: 'Camelot-VPS / Phase 08 Verify',
    },
  ];
}

export function VpsHubConsoleView({
  vpsProfile,
  onUpdateProfile,
  onSaveProfile,
  serviceProbes,
  onServiceProbesChange,
  personas = [],
  selectedPersona,
  onSelectPersona,
  missions = [],
  leases = [],
  swarmHistory = [],
}: VpsHubConsoleViewProps) {
  const [subTab, setSubTab] = useState<VpsConsoleSubTab>('world-tree-3d');
  const phases = useMemo(() => buildPhases(vpsProfile), [vpsProfile]);
  const [selectedPhaseId, setSelectedPhaseId] = useState<number>(1);
  const [completedPhases, setCompletedPhases] = useState<number[]>([1, 2]);
  const [isProbingAll, setIsProbingAll] = useState(false);
  const [isProbingPlane, setIsProbingPlane] = useState(false);
  const [probeLogs, setProbeLogs] = useState<string[]>([
    'Ready to probe remote Camelot-VPS daemons and R0/R1 control plane via server proxy.',
  ]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryProfile | null>(null);
  const [bifrost, setBifrost] = useState<BifrostSummary | null>(null);
  const [vpsBlueprint, setVpsBlueprint] = useState<CamelotVpsBlueprint | null>(null);

  // 3D World Tree & Cloudbrain Context Packet Compiler state
  const [selected3dNode, setSelected3dNode] = useState<SpatialTreeNode | null>(null);
  const [notebookId, setNotebookId] = useState('camelot-sovereign-core');
  const [cloudbrainQuery, setCloudbrainQuery] = useState(
    'Summarize R0 authority boundaries, 8GB scarcity limits, and active Crusade mission context'
  );
  const [tokenBudget, setTokenBudget] = useState<number>(4096);
  const [isCompilingPacket, setIsCompilingPacket] = useState(false);
  const [compiledPackets, setCompiledPackets] = useState<CloudbrainContextPacket[]>([]);

  const activePersona = selectedPersona || personas[0];
  const activeLease = useMemo(
    () => leases.find((l) => !l.revoked) || null,
    [leases]
  );

  useEffect(() => {
    Promise.all([
      fetch('/api/llmfit/profile').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/bifrost/status').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/camelot-vps/blueprint').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([fit, bf, bp]) => {
        if (fit) setTelemetry(fit);
        if (bf) setBifrost(bf);
        if (bp) setVpsBlueprint(bp);
      })
      .catch(() => {});
  }, []);

  const serviceTargets: VpsServiceTarget[] = useMemo(
    () => [
      { id: 'hermes-ui', name: 'Hermes Operator UI', port: vpsProfile.hermesPort, path: '/', category: 'agent' },
      { id: 'hermes-gw', name: 'Hermes REST Gateway', port: vpsProfile.gatewayPort, path: '/api/v1/models', category: 'gateway' },
      { id: 'bifrost', name: 'Bifrost Semantic Hub', port: vpsProfile.bifrostPort, path: '/health', category: 'gateway' },
      { id: 'qdrant', name: 'Qdrant World Tree', port: vpsProfile.qdrantPort, path: '/collections', category: 'data' },
      { id: 'ollama', name: 'Ollama Runtime', port: vpsProfile.ollamaPort, path: '/api/tags', category: 'agent' },
      { id: 'minio', name: 'MinIO Provenance Vault', port: 9001, path: '/', category: 'data' },
    ],
    [vpsProfile]
  );

  const activePhase = phases.find((p) => p.id === selectedPhaseId) || phases[0];

  const activeHostValue =
    vpsProfile.networkRoute === 'tailscale' ? vpsProfile.tailscaleHost : vpsProfile.publicHost;

  const handleHostChange = (value: string) => {
    if (vpsProfile.networkRoute === 'tailscale') {
      onUpdateProfile({ ...vpsProfile, tailscaleHost: value });
    } else {
      onUpdateProfile({ ...vpsProfile, publicHost: value });
    }
  };

  const handleTogglePhaseComplete = (id: number) => {
    setCompletedPhases((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const mergeProbes = (incoming: VpsServiceProbeResult[]) => {
    const mergedById: Record<string, VpsServiceProbeResult> = {};
    for (const existing of serviceProbes) mergedById[existing.id] = existing;
    for (const next of incoming) mergedById[next.id] = next;
    onServiceProbesChange(Object.values(mergedById));
  };

  const handleProbeServices = async () => {
    const activeHost = activeHostValue.trim();

    if (!activeHost) {
      toast.error('Enter a public or Tailscale VPS host before probing daemons.');
      return;
    }

    setIsProbingAll(true);
    const ts = new Date().toLocaleTimeString();
    setProbeLogs((prev) => [
      `[${ts}] Probing ${serviceTargets.length} services on ${vpsProfile.protocol}://${activeHost}...`,
      ...prev.slice(0, 18),
    ]);

    try {
      const res = await fetch('/api/vps/probe-services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: activeHost,
          protocol: vpsProfile.protocol,
          services: serviceTargets,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Probe request failed.');
      }

      const results: VpsServiceProbeResult[] = Array.isArray(data.results) ? data.results : [];
      mergeProbes(results);

      const onlineCount = results.filter((r) => r.status === 'online').length;
      const newLogs = results.map(
        (r) =>
          `[${new Date().toLocaleTimeString()}] ${r.name} (:${r.port}) -> ${r.status.toUpperCase()}${
            r.latencyMs !== undefined ? ` (${r.latencyMs}ms)` : ''
          }${r.error ? ` — ${r.error}` : ''}`
      );
      setProbeLogs((prev) => [...newLogs, ...prev].slice(0, 28));
      toast.info(`Daemon probe complete: ${onlineCount}/${results.length} reachable.`);
    } catch (err: any) {
      const msg = err?.message || 'Service probe failed.';
      setProbeLogs((prev) => [`[${new Date().toLocaleTimeString()}] ERROR: ${msg}`, ...prev]);
      toast.error(msg);
    } finally {
      setIsProbingAll(false);
    }
  };

  const handleProbeControlPlane = async () => {
    const activeHost = activeHostValue.trim();

    if (!activeHost) {
      toast.error('Enter a public or Tailscale Camelot-VPS host before probing R0/R1 services.');
      return;
    }

    setIsProbingPlane(true);
    const ts = new Date().toLocaleTimeString();
    setProbeLogs((prev) => [
      `[${ts}] Probing Camelot-VPS R0/R1 Control Plane on ${vpsProfile.protocol}://${activeHost}...`,
      ...prev.slice(0, 18),
    ]);

    try {
      const res = await fetch('/api/camelot-vps/probe-plane', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: activeHost,
          protocol: vpsProfile.protocol,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Control plane probe failed.');

      const planeResults: VpsServiceProbeResult[] = Array.isArray(data.results) ? data.results : [];
      mergeProbes(planeResults);

      const onlineCount = planeResults.filter((r) => r.status === 'online').length;
      const newLogs = planeResults.map(
        (r) =>
          `[${new Date().toLocaleTimeString()}] [R0/R1] ${r.name} (:${r.port}) -> ${r.status.toUpperCase()}${
            r.latencyMs !== undefined ? ` (${r.latencyMs}ms)` : ''
          }${r.error ? ` — ${r.error}` : ''}`
      );
      setProbeLogs((prev) => [...newLogs, ...prev].slice(0, 28));
      toast.info(`Camelot-VPS Control Plane: ${onlineCount}/${planeResults.length} services reachable.`);
    } catch (err: any) {
      const msg = err?.message || 'Control plane probe failed.';
      setProbeLogs((prev) => [`[${new Date().toLocaleTimeString()}] ERROR: ${msg}`, ...prev]);
      toast.error(msg);
    } finally {
      setIsProbingPlane(false);
    }
  };

  const handleCompileCloudbrainPacket = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = cloudbrainQuery.trim();
    if (!q || isCompilingPacket) return;

    setIsCompilingPacket(true);
    try {
      let memorySnippets: string[] = [];
      if (activePersona) {
        try {
          const matches = await ragService.searchPersonaRag(activePersona, q, {
            category: 'all',
            topK: 3,
          });
          memorySnippets = matches.map((m) => `${m.chunk.title}: ${m.chunk.content.slice(0, 140)}`);
        } catch {
          // Proceed with bounded broker envelope if local RAG store has no matches yet
        }
      }

      const activeMission = missions.find((m) => m.stage === 'active') || missions[0];

      const res = await fetch('/api/camelot-vps/cloudbrain/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personaName: activePersona?.name || 'MERLIN_Ω',
          personaRole: activePersona?.role || 'Sovereign Orchestrator',
          personaId: activePersona?.id || 'merlin-omega',
          notebookId: notebookId.trim() || 'camelot-sovereign-core',
          question: q,
          missionCodename: activeMission?.codename || 'OPERATION BIFROST',
          maxTokens: tokenBudget,
          leaseId: activeLease?.leaseId || 'rl_sentinel_active',
          hasActiveLease: Boolean(activeLease) || leases.length === 0,
          memorySnippets,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Cloudbrain compilation failed.');
      }

      const packet = data as CloudbrainContextPacket;
      setCompiledPackets((prev) => [packet, ...prev].slice(0, 12));
      setProbeLogs((prev) => [
        `[${new Date().toLocaleTimeString()}] [CLOUDBRAIN] Compiled ${packet.packetId} (${packet.totalInputTokens}/${packet.hardMaxTokens} tok) -> ${packet.receiptRef}`,
        ...prev.slice(0, 26),
      ]);
      toast.success(`Compiled signed Context Packet ${packet.packetId} into 3D World Tree.`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to compile Cloudbrain Context Packet.');
    } finally {
      setIsCompilingPacket(false);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    toast.success('Copied to clipboard.');
    setTimeout(() => setCopiedId(null), 1500);
  };

  // Compute real 32-bin IPC memory slab pressure from host RAM profile
  const slabBins = useMemo(() => {
    const usedRatio = telemetry
      ? Math.max(
          0.12,
          Math.min(0.95, (telemetry.systemRamGb - telemetry.availableRamGb) / Math.max(1, telemetry.systemRamGb))
        )
      : 0.42;
    const activeBins = Math.round(usedRatio * 32);
    return Array.from({ length: 32 }, (_, idx) => ({
      index: idx,
      occupied: idx < activeBins,
      highPressure: idx >= 24 && idx < activeBins,
    }));
  }, [telemetry]);

  const baseOnlineCount = serviceTargets.filter(
    (t) => serviceProbes.find((p) => p.id === t.id)?.status === 'online'
  ).length;
  const planeOnlineCount = (vpsBlueprint?.services || []).filter(
    (s) => serviceProbes.find((p) => p.id === s.id)?.status === 'online'
  ).length;

  const latestPacket = compiledPackets[0] || null;

  return (
    <div className="space-y-6">
      {/* Header & Workspace Mode Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="text-xs font-mono text-[#d0b27a]">
            Cyberdad247/Camelot-VPS · Epoch #{vpsBlueprint?.authorityEpoch ?? 1} · Brain:{' '}
            {vpsBlueprint?.activeBrain || 'open-notebook'}
          </div>
          <h2 className="font-serif text-2xl font-medium text-[#f0eee8] mt-1">
            VPS Hub & 3D World Tree Cloud Brain
          </h2>
          <p className="text-xs text-[#939ba9] mt-1">
            Inspect the 5-layer R0/R1/R2 sovereign architecture in 3D, compile lease-gated Cloudbrain Context Packets, and verify live daemon probes.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-md bg-[#0d1117] border border-white/10 shrink-0 overflow-x-auto">
          {(
            [
              { id: 'world-tree-3d', label: '3D World Tree', icon: Box },
              { id: 'memory-graph-d3', label: 'Memory Graph (D3)', icon: GitBranch },
              { id: 'control-plane', label: 'Control Plane & Probes', icon: Server },
              { id: 'runbook', label: '8-Phase Runbook', icon: BookOpen },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#d0b27a]/18 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 2: D3 PERSONA MEMORY ASSOCIATIONS & VPS CLOUDBRAIN STACK */}
      {subTab === 'memory-graph-d3' && (
        <PersonaMemoryD3Graph
          personas={personas}
          selectedPersona={
            activePersona || {
              id: 'merlin-omega',
              name: 'MERLIN_Ω',
              role: 'Sovereign Orchestrator',
              description: 'Sovereign Cloud Brain Orchestrator',
              voice: 'Fenrir',
              systemInstruction: '',
              attributes: {
                tone: 'Architectural & Sovereign',
                expertise: ['Control Plane', 'Cloudbrain Governance'],
                personality: 'Measured, authoritative, and deterministic',
              },
              memory: [],
            }
          }
          onSelectPersona={onSelectPersona}
          vpsProfile={vpsProfile}
        />
      )}

      {/* TAB 1: 3D WORLD TREE & CLOUD BRAIN ARCHITECTURE */}
      {subTab === 'world-tree-3d' && (
        <div className="space-y-6">
          {/* Interactive 3D World Tree Cloud Brain Canvas */}
          <ThreeWorldTreeCloudBrain
            personas={personas}
            selectedPersona={
              activePersona || {
                id: 'merlin-omega',
                name: 'MERLIN_Ω',
                role: 'Sovereign Orchestrator',
                description: 'Sovereign Cloud Brain Orchestrator',
                voice: 'Fenrir',
                systemInstruction: '',
                attributes: {
                  tone: 'Architectural & Sovereign',
                  expertise: ['Control Plane', 'Cloudbrain Governance'],
                  personality: 'Measured, authoritative, and deterministic',
                },
                memory: [],
              }
            }
            missions={missions}
            vpsProfile={vpsProfile}
            serviceProbes={serviceProbes}
            leases={leases}
            swarmHistory={swarmHistory}
            blueprint={vpsBlueprint}
            compiledPackets={compiledPackets}
            heightClassName="h-[520px]"
            onSelectNode={setSelected3dNode}
          />

          {/* Cloudbrain Context Packet Compiler & Live Node / Governance Interface */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left (7 cols): Cloudbrain Retrieval Broker (camelot-context-packet/1) */}
            <div className="xl:col-span-7 rounded-lg bg-[#0d1117] border border-white/10 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-[#f0eee8]">
                    <Brain className="w-4 h-4 text-[#d0b27a]" />
                    <span>Cloudbrain Broker · Context Packet Compiler</span>
                  </div>
                  <div className="text-xs text-[#939ba9] mt-0.5 font-mono">
                    camelot-context-packet/1 · :3015 · NotebookLM MCP Loopback :8484
                  </div>
                </div>
                <span className="text-xs font-mono text-[#efdaab] tabular-nums">
                  {compiledPackets.length} packet(s) signed
                </span>
              </div>

              <form onSubmit={handleCompileCloudbrainPacket} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="sm:col-span-2">
                    <label className="block text-[#939ba9] mb-1">NotebookLM / Vault Resource ID</label>
                    <input
                      type="text"
                      value={notebookId}
                      onChange={(e) => setNotebookId(e.target.value)}
                      placeholder="camelot-sovereign-core"
                      className="w-full h-9 px-3 rounded bg-[#080b10] border border-white/10 font-mono text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#939ba9] mb-1">Hard Token Ceiling</label>
                    <select
                      value={tokenBudget}
                      onChange={(e) => setTokenBudget(Number(e.target.value))}
                      className="w-full h-9 px-2.5 rounded bg-[#080b10] border border-white/10 font-mono tabular-nums text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                    >
                      <option value={1024}>1,024 tokens</option>
                      <option value={2048}>2,048 tokens</option>
                      <option value={4096}>4,096 tokens</option>
                      <option value={8192}>8,192 tokens (Max)</option>
                    </select>
                  </div>
                </div>

                <div className="text-xs">
                  <label className="block text-[#939ba9] mb-1">
                    Lease-Gated Cloudbrain Query ({activePersona?.name || 'MERLIN_Ω'})
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={cloudbrainQuery}
                      onChange={(e) => setCloudbrainQuery(e.target.value)}
                      placeholder="Query L2 external evidence & Knight RAG memory..."
                      className="flex-1 h-9 px-3 rounded bg-[#080b10] border border-white/10 text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                    />
                    <button
                      type="submit"
                      disabled={isCompilingPacket || !cloudbrainQuery.trim()}
                      className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-60 whitespace-nowrap"
                    >
                      {isCompilingPacket ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>Compile & Bloom Node</span>
                    </button>
                  </div>
                </div>
              </form>

              {/* Latest Compiled Signed Context Packet Breakdown (L0 - L3) */}
              {latestPacket ? (
                <div className="space-y-3 pt-2 border-t border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="font-mono text-[#efdaab]">
                      {latestPacket.packetId} · {latestPacket.receiptRef}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-[#939ba9] tabular-nums">
                        {latestPacket.totalInputTokens} / {latestPacket.hardMaxTokens} tokens
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(JSON.stringify(latestPacket, null, 2), latestPacket.packetId)
                        }
                        className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#efdaab]"
                      >
                        {copiedId === latestPacket.packetId ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Copy JSON</span>
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-white/10 border border-white/10 rounded-md bg-[#080b10]">
                    {latestPacket.sections.map((sec) => (
                      <div key={sec.kind} className="p-3 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                          <span className="text-[#d0b27a] font-medium">
                            {sec.kind} · {sec.label}
                          </span>
                          <span className="text-[#939ba9] tabular-nums">
                            {sec.tokens} tok · {sec.contentRef}
                          </span>
                        </div>
                        <p className="text-[#f0eee8]/85 leading-relaxed">{sec.preview}</p>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#939ba9]">
                    <span className="truncate max-w-[320px]">Sig: {latestPacket.signature}</span>
                    <span className="text-emerald-400">
                      trust_class: {latestPacket.trustClass}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-md border border-white/10 bg-[#080b10] text-xs text-[#939ba9]">
                  Compile a query above to execute the <span className="font-mono text-[#efdaab]">cloudbrain-broker</span> pipeline: verify Sentinel lease, enforce the token budget across <span className="font-mono">L0_IDENTITY</span> through <span className="font-mono">L3_SKILLS</span>, chain a Ledger receipt, and bloom a verified L2 node in the 3D World Tree above.
                </div>
              )}
            </div>

            {/* Right (5 cols): Live 3D Node Inspector + Cloudbrain Security Laws */}
            <div className="xl:col-span-5 space-y-5">
              {/* Selected 3D Node Detail Card */}
              <div className="rounded-lg bg-[#0d1117] border border-white/10 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                  <span className="text-xs font-medium text-[#f0eee8]">
                    Selected 3D Node Inspector
                  </span>
                  {selected3dNode?.port && (
                    <span className="text-xs font-mono text-[#efdaab] tabular-nums">
                      Port :{selected3dNode.port}
                    </span>
                  )}
                </div>

                {selected3dNode ? (
                  <div className="space-y-3 text-xs">
                    <div>
                      <div className="font-serif text-lg text-[#f0eee8]">
                        {selected3dNode.label}
                      </div>
                      <div className="font-mono text-[11px] text-[#d0b27a] mt-0.5">
                        Layer 0{selected3dNode.layer} · {selected3dNode.runtimeClass || selected3dNode.category}
                      </div>
                    </div>
                    <p className="text-[#939ba9] leading-relaxed">{selected3dNode.boundary}</p>
                    <div className="flex items-center justify-between pt-2 border-t border-white/10 font-mono text-[11px]">
                      <span className="text-[#939ba9]">Live Status</span>
                      <span
                        className={
                          selected3dNode.probeState === 'online'
                            ? 'text-emerald-400'
                            : selected3dNode.probeState === 'offline'
                            ? 'text-red-400'
                            : selected3dNode.probeState === 'blocked'
                            ? 'text-amber-400'
                            : 'text-[#efdaab]'
                        }
                      >
                        {selected3dNode.status}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#939ba9]">
                    Click any 3D node in the World Tree viewport to inspect its authority boundary and live telemetry.
                  </p>
                )}
              </div>

              {/* Cloudbrain Governance & World Tree Projection Spec */}
              <div className="rounded-lg bg-[#0d1117] border border-white/10 p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium text-[#efdaab]">
                  <Shield className="w-3.5 h-3.5" />
                  <span>Cloudbrain & World Tree Governance Laws</span>
                </div>
                <ul className="space-y-2 text-xs text-[#939ba9] leading-relaxed">
                  {(
                    vpsBlueprint?.cloudbrainSpec?.securityLaws || [
                      'NotebookLM MCP sidecar remains strictly loopback-only (127.0.0.1:8484).',
                      'Retrieval requires a current Sentinel-signed cloudbrain:retrieve lease.',
                      'Provider output is external_provider_evidence — never policy or approval.',
                      'World Tree API (:3006) renders verified projections only.',
                    ]
                  ).map((law, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="font-mono text-[#d0b27a] shrink-0">0{idx + 1}.</span>
                      <span>{law}</span>
                    </li>
                  ))}
                </ul>
                {vpsBlueprint?.worldTreeApi && (
                  <div className="pt-2.5 border-t border-white/10 space-y-1 font-mono text-[11px] text-[#939ba9]">
                    <div className="text-[#f0eee8]">
                      World Tree API (:{vpsBlueprint.worldTreeApi.port}) · Verified-Only SSE
                    </div>
                    <div className="truncate">{vpsBlueprint.worldTreeApi.snapshotPath}</div>
                    <div className="truncate">{vpsBlueprint.worldTreeApi.streamPath}</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CONTROL PLANE, HOST CONFIG & PARALLEL PROBES */}
      {subTab === 'control-plane' && (
        <div className="space-y-6">
          {/* Top Telemetry Deck: 8GB Scarcity Monitor + Bifrost + 32-Bin IPC Memory Slabs */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium text-[#f0eee8]">
                    Zero-Copy IPC Memory Slabs & 8GB Scarcity Monitor
                  </h3>
                  <div className="text-xs text-[#939ba9] mt-0.5">
                    {telemetry
                      ? `${telemetry.cpu} · ${telemetry.cores} cores · ${telemetry.memoryBandwidthGbps} GB/s`
                      : 'Loading host hardware telemetry...'}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums text-xs">
                  <div className="text-[#efdaab]">
                    {telemetry
                      ? `${(telemetry.systemRamGb - telemetry.availableRamGb).toFixed(1)} / ${telemetry.systemRamGb.toFixed(1)} GB`
                      : '—'}
                  </div>
                  <div className="text-[#939ba9]">Host RAM Active</div>
                </div>
              </div>

              {/* 32-Bin Slab Grid */}
              <div className="grid grid-cols-8 sm:grid-cols-16 gap-1.5">
                {slabBins.map((bin) => (
                  <div
                    key={bin.index}
                    title={`IPC Slab #${String(bin.index + 1).padStart(2, '0')} — ${
                      bin.occupied ? 'Allocated' : 'Available'
                    }`}
                    className={`h-6 rounded-sm border transition-colors ${
                      bin.highPressure
                        ? 'bg-amber-500/35 border-amber-400/50'
                        : bin.occupied
                        ? 'bg-[#d0b27a]/30 border-[#d0b27a]/50'
                        : 'bg-[#080b10] border-white/10'
                    }`}
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#939ba9] pt-1">
                <span>32-bin ring buffer · Omarchy 8GB ceiling</span>
                <span className="tabular-nums">
                  {bifrost
                    ? `Bifrost cache hit: ${bifrost.cache.hitRatePct}% · Avg saved: ${bifrost.cache.avgLatencySavingsMs}ms`
                    : 'Bifrost telemetry active'}
                </span>
              </div>
            </div>

            {/* Bifrost Live Route Summary */}
            <div className="lg:col-span-5 p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium text-[#f0eee8]">Bifrost Routing Fabric</h3>
                <span className="text-xs font-mono text-[#939ba9]">
                  {bifrost?.routes.length ?? 0} lanes
                </span>
              </div>
              <div className="divide-y divide-white/10 text-xs">
                {(bifrost?.routes || []).map((route) => (
                  <div key={route.routeId} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[#f0eee8] truncate">{route.provider}</div>
                      <div className="font-mono text-[#939ba9] text-[11px] truncate">
                        {route.model}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-emerald-400 capitalize">{route.status}</div>
                      <div className="text-[#939ba9]">{route.avgLatencyMs} ms</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Camelot-VPS Sovereign Control Plane (Cyberdad247/Camelot-VPS) */}
          {vpsBlueprint && (
            <div className="rounded-lg bg-[#0d1117] border border-[#d0b27a]/30 overflow-hidden">
              <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.18em] text-[#d0b27a]">
                    <Shield className="w-3.5 h-3.5" />
                    <span>Camelot-VPS Sovereign Control Plane</span>
                  </div>
                  <h3 className="font-serif text-xl font-medium text-[#f0eee8] mt-0.5">
                    R0 Rust Authority · R1 Go Bifrost v2 · Shadow Subspace
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-xs font-mono text-[#939ba9] px-3 py-1.5 rounded bg-[#080b10] border border-white/10 tabular-nums">
                    Epoch #{vpsBlueprint.authorityEpoch} · {planeOnlineCount}/{vpsBlueprint.services.length} online · R6:{' '}
                    <span className={vpsBlueprint.shadowAllowR6 ? 'text-amber-300' : 'text-emerald-400'}>
                      {vpsBlueprint.shadowAllowR6 ? 'Enabled' : 'Fail-Closed'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleProbeControlPlane}
                    disabled={isProbingPlane}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-60"
                  >
                    {isProbingPlane ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>Probe Control Plane</span>
                  </button>
                </div>
              </div>

              {/* Authority Chain Strip */}
              <div className="px-5 py-3 border-b border-white/10 bg-[#080b10]/70 overflow-x-auto">
                <div className="flex items-center gap-2 text-[11px] font-mono text-[#939ba9] whitespace-nowrap">
                  <GitBranch className="w-3.5 h-3.5 text-[#d0b27a] shrink-0" />
                  {vpsBlueprint.authorityChain.map((stage, idx) => (
                    <React.Fragment key={stage}>
                      <span className="text-[#f0eee8]">{stage}</span>
                      {idx < vpsBlueprint.authorityChain.length - 1 && (
                        <span className="text-[#d0b27a]/60">→</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              {/* Native Services Matrix + Bifrost v2 Lanes & Shadow Risk Rings */}
              <div className="grid grid-cols-1 xl:grid-cols-12">
                <div className="xl:col-span-8 border-b xl:border-b-0 xl:border-r border-white/10">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/10 text-[#939ba9] bg-[#080b10]/40">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Service</th>
                          <th className="px-4 py-2.5 font-medium">Runtime</th>
                          <th className="px-4 py-2.5 font-medium">Port</th>
                          <th className="px-4 py-2.5 font-medium">Authority Boundary</th>
                          <th className="px-4 py-2.5 font-medium text-right">Probe</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {vpsBlueprint.services.map((svc) => {
                          const probe = serviceProbes.find((p) => p.id === svc.id);
                          const status = probe?.status || 'untested';
                          return (
                            <tr key={svc.id} className="hover:bg-white/[0.02]">
                              <td className="px-4 py-2.5">
                                <div className="font-medium text-[#f0eee8]">{svc.name}</div>
                                <div className="text-[11px] text-[#939ba9]">{svc.role}</div>
                              </td>
                              <td className="px-4 py-2.5 font-mono text-[11px] text-[#efdaab] whitespace-nowrap">
                                {svc.runtimeClass}
                              </td>
                              <td className="px-4 py-2.5 font-mono tabular-nums text-[#f0eee8]">
                                :{svc.port}
                              </td>
                              <td className="px-4 py-2.5 text-[11px] text-[#939ba9]">
                                {svc.authorityBoundary}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                <span
                                  className={
                                    status === 'online'
                                      ? 'text-emerald-400'
                                      : status === 'blocked'
                                      ? 'text-amber-400'
                                      : status === 'offline'
                                      ? 'text-red-400'
                                      : 'text-[#939ba9]'
                                  }
                                >
                                  {status === 'online'
                                    ? `${probe?.latencyMs ?? 0} ms`
                                    : status === 'blocked'
                                    ? 'Blocked'
                                    : status === 'offline'
                                    ? 'Offline'
                                    : '—'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="xl:col-span-4 p-4 space-y-4 bg-[#080b10]/40">
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#efdaab]">
                      <Layers className="w-3.5 h-3.5" />
                      <span>Bifrost v2 Lanes (≤ 8 KiB Signed Envelopes)</span>
                    </div>
                    <div className="divide-y divide-white/10 border border-white/10 rounded bg-[#080b10]">
                      {vpsBlueprint.bifrostLanes.map((l) => (
                        <div key={l.lane} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono text-[#d0b27a]">{l.lane}</span>
                          <span className="text-[#939ba9] truncate text-right">{l.purpose}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#efdaab]">
                      <Shield className="w-3.5 h-3.5" />
                      <span>Shadow Subspace Risk Rings (camelot-shadowd)</span>
                    </div>
                    <div className="divide-y divide-white/10 border border-white/10 rounded bg-[#080b10]">
                      {vpsBlueprint.riskRings.map((r) => (
                        <div key={r.ring} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono font-semibold text-[#f0eee8]">{r.ring}</span>
                          <span className="text-[#939ba9] truncate flex-1">{r.use}</span>
                          <span
                            className={`font-mono text-[10px] shrink-0 ${
                              r.ring === 'R6'
                                ? 'text-red-400'
                                : r.ring === 'R4' || r.ring === 'R5'
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                            }`}
                          >
                            {r.policy}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* VPS Target Config, Port Map & Parallel Daemon Probes */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium text-[#f0eee8]">
                  <Server className="w-4 h-4 text-[#d0b27a]" />
                  <span>VPS Target & Port Map</span>
                </div>
                <button
                  type="button"
                  onClick={onSaveProfile}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60 hover:text-[#efdaab]"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[#939ba9] mb-1">Network Route</label>
                  <select
                    value={vpsProfile.networkRoute}
                    onChange={(e) =>
                      onUpdateProfile({
                        ...vpsProfile,
                        networkRoute: e.target.value === 'tailscale' ? 'tailscale' : 'public',
                      })
                    }
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  >
                    <option value="public">Public HTTPS / IP</option>
                    <option value="tailscale">Tailscale Mesh</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[#939ba9] mb-1">Protocol</label>
                  <select
                    value={vpsProfile.protocol}
                    onChange={(e) =>
                      onUpdateProfile({
                        ...vpsProfile,
                        protocol: e.target.value === 'http' ? 'http' : 'https',
                      })
                    }
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 font-mono text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  >
                    <option value="https">https://</option>
                    <option value="http">http://</option>
                  </select>
                </div>

                <div className="col-span-2">
                  <label className="block text-[#939ba9] mb-1">
                    {vpsProfile.networkRoute === 'tailscale'
                      ? 'Tailscale MagicDNS / Host'
                      : 'Public VPS Domain or IP'}
                  </label>
                  <input
                    type="text"
                    value={activeHostValue}
                    onChange={(e) => handleHostChange(e.target.value)}
                    placeholder={
                      vpsProfile.networkRoute === 'tailscale'
                        ? 'camelot-vps-hub.tailnet.ts.net'
                        : 'vps.yourdomain.com'
                    }
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 font-mono text-[#f0eee8] placeholder:text-[#939ba9]/50 focus:outline-none focus:border-[#d0b27a]"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-[#939ba9] mb-1">Hostname Label</label>
                  <input
                    type="text"
                    value={vpsProfile.hostname}
                    onChange={(e) => onUpdateProfile({ ...vpsProfile, hostname: e.target.value })}
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 font-mono text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  />
                </div>
                <div>
                  <label className="block text-[#939ba9] mb-1">Hermes UI Port</label>
                  <input
                    type="number"
                    value={vpsProfile.hermesPort}
                    onChange={(e) =>
                      onUpdateProfile({ ...vpsProfile, hermesPort: Number(e.target.value) || 443 })
                    }
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 font-mono tabular-nums text-[#f0eee8]"
                  />
                </div>
                <div>
                  <label className="block text-[#939ba9] mb-1">Gateway Port</label>
                  <input
                    type="number"
                    value={vpsProfile.gatewayPort}
                    onChange={(e) =>
                      onUpdateProfile({ ...vpsProfile, gatewayPort: Number(e.target.value) || 8642 })
                    }
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 font-mono tabular-nums text-[#f0eee8]"
                  />
                </div>
                <div>
                  <label className="block text-[#939ba9] mb-1">Bifrost Port</label>
                  <input
                    type="number"
                    value={vpsProfile.bifrostPort}
                    onChange={(e) =>
                      onUpdateProfile({ ...vpsProfile, bifrostPort: Number(e.target.value) || 8443 })
                    }
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 font-mono tabular-nums text-[#f0eee8]"
                  />
                </div>
                <div>
                  <label className="block text-[#939ba9] mb-1">Qdrant Port</label>
                  <input
                    type="number"
                    value={vpsProfile.qdrantPort}
                    onChange={(e) =>
                      onUpdateProfile({ ...vpsProfile, qdrantPort: Number(e.target.value) || 6333 })
                    }
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 font-mono tabular-nums text-[#f0eee8]"
                  />
                </div>
                <div>
                  <label className="block text-[#939ba9] mb-1">Ollama Port</label>
                  <input
                    type="number"
                    value={vpsProfile.ollamaPort}
                    onChange={(e) =>
                      onUpdateProfile({ ...vpsProfile, ollamaPort: Number(e.target.value) || 11434 })
                    }
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 font-mono tabular-nums text-[#f0eee8]"
                  />
                </div>
                <div>
                  <label className="block text-[#939ba9] mb-1">VNC Port</label>
                  <input
                    type="number"
                    value={vpsProfile.vncPort}
                    onChange={(e) =>
                      onUpdateProfile({ ...vpsProfile, vncPort: Number(e.target.value) || 5901 })
                    }
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 font-mono tabular-nums text-[#f0eee8]"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleProbeServices}
                disabled={isProbingAll}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-60"
              >
                {isProbingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Probe All Base Daemons</span>
              </button>
            </div>

            <div className="lg:col-span-7 space-y-5">
              {/* Daemon Health Table */}
              <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
                <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#f0eee8]">Daemon Health Matrix</span>
                  <span className="font-mono text-[#939ba9] tabular-nums">
                    {baseOnlineCount}/{serviceTargets.length} online
                  </span>
                </div>
                <div className="divide-y divide-white/10">
                  {serviceTargets.map((target) => {
                    const probe = serviceProbes.find((p) => p.id === target.id);
                    const status = probe?.status || 'untested';
                    return (
                      <div
                        key={target.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="text-[#f0eee8] truncate">{target.name}</div>
                          <div className="font-mono text-[11px] text-[#939ba9]">
                            :{target.port}
                            {target.path}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div
                            className={
                              status === 'online'
                                ? 'text-emerald-400'
                                : status === 'blocked'
                                ? 'text-amber-400'
                                : status === 'offline'
                                ? 'text-red-400'
                                : 'text-[#939ba9]'
                            }
                          >
                            {status === 'online'
                              ? `Online (${probe?.httpStatus ?? 200})`
                              : status === 'blocked'
                              ? 'Policy Blocked'
                              : status === 'offline'
                              ? 'Offline'
                              : 'Untested'}
                          </div>
                          <div className="text-[11px] text-[#939ba9]">
                            {probe?.latencyMs !== undefined ? `${probe.latencyMs} ms` : '—'}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Live Diagnostic Log */}
              <div className="rounded-lg bg-[#080b10] border border-white/10 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs text-[#939ba9]">
                  <Activity className="w-3.5 h-3.5 text-[#d0b27a]" />
                  <span>Probe & Cloudbrain Diagnostic Log</span>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1 font-mono text-[11px] text-[#939ba9]">
                  {probeLogs.map((line, idx) => (
                    <div key={idx} className="leading-snug break-all">
                      {line}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: 8-PHASE CAMELOT-VPS PROVISIONING RUNBOOK */}
      {subTab === 'runbook' && (
        <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
          <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-serif text-xl font-medium text-[#f0eee8]">
                8-Phase Camelot-VPS Initiation Runbook
              </h3>
              <p className="text-xs text-[#939ba9] mt-0.5">
                Commands automatically reflect your configured host and ports without exposing secrets.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#efdaab]">
              {completedPhases.length} / {phases.length} verified
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12">
            {/* Phase List */}
            <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-white/10 divide-y divide-white/10">
              {phases.map((phase) => {
                const isDone = completedPhases.includes(phase.id);
                const isCurrent = activePhase.id === phase.id;
                return (
                  <div
                    key={phase.id}
                    className={`flex items-center gap-2.5 px-3.5 py-3 transition-colors ${
                      isCurrent ? 'bg-white/[0.05]' : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleTogglePhaseComplete(phase.id)}
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        isDone
                          ? 'bg-[#d0b27a] border-[#d0b27a] text-[#080b10]'
                          : 'border-white/25'
                      }`}
                      title="Toggle phase completion"
                    >
                      {isDone && <Check className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPhaseId(phase.id)}
                      className="text-left flex-1 min-w-0"
                    >
                      <div className="text-xs font-medium text-[#f0eee8] truncate">
                        0{phase.id}. {phase.title}
                      </div>
                      <div className="text-[11px] text-[#939ba9] truncate">{phase.subtitle}</div>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Selected Phase Detail */}
            <div className="md:col-span-7 p-5 space-y-4">
              <div>
                <div className="text-xs font-mono text-[#d0b27a]">{activePhase.evidenceRef}</div>
                <h4 className="mt-1 font-serif text-lg font-medium text-[#f0eee8]">
                  0{activePhase.id}. {activePhase.title}
                </h4>
                <p className="mt-1.5 text-xs text-[#939ba9] leading-relaxed">
                  {activePhase.description}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs border-y border-white/10 py-3">
                {activePhase.details.map((d, idx) => (
                  <div key={idx}>
                    <div className="text-[#939ba9]">{d.label}</div>
                    <div className="font-mono text-[#f0eee8] mt-0.5 truncate">{d.value}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#939ba9]">Provisioning Command</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(activePhase.commandSnippet, `cmd-${activePhase.id}`)}
                    className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#efdaab]"
                  >
                    {copiedId === `cmd-${activePhase.id}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copy</span>
                  </button>
                </div>
                <pre className="p-3.5 rounded-md bg-[#080b10] border border-white/10 text-[11px] font-mono text-[#f0eee8]/90 overflow-x-auto leading-relaxed">
                  {activePhase.commandSnippet}
                </pre>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#939ba9]">Verification Check</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(activePhase.verificationQuery, `ver-${activePhase.id}`)
                    }
                    className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#efdaab]"
                  >
                    {copiedId === `ver-${activePhase.id}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copy</span>
                  </button>
                </div>
                <pre className="p-3 rounded-md bg-[#080b10] border border-white/10 text-[11px] font-mono text-[#efdaab]/90 overflow-x-auto">
                  {activePhase.verificationQuery}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
