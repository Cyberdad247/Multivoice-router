import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  ChevronRight,
  Database,
  Loader2,
  Network,
  Radio,
  Send,
  Shield,
  Sliders,
  Terminal,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { MoodDescriptor, Persona } from '../../types/persona';
import { VpsConnectionProfile } from '../../types/ecosystem';
import {
  AgUiBaseEvent,
  AgUiEventType,
  AgUiKnightSharedState,
  AgUiMessage,
  AgUiToolDefinition,
  JsonPatchOperation,
  KnightAvatarStance,
} from '../../types/ag-ui';
import { PRESET_MOODS, getPersonaDefaultMood } from '../../constants/moods';
import { ragService } from '../../services/rag-service';
import { voicePreviewService, VoicePreviewState } from '../../services/voice-preview-service';

interface AgUiKnightConsoleProps {
  personas: Persona[];
  selectedPersona: Persona;
  onSelectPersona?: (persona: Persona) => void;
  activeMood?: MoodDescriptor;
  onMoodChange?: (mood: MoodDescriptor, personaId?: string) => void;
  vpsProfile: VpsConnectionProfile;
  onOpenMemoryNetwork?: () => void;
}

const DEFAULT_FRONTEND_TOOLS: AgUiToolDefinition[] = [
  {
    name: 'query_vps_memory_network',
    description:
      'Query Camelot-VPS Redis/Qdrant relational memory links for the active Avatar Knight.',
    parameters: {
      type: 'object',
      properties: {
        personaId: { type: 'string' },
        query: { type: 'string' },
      },
      required: ['personaId', 'query'],
    },
  },
  {
    name: 'set_knight_mood',
    description: 'Shift the equipped Avatar Knight mood prosody and holographic armor stance.',
    parameters: {
      type: 'object',
      properties: {
        moodId: { type: 'string' },
        moodLabel: { type: 'string' },
        stance: { type: 'string' },
      },
      required: ['moodId', 'moodLabel'],
    },
  },
  {
    name: 'switch_knight_armor',
    description: 'Equip another Knight persona armor slot in the Camelot Avatar Citadel.',
    parameters: {
      type: 'object',
      properties: {
        knightId: { type: 'string' },
        knightName: { type: 'string' },
        armorSlot: { type: 'number' },
      },
      required: ['knightId'],
    },
  },
  {
    name: 'speak_knight_directive',
    description: 'Trigger vocal audition of the Knight response via Gemini Neural Voice.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string' },
      },
      required: ['text'],
    },
  },
];

const STANCE_STYLES: Record<
  KnightAvatarStance,
  { label: string; border: string; accent: string }
> = {
  standby: {
    label: 'Standby',
    border: 'border-white/15',
    accent: 'text-[#939ba9]',
  },
  listening: {
    label: 'Listening',
    border: 'border-sky-400/50',
    accent: 'text-sky-300',
  },
  retrieving: {
    label: 'Querying Redis/Qdrant',
    border: 'border-emerald-400/55',
    accent: 'text-emerald-300',
  },
  'tool-executing': {
    label: 'Executing Frontend Tool',
    border: 'border-amber-400/60',
    accent: 'text-amber-300',
  },
  channeling: {
    label: 'Channeling Response',
    border: 'border-[#efdaab]/70',
    accent: 'text-[#efdaab]',
  },
  guarding: {
    label: 'Tactical Guard',
    border: 'border-[#d0b27a]/65',
    accent: 'text-[#d0b27a]',
  },
};

