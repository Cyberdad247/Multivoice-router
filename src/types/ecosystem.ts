export type EcosystemTab =
  | 'crusade'
  | 'merlin-dag'
  | 'swarm-voice'
  | 'ag-ui-knight'
  | 'hermes'
  | 'vps-hub'
  | 'sentinel'
  | 'world-tree'
  | 'media-foundry'
  | 'voice-audio-lab'
  | 'global-intel-map'
  | 'armory-game';

export type CrusadeStage = 'staging' | 'active' | 'review' | 'completed';
export type CrusadePriority = 'critical' | 'high' | 'standard';

export interface CrusadeMilestone {
  id: string;
  title: string;
  done: boolean;
}

export interface CrusadeMission {
  id: string;
  title: string;
  codename: string;
  objective: string;
  stage: CrusadeStage;
  priority: CrusadePriority;
  assignedKnightIds: string[];
  milestones: CrusadeMilestone[];
  targetRoute: 'hermes-vps' | 'citadel-swarm';
  lastReceiptHash?: string;
  updatedAt?: string;
}

export interface SwarmAgentBriefing {
  knightId: string;
  knightName: string;
  role: string;
  moodLabel: string;
  summary: string;
  actionItems: string[];
  confidence: number;
  source: 'vps' | 'gemini';
  latencyMs: number;
}

export interface SwarmDispatchResult {
  runId: string;
  directive: string;
  missionId?: string;
  source: 'vps' | 'gemini';
  model: string;
  briefings: SwarmAgentBriefing[];
  synthesis: string;
  receiptHash: string;
  totalLatencyMs: number;
  createdAt: string;
}

export interface WorldTreeNode {
  id: string;
  label: string;
  category: 'knight' | 'mission' | 'vps' | 'lease' | 'receipt';
  subtitle: string;
  status: string;
  layer: number;
  x: number;
  y: number;
  metadata: Record<string, string | number | boolean>;
}

export interface WorldTreeEdge {
  id: string;
  from: string;
  to: string;
  relation: string;
}

export interface VpsConnectionProfile {
  id: string;
  name: string;
  hostname: string;
  publicHost: string;
  tailscaleHost: string;
  protocol: 'http' | 'https';
  hermesPort: number;
  gatewayPort: number;
  bifrostPort: number;
  vncPort: number;
  ollamaPort: number;
  qdrantPort: number;
  networkRoute: 'public' | 'tailscale';
  updatedAt?: string;
}

export interface HermesChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model?: string;
  latencyMs?: number;
  source: 'vps' | 'local-preview';
  receiptId?: string;
  timestamp: string;
}

export interface HermesProbeResult {
  reachable: boolean;
  endpoint: string;
  httpStatus?: number;
  latencyMs?: number;
  models: string[];
  error?: string;
  checkedAt: string;
}

export interface VpsServiceTarget {
  id: string;
  name: string;
  port: number;
  path: string;
  category: 'agent' | 'data' | 'gateway' | 'desktop';
}

export interface VpsServiceProbeResult {
  id: string;
  name: string;
  port: number;
  url: string;
  status: 'online' | 'offline' | 'blocked' | 'untested';
  httpStatus?: number;
  latencyMs?: number;
  error?: string;
}

export interface VpsInitiationPhase {
  id: number;
  title: string;
  subtitle: string;
  category: 'SECURITY' | 'PLATFORM' | 'BUILD' | 'DATA' | 'HERMES' | 'SERVICES' | 'HUD' | 'VERIFY';
  description: string;
  details: { label: string; value: string }[];
  commandSnippet: string;
  verificationQuery: string;
  evidenceRef: string;
}

export interface SentinelLease {
  leaseId: string;
  agentId: string;
  agentName: string;
  issuedAt: number;
  expiresAt: number;
  allowedEffects: string[];
  signature: string;
  revoked?: boolean;
}

export interface PolicyEvaluationStep {
  label: string;
  detail: string;
  status: 'pass' | 'fail' | 'info';
}

export interface PolicyEvaluationResult {
  requestId: string;
  agentId: string;
  requestedEffect: string;
  missionPrompt: string;
  verdict: 'approved' | 'rejected';
  reason: string;
  receiptHash: string;
  evaluatedAt: string;
  steps: PolicyEvaluationStep[];
}

