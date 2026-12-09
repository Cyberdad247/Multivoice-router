import React, { useCallback, useEffect, useState } from 'react';
import {
  Flag,
  Users,
  Bot,
  Terminal,
  Server,
  ShieldCheck,
  GitBranch,
  X,
  Sparkles,
  Radio,
  Globe,
  Swords,
  Workflow,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona, MoodDescriptor } from '../types/persona';
import {
  CrusadeMission,
  DEFAULT_VPS_PROFILE,
  EcosystemTab,
  INITIAL_CRUSADE_MISSIONS,
  SentinelLease,
  SwarmDispatchResult,
  VpsConnectionProfile,
  VpsServiceProbeResult,
} from '../types/ecosystem';
import {
  LiveExecutionArtifact,
  LiveTranscriptEntry,
  LiveTransportMode,
} from '../hooks/use-gemini-live';
import { getPersonaDefaultMood } from '../constants/moods';
import { useAuth } from './AuthProvider';
import { crusadeMissionService, vpsNodeService } from '../lib/firestore';
import { CrusadeBoardView } from './ecosystem/CrusadeBoardView';
import { MerlinBootstrapDagView } from './ecosystem/MerlinBootstrapDagView';
import { SwarmVoiceOpsView } from './ecosystem/SwarmVoiceOpsView';
import { AgUiKnightConsole } from './ecosystem/AgUiKnightConsole';
import { HermesInterfaceView } from './ecosystem/HermesInterfaceView';
import { HermesSshConfig } from './ecosystem/HermesSshTerminal';
import { VpsHubConsoleView } from './ecosystem/VpsHubConsoleView';
import { SentinelPolicyView } from './ecosystem/SentinelPolicyView';
import { WorldTreeNexusView } from './ecosystem/WorldTreeNexusView';
import { MediaFoundryView } from './ai-suite/MediaFoundryView';
import { VoiceAudioLabView } from './ai-suite/VoiceAudioLabView';
import { GlobalIntelMapView } from './ai-suite/GlobalIntelMapView';
import { ArmoryAndGameView } from './ai-suite/ArmoryAndGameView';

interface CamelotEcosystemHubProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: EcosystemTab;
  selectedPersona: Persona;
  personas: Persona[];
  onSelectPersona?: (persona: Persona) => void;
  activeMood?: MoodDescriptor;
  onMoodChange?: (mood: MoodDescriptor, personaId?: string) => void;
  isLiveVoiceConnected?: boolean;
  isLiveVoiceConnecting?: boolean;
  latestVoiceTranscript?: string;
  onToggleLiveVoice?: () => void;
  transcription?: LiveTranscriptEntry[];
  audioLevel?: number;
  transportMode?: LiveTransportMode;
  silentOutputMode?: boolean;
  onToggleSilentOutput?: () => void;
  isFallbackRecording?: boolean;
  isFallbackProcessing?: boolean;
  onStartFallbackCapture?: () => void;
  onStopFallbackCapture?: () => void;
  onSendTextTurn?: (text: string, enableCodeExecution?: boolean) => Promise<void>;
  executionArtifacts?: LiveExecutionArtifact[];
  embedded?: boolean;
}

const NAV_ITEMS: {
  id: EcosystemTab;
  label: string;
  caption: string;
  group: 'command' | 'ai-suite';
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'crusade',
    label: 'Crusade Command',
    caption: 'Missions & milestones',
    group: 'command',
    icon: Flag,
  },
  {
    id: 'merlin-dag',
    label: 'Merlin Bootstrap DAG',
    caption: 'Contracts & parallel swarm',
    group: 'command',
    icon: Workflow,
  },
  {
    id: 'swarm-voice',
    label: 'Swarm & Voice Ops',
    caption: 'Multi-Knight dispatch',
    group: 'command',
    icon: Users,
  },
  {
    id: 'ag-ui-knight',
    label: 'AG-UI Knight',
    caption: 'AG-UI 1.0 avatar protocol',
    group: 'command',
    icon: Bot,
  },
  {
    id: 'hermes',
    label: 'Hermes Interface',
    caption: 'VPS gateway, console & SSH',
    group: 'command',
    icon: Terminal,
  },
  {
    id: 'vps-hub',
    label: 'VPS & 3D World Tree',
    caption: '3D Cloudbrain, probes & runbook',
    group: 'command',
    icon: Server,
  },
  {
    id: 'sentinel',
    label: 'Sentinel Policy',
    caption: 'Ed25519 leases & audit',
    group: 'command',
    icon: ShieldCheck,
  },
  {
    id: 'world-tree',
    label: 'World Tree Nexus',
    caption: 'Graph & provenance',
    group: 'command',
    icon: GitBranch,
  },
  {
    id: 'media-foundry',
    label: 'Media Foundry',
    caption: 'Image, Video & Lyria',
    group: 'ai-suite',
    icon: Sparkles,
  },
  {
    id: 'voice-audio-lab',
    label: 'Voice & Audio Lab',
    caption: 'Live, Fallback & TTS',
    group: 'ai-suite',
    icon: Radio,
  },
  {
    id: 'global-intel-map',
    label: 'Global Intel & Maps',
    caption: 'Nodes & Grounding',
    group: 'ai-suite',
    icon: Globe,
  },
  {
    id: 'armory-game',
    label: '3D Armory & Game',
    caption: 'Three.js & Crusade 2D',
    group: 'ai-suite',
    icon: Swords,
  },
];