function applyJsonPatch(
  state: AgUiKnightSharedState,
  ops: JsonPatchOperation[]
): AgUiKnightSharedState {
  const next: Record<string, unknown> = { ...state };
  for (const op of ops) {
    const key = op.path.replace(/^\//, '');
    if (!key) continue;
    if (op.op === 'remove') {
      delete next[key];
    } else if (op.op === 'add' || op.op === 'replace') {
      next[key] = op.value;
    }
  }
  return next as unknown as AgUiKnightSharedState;
}

function resolveMoodDescriptor(moodId?: string, moodLabel?: string): MoodDescriptor {
  const idLower = (moodId || '').toLowerCase();
  const labelLower = (moodLabel || '').toLowerCase();
  const exact = PRESET_MOODS.find(
    (m) => m.id === idLower || m.label.toLowerCase() === labelLower
  );
  if (exact) return exact;
  if (idLower.includes('battle') || idLower.includes('tactical')) {
    return PRESET_MOODS.find((m) => m.id === 'tactical') || PRESET_MOODS[0];
  }
  if (idLower.includes('composed') || idLower.includes('calm') || idLower.includes('stoic')) {
    return PRESET_MOODS.find((m) => m.id === 'stoic') || PRESET_MOODS[0];
  }
  return PRESET_MOODS[0];
}

function buildInitialSharedState(
  persona: Persona,
  mood: MoodDescriptor
): AgUiKnightSharedState {
  return {
    knightId: persona.id,
    knightName: persona.name,
    role: persona.role,
    armorSlot: persona.armorSlot ?? 0,
    voice: persona.voice,
    moodId: mood.id,
    moodLabel: mood.label,
    stance: 'standby',
    auraIntensity: 48,
    activeTool: null,
    ragHitsCount: persona.memory?.length || 0,
    qdrantCollection: 'camelot_context_v1',
    redisChannel: `camelot:cloudbrain:${persona.id}`,
    authorityEpoch: 1,
    lastReceiptHash: null,
  };
}

export function AgUiKnightConsole({
  personas,
  selectedPersona,
  onSelectPersona,
  activeMood: activeMoodProp,
  onMoodChange,
  vpsProfile,
  onOpenMemoryNetwork,
}: AgUiKnightConsoleProps) {
  const resolvedMood =
    activeMoodProp ||
    selectedPersona.mood ||
    selectedPersona.attributes?.mood ||
    getPersonaDefaultMood(selectedPersona.id);

  const [threadId] = useState(() => `agui_thread_${Date.now().toString(36)}`);
  const [sharedState, setSharedState] = useState<AgUiKnightSharedState>(() =>
    buildInitialSharedState(selectedPersona, resolvedMood)
  );
  const [enabledTools, setEnabledTools] = useState<Record<string, boolean>>({
    query_vps_memory_network: true,
    set_knight_mood: true,
    switch_knight_armor: true,
    speak_knight_directive: false,
  });
  const [messages, setMessages] = useState<AgUiMessage[]>(() => [
    {
      id: 'agui_welcome',
      role: 'assistant',
      content: `${selectedPersona.name} linked to AG-UI 1.0 protocol stream. Issue a tactical directive, request a Camelot-VPS Redis/Qdrant memory trace, or command an avatar stance or armor switch.`,
      timestamp: new Date().toISOString(),
    },
  ]);
  const [eventLog, setEventLog] = useState<AgUiBaseEvent[]>([]);
  const [patchHistory, setPatchHistory] = useState<JsonPatchOperation[]>([]);
  const [showWireLog, setShowWireLog] = useState(false);
  const [inputDraft, setInputDraft] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeStep, setActiveStep] = useState<string | null>(null);
  const [specMeta, setSpecMeta] = useState<{
    protocol: string;
    specVersion: string;
    repository: string;
    endpoint: string;
  } | null>(null);
  const [voiceState, setVoiceState] = useState<VoicePreviewState>(() =>
    voicePreviewService.getState()
  );

  const abortRef = useRef<AbortController | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const toolArgsBufferRef = useRef<Record<string, { name: string; args: string }>>({});

  // Keep shared state synced whenever user manually selects another Knight or mood in Citadel
  useEffect(() => {
    setSharedState((prev) => ({
      ...prev,
      knightId: selectedPersona.id,
      knightName: selectedPersona.name,
      role: selectedPersona.role,
      armorSlot: selectedPersona.armorSlot ?? prev.armorSlot,
      voice: selectedPersona.voice,
      moodId: resolvedMood.id,
      moodLabel: resolvedMood.label,
      redisChannel: `camelot:cloudbrain:${selectedPersona.id}`,
    }));
  }, [selectedPersona, resolvedMood]);

  // Fetch AG-UI 1.0 server spec handshake on mount
  useEffect(() => {
    fetch('/api/ag-ui/spec')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.protocol) setSpecMeta(data);
      })
      .catch(() => {});
  }, []);

  // Subscribe to voice preview state
  useEffect(() => {
    return voicePreviewService.subscribe(setVoiceState);
  }, []);

  // Auto-scroll messages
  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  // Abort active stream on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const alternateKnight = useMemo(() => {
    return personas.find((p) => p.id !== selectedPersona.id) || personas[0];
  }, [personas, selectedPersona.id]);

  // Compute cropped Knight portrait CSS positioning from /assets/knight-citadel.png (1280x720)
  const avatarPortraitStyle = useMemo<React.CSSProperties>(() => {
    if (selectedPersona.backdropUrl) {
      return {
        backgroundImage: `url(${selectedPersona.backdropUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center top',
      };
    }
    const crop = selectedPersona.crop;
    if (crop && crop.length === 4) {
      const [cx, cy, cw, ch] = crop;
      const pctX = (cx / (1280 - cw)) * 100;
      const pctY = (cy / (720 - ch)) * 100;
      const scaleX = (1280 / cw) * 100;
      return {
        backgroundImage: 'url(/assets/knight-citadel.png)',
        backgroundSize: `${scaleX.toFixed(1)}% auto`,
        backgroundPosition: `${Math.max(0, Math.min(100, pctX)).toFixed(1)}% ${Math.max(
          0,
          Math.min(100, pctY)
        ).toFixed(1)}%`,
      };
    }
    return {
      backgroundImage: 'url(/assets/knight-citadel.png)',
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }, [selectedPersona]);

  const executeFrontendToolSideEffect = useCallback(
    (toolName: string, rawArgs: string) => {
      let parsed: Record<string, any> = {};
      try {
        parsed = JSON.parse(rawArgs || '{}');
      } catch {
        return;
      }

      if (toolName === 'switch_knight_armor' && parsed.knightId && onSelectPersona) {
        const target = personas.find((p) => p.id === parsed.knightId);
        if (target && target.id !== selectedPersona.id) {
          onSelectPersona(target);
          toast.success(`AG-UI tool switched Knight Armor to ${target.name}.`);
        }
      } else if (toolName === 'set_knight_mood' && onMoodChange) {
        const nextMood = resolveMoodDescriptor(parsed.moodId, parsed.moodLabel);
        onMoodChange(nextMood, selectedPersona.id);
        toast.info(`AG-UI tool shifted ${selectedPersona.name} mood to ${nextMood.label}.`);
      }
    },
    [personas, selectedPersona, onSelectPersona, onMoodChange]
  );

  const sendDirective = useCallback(
    async (directiveText: string) => {
      const trimmed = directiveText.trim();
      if (!trimmed || isStreaming) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const userMsg: AgUiMessage = {
        id: `usr_${Date.now().toString(36)}`,
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };

      const updatedHistory = [...messages, userMsg];
      setMessages(updatedHistory);
      setInputDraft('');
      setIsStreaming(true);
      setActiveStep('initializing_agui_run');
      toolArgsBufferRef.current = {};

      let assistantMsgId = '';
      let assistantTextAccum = '';

      try {
        // Pull grounded RAG snippets for the equipped Knight before running AG-UI
        let ragSnippets: { title: string; category: string; content: string }[] = [];
        try {
          await ragService.indexPersona(selectedPersona, false);
          const matches = await ragService.searchPersonaRag(selectedPersona, trimmed, {
            topK: 5,
            minThreshold: 0.05,
            emitTelemetry: false,
          });
          ragSnippets = matches.map((m) => ({
            title: m.chunk.title,
            category: m.chunk.category,
            content: m.chunk.content,
          }));
        } catch {
          ragSnippets = (selectedPersona.memory || []).slice(0, 4).map((m, idx) => ({
            title: `Memory Anchor #${idx + 1}`,
            category: 'memory',
            content: m,
          }));
        }

        const activeTools = DEFAULT_FRONTEND_TOOLS.filter((t) => enabledTools[t.name]);
        const vpsHost = (
          vpsProfile.networkRoute === 'tailscale'
            ? vpsProfile.tailscaleHost
            : vpsProfile.publicHost
        ).trim();

        const runPayload = {
          threadId,
          runId: `run_${Date.now().toString(36)}`,
          state: sharedState,
          messages: updatedHistory.slice(-10).map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
          })),
          tools: activeTools,
          context: [
            {
              description: 'Active Camelot-VPS Host',
              value: vpsHost || 'local-mesh',
            },
            {
              description: 'Equipped Knight Armor Slot',
              value: `${selectedPersona.name} (Slot #${selectedPersona.armorSlot ?? 0})`,
            },
          ],
          forwardedProps: {
            persona: {
              id: selectedPersona.id,
              name: selectedPersona.name,
              role: selectedPersona.role,
              voice: selectedPersona.voice,
              personality: selectedPersona.attributes?.personality || '',
              tone: selectedPersona.attributes?.tone || '',
              expertise: selectedPersona.attributes?.expertise || [],
              traits: selectedPersona.traits || [],
              moodLabel: resolvedMood.label,
            },
            availableKnights: personas.map((p, idx) => ({
              id: p.id,
              name: p.name,
              role: p.role,
              armorSlot: p.armorSlot ?? idx,
              voice: p.voice,
            })),
            ragSnippets,
            vpsHost: vpsHost || undefined,
          },
        };

        const response = await fetch('/api/ag-ui/knight/run', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify(runPayload),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          const errJson = await response.json().catch(() => ({}));
          throw new Error(errJson.error || `AG-UI run failed (${response.status})`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let sseBuffer = '';

        const handleAgUiEvent = (ev: AgUiBaseEvent) => {
          setEventLog((prev) => [ev, ...prev].slice(0, 60));

          switch (ev.type) {
            case AgUiEventType.STATE_SNAPSHOT: {
              if (ev.snapshot) {
                setSharedState((prev) => ({
                  ...prev,
                  ...(ev.snapshot as Partial<AgUiKnightSharedState>),
                }));
              }
              break;
            }
            case AgUiEventType.STATE_DELTA: {
              if (Array.isArray(ev.delta)) {
                const ops = ev.delta as JsonPatchOperation[];
                setSharedState((prev) => applyJsonPatch(prev, ops));
                setPatchHistory((prev) => [...ops, ...prev].slice(0, 18));
              }
              break;
            }
            case AgUiEventType.STEP_STARTED: {
              setActiveStep(ev.stepName || 'running');
              break;
            }
            case AgUiEventType.STEP_FINISHED: {
              setActiveStep(null);
              break;
            }
            case AgUiEventType.TOOL_CALL_START: {
              const tcId = ev.toolCallId || `tc_${Date.now()}`;
              const tcName = ev.toolCallName || 'tool';
              toolArgsBufferRef.current[tcId] = { name: tcName, args: '' };
              setMessages((prev) => {
                // Attach tool call to an active assistant message or create one
                if (!assistantMsgId) {
                  assistantMsgId = `asst_${Date.now().toString(36)}`;
                  return [
                    ...prev,
                    {
                      id: assistantMsgId,
                      role: 'assistant',
                      content: '',
                      toolCalls: [
                        { id: tcId, name: tcName, args: '', status: 'streaming' },
                      ],
                      timestamp: new Date().toISOString(),
                    },
                  ];
                }
                return prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        toolCalls: [
                          ...(m.toolCalls || []),
                          { id: tcId, name: tcName, args: '', status: 'streaming' },
                        ],
                      }
                    : m
                );
              });
              break;
            }
            case AgUiEventType.TOOL_CALL_ARGS: {
              const tcId = ev.toolCallId || '';
              const deltaStr = typeof ev.delta === 'string' ? ev.delta : '';
              if (tcId && toolArgsBufferRef.current[tcId]) {
                toolArgsBufferRef.current[tcId].args += deltaStr;
                const fullArgs = toolArgsBufferRef.current[tcId].args;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          toolCalls: (m.toolCalls || []).map((tc) =>
                            tc.id === tcId ? { ...tc, args: fullArgs } : tc
                          ),
                        }
                      : m
                  )
                );
              }
              break;
            }
            case AgUiEventType.TOOL_CALL_END: {
              const tcId = ev.toolCallId || '';
              const tracked = toolArgsBufferRef.current[tcId];
              if (tracked) {
                executeFrontendToolSideEffect(tracked.name, tracked.args);
              }
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        toolCalls: (m.toolCalls || []).map((tc) =>
                          tc.id === tcId ? { ...tc, status: 'completed' } : tc
                        ),
                      }
                    : m
                )
              );
              break;
            }
            case AgUiEventType.TOOL_CALL_RESULT: {
              const tcId = ev.toolCallId || '';
              const resultContent = String(ev.content || '');
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        toolCalls: (m.toolCalls || []).map((tc) =>
                          tc.id === tcId
                            ? { ...tc, result: resultContent, status: 'completed' }
                            : tc
                        ),
                      }
                    : m
                )
              );
              break;
            }
            case AgUiEventType.TEXT_MESSAGE_START: {
              const serverMsgId = ev.messageId || `asst_${Date.now().toString(36)}`;
              if (!assistantMsgId) {
                assistantMsgId = serverMsgId;
                setMessages((prev) => [
                  ...prev,
                  {
                    id: assistantMsgId,
                    role: 'assistant',
                    content: '',
                    timestamp: new Date().toISOString(),
                  },
                ]);
              }
              break;
            }
            case AgUiEventType.TEXT_MESSAGE_CONTENT: {
              const chunk = typeof ev.delta === 'string' ? ev.delta : '';
              if (!chunk) break;
              assistantTextAccum += chunk;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: assistantTextAccum }
                    : m
                )
              );
              break;
            }
            case AgUiEventType.TEXT_MESSAGE_END: {
              if (enabledTools.speak_knight_directive && assistantTextAccum.trim()) {
                voicePreviewService.playPreview(
                  selectedPersona,
                  assistantTextAccum.slice(0, 240)
                );
              }
              break;
            }
            case AgUiEventType.RUN_ERROR: {
              toast.error(ev.message || 'AG-UI protocol run encountered an error.');
              break;
            }
            case AgUiEventType.RUN_FINISHED: {
              setActiveStep(null);
              break;
            }
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          sseBuffer += decoder.decode(value, { stream: true });
          const frames = sseBuffer.split('\n\n');
          sseBuffer = frames.pop() || '';
          for (const frame of frames) {
            const dataLines = frame
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trim());
            if (dataLines.length === 0) continue;
            const rawJson = dataLines.join('\n');
            try {
              const parsedEvent = JSON.parse(rawJson) as AgUiBaseEvent;
              handleAgUiEvent(parsedEvent);
            } catch {
              // Ignore partial or malformed keepalive comment
            }
          }
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          toast.error(err?.message || 'AG-UI stream interrupted.');
        }
      } finally {
        setIsStreaming(false);
        setActiveStep(null);
      }
    },
    [
      isStreaming,
      messages,
      selectedPersona,
      resolvedMood.label,
      enabledTools,
      vpsProfile,
      threadId,
      sharedState,
      personas,
      executeFrontendToolSideEffect,
    ]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendDirective(inputDraft);
  };

  const stanceMeta = STANCE_STYLES[sharedState.stance] || STANCE_STYLES.standby;

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="rounded-lg bg-[#0d1117] border border-white/10 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-mono text-[#d0b27a]">
            <Bot className="w-3.5 h-3.5" />
            <span>
              {specMeta
                ? `${specMeta.protocol} ${specMeta.specVersion} · ${specMeta.endpoint}`
                : 'AG-UI 1.0 · /api/ag-ui/knight/run'}
            </span>
          </div>
          <h2 className="mt-1 font-serif text-2xl font-medium text-[#f0eee8]">
            Avatar Knight AG-UI Protocol Console
          </h2>
          <p className="text-xs text-[#939ba9] mt-1 max-w-3xl">
            Bi-directional Agent-User Interaction stream (Cyberdad247/ag-ui) synchronizing shared Knight state, RFC 6902 state deltas, Camelot-VPS Redis/Qdrant RAG grounding, and live avatar armor &amp; mood mutations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenMemoryNetwork && (
            <button
              type="button"
              onClick={onOpenMemoryNetwork}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-[#d0b27a]/40 text-[#efdaab] hover:bg-[#d0b27a]/10 transition-colors whitespace-nowrap shrink-0"
            >
              <Network className="w-3.5 h-3.5" />
              <span>Open D3 Network View</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowWireLog((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              showWireLog
                ? 'border-[#d0b27a] bg-[#d0b27a]/15 text-[#efdaab]'
                : 'border-white/15 text-[#939ba9] hover:text-[#f0eee8]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Wire Log ({eventLog.length})</span>
          </button>
        </div>
      </div>

      {/* Main Split: Left Avatar Knight State & Tools (5 cols) | Right AG-UI Event Stream & Dialogue (7 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Avatar Knight Reactive Stage + Shared State + Tools */}
        <div className="lg:col-span-5 space-y-5">
          {/* Equipped Avatar Knight Stage Card */}
          <div className={`rounded-lg bg-[#0d1117] border ${stanceMeta.border} overflow-hidden transition-colors`}>
            <div className="relative h-56 w-full bg-[#080b10] overflow-hidden">
              <div
                className="absolute inset-0 transition-all duration-500"
                style={avatarPortraitStyle}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0d1117] via-[#0d1117]/35 to-transparent" />

              {/* Top minimal telemetry overlay */}
              <div className="absolute top-3 left-3 right-3 flex items-center justify-between text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded bg-[#080b10]/85 border border-white/10 text-[#efdaab]">
                  ARMOR SLOT #{String(sharedState.armorSlot).padStart(2, '0')}
                </span>
                <span className={`px-2 py-0.5 rounded bg-[#080b10]/85 border border-white/10 ${stanceMeta.accent}`}>
                  {stanceMeta.label}
                </span>
              </div>

              {/* Bottom identity block */}
              <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                <div>
                  <div className="font-serif text-2xl font-medium text-[#f0eee8] leading-tight">
                    {sharedState.knightName}
                  </div>
                  <div className="text-xs text-[#d0b27a]">{sharedState.role}</div>
                </div>
                <div className="text-right font-mono text-[11px] text-[#939ba9] tabular-nums">
                  <div>Aura {sharedState.auraIntensity}%</div>
                  <div>Voice: {sharedState.voice}</div>
                </div>
              </div>
            </div>

            {/* Direct Bi-Directional Avatar Controls */}
            <div className="p-4 border-t border-white/10 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#939ba9] block">Equipped Knight Armor</span>
                  <select
                    value={selectedPersona.id}
                    onChange={(e) => {
                      const next = personas.find((p) => p.id === e.target.value);
                      if (next && onSelectPersona) onSelectPersona(next);
                    }}
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/15 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  >
                    {personas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.role}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[#939ba9] block">Active Mood Prosody</span>
                  <select
                    value={resolvedMood.id}
                    onChange={(e) => {
                      const m = PRESET_MOODS.find((item) => item.id === e.target.value);
                      if (m && onMoodChange) onMoodChange(m, selectedPersona.id);
                    }}
                    className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/15 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  >
                    {PRESET_MOODS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Aura intensity bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#939ba9]">
                  <span>AG-UI Stance Energy · {sharedState.moodLabel}</span>
                  <span className="font-mono tabular-nums text-[#efdaab]">
                    Epoch #{sharedState.authorityEpoch}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#d0b27a] transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(8, sharedState.auraIntensity))}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* AG-UI Shared State & RFC 6902 Delta Inspector */}
          <div className="rounded-lg bg-[#0d1117] border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-[#f0eee8]">
                <Activity className="w-3.5 h-3.5 text-[#d0b27a]" />
                <span>AG-UI Shared State &amp; RFC 6902 Deltas</span>
              </div>
              <span className="text-[10px] font-mono text-[#939ba9] tabular-nums">
                {patchHistory.length} patches
              </span>
            </div>

            <div className="divide-y divide-white/10 text-xs">
              <div className="py-1.5 flex items-center justify-between gap-2">
                <span className="text-[#939ba9]">Qdrant Collection</span>
                <span className="font-mono text-[11px] text-sky-400">
                  {sharedState.qdrantCollection}
                </span>
              </div>
              <div className="py-1.5 flex items-center justify-between gap-2">
                <span className="text-[#939ba9]">Redis Stream Channel</span>
                <span className="font-mono text-[11px] text-emerald-400 truncate max-w-[200px]">
                  {sharedState.redisChannel}
                </span>
              </div>
              <div className="py-1.5 flex items-center justify-between gap-2">
                <span className="text-[#939ba9]">Active Tool / RAG Hits</span>
                <span className="font-mono text-[11px] text-[#efdaab] tabular-nums">
                  {sharedState.activeTool || 'idle'} · {sharedState.ragHitsCount} facts
                </span>
              </div>
              {sharedState.lastReceiptHash && (
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <span className="text-[#939ba9]">Last Receipt</span>
                  <span className="font-mono text-[11px] text-[#f0eee8]/80 truncate max-w-[180px]">
                    sha256:{sharedState.lastReceiptHash}
                  </span>
                </div>
              )}
            </div>

            {patchHistory.length > 0 && (
              <div className="pt-2 border-t border-white/10 space-y-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#939ba9]">
                  Recent STATE_DELTA Operations
                </div>
                <div className="max-h-28 overflow-y-auto space-y-1 font-mono text-[11px]">
                  {patchHistory.slice(0, 6).map((op, i) => (
                    <div
                      key={`${op.path}-${i}`}
                      className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#080b10] border border-white/5"
                    >
                      <span className="text-[#d0b27a] truncate">
                        {op.op} {op.path}
                      </span>
                      <span className="text-[#f0eee8] truncate max-w-[140px]">
                        {JSON.stringify(op.value)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Registered AG-UI Frontend Tools */}
          <div className="rounded-lg bg-[#0d1117] border border-white/10 p-4 space-y-2.5">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[#f0eee8]">
                <Sliders className="w-3.5 h-3.5 text-[#d0b27a]" />
                <span>Registered AG-UI Frontend Tools</span>
              </div>
              <span className="text-[10px] font-mono text-[#939ba9]">Bi-Directional</span>
            </div>
            <div className="space-y-2">
              {DEFAULT_FRONTEND_TOOLS.map((tool) => (
                <label
                  key={tool.name}
                  className="flex items-start gap-2.5 p-2 rounded bg-[#080b10] border border-white/5 hover:border-white/15 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(enabledTools[tool.name])}
                    onChange={(e) =>
                      setEnabledTools((prev) => ({
                        ...prev,
                        [tool.name]: e.target.checked,
                      }))
                    }
                    className="mt-0.5 accent-[#d0b27a]"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-mono text-[#efdaab]">{tool.name}</div>
                    <div className="text-[11px] text-[#939ba9] leading-snug">
                      {tool.description}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT: Streaming AG-UI 1.0 Conversation & Tool Execution Stream */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden flex flex-col">
            {/* Stream Header */}
            <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Radio className="w-3.5 h-3.5 text-[#d0b27a]" />
                <span className="font-medium text-[#f0eee8]">AG-UI SSE Event Stream</span>
                <span className="font-mono text-[11px] text-[#939ba9]">{threadId}</span>
              </div>
              <div className="font-mono text-[11px] text-[#d0b27a]">
                {isStreaming
                  ? `Step: ${activeStep || 'streaming'}`
                  : 'Ready · text/event-stream'}
              </div>
            </div>

            {/* Messages Viewport */}
            <div
              ref={chatScrollRef}
              className="p-4 space-y-4 h-[440px] overflow-y-auto bg-[#080b10]"
            >
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isPlayingThis =
                  voiceState.personaId === selectedPersona.id && voiceState.isPlaying;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-2`}
                  >
                    <div
                      className={`max-w-[90%] rounded-lg px-4 py-3 text-xs leading-relaxed border ${
                        isUser
                          ? 'bg-[#d0b27a]/15 border-[#d0b27a]/40 text-[#f0eee8]'
                          : 'bg-[#0d1117] border-white/10 text-[#f0eee8]/92'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4 mb-1.5 text-[10px] font-mono text-[#939ba9]">
                        <span>{isUser ? 'COMMANDER' : sharedState.knightName}</span>
                        {!isUser && msg.content && (
                          <button
                            type="button"
                            onClick={() =>
                              voicePreviewService.playPreview(
                                selectedPersona,
                                msg.content.slice(0, 260)
                              )
                            }
                            className="inline-flex items-center gap-1 text-[#d0b27a] hover:text-[#efdaab]"
                            title="Speak Knight response"
                          >
                            {isPlayingThis ? (
                              <VolumeX className="w-3 h-3" />
                            ) : (
                              <Volume2 className="w-3 h-3" />
                            )}
                            <span>{isPlayingThis ? 'Stop' : 'Speak'}</span>
                          </button>
                        )}
                      </div>

                      {/* Inline AG-UI Tool Call Cards */}
                      {msg.toolCalls && msg.toolCalls.length > 0 && (
                        <div className="mb-2.5 space-y-1.5">
                          {msg.toolCalls.map((tc) => (
                            <div
                              key={tc.id}
                              className="p-2.5 rounded bg-[#080b10] border border-white/10 space-y-1 font-mono text-[11px]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-sky-300">
                                  <Wrench className="w-3 h-3" />
                                  <span>{tc.name}</span>
                                </span>
                                <span
                                  className={
                                    tc.status === 'completed'
                                      ? 'text-emerald-400'
                                      : 'text-amber-300'
                                  }
                                >
                                  {tc.status}
                                </span>
                              </div>
                              {tc.args && (
                                <div className="text-[10px] text-[#939ba9] break-all">
                                  args: {tc.args}
                                </div>
                              )}
                              {tc.result && (
                                <div className="text-[10px] text-emerald-300/90 break-all">
                                  result: {tc.result}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="whitespace-pre-wrap">
                        {msg.content || (isStreaming ? 'Channeling AG-UI response…' : '')}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quick AG-UI Protocol Actions */}
            <div className="px-4 py-2.5 border-t border-white/10 bg-[#0d1117] flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isStreaming}
                onClick={() =>
                  sendDirective(
                    `Query the Camelot-VPS Redis/Qdrant memory network and report the strongest behavioral attribute links for ${selectedPersona.name}.`
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-white/10 bg-[#080b10] text-[11px] text-[#939ba9] hover:text-[#efdaab] hover:border-[#d0b27a]/40 disabled:opacity-50 transition-colors"
              >
                <Database className="w-3 h-3 text-sky-400" />
                <span>Query Redis/Qdrant Memory</span>
              </button>

              <button
                type="button"
                disabled={isStreaming}
                onClick={() =>
                  sendDirective(
                    'Shift Knight mood to Battle-Ready tactical stance and brief sentinel readiness.'
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-white/10 bg-[#080b10] text-[11px] text-[#939ba9] hover:text-[#efdaab] hover:border-[#d0b27a]/40 disabled:opacity-50 transition-colors"
              >
                <Shield className="w-3 h-3 text-[#d0b27a]" />
                <span>Shift Battle Stance</span>
              </button>

              {alternateKnight && alternateKnight.id !== selectedPersona.id && (
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={() =>
                    sendDirective(
                      `Switch armor to ${alternateKnight.name} and verify AG-UI state synchronization.`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-white/10 bg-[#080b10] text-[11px] text-[#939ba9] hover:text-[#efdaab] hover:border-[#d0b27a]/40 disabled:opacity-50 transition-colors"
                >
                  <ChevronRight className="w-3 h-3 text-emerald-400" />
                  <span>Switch Armor → {alternateKnight.name}</span>
                </button>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="p-3.5 border-t border-white/10 bg-[#0d1117] flex items-center gap-2"
            >
              <input
                type="text"
                value={inputDraft}
                onChange={(e) => setInputDraft(e.target.value)}
                disabled={isStreaming}
                placeholder={`Transmit AG-UI directive to ${selectedPersona.name}…`}
                className="flex-1 h-9 px-3 rounded-md bg-[#080b10] border border-white/15 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={isStreaming || !inputDraft.trim()}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
              >
                {isStreaming ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Send AG-UI</span>
              </button>
            </form>
          </div>

          {/* Toggleable Raw AG-UI 1.0 Event Wire Log */}
          {showWireLog && (
            <div className="rounded-lg bg-[#0d1117] border border-white/10 p-4 space-y-2.5">
              <div className="flex items-center justify-between border-b border-white/10 pb-2 text-xs">
                <span className="font-mono text-[#efdaab]">
                  AG-UI 1.0 Wire Frames (Newest First)
                </span>
                <button
                  type="button"
                  onClick={() => setEventLog([])}
                  className="text-[11px] text-[#939ba9] hover:text-[#f0eee8]"
                >
                  Clear
                </button>
              </div>
              {eventLog.length === 0 ? (
                <div className="text-xs text-[#939ba9]">
                  No protocol frames received yet. Send a directive above to inspect live SSE events.
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto divide-y divide-white/5 font-mono text-[11px]">
                  {eventLog.map((ev, idx) => (
                    <div key={`${ev.type}-${ev.timestamp}-${idx}`} className="py-1.5 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#efdaab] font-medium">{ev.type}</span>
                        <span className="text-[10px] text-[#939ba9] tabular-nums">
                          {ev.timestamp
                            ? new Date(ev.timestamp).toLocaleTimeString()
                            : ''}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#939ba9] truncate">
                        {JSON.stringify(ev)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
