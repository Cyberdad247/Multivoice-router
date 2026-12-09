import React, { useEffect, useState } from 'react';
import {
  Mic,
  MicOff,
  Play,
  Copy,
  Check,
  ShieldCheck,
  Terminal,
  Loader2,
  BookmarkCheck,
  Radio,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona } from '../../types/persona';
import {
  CrusadeMission,
  SwarmDispatchResult,
  VpsConnectionProfile,
  buildVpsBaseUrl,
} from '../../types/ecosystem';

interface SwarmVoiceOpsViewProps {
  personas: Persona[];
  selectedPersona: Persona;
  missions: CrusadeMission[];
  vpsProfile: VpsConnectionProfile;
  hermesToken: string;
  isLiveVoiceConnected: boolean;
  latestVoiceTranscript?: string;
  onToggleLiveVoice?: () => void;
  prefilledMission?: CrusadeMission | null;
  swarmHistory: SwarmDispatchResult[];
  onSwarmComplete: (result: SwarmDispatchResult) => void;
  onAttachReceiptToMission: (missionId: string, receiptHash: string) => Promise<void>;
  onSendSynthesisToHermes: (prompt: string) => void;
  onAuditInSentinel: (prompt: string) => void;
}

export function SwarmVoiceOpsView({
  personas,
  selectedPersona,
  missions,
  vpsProfile,
  hermesToken,
  isLiveVoiceConnected,
  latestVoiceTranscript,
  onToggleLiveVoice,
  prefilledMission,
  swarmHistory,
  onSwarmComplete,
  onAttachReceiptToMission,
  onSendSynthesisToHermes,
  onAuditInSentinel,
}: SwarmVoiceOpsViewProps) {
  const [selectedMissionId, setSelectedMissionId] = useState<string>(
    prefilledMission?.id || ''
  );
  const [selectedKnightIds, setSelectedKnightIds] = useState<string[]>(() => {
    if (prefilledMission?.assignedKnightIds?.length) {
      return prefilledMission.assignedKnightIds;
    }
    return personas.slice(0, 3).map((p) => p.id);
  });
  const [directive, setDirective] = useState<string>(
    prefilledMission
      ? `${prefilledMission.codename} — ${prefilledMission.title}: ${prefilledMission.objective}`
      : ''
  );
  const [executionLane, setExecutionLane] = useState<'citadel-swarm' | 'hermes-vps'>(
    prefilledMission?.targetRoute || 'citadel-swarm'
  );
  const [isDispatching, setIsDispatching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<SwarmDispatchResult | null>(
    swarmHistory[0] || null
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (prefilledMission) {
      setSelectedMissionId(prefilledMission.id);
      setSelectedKnightIds(
        prefilledMission.assignedKnightIds.length > 0
          ? prefilledMission.assignedKnightIds
          : [selectedPersona.id]
      );
      setDirective(
        `${prefilledMission.codename} — ${prefilledMission.title}: ${prefilledMission.objective}`
      );
      setExecutionLane(prefilledMission.targetRoute);
    }
  }, [prefilledMission, selectedPersona.id]);

  const activeMood = selectedPersona.mood || selectedPersona.attributes?.mood;
  const vpsGatewayUrl = buildVpsBaseUrl(vpsProfile, vpsProfile.gatewayPort);

  const handleLoadMission = (missionId: string) => {
    setSelectedMissionId(missionId);
    const mission = missions.find((m) => m.id === missionId);
    if (!mission) return;
    setDirective(`${mission.codename} — ${mission.title}: ${mission.objective}`);
    if (mission.assignedKnightIds.length > 0) {
      setSelectedKnightIds(mission.assignedKnightIds);
    }
    setExecutionLane(mission.targetRoute);
    toast.info(`Loaded "${mission.title}" into tactical dispatch.`);
  };

  const handlePullVoiceTranscript = () => {
    if (!latestVoiceTranscript?.trim()) {
      toast.info('No recent voice transcript captured yet. Connect Live Voice and speak a directive.');
      return;
    }
    setDirective(latestVoiceTranscript.trim());
    toast.success('Imported latest spoken voice directive.');
  };

  const handleToggleSquadMember = (knightId: string) => {
    setSelectedKnightIds((prev) => {
      if (prev.includes(knightId)) {
        if (prev.length === 1) {
          toast.info('At least one Knight is required for a tactical swarm run.');
          return prev;
        }
        return prev.filter((id) => id !== knightId);
      }
      if (prev.length >= 6) {
        toast.info('Maximum 6 Knights per coordinated swarm dispatch.');
        return prev;
      }
      return [...prev, knightId];
    });
  };

  const handleDispatchSwarm = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = directive.trim();
    if (!trimmed) {
      toast.error('Enter or import a tactical directive before dispatching.');
      return;
    }

    if (executionLane === 'hermes-vps' && !vpsGatewayUrl) {
      toast.error(
        'Configure a remote VPS host in Hermes Interface first, or switch lane to Citadel Swarm (Gemini).'
      );
      return;
    }

    setIsDispatching(true);
    setErrorMessage(null);

    try {
      const squadPayload = selectedKnightIds
        .map((id) => personas.find((p) => p.id === id))
        .filter((p): p is Persona => Boolean(p))
        .map((p) => {
          const mood = p.mood || p.attributes?.mood;
          return {
            id: p.id,
            name: p.name,
            role: p.role,
            moodLabel: mood?.label || 'Composed',
            moodTone: mood?.tone || p.attributes?.tone || 'Measured and direct',
            systemInstruction: p.systemInstruction || p.description,
          };
        });

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (executionLane === 'hermes-vps' && hermesToken.trim()) {
        headers['x-hermes-token'] = hermesToken.trim();
      }

      const res = await fetch('/api/crusade/swarm-dispatch', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          directive: trimmed,
          missionId: selectedMissionId || undefined,
          targetRoute: executionLane,
          baseUrl: executionLane === 'hermes-vps' ? vpsGatewayUrl : undefined,
          squad: squadPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Dispatch failed with HTTP ${res.status}`);
      }

      const result = data as SwarmDispatchResult;
      setActiveRun(result);
      onSwarmComplete(result);
      toast.success(
        `Swarm dispatch complete (${result.briefings.length} briefings · ${result.totalLatencyMs} ms)`
      );
    } catch (err: any) {
      const msg = err?.message || 'Swarm dispatch failed.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsDispatching(false);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    toast.success('Copied to clipboard.');
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <div className="space-y-6">
      {/* Live Voice-to-Agent Bridge Header Strip */}
      <div className="p-4 rounded-lg bg-[#0d1117] border border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-[#939ba9]">
            <Radio className={`w-3.5 h-3.5 ${isLiveVoiceConnected ? 'text-emerald-400' : 'text-[#d0b27a]'}`} />
            <span className="font-medium text-[#f0eee8]">Voice-to-Agent Operations Bridge</span>
            <span aria-hidden="true">·</span>
            <span>{isLiveVoiceConnected ? 'Gemini Live Connected' : 'Voice Standby'}</span>
            <span aria-hidden="true">·</span>
            <span>
              {selectedPersona.name} ({activeMood?.label || 'Composed'})
            </span>
          </div>
          <div className="text-xs text-[#939ba9] truncate">
            {latestVoiceTranscript?.trim()
              ? `Latest spoken transcript: "${latestVoiceTranscript.trim()}"`
              : 'Connect a Knight voice session to stream spoken directives straight into multi-agent swarm runs.'}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePullVoiceTranscript}
            className="px-3 py-1.5 rounded-md text-xs border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60 hover:text-[#efdaab] transition-colors whitespace-nowrap"
          >
            Import Voice Transcript
          </button>
          {onToggleLiveVoice && (
            <button
              type="button"
              onClick={onToggleLiveVoice}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                isLiveVoiceConnected
                  ? 'border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                  : 'border-[#d0b27a]/50 bg-[#d0b27a]/10 text-[#efdaab] hover:bg-[#d0b27a]/20'
              }`}
            >
              {isLiveVoiceConnected ? (
                <>
                  <MicOff className="w-3.5 h-3.5" />
                  <span>Disconnect Voice</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5" />
                  <span>Connect Live Voice</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Split: Composer (Left) + Synthesis & Briefings (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleDispatchSwarm}
          className="lg:col-span-5 p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-5"
        >
          <div className="space-y-1">
            <h3 className="font-serif text-xl font-medium text-[#f0eee8]">
              Tactical Squad Dispatch
            </h3>
            <p className="text-xs text-[#939ba9]">
              Assemble Knight personas and dispatch a coordinated operational directive with
              SHA-256 provenance receipts.
            </p>
          </div>

          {/* Import Crusade Mission */}
          <div>
            <label className="block text-xs text-[#939ba9] mb-1.5">
              Bind Crusade Campaign (Optional)
            </label>
            <select
              value={selectedMissionId}
              onChange={(e) => handleLoadMission(e.target.value)}
              className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
            >
              <option value="">Standalone Tactical Directive</option>
              {missions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.codename} — {m.title}
                </option>
              ))}
            </select>
          </div>

          {/* Execution Lane Toggle */}
          <div>
            <div className="text-xs text-[#939ba9] mb-1.5">Execution Engine</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setExecutionLane('citadel-swarm')}
                className={`px-3 py-2 rounded-md text-xs font-medium border text-left transition-colors ${
                  executionLane === 'citadel-swarm'
                    ? 'bg-[#d0b27a]/15 border-[#d0b27a]/60 text-[#efdaab]'
                    : 'bg-[#080b10] border-white/10 text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                <div>Citadel Swarm</div>
                <div className="text-[11px] opacity-75 font-mono">Gemini 4 Hydrogen</div>
              </button>
              <button
                type="button"
                onClick={() => setExecutionLane('hermes-vps')}
                className={`px-3 py-2 rounded-md text-xs font-medium border text-left transition-colors ${
                  executionLane === 'hermes-vps'
                    ? 'bg-[#d0b27a]/15 border-[#d0b27a]/60 text-[#efdaab]'
                    : 'bg-[#080b10] border-white/10 text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                <div>Hermes VPS Gateway</div>
                <div className="text-[11px] opacity-75 font-mono truncate">
                  {vpsGatewayUrl || 'Not configured'}
                </div>
              </button>
            </div>
          </div>

          {/* Squad Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#939ba9]">
              <span>Active Squad Members</span>
              <span className="font-mono tabular-nums">{selectedKnightIds.length} / 6</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {personas.map((p) => {
                const active = selectedKnightIds.includes(p.id);
                const mood = p.mood || p.attributes?.mood;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleToggleSquadMember(p.id)}
                    className={`px-3 py-2 rounded-md border text-left transition-colors ${
                      active
                        ? 'bg-[#d0b27a]/12 border-[#d0b27a]/60 text-[#f0eee8]'
                        : 'bg-[#080b10] border-white/10 text-[#939ba9] hover:text-[#f0eee8]'
                    }`}
                  >
                    <div className="text-xs font-medium truncate">{p.name}</div>
                    <div className="text-[11px] text-[#939ba9] truncate">
                      {p.role} · {mood?.label || 'Composed'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Directive Prompt */}
          <div>
            <label className="block text-xs text-[#939ba9] mb-1.5">Tactical Directive</label>
            <textarea
              rows={4}
              maxLength={4000}
              value={directive}
              onChange={(e) => setDirective(e.target.value)}
              placeholder="State the operational objective, technical question, or campaign directive for the Knight squad..."
              className="w-full p-3 rounded-md bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/70 focus:outline-none focus:border-[#d0b27a]"
            />
          </div>

          {errorMessage && (
            <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={isDispatching}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-60 transition-colors"
          >
            {isDispatching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Orchestrating Squad Briefings...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Run Tactical Swarm</span>
              </>
            )}
          </button>
        </form>

        {/* Right Column: Live Swarm Output & Provenance */}
        <div className="lg:col-span-7 space-y-5">
          {!activeRun ? (
            <div className="p-10 rounded-lg bg-[#0d1117] border border-white/10 text-center space-y-2.5">
              <div className="font-serif text-xl text-[#f0eee8]">
                Awaiting Tactical Directive
              </div>
              <p className="text-xs text-[#939ba9] max-w-md mx-auto leading-relaxed">
                Select a Project Crusade campaign, pull a spoken voice transcript, or type a
                directive on the left to generate parallel Knight briefings and a verifiable
                Commander synthesis.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Commander Consensus Synthesis */}
              <div className="p-5 rounded-lg bg-[#0d1117] border border-[#d0b27a]/35 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <div className="text-xs text-[#d0b27a] font-medium">
                      Commander Synthesis
                    </div>
                    <div className="text-xs font-mono text-[#939ba9] tabular-nums mt-0.5">
                      {activeRun.source === 'vps' ? 'Hermes VPS' : 'Citadel Swarm'} ·{' '}
                      {activeRun.model} · {activeRun.totalLatencyMs} ms
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(activeRun.synthesis, 'synthesis')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs border border-white/10 text-[#939ba9] hover:text-[#f0eee8]"
                    >
                      {copiedId === 'synthesis' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>Copy</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendSynthesisToHermes(
                          `Execute the following Commander Synthesis from run ${activeRun.runId}:\n\n${activeRun.synthesis}`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60 hover:text-[#efdaab]"
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      <span>Send to Hermes</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAuditInSentinel(activeRun.directive)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60 hover:text-[#efdaab]"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Policy Check</span>
                    </button>
                  </div>
                </div>

                <p className="text-sm text-[#f0eee8] leading-relaxed whitespace-pre-wrap">
                  {activeRun.synthesis}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10 text-xs">
                  <span className="font-mono text-[#939ba9] truncate">
                    SHA-256 Receipt: {activeRun.receiptHash.slice(0, 32)}…
                  </span>
                  {selectedMissionId && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onAttachReceiptToMission(
                          selectedMissionId,
                          activeRun.receiptHash
                        );
                        toast.success('Provenance receipt recorded on mission.');
                      }}
                      className="inline-flex items-center gap-1.5 text-[#efdaab] hover:underline whitespace-nowrap"
                    >
                      <BookmarkCheck className="w-3.5 h-3.5" />
                      <span>Record Receipt on Mission</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Individual Knight Briefings */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeRun.briefings.map((b) => (
                  <div
                    key={`${activeRun.runId}-${b.knightId}`}
                    className="p-4 rounded-lg bg-[#0d1117] border border-white/10 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium text-[#efdaab]">{b.knightName}</div>
                        <div className="text-xs text-[#939ba9]">
                          {b.role} · Mood: {b.moodLabel}
                        </div>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#939ba9] shrink-0">
                        {Math.round(b.confidence * 100)}% · {b.latencyMs}ms
                      </span>
                    </div>

                    <p className="text-xs text-[#f0eee8]/90 leading-relaxed">{b.summary}</p>

                    {b.actionItems.length > 0 && (
                      <ul className="space-y-1.5 pt-2 border-t border-white/10">
                        {b.actionItems.map((item, idx) => (
                          <li
                            key={idx}
                            className="text-xs text-[#939ba9] flex items-start gap-2"
                          >
                            <span className="font-mono text-[#d0b27a] shrink-0">
                              0{idx + 1}.
                            </span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Session Swarm Run History */}
          {swarmHistory.length > 1 && (
            <div className="p-4 rounded-lg bg-[#0d1117] border border-white/10 space-y-2.5">
              <div className="text-xs font-medium text-[#939ba9]">Recent Swarm Runs</div>
              <div className="divide-y divide-white/10">
                {swarmHistory.slice(0, 5).map((run) => (
                  <button
                    key={run.runId}
                    type="button"
                    onClick={() => setActiveRun(run)}
                    className={`w-full text-left py-2 flex items-center justify-between gap-3 text-xs transition-colors ${
                      activeRun?.runId === run.runId
                        ? 'text-[#efdaab]'
                        : 'text-[#939ba9] hover:text-[#f0eee8]'
                    }`}
                  >
                    <span className="truncate">{run.directive}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {run.briefings.length} Knights · {run.totalLatencyMs}ms
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