function createSeedLeases(): SentinelLease[] {
  const now = Date.now();
  return [
    {
      leaseId: 'lease_merlin_core',
      agentId: 'merlin-omega',
      agentName: 'MERLIN_Ω',
      issuedAt: now - 15 * 60 * 1000,
      expiresAt: now + 180 * 60 * 1000,
      allowedEffects: [
        'vps.read',
        'hermes.propose',
        'worldtree.query',
        'bifrost.route',
        'crusade.dispatch',
      ],
      signature: 'ed25519:94e2c8a71b50f19a3d72c04e8b12',
    },
    {
      leaseId: 'lease_codex_ops',
      agentId: 'sir-codex',
      agentName: 'Sir Codex',
      issuedAt: now - 10 * 60 * 1000,
      expiresAt: now + 120 * 60 * 1000,
      allowedEffects: ['vps.read', 'hermes.propose', 'deploy.stage', 'crusade.dispatch'],
      signature: 'ed25519:7c18a04f92e1b338810aa4d7f29e',
    },
    {
      leaseId: 'lease_hermes_gw',
      agentId: 'hermes-agent',
      agentName: 'Hermes VPS Agent',
      issuedAt: now - 5 * 60 * 1000,
      expiresAt: now + 240 * 60 * 1000,
      allowedEffects: ['vps.read', 'hermes.propose', 'worldtree.query', 'bifrost.route'],
      signature: 'ed25519:5f2b19d80e44a7c2119fb8e03c6a',
    },
  ];
}