export const DEFAULT_VPS_PROFILE: VpsConnectionProfile = {
  id: 'camelot-vps-primary',
  name: 'Camelot Primary VPS Hub',
  hostname: 'camelot-vps-hub',
  publicHost: '',
  tailscaleHost: '',
  protocol: 'https',
  hermesPort: 443,
  gatewayPort: 8642,
  bifrostPort: 8443,
  vncPort: 5901,
  ollamaPort: 11434,
  qdrantPort: 6333,
  networkRoute: 'public',
};

export const INITIAL_CRUSADE_MISSIONS: CrusadeMission[] = [
  {
    id: 'crusade-hermes-mesh',
    title: 'Hermes VPS Gateway Hardening & Mesh Sync',
    codename: 'OPERATION BIFROST',
    objective:
      'Verify TLS ingress on port 8642, lock UFW firewall egress rules, and validate OpenAI-compatible prompt routing between Knight Armor and the remote Hermes node.',
    stage: 'active',
    priority: 'critical',
    assignedKnightIds: ['merlin-omega', 'sir-gideon', 'sir-codex'],
    targetRoute: 'hermes-vps',
    milestones: [
      { id: 'ms-1', title: 'Configure UFW IPv4/IPv6 firewall rules on VPS', done: true },
      { id: 'ms-2', title: 'Verify /api/v1/models discovery over HTTPS or Tailscale', done: true },
      { id: 'ms-3', title: 'Bind Sentinel Ed25519 lease for hermes.propose effect', done: false },
      { id: 'ms-4', title: 'Run end-to-end voice directive dispatch smoke test', done: false },
    ],
  },
  {
    id: 'crusade-world-tree',
    title: 'World Tree Bi-Temporal Context Indexing',
    codename: 'OPERATION YGGDRASIL',
    objective:
      'Synchronize Knight persona memory anchors into Neo4j constraints and Qdrant camelot_context_v1 (1024-dim) for zero-drift campaign recall.',
    stage: 'staging',
    priority: 'high',
    assignedKnightIds: ['merlin-omega', 'elara'],
    targetRoute: 'citadel-swarm',
    milestones: [
      { id: 'ms-5', title: 'Initialize Neo4j bi-temporal entity uniqueness constraints', done: true },
      { id: 'ms-6', title: 'Provision Qdrant camelot_context_v1 vector collection', done: false },
      { id: 'ms-7', title: 'Validate provenance hash receipts on context packets', done: false },
    ],
  },
  {
    id: 'crusade-scarcity-guard',
    title: '8GB Scarcity Protocol & Zero-Copy IPC Calibration',
    codename: 'OPERATION IRON GATE',
    objective:
      'Enforce Omarchy cartridge memory containment under 8GB ceiling while maintaining sub-50ms Bifrost routing across voice and tactical swarm lanes.',
    stage: 'review',
    priority: 'standard',
    assignedKnightIds: ['sir-codex', 'jax'],
    targetRoute: 'citadel-swarm',
    milestones: [
      { id: 'ms-8', title: 'Profile host RAM and Q4_K_M quantization fit scores', done: true },
      { id: 'ms-9', title: 'Verify 32-bin IPC slab utilization under burst load', done: true },
      { id: 'ms-10', title: 'Sign off Sentinel memory-cap invariant audit', done: false },
    ],
  },
];

export function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildVpsBaseUrl(
  profile: VpsConnectionProfile,
  portOverride?: number
): string | null {
  const rawHost = (
    profile.networkRoute === 'tailscale' ? profile.tailscaleHost : profile.publicHost
  ).trim();

  if (!rawHost) return null;

  if (/^https?:\/\//i.test(rawHost)) {
    try {
      const parsed = new URL(rawHost);
      if (portOverride && portOverride !== 80 && portOverride !== 443 && !parsed.port) {
        parsed.port = String(portOverride);
      }
      return parsed.origin;
    } catch {
      return null;
    }
  }

  const sanitizedHost = rawHost.replace(/\/+$/, '');
  const port = portOverride ?? profile.hermesPort;
  const isDefaultPort =
    (profile.protocol === 'https' && port === 443) ||
    (profile.protocol === 'http' && port === 80);

  const candidate = isDefaultPort
    ? `${profile.protocol}://${sanitizedHost}`
    : `${profile.protocol}://${sanitizedHost}:${port}`;

  return isValidHttpUrl(candidate) ? candidate : null;
}

export interface AiMediaAsset {
  id: string;
  kind: 'image' | 'video' | 'music';
  model: string;
  prompt: string;
  aspectRatio?: string;
  resolution?: string;
  duration?: string;
  lyrics?: string;
  dataUrl?: string;
  createdAt: string;
}