export function CamelotEcosystemHub({
  isOpen,
  onClose,
  initialTab = 'crusade',
  selectedPersona,
  personas,
  onSelectPersona,
  activeMood: activeMoodProp,
  onMoodChange,
  isLiveVoiceConnected = false,
  isLiveVoiceConnecting = false,
  latestVoiceTranscript,
  onToggleLiveVoice,
  transcription = [],
  audioLevel = 0,
  transportMode = 'live-ws',
  silentOutputMode = false,
  onToggleSilentOutput,
  isFallbackRecording = false,
  isFallbackProcessing = false,
  onStartFallbackCapture,
  onStopFallbackCapture,
  onSendTextTurn,
  executionArtifacts = [],
  embedded = false,
}: CamelotEcosystemHubProps) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<EcosystemTab>(initialTab);
  const [vpsProfile, setVpsProfile] = useState<VpsConnectionProfile>(DEFAULT_VPS_PROFILE);
  const [vpsNodes, setVpsNodes] = useState<VpsConnectionProfile[]>([DEFAULT_VPS_PROFILE]);
  const [hermesToken, setHermesToken] = useState('');
  const [hasServerApiKey, setHasServerApiKey] = useState(false);
  const [sshConfig, setSshConfig] = useState<HermesSshConfig>({
    hasServerSshKey: false,
    defaultSshUser: 'root',
    defaultSshPort: 22,
  });

  const [missions, setMissions] = useState<CrusadeMission[]>(INITIAL_CRUSADE_MISSIONS);
  const [leases, setLeases] = useState<SentinelLease[]>(() => createSeedLeases());
  const [swarmHistory, setSwarmHistory] = useState<SwarmDispatchResult[]>([]);
  const [serviceProbes, setServiceProbes] = useState<VpsServiceProbeResult[]>([]);

  // Cross-screen handoff payloads
  const [swarmMission, setSwarmMission] = useState<CrusadeMission | null>(null);
  const [hermesPrefill, setHermesPrefill] = useState<string>('');
  const [sentinelPrefill, setSentinelPrefill] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Load server Hermes defaults (never returns secrets)
  useEffect(() => {
    if (!isOpen && !embedded) return;
    fetch('/api/hermes/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (!cfg) return;
        setHasServerApiKey(Boolean(cfg.hasServerApiKey));
        setSshConfig({
          hasServerSshKey: Boolean(cfg.hasServerSshKey),
          defaultSshUser: typeof cfg.defaultSshUser === 'string' ? cfg.defaultSshUser : 'root',
          defaultSshPort: typeof cfg.defaultSshPort === 'number' ? cfg.defaultSshPort : 22,
        });
        if (cfg.defaultBaseUrl) {
          setVpsProfile((prev) =>
            prev.publicHost
              ? prev
              : {
                  ...prev,
                  publicHost: cfg.defaultBaseUrl,
                }
          );
        }
      })
      .catch(() => {});
  }, [isOpen, embedded]);

  // Load persisted VPS profile & Crusade missions from Firestore when signed in
  useEffect(() => {
    if (!user || (!isOpen && !embedded)) return;

    vpsNodeService
      .listNodes()
      .then((nodes) => {
        if (nodes.length > 0) {
          setVpsNodes(nodes);
          setVpsProfile((prev) => ({ ...prev, ...nodes[0] }));
        }
      })
      .catch((err) => console.warn('Could not load saved VPS nodes:', err));

    crusadeMissionService
      .listMissions()
      .then((cloudMissions) => {
        if (cloudMissions.length > 0) {
          setMissions(cloudMissions);
        }
      })
      .catch((err) => console.warn('Could not load saved Crusade missions:', err));
  }, [user, isOpen, embedded]);

  const handleSaveVpsProfile = useCallback(async () => {
    setVpsNodes((prev) => {
      const exists = prev.some((n) => n.id === vpsProfile.id);
      return exists ? prev.map((n) => (n.id === vpsProfile.id ? vpsProfile : n)) : [vpsProfile, ...prev];
    });
    if (!user) {
      toast.info('VPS node updated for this session. Sign in to save across sessions.');
      return;
    }
    try {
      await vpsNodeService.saveNode(vpsProfile);
      toast.success('VPS node profile saved to Firestore.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save VPS profile.');
    }
  }, [user, vpsProfile]);

  const handleSaveMission = useCallback(
    async (mission: CrusadeMission) => {
      setMissions((prev) => {
        const exists = prev.some((m) => m.id === mission.id);
        return exists ? prev.map((m) => (m.id === mission.id ? mission : m)) : [mission, ...prev];
      });
      if (user) {
        try {
          await crusadeMissionService.saveMission(mission);
        } catch (err) {
          console.error('Failed to persist Crusade mission:', err);
          toast.error('Updated locally, but Firestore sync failed.');
        }
      }
    },
    [user]
  );

  const handleDeleteMission = useCallback(
    async (missionId: string) => {
      setMissions((prev) => prev.filter((m) => m.id !== missionId));
      if (user) {
        try {
          await crusadeMissionService.deleteMission(missionId);
        } catch (err) {
          console.error('Failed to delete Crusade mission:', err);
        }
      }
    },
    [user]
  );

  const handleAttachReceiptToMission = useCallback(
    async (missionId: string, receiptHash: string) => {
      const target = missions.find((m) => m.id === missionId);
      if (!target) return;
      await handleSaveMission({ ...target, lastReceiptHash: receiptHash });
    },
    [missions, handleSaveMission]
  );

  if (!isOpen && !embedded) return null;

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];
  const activeMood =
    activeMoodProp ||
    selectedPersona.mood ||
    selectedPersona.attributes?.mood ||
    getPersonaDefaultMood(selectedPersona.id);

  const workspaceContent = (
    <div
      className={`flex flex-col bg-[#080b10] text-[#f0eee8] ${
        embedded
          ? 'rounded-lg border border-white/10 overflow-hidden'
          : 'w-full h-full max-w-[1440px] max-h-[92vh] rounded-xl border border-white/15 overflow-hidden shadow-2xl'
      }`}
    >
      {/* Top Contextual Breadcrumb Header */}
      <header className="px-5 py-3.5 border-b border-white/10 bg-[#0d1117] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5 text-xs min-w-0">
          <span className="font-serif text-base font-medium text-[#efdaab] whitespace-nowrap">
            Camelot Hub
          </span>
          <span className="text-[#939ba9]">/</span>
          <span className="text-[#f0eee8] font-medium truncate">{activeNav.label}</span>
          <span className="hidden md:inline text-[#939ba9]">·</span>
          <span className="hidden md:inline text-[#939ba9] truncate">
            {selectedPersona.name} ({activeMood?.label || 'Composed'})
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline text-xs font-mono text-[#939ba9] truncate max-w-[220px]">
            {vpsProfile.publicHost || vpsProfile.tailscaleHost || 'VPS unconfigured'}
          </span>
          {!embedded && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs text-[#939ba9] hover:text-[#f0eee8] border border-white/10 hover:border-white/25 transition-colors whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Body: 240px Sidebar (Desktop) + Scrollable Viewport */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Navigation Rail */}
        <aside
          className={`${
            embedded
              ? 'border-b border-white/10 bg-[#0d1117] px-3 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0'
              : 'lg:w-[240px] border-b lg:border-b-0 lg:border-r border-white/10 bg-[#0d1117] p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-y-auto shrink-0'
          }`}
        >
          {NAV_ITEMS.filter((i) => i.group === 'command').map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-left transition-colors shrink-0 ${
                  embedded ? '' : 'lg:w-full'
                } ${
                  active
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8] hover:bg-white/[0.03]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-medium whitespace-nowrap">{item.label}</div>
                  {!embedded && (
                    <div className="hidden lg:block text-[11px] opacity-70 truncate">
                      {item.caption}
                    </div>
                  )}
                </div>
              </button>
            );
          })}

          {!embedded && (
            <div className="hidden lg:block pt-3 pb-1 px-3 border-t border-white/10 mt-2">
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#d0b27a]">
                AI Suite
              </span>
            </div>
          )}

          {NAV_ITEMS.filter((i) => i.group === 'ai-suite').map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-left transition-colors shrink-0 ${
                  embedded ? '' : 'lg:w-full'
                } ${
                  active
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8] hover:bg-white/[0.03]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-medium whitespace-nowrap">{item.label}</div>
                  {!embedded && (
                    <div className="hidden lg:block text-[11px] opacity-70 truncate">
                      {item.caption}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </aside>

        {/* Active Screen Viewport */}
        <main className="flex-1 overflow-y-auto p-5 lg:p-6 bg-[#080b10]">
          {activeTab === 'crusade' && (
            <CrusadeBoardView
              missions={missions}
              personas={personas}
              selectedPersona={selectedPersona}
              vpsProfile={vpsProfile}
              hermesToken={hermesToken}
              isAuthenticated={Boolean(user)}
              onSaveMission={handleSaveMission}
              onDeleteMission={handleDeleteMission}
              onDispatchToSwarm={(mission) => {
                setSwarmMission(mission);
                setActiveTab('swarm-voice');
              }}
              onDispatchToHermes={(mission) => {
                setHermesPrefill(
                  `Execute Crusade Campaign ${mission.codename} (${mission.title}): ${mission.objective}`
                );
                setActiveTab('hermes');
              }}
              onOpenHermesConfig={() => setActiveTab('hermes')}
            />
          )}

          {activeTab === 'swarm-voice' && (
            <SwarmVoiceOpsView
              personas={personas}
              selectedPersona={selectedPersona}
              missions={missions}
              vpsProfile={vpsProfile}
              hermesToken={hermesToken}
              isLiveVoiceConnected={isLiveVoiceConnected}
              latestVoiceTranscript={latestVoiceTranscript}
              onToggleLiveVoice={onToggleLiveVoice}
              prefilledMission={swarmMission}
              swarmHistory={swarmHistory}
              onSwarmComplete={(run) => setSwarmHistory((prev) => [run, ...prev].slice(0, 15))}
              onAttachReceiptToMission={handleAttachReceiptToMission}
              onSendSynthesisToHermes={(prompt) => {
                setHermesPrefill(prompt);
                setActiveTab('hermes');
              }}
              onAuditInSentinel={(prompt) => {
                setSentinelPrefill(prompt);
                setActiveTab('sentinel');
              }}
            />
          )}

          {activeTab === 'merlin-dag' && <MerlinBootstrapDagView />}

          {activeTab === 'ag-ui-knight' && (
            <AgUiKnightConsole
              personas={personas}
              selectedPersona={selectedPersona}
              onSelectPersona={(p) => onSelectPersona?.(p)}
              activeMood={activeMood}
              onMoodChange={(m, pid) => onMoodChange?.(m, pid)}
              vpsProfile={vpsProfile}
              onOpenMemoryNetwork={() => setActiveTab('vps-hub')}
            />
          )}

          {activeTab === 'hermes' && (
            <HermesInterfaceView
              vpsProfile={vpsProfile}
              vpsNodes={vpsNodes}
              onUpdateProfile={setVpsProfile}
              onSaveProfile={handleSaveVpsProfile}
              isAuthenticated={Boolean(user)}
              selectedPersona={selectedPersona}
              hermesToken={hermesToken}
              onHermesTokenChange={setHermesToken}
              prefilledPrompt={hermesPrefill}
              onClearPrefilledPrompt={() => setHermesPrefill('')}
              hasServerApiKey={hasServerApiKey}
              sshConfig={sshConfig}
            />
          )}

          {activeTab === 'vps-hub' && (
            <VpsHubConsoleView
              vpsProfile={vpsProfile}
              onUpdateProfile={setVpsProfile}
              onSaveProfile={handleSaveVpsProfile}
              serviceProbes={serviceProbes}
              onServiceProbesChange={setServiceProbes}
              personas={personas}
              selectedPersona={selectedPersona}
              onSelectPersona={(p) => onSelectPersona?.(p)}
              missions={missions}
              leases={leases}
              swarmHistory={swarmHistory}
            />
          )}

          {activeTab === 'sentinel' && (
            <SentinelPolicyView
              personas={personas}
              leases={leases}
              onIssueLease={(lease) => setLeases((prev) => [lease, ...prev])}
              onRevokeLease={(leaseId) =>
                setLeases((prev) =>
                  prev.map((l) => (l.leaseId === leaseId ? { ...l, revoked: true } : l))
                )
              }
              prefilledAuditPrompt={sentinelPrefill}
              onClearPrefilledAuditPrompt={() => setSentinelPrefill('')}
            />
          )}

          {activeTab === 'world-tree' && (
            <WorldTreeNexusView
              personas={personas}
              selectedPersona={selectedPersona}
              onSelectPersona={(p) => onSelectPersona?.(p)}
              missions={missions}
              vpsProfile={vpsProfile}
              serviceProbes={serviceProbes}
              leases={leases}
              swarmHistory={swarmHistory}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'media-foundry' && (
            <MediaFoundryView
              selectedPersona={selectedPersona}
              isAuthenticated={Boolean(user)}
            />
          )}

          {activeTab === 'voice-audio-lab' && (
            <VoiceAudioLabView
              personas={personas}
              selectedPersona={selectedPersona}
              onSelectPersona={(p) => onSelectPersona?.(p)}
              activeMood={activeMood}
              onMoodChange={(m, pid) => onMoodChange?.(m, pid)}
              isLiveConnected={isLiveVoiceConnected}
              isLiveConnecting={isLiveVoiceConnecting}
              onToggleLiveVoice={() => onToggleLiveVoice?.()}
              transcription={transcription}
              audioLevel={audioLevel}
              transportMode={transportMode}
              silentOutputMode={silentOutputMode}
              onToggleSilentOutput={() => onToggleSilentOutput?.()}
              isFallbackRecording={isFallbackRecording}
              isFallbackProcessing={isFallbackProcessing}
              onStartFallbackCapture={() => onStartFallbackCapture?.()}
              onStopFallbackCapture={() => onStopFallbackCapture?.()}
              onSendTextTurn={async (txt, py) => {
                if (onSendTextTurn) await onSendTextTurn(txt, py);
              }}
              executionArtifacts={executionArtifacts}
              isAuthenticated={Boolean(user)}
            />
          )}

          {activeTab === 'global-intel-map' && (
            <GlobalIntelMapView
              vpsProfile={vpsProfile}
              isAuthenticated={Boolean(user)}
              personas={personas}
              serviceProbes={serviceProbes}
            />
          )}

          {activeTab === 'armory-game' && (
            <ArmoryAndGameView
              selectedPersona={selectedPersona}
              isAuthenticated={Boolean(user)}
            />
          )}
        </main>
      </div>
    </div>
  );

  if (embedded) {
    return workspaceContent;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Unified Camelot Hub"
    >
      {workspaceContent}
    </div>
  );
}