export interface AudioTranscriptRecord {
  id: string;
  title: string;
  sourceType: 'mic' | 'upload' | 'live';
  personaName?: string;
  durationSec?: number;
  transcript: string;
  createdAt: string;
}

export interface IntelMapPin {
  id: string;
  title: string;
  category: 'vps' | 'intel' | 'grounding' | 'beacon';
  lat: number;
  lng: number;
  summary: string;
  host?: string;
  sourceLinks?: { title: string; uri: string }[];
  updatedAt?: string;
}

export interface CrusadeGameScore {
  id: string;
  playerName: string;
  score: number;
  turns: number;
  difficulty: 'squire' | 'knight' | 'paladin';
  outcome: 'victory' | 'defeat';
  unitsSurvived: number;
  createdAt: string;
}

export type TacticalEntityKind = 'vps-node' | 'field-agent';
export type TacticalEntityStatus = 'active' | 'deployed' | 'alert' | 'standby';

export interface TacticalIntelEntity {
  id: string;
  kind: TacticalEntityKind;
  callsign: string;
  title: string;
  status: TacticalEntityStatus;
  lat: number;
  lng: number;
  region: string;
  host?: string;
  latencyMs?: number;
  coverageRadiusKm?: number;
  assignedPersonaId?: string;
  runtimeClass?: 'R0-Control' | 'R1-Transport' | 'R2-WasmPill' | 'R3-Firecracker' | 'R4-Field';
  lastReport: string;
  updatedAt?: string;
}

export type ShadowRiskRing = 'R0' | 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6';
export type BifrostPriorityLane =
  | 'P0_CRITICAL'
  | 'P1_ACTIONABLE'
  | 'P2_DIGEST'
  | 'P3_TELEMETRY'
  | 'P4_RETRY'
  | 'RESERVE';

export interface CamelotVpsServiceSpec {
  id: string;
  name: string;
  runtimeClass: 'R0 Control (Rust)' | 'R1 Transport (Go)' | 'R2 Wasmtime Pill' | 'R4 Experience';
  port: number;
  healthPath: string;
  role: string;
  authorityBoundary: string;
}

export type CloudbrainContextTier = 'L0_IDENTITY' | 'L1_STATE' | 'L2_EVIDENCE' | 'L3_SKILLS';

export interface CloudbrainContextSection {
  kind: CloudbrainContextTier;
  label: string;
  contentRef: string;
  tokens: number;
  preview: string;
}

export interface CloudbrainContextPacket {
  schemaVersion: 'camelot-context-packet/1';
  packetId: string;
  tenantId: string;
  workspaceId: string;
  correlationId: string;
  taskId: string;
  retrievalLeaseId: string;
  authorityEpoch: number;
  provider: string;
  trustClass: 'external_provider_evidence';
  compiledBy: {
    id: string;
    role: string;
  };
  sections: CloudbrainContextSection[];
  totalInputTokens: number;
  hardMaxTokens: number;
  truncated: boolean;
  receiptRef: string;
  receiptHash: string;
  signature: string;
  createdAt: string;
}

export interface CamelotVpsBlueprint {
  repository: string;
  authorityChain: string[];
  missionStates: string[];
  activeBrain: string;
  authorityEpoch: number;
  shadowAllowR6: boolean;
  bifrostLanes: { lane: BifrostPriorityLane; purpose: string; maxPayloadKiB: number }[];
  riskRings: { ring: ShadowRiskRing; use: string; policy: string }[];
  services: CamelotVpsServiceSpec[];
  cloudbrainSpec?: {
    schema: 'camelot-context-packet/1';
    brokerPort: number;
    mcpLoopbackUrl: string;
    hardMaxTokens: number;
    tiers: { tier: CloudbrainContextTier; title: string; scope: string }[];
    securityLaws: string[];
  };
  worldTreeApi?: {
    port: number;
    snapshotPath: string;
    streamPath: string;
    verifiedOnly: boolean;
  };
  cloudbrainStack?: CloudbrainStackModule[];
}

export type CloudbrainStackModuleId =
  | 'notebooklm'
  | 'open-notebook'
  | 'redis-go'
  | 'qdrant'
  | 'mempalace'
  | 'openviking'
  | 'graphite'
  | 'graphify'
  | 'understand-anything'
  | 'cli-anything';

export type CloudbrainStackLayer =
  | 'twin-brain'
  | 'fabric-vector'
  | 'memory-graph'
  | 'repo-tool-intel';

export interface CloudbrainStackModule {
  id: CloudbrainStackModuleId;
  name: string;
  layer: CloudbrainStackLayer;
  layerLabel: string;
  runtime: string;
  endpoint: string;
  uriScheme: string;
  role: string;
  connectsTo: CloudbrainStackModuleId[];
}

export type PersonaMemoryNodeKind =
  | 'persona'
  | 'attribute'
  | 'fact'
  | 'cloudbrain-module';

export interface PersonaMemoryGraphNode {
  id: string;
  label: string;
  kind: PersonaMemoryNodeKind;
  subKind: string;
  summary: string;
  fullText: string;
  tags: string[];
  weight: number;
  resonance: number;
  cloudbrainUri: string;
  moduleId?: CloudbrainStackModuleId;
  stackLayer?: CloudbrainStackLayer;
  sourceRef?: string;
  tier: 0 | 1 | 2 | 3;
}

export interface PersonaMemoryGraphLink {
  id: string;
  source: string;
  target: string;
  relation: string;
  strength: number;
  matchedTerms: string[];
  linkType:
    | 'identity-binding'
    | 'attribute-fact'
    | 'fact-fact'
    | 'attribute-attribute'
    | 'fact-storage'
    | 'stack-pipeline';
  active: boolean;
}

export interface CloudbrainInfraStatus {
  host: string;
  mode: 'live-vps' | 'local-mesh';
  qdrant: {
    endpoint: string;
    collection: string;
    vectorDim: number;
    status: 'online' | 'offline' | 'local-mesh';
    pointsCount: number;
    latencyMs?: number;
  };
  redis: {
    endpoint: string;
    streamChannel: string;
    status: 'online' | 'offline' | 'local-mesh';
    hotKeys: number;
    latencyMs?: number;
  };
  checkedAt: string;
}

export interface PersonaMemoryAssociationGraphResponse {
  personaId: string;
  personaName: string;
  brainMode: 'hybrid' | 'notebooklm' | 'open-notebook';
  authorityEpoch: number;
  query: string;
  nodes: PersonaMemoryGraphNode[];
  links: PersonaMemoryGraphLink[];
  stackModules: CloudbrainStackModule[];
  infraStatus?: CloudbrainInfraStatus;
  metrics: {
    attributeCount: number;
    factCount: number;
    associationCount: number;
    relationalCrossLinks?: number;
    strongAssociations: number;
    avgStrength: number;
    redisHotKeys: number;
    qdrantVectors: number;
    memPalaceRooms: number;
  };
  receiptHash: string;
  generatedAt: string;
}

export interface HermesTelemetrySample {
  timestamp: string;
  latencyMs: number;
  cpuLoadPct: number;
  memoryPct: number;
}

export interface HermesSystemTelemetry {
  status: 'online' | 'degraded' | 'offline' | 'local-fallback';
  source: 'hermes-vps' | 'local-host';
  endpoint: string;
  httpStatus?: number;
  latencyMs: number;
  cpuLoadPct: number;
  loadAvg1m: number;
  memoryUsedGb: number;
  memoryTotalGb: number;
  memoryPct: number;
  uptimeSec: number;
  modelsCount: number;
  models: string[];
  activeAgents: number;
  queueDepth: number;
  version?: string;
  error?: string;
  checkedAt: string;
}

export type TelemetryMetricKey = 'latencyMs' | 'cpuLoadPct' | 'memoryPct' | 'activeAgents';

export interface VpsTelemetryRecord {
  id: string;
  nodeId: string;
  endpoint: string;
  source: 'hermes-vps' | 'local-host';
  status: 'online' | 'degraded' | 'offline' | 'local-fallback';
  latencyMs: number;
  cpuLoadPct: number;
  loadAvg1m: number;
  memoryPct: number;
  memoryUsedGb: number;
  memoryTotalGb: number;
  uptimeSec: number;
  modelsCount: number;
  activeAgents: number;
  queueDepth: number;
  httpStatus?: number | null;
  recordedAt: string;
}

export type SshMacroCategory = 'docker' | 'system' | 'hermes' | 'network' | 'custom';

export interface SshCommandMacro {
  id: string;
  name: string;
  description: string;
  commands: string;
  category: SshMacroCategory;
  builtIn?: boolean;
  updatedAt?: string;
}

export const DEFAULT_SSH_MACROS: SshCommandMacro[] = [
  {
    id: 'builtin-docker-compose-up',
    name: 'docker-compose up -d',
    description: 'Pull latest container images and start the detached Docker Compose stack.',
    commands: 'docker compose pull\ndocker compose up -d\ndocker compose ps',
    category: 'docker',
    builtIn: true,
  },
  {
    id: 'builtin-update-vps-system',
    name: 'update-vps-system',
    description: 'Refresh APT indexes, apply non-interactive upgrades, and prune unused packages.',
    commands: 'sudo apt-get update && sudo apt-get upgrade -y && sudo apt-get autoremove -y',
    category: 'system',
    builtIn: true,
  },
  {
    id: 'builtin-hermes-restart',
    name: 'hermes-service-restart',
    description: 'Restart the Hermes daemon and verify systemd unit health.',
    commands: 'sudo systemctl restart hermes\nsudo systemctl status hermes --no-pager',
    category: 'hermes',
    builtIn: true,
  },
  {
    id: 'builtin-qdrant-redis-health',
    name: 'qdrant-redis-health',
    description: 'Check Redis ping and Qdrant vector store health on the active node.',
    commands: 'redis-cli ping\ncurl -sS http://127.0.0.1:6333/healthz',
    category: 'hermes',
    builtIn: true,
  },
  {
    id: 'builtin-disk-memory-snapshot',
    name: 'disk-memory-snapshot',
    description: 'Inspect system uptime, memory headroom, and mounted filesystem usage.',
    commands: 'uptime && free -h && df -h',
    category: 'system',
    builtIn: true,
  },
  {
    id: 'builtin-active-ports-audit',
    name: 'active-ports-audit',
    description: 'List listening TCP and UDP sockets and bound processes.',
    commands: 'ss -tulpn',
    category: 'network',
    builtIn: true,
  },
];

export type MerlinDagNodeStatus =
  | 'queued'
  | 'running'
  | 'awaiting_hitl'
  | 'verified'
  | 'revision_requested'
  | 'failed';

export type MerlinRunStatus = 'idle' | 'running' | 'paused_hitl' | 'completed' | 'revision_requested';

export type BioKineticLaneId =
  | 'sir-boris'
  | 'sir-codex'
  | 'sir-helio'
  | 'lady-mnemosyne'
  | 'hitl-gate';

export interface MerlinDagNode {
  id: string;
  wave: number;
  waveLabel: string;
  title: string;
  pillar: string;
  laneId: BioKineticLaneId;
  ownerName: string;
  ownerRole: string;
  dependencies: string[];
  targetFiles: string[];
  invariants: string[];
  summary: string;
  patchPreview: string;
  status: MerlinDagNodeStatus;
  durationMs?: number;
  startedAt?: string;
  completedAt?: string;
  verificationNotes?: string[];
  receiptHash?: string;
}

export interface MerlinDagEdge {
  from: string;
  to: string;
  critical?: boolean;
}

export interface MerlinContractDocument {
  id: 'blueprint' | 'task' | 'verification' | 'bootstrap-dag';
  filename: string;
  title: string;
  content: string;
  sha256: string;
  lineCount: number;
  byteSize: number;
  updatedAt: string;
}

export interface MerlinVerificationCheck {
  id: string;
  category: 'topology' | 'contract' | 'security' | 'parity';
  label: string;
  passed: boolean;
  detail: string;
  durationMs: number;
}

export interface MerlinSwarmLogEntry {
  id: string;
  timestamp: string;
  wave: number;
  nodeId?: string;
  laneName: string;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export interface MerlinImplementedFile {
  path: string;
  language: string;
  pillar: string;
  sha256: string;
  lineCount: number;
  byteSize: number;
  content: string;
}

export interface MerlinDagStatePayload {
  dagId: string;
  targetRepo: string;
  canonicalBaseline: string;
  runStatus: MerlinRunStatus;
  activeWave: number;
  topologicalOrder: string[];
  criticalPath: string[];
  cycleFree: boolean;
  nodes: MerlinDagNode[];
  edges: MerlinDagEdge[];
  contracts: MerlinContractDocument[];
  implementedFiles: MerlinImplementedFile[];
  verificationChecks: MerlinVerificationCheck[];
  logs: MerlinSwarmLogEntry[];
  hitlNote?: string;
  aggregateReceiptHash: string;
  updatedAt: string;
}



