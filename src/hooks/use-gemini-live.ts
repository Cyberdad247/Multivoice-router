import { useState, useEffect, useRef, useCallback } from 'react';
import { Persona, MoodDescriptor } from '../types/persona';
import {
  float32ToInt16,
  arrayBufferToBase64,
  base64ToArrayBuffer,
  int16ToFloat32,
  createPlayableAudioUrl,
} from '../lib/audio-utils';
import { ragService } from '../services/rag-service';
import { getPersonaDefaultMood, buildMoodProsodyDirective } from '../constants/moods';
import { toast } from 'sonner';

const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

export type LiveTransportMode = 'live-ws' | 'fallback-turn' | 'live-silent';

export interface LiveExecutionArtifact {
  id: string;
  task: string;
  items: Array<
    | { type: 'text' | 'code'; text: string }
    | { type: 'result'; text: string; outcome?: string }
    | { type: 'image'; mimeType: string; data: string }
  >;
  createdAt: string;
}

export interface LiveTranscriptEntry {
  id: string;
  role: 'user' | 'model';
  text: string;
  transport?: LiveTransportMode;
  finalized?: boolean;
}

function buildPersonaSystemInstruction(persona: Persona, mood: MoodDescriptor): string {
  const fileSources = persona.sources?.filter((s) => s.type === 'file') || [];
  let sourceContext = '';
  if (fileSources.length > 0) {
    sourceContext =
      '\n\n### ATTACHED DOCUMENTS (NotebookLM Context):\n' +
      fileSources.map((s) => `[Source: ${s.name}]\n${s.content}`).join('\n\n---\n\n');
  }

  const moodDirective = buildMoodProsodyDirective(mood);

  return (
    persona.systemInstruction +
    '\n\nYour memory includes: ' +
    persona.memory.join('. ') +
    sourceContext +
    moodDirective +
    "\n\n[RAG & NOTEBOOKLM CLOUD BRAIN ACTIVE]: You have access to a live RAG memory bank and NotebookLM Cloud Brain. Whenever asked about your past experiences, specialized expertise, philosophy, or notes, call 'query_persona_rag' to retrieve relevant memories." +
    "\n\n[DELEGATED PYTHON EXECUTION]: For calculations, data analysis, or matplotlib charts, call 'execute_python_task' with a self-contained task description." +
    (persona.notebookConfig?.enabled
      ? `\n\nCLOUD BRAIN (Notebook): Linked to Google Doc (ID: ${persona.notebookConfig.id}). Use 'query_cloud_brain' to retrieve long-term context and 'write_to_cloud_brain' to save important insights.`
      : '') +
    '\n\nUse provided documents and URLs to ground responses accurately.'
  );
}

function buildPersonaTools(persona: Persona) {
  const urlSources = persona.sources?.filter((s) => s.type === 'url').map((s) => s.url) || [];
  const declarations: any[] = [
    {
      name: 'execute_python_task',
      description:
        'Delegate calculations, data analysis, or matplotlib plotting to managed Python execution. Supply a self-contained task with all needed data. Never include credentials.',
      parameters: {
        type: 'OBJECT',
        properties: {
          task: {
            type: 'STRING',
            description: 'Self-contained calculation or plotting task (max 8000 characters).',
          },
        },
        required: ['task'],
      },
    },
    {
      name: 'query_persona_rag',
      description:
        'Search and retrieve persona-specific memories, character attributes, domain expertise, and NotebookLM Cloud Brain notes.',
      parameters: {
        type: 'OBJECT',
        properties: {
          query: { type: 'STRING', description: 'The search query or concept to look up.' },
          category: {
            type: 'STRING',
            description: 'Optional category filter: all, memory, attribute, cloudbrain, or source',
          },
        },
        required: ['query'],
      },
    },
    {
      name: 'list_tailscale_devices',
      description: "List all devices in the user's Tailscale network (tailnet).",
      parameters: { type: 'OBJECT', properties: {} },
    },
    {
      name: 'get_rustdesk_info',
      description: 'Get connection information for the linked RustDesk remote desktop agent.',
      parameters: { type: 'OBJECT', properties: {} },
    },
    {
      name: 'execute_superpower_skill',
      description:
        'Activate an advanced software engineering or verification skill (systematic-debugging, test-driven-development, multi-turn-planning, browser-devtools-inspector).',
      parameters: {
        type: 'OBJECT',
        properties: {
          skillId: { type: 'STRING' },
          problemStatement: { type: 'STRING' },
        },
        required: ['skillId', 'problemStatement'],
      },
    },
    {
      name: 'dispatch_subagent',
      description: 'Fork context into an ephemeral isolated subagent for verification or research.',
      parameters: {
        type: 'OBJECT',
        properties: {
          taskGoal: { type: 'STRING' },
          subagentType: { type: 'STRING' },
        },
        required: ['taskGoal'],
      },
    },
    {
      name: 'query_colibri_moe',
      description: 'Query the local Colibri tiered MoE inference engine on the local mesh.',
      parameters: {
        type: 'OBJECT',
        properties: { prompt: { type: 'STRING' } },
        required: ['prompt'],
      },
    },
    {
      name: 'compress_context_omniroute',
      description: 'Compress text using OmniRoute RTK + Caveman compression.',
      parameters: {
        type: 'OBJECT',
        properties: { text: { type: 'STRING' } },
        required: ['text'],
      },
    },
  ];

  if (persona.bridgeConfig?.enabled) {
    declarations.push({
      name: 'query_bridge',
      description: "Query the linked Rust bridge on the user's Tailscale network.",
      parameters: {
        type: 'OBJECT',
        properties: {
          path: { type: 'STRING' },
          method: { type: 'STRING' },
          data: { type: 'OBJECT' },
        },
        required: ['path'],
      },
    });
  }

  if (persona.notebookConfig?.enabled) {
    declarations.push(
      {
        name: 'query_cloud_brain',
        description: 'Read contents of your linked Google Doc Cloud Brain.',
        parameters: { type: 'OBJECT', properties: {} },
      },
      {
        name: 'write_to_cloud_brain',
        description: 'Save a new thought, memory, or log entry to your persistent Cloud Brain.',
        parameters: {
          type: 'OBJECT',
          properties: { content: { type: 'STRING' } },
          required: ['content'],
        },
      }
    );
  }

  return [
    ...(urlSources.length > 0 ? [{ urlContext: { urls: urlSources } }] : []),
    { functionDeclarations: declarations },
  ];
}

export function useGeminiLive(persona: Persona) {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [transportMode, setTransportMode] = useState<LiveTransportMode>('live-ws');
  const [silentOutputMode, setSilentOutputMode] = useState(false);
  const [isFallbackRecording, setIsFallbackRecording] = useState(false);
  const [isFallbackProcessing, setIsFallbackProcessing] = useState(false);
  const [transcription, setTranscription] = useState<LiveTranscriptEntry[]>([]);
  const [executionArtifacts, setExecutionArtifacts] = useState<LiveExecutionArtifact[]>([]);
  const [audioLevel, setAudioLevel] = useState(0);

  const [activeMood, setActiveMood] = useState<MoodDescriptor>(
    persona.mood || persona.attributes?.mood || getPersonaDefaultMood(persona.id)
  );

  const personaRef = useRef(persona);
  useEffect(() => {
    personaRef.current = persona;
    if (persona.mood) {
      setActiveMood(persona.mood);
    } else if (persona.attributes?.mood) {
      setActiveMood(persona.attributes.mood);
    }
  }, [persona]);

  const activeMoodRef = useRef(activeMood);
  useEffect(() => {
    activeMoodRef.current = activeMood;
  }, [activeMood]);

  const silentModeRef = useRef(silentOutputMode);
  useEffect(() => {
    silentModeRef.current = silentOutputMode;
  }, [silentOutputMode]);

  const transcriptionRef = useRef(transcription);
  useEffect(() => {
    transcriptionRef.current = transcription;
  }, [transcription]);

  // Chronological turn slot reservation refs (Cyberdad247/gemini-live PR #3 ordering guarantee)
  const openUserRecordIdRef = useRef<string | null>(null);
  const openModelRecordIdRef = useRef<string | null>(null);
  const seenToolCallIdsRef = useRef<Set<string>>(new Set());

  // WebSocket & Audio refs (separate 16kHz input and 24kHz gapless scheduled output)
  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const muteGainRef = useRef<GainNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const manualDisconnectRef = useRef<boolean>(false);

  // Fallback turn-based voice recorder & playback refs
  const fallbackRecorderRef = useRef<MediaRecorder | null>(null);
  const fallbackChunksRef = useRef<Blob[]>([]);
  const fallbackAudioElRef = useRef<HTMLAudioElement | null>(null);

  const clearScheduledOutput = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore already stopped
      }
    });
    activeSourcesRef.current.clear();
    if (outputAudioCtxRef.current) {
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const stopAudio = useCallback(() => {
    clearScheduledOutput();

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceRef.current = null;
    }
    if (muteGainRef.current) {
      try {
        muteGainRef.current.disconnect();
      } catch {
        // ignore
      }
      muteGainRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (inputAudioCtxRef.current && inputAudioCtxRef.current.state !== 'closed') {
      inputAudioCtxRef.current.close().catch(() => {});
    }
    inputAudioCtxRef.current = null;

    if (outputAudioCtxRef.current && outputAudioCtxRef.current.state !== 'closed') {
      outputAudioCtxRef.current.close().catch(() => {});
    }
    outputAudioCtxRef.current = null;
    setAudioLevel(0);
  }, [clearScheduledOutput]);

  const schedulePcmOutput = useCallback((base64Audio: string) => {
    if (silentModeRef.current) return;
    if (!outputAudioCtxRef.current || outputAudioCtxRef.current.state === 'closed') {
      outputAudioCtxRef.current = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    }
    const ctx = outputAudioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const arrayBuffer = base64ToArrayBuffer(base64Audio);
    const float32Data = int16ToFloat32(new Int16Array(arrayBuffer));
    if (float32Data.length === 0) return;

    // Visualizer intensity from model audio
    let sum = 0;
    for (let i = 0; i < float32Data.length; i++) {
      sum += float32Data[i] * float32Data[i];
    }
    const modelLevel = Math.min(1, Math.sqrt(sum / float32Data.length) * 2.2);
    setAudioLevel((prev) => Math.max(prev * 0.4, modelLevel));

    const audioBuffer = ctx.createBuffer(1, float32Data.length, OUTPUT_SAMPLE_RATE);
    audioBuffer.getChannelData(0).set(float32Data);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime + 0.015, nextStartTimeRef.current);
    nextStartTimeRef.current = startTime + audioBuffer.duration;
    activeSourcesRef.current.add(source);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setAudioLevel((prev) => prev * 0.2);
      }
    };
    source.start(startTime);
  }, []);

  const appendOrUpdateTranscript = useCallback(
    (role: 'user' | 'model', chunk: string, transport: LiveTransportMode = 'live-ws') => {
      const clean = chunk;
      if (!clean) return;
      const slotRef = role === 'user' ? openUserRecordIdRef : openModelRecordIdRef;

      if (!slotRef.current) {
        const newId = `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        slotRef.current = newId;
        setTranscription((prev) => [
          ...prev,
          { id: newId, role, text: clean, transport, finalized: false },
        ]);
      } else {
        const targetId = slotRef.current;
        setTranscription((prev) =>
          prev.map((entry) =>
            entry.id === targetId ? { ...entry, text: `${entry.text}${clean}` } : entry
          )
        );
      }
    },
    []
  );

  const closeTranscriptSlot = useCallback((role: 'user' | 'model') => {
    const slotRef = role === 'user' ? openUserRecordIdRef : openModelRecordIdRef;
    if (!slotRef.current) return;
    const targetId = slotRef.current;
    slotRef.current = null;
    setTranscription((prev) =>
      prev.map((entry) => (entry.id === targetId ? { ...entry, finalized: true } : entry))
    );
  }, []);

  const sendToolResponse = useCallback((functionResponses: any[]) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'tool_response', functionResponses }));
    }
  }, []);

  const handleToolCalls = useCallback(
    async (functionCalls: any[]) => {
      const currentPersona = personaRef.current;

      for (const call of functionCalls) {
        if (call.id && seenToolCallIdsRef.current.has(call.id)) {
          continue;
        }
        if (call.id) seenToolCallIdsRef.current.add(call.id);

        // Close current model text segment before tool execution so chronological order stays preamble -> tool -> continuation
        closeTranscriptSlot('model');

        if (call.name === 'execute_python_task') {
          try {
            const task = String((call.args as any)?.task || '').trim();
            toast.info(`Executing managed Python task for ${currentPersona.name}...`);
            const res = await fetch('/api/ai/live/delegate-python', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ task }),
            });
            const data = await res.json();
            if (Array.isArray(data.items) && data.items.length > 0) {
              setExecutionArtifacts((prev) => [
                {
                  id: `py-${Date.now()}`,
                  task,
                  items: data.items,
                  createdAt: new Date().toISOString(),
                },
                ...prev.slice(0, 11),
              ]);
            }
            sendToolResponse([
              {
                name: 'execute_python_task',
                id: call.id,
                response: {
                  ok: Boolean(data.ok),
                  summary: data.summary || data.error || 'Completed',
                  plotCount: (data.items || []).filter((i: any) => i.type === 'image').length,
                },
              },
            ]);
          } catch (err: any) {
            sendToolResponse([
              {
                name: 'execute_python_task',
                id: call.id,
                response: { ok: false, error: err?.message || 'Python execution failed' },
              },
            ]);
          }
          continue;
        }

        if (call.name === 'query_bridge') {
          try {
            const response = await fetch('/api/bridge/query', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ip: currentPersona.bridgeConfig?.ip,
                port: currentPersona.bridgeConfig?.port,
                protocol: currentPersona.bridgeConfig?.protocol,
                ...(call.args || {}),
              }),
            });
            const result = await response.json();
            sendToolResponse([{ name: 'query_bridge', response: { result }, id: call.id }]);
          } catch {
            sendToolResponse([
              { name: 'query_bridge', response: { error: 'Failed to reach bridge' }, id: call.id },
            ]);
          }
          continue;
        }

        if (call.name === 'list_tailscale_devices') {
          try {
            const response = await fetch('/api/tailscale/devices');
            const data = await response.json();
            const devices = Array.isArray(data) ? data : data?.devices || [];
            sendToolResponse([
              {
                name: 'list_tailscale_devices',
                response: { configured: data?.configured ?? devices.length > 0, devices },
                id: call.id,
              },
            ]);
          } catch {
            sendToolResponse([
              {
                name: 'list_tailscale_devices',
                response: { configured: false, devices: [], error: 'Tailscale unreachable' },
                id: call.id,
              },
            ]);
          }
          continue;
        }

        if (call.name === 'get_rustdesk_info') {
          sendToolResponse([
            {
              name: 'get_rustdesk_info',
              response: {
                enabled: currentPersona.rustDeskConfig?.enabled || false,
                id: currentPersona.rustDeskConfig?.id,
                server: currentPersona.rustDeskConfig?.server,
                deepLink: `rustdesk://${currentPersona.rustDeskConfig?.id}`,
              },
              id: call.id,
            },
          ]);
          continue;
        }

        if (call.name === 'query_persona_rag') {
          try {
            const queryText = (call.args as any)?.query || '';
            const categoryFilter = (call.args as any)?.category || 'all';
            const results = await ragService.searchPersonaRag(currentPersona, queryText, {
              category: categoryFilter,
              topK: 4,
              emitTelemetry: true,
            });
            const groundingContext = ragService.buildGroundingContext(results);
            sendToolResponse([
              {
                name: 'query_persona_rag',
                response: {
                  found: results.length > 0,
                  retrievedContext: groundingContext,
                  memoriesCount: results.length,
                },
                id: call.id,
              },
            ]);
            if (results.length > 0) {
              toast.info(
                `${currentPersona.name} recalled: "${results[0].chunk.title}" (${Math.round(results[0].similarity * 100)}%)`
              );
            }
          } catch {
            sendToolResponse([
              { name: 'query_persona_rag', response: { error: 'RAG retrieval failed' }, id: call.id },
            ]);
          }
          continue;
        }

        if (call.name === 'query_cloud_brain') {
          try {
            const response = await fetch(`/api/google/drive/file/${currentPersona.notebookConfig?.id}`);
            const data = await response.json();
            sendToolResponse([
              { name: 'query_cloud_brain', response: { content: data.content }, id: call.id },
            ]);
          } catch {
            sendToolResponse([
              { name: 'query_cloud_brain', response: { error: 'Cloud Brain unavailable' }, id: call.id },
            ]);
          }
          continue;
        }

        if (call.name === 'write_to_cloud_brain') {
          try {
            const contentToSave = (call.args as any)?.content || '';
            if (currentPersona.notebookConfig?.id) {
              await fetch('/api/google/notebook/append', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  docId: currentPersona.notebookConfig.id,
                  content: contentToSave,
                }),
              });
            }
            await ragService.addMemoryToCloudBrain(currentPersona, {
              title: `Live Session Log (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
              content: contentToSave,
              category: 'cloudbrain',
              tags: ['live_session', 'cloudbrain'],
            });
            sendToolResponse([
              {
                name: 'write_to_cloud_brain',
                response: { status: 'Memory persisted to Cloud Brain & vector indexed' },
                id: call.id,
              },
            ]);
          } catch {
            sendToolResponse([
              { name: 'write_to_cloud_brain', response: { error: 'Failed to write Cloud Brain' }, id: call.id },
            ]);
          }
          continue;
        }

        if (call.name === 'execute_superpower_skill') {
          try {
            const { skillId, problemStatement } = call.args as any;
            const res = await fetch('/api/superpowers/execute', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                skillId,
                problemStatement,
                personaName: currentPersona.name,
                personaRole: currentPersona.role,
              }),
            });
            const result = await res.json();
            sendToolResponse([
              {
                name: 'execute_superpower_skill',
                response: {
                  phases: result.phases,
                  finalSynthesis: result.finalSynthesis,
                },
                id: call.id,
              },
            ]);
          } catch {
            sendToolResponse([
              {
                name: 'execute_superpower_skill',
                response: { error: 'Failed to execute superpower skill' },
                id: call.id,
              },
            ]);
          }
          continue;
        }

        if (call.name === 'dispatch_subagent') {
          try {
            const { taskGoal, subagentType } = call.args as any;
            const res = await fetch('/api/superpowers/subagent', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ taskGoal, subagentType }),
            });
            const result = await res.json();
            sendToolResponse([
              {
                name: 'dispatch_subagent',
                response: { subagentId: result.id, result: result.result },
                id: call.id,
              },
            ]);
          } catch {
            sendToolResponse([
              { name: 'dispatch_subagent', response: { error: 'Subagent dispatch failed' }, id: call.id },
            ]);
          }
          continue;
        }

        if (call.name === 'query_colibri_moe') {
          try {
            const res = await fetch('/api/colibri/infer', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ prompt: (call.args as any)?.prompt || '' }),
            });
            const result = await res.json();
            sendToolResponse([
              { name: 'query_colibri_moe', response: { reasoning: result.answer }, id: call.id },
            ]);
          } catch {
            sendToolResponse([
              { name: 'query_colibri_moe', response: { error: 'Colibri MoE unavailable' }, id: call.id },
            ]);
          }
          continue;
        }

        if (call.name === 'compress_context_omniroute') {
          try {
            const res = await fetch('/api/omniroute/compress', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text: (call.args as any)?.text || '', method: 'rtk_caveman' }),
            });
            const result = await res.json();
            sendToolResponse([
              {
                name: 'compress_context_omniroute',
                response: { compressedText: result.compressedText },
                id: call.id,
              },
            ]);
          } catch {
            sendToolResponse([
              { name: 'compress_context_omniroute', response: { error: 'Compression failed' }, id: call.id },
            ]);
          }
        }
      }
    },
    [closeTranscriptSlot, sendToolResponse]
  );

  const startMicrophonePipeline = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaStreamRef.current = stream;

    const inputCtx = new AudioContext({ sampleRate: INPUT_SAMPLE_RATE });
    inputAudioCtxRef.current = inputCtx;

    // Output context at 24kHz for gapless Gemini Live audio
    outputAudioCtxRef.current = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
    nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;

    const source = inputCtx.createMediaStreamSource(stream);
    const processor = inputCtx.createScriptProcessor(4096, 1, 1);
    // Connect through a muted GainNode so Web Audio pumps frames without mic feedback (Cyberdad247/gemini-live)
    const muteGain = inputCtx.createGain();
    muteGain.gain.value = 0;

    processor.onaudioprocess = (e) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

      const inputData = e.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < inputData.length; i++) {
        sum += inputData[i] * inputData[i];
      }
      setAudioLevel(Math.min(1, Math.sqrt(sum / inputData.length) * 1.8));

      const int16Buffer = float32ToInt16(inputData);
      const base64Data = arrayBufferToBase64(int16Buffer);
      ws.send(
        JSON.stringify({
          type: 'audio',
          data: base64Data,
          mimeType: 'audio/pcm;rate=16000',
        })
      );
    };

    source.connect(processor);
    processor.connect(muteGain);
    muteGain.connect(inputCtx.destination);

    sourceRef.current = source;
    processorRef.current = processor;
    muteGainRef.current = muteGain;
  }, []);

  const commitSessionMemories = useCallback(() => {
    const history = transcriptionRef.current;
    const currentPersona = personaRef.current;
    if (history && history.length >= 3) {
      const transcriptText = history
        .map((h) => `${h.role === 'user' ? 'User' : currentPersona.name}: ${h.text}`)
        .join('\n');
      ragService
        .extractAndCommitSessionMemories(currentPersona, transcriptText)
        .then((chunks) => {
          if (chunks.length > 0) {
            toast.success(
              `Synthesized ${chunks.length} new insights into ${currentPersona.name}'s Cloud Brain.`
            );
          }
        })
        .catch(() => {});
    }
  }, []);

  const disconnect = useCallback(() => {
    manualDisconnectRef.current = true;
    closeTranscriptSlot('user');
    closeTranscriptSlot('model');

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'close' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (fallbackRecorderRef.current && fallbackRecorderRef.current.state !== 'inactive') {
      try {
        fallbackRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (fallbackAudioElRef.current) {
      fallbackAudioElRef.current.pause();
      fallbackAudioElRef.current = null;
    }

    setIsFallbackRecording(false);
    setIsConnected(false);
    setIsConnecting(false);
    stopAudio();
  }, [closeTranscriptSlot, stopAudio]);

  const connect = useCallback(async () => {
    if (isConnecting || isConnected) return;
    setIsConnecting(true);
    manualDisconnectRef.current = false;

    const currentPersona = personaRef.current;
    const currentMood = activeMoodRef.current;

    try {
      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//${window.location.host}/ws/live`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            voice: currentPersona.voice,
            systemInstruction: buildPersonaSystemInstruction(currentPersona, currentMood),
            tools: buildPersonaTools(currentPersona),
            replayHistory: transcriptionRef.current.slice(-14).map((t) => ({
              role: t.role,
              text: t.text,
            })),
          })
        );
      };

      ws.onmessage = async (event) => {
        try {
          const payload = JSON.parse(event.data);

          if (payload.type === 'ready') {
            try {
              await startMicrophonePipeline();
              setTransportMode(silentModeRef.current ? 'live-silent' : 'live-ws');
              setIsConnected(true);
              setIsConnecting(false);
            } catch (micErr: any) {
              console.error('Microphone access error:', micErr);
              toast.error(micErr?.message || 'Microphone permission denied.');
              disconnect();
            }
            return;
          }

          if (payload.type === 'reconfigured') {
            return;
          }

          if (payload.type === 'error') {
            console.error('[WS Live Error]', payload.message);
            toast.warning(
              `Live WebSocket interrupted (${payload.message}). Switched to Resilient Bidirectional Fallback.`,
              { duration: 5000 }
            );
            setTransportMode('fallback-turn');
            setIsConnected(false);
            setIsConnecting(false);
            stopAudio();
            return;
          }

          if (payload.type === 'closed') {
            setIsConnected(false);
            setIsConnecting(false);
            stopAudio();
            closeTranscriptSlot('user');
            closeTranscriptSlot('model');
            commitSessionMemories();
            if (!manualDisconnectRef.current) {
              setTransportMode('fallback-turn');
              toast.info(
                'Live stream ended. Bidirectional Fallback Voice Console is ready to continue.'
              );
            }
            return;
          }

          if (payload.type === 'live_message' && payload.message) {
            const message = payload.message;
            const sc = message.serverContent;

            // 1. Model audio & non-thought text parts (consume model content before tool calls!)
            if (sc?.modelTurn?.parts) {
              for (const part of sc.modelTurn.parts) {
                if (part?.thought) continue;
                if (part?.inlineData?.data) {
                  schedulePcmOutput(part.inlineData.data);
                }
              }
            }

            // 2. Independent input transcription (kept open across interruption until finished/turnComplete)
            if (sc?.inputTranscription?.text) {
              appendOrUpdateTranscript(
                'user',
                sc.inputTranscription.text,
                silentModeRef.current ? 'live-silent' : 'live-ws'
              );
            }
            if (sc?.inputTranscription?.finished) {
              closeTranscriptSlot('user');
            }

            // 3. Output transcription (kept open through interruption tail chunks until turnComplete)
            if (sc?.outputTranscription?.text) {
              appendOrUpdateTranscript(
                'model',
                sc.outputTranscription.text,
                silentModeRef.current ? 'live-silent' : 'live-ws'
              );
            }

            // 4. Barge-in interruption: clear active audio output, keep transcript slots open until turnComplete
            if (sc?.interrupted) {
              clearScheduledOutput();
            }

            // 5. Turn boundary: finalize both open slots cleanly
            if (sc?.turnComplete) {
              closeTranscriptSlot('user');
              closeTranscriptSlot('model');
            }

            // 6. GoAway graceful close
            if (sc?.goAway || message.goAway) {
              toast.info('Live session duration reached; switching to standby.');
              disconnect();
              return;
            }

            // 7. Function / Tool Calls
            if (message.toolCall?.functionCalls?.length) {
              await handleToolCalls(message.toolCall.functionCalls);
            }
          }
        } catch (err) {
          console.error('Failed to process /ws/live payload:', err);
        }
      };

      ws.onerror = () => {
        if (!manualDisconnectRef.current) {
          setTransportMode('fallback-turn');
          setIsConnecting(false);
          setIsConnected(false);
          stopAudio();
          toast.warning(
            'WebSocket bridge unavailable. Switched to Bidirectional Fallback Voice mode.'
          );
        }
      };

      ws.onclose = () => {
        if (!manualDisconnectRef.current && isConnecting) {
          setTransportMode('fallback-turn');
          setIsConnecting(false);
        }
      };
    } catch (error: any) {
      console.error('Failed to initialize /ws/live:', error);
      setIsConnecting(false);
      setTransportMode('fallback-turn');
      toast.warning('Switched to Bidirectional Fallback Voice mode.');
    }
  }, [
    isConnecting,
    isConnected,
    startMicrophonePipeline,
    disconnect,
    stopAudio,
    closeTranscriptSlot,
    commitSessionMemories,
    schedulePcmOutput,
    appendOrUpdateTranscript,
    clearScheduledOutput,
    handleToolCalls,
  ]);

  const updateConfig = useCallback(
    (newPersona: Persona) => {
      personaRef.current = newPersona;
      const targetMood = newPersona.mood || newPersona.attributes?.mood || activeMoodRef.current;
      setActiveMood(targetMood);

      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN || !isConnected) return;

      closeTranscriptSlot('user');
      closeTranscriptSlot('model');
      clearScheduledOutput();

      wsRef.current.send(
        JSON.stringify({
          type: 'update_config',
          voice: newPersona.voice,
          systemInstruction: buildPersonaSystemInstruction(newPersona, targetMood),
          tools: buildPersonaTools(newPersona),
          replayHistory: transcriptionRef.current.slice(-14).map((t) => ({
            role: t.role,
            text: t.text,
          })),
        })
      );

      toast.success(`Switched live voice to ${newPersona.name} (${newPersona.voice})`);
    },
    [isConnected, closeTranscriptSlot, clearScheduledOutput]
  );

  const updateMood = useCallback(
    (newMood: MoodDescriptor) => {
      setActiveMood(newMood);
      activeMoodRef.current = newMood;

      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN || !isConnected) {
        toast.info(`Active mood set to "${newMood.label}"`);
        return;
      }

      const currentPersona = personaRef.current;
      wsRef.current.send(
        JSON.stringify({
          type: 'update_config',
          voice: currentPersona.voice,
          systemInstruction: buildPersonaSystemInstruction(currentPersona, newMood),
          tools: buildPersonaTools(currentPersona),
          replayHistory: transcriptionRef.current.slice(-14).map((t) => ({
            role: t.role,
            text: t.text,
          })),
        })
      );

      toast.success(`Prosody Adjusted: ${newMood.label}`, {
        description: `Pitch: ${newMood.prosody.pitch} · Tempo: ${newMood.prosody.tempo} · Cadence: ${newMood.prosody.cadence}`,
      });
    },
    [isConnected]
  );

  // Bidirectional Fallback & Direct Text Turn (works in both Live WS barge-in and Fallback Turn Mode)
  const executeFallbackTurn = useCallback(
    async (payload: { audioBase64?: string; mimeType?: string; text?: string; enableCodeExecution?: boolean }) => {
      const currentPersona = personaRef.current;
      const currentMood = activeMoodRef.current;
      setIsFallbackProcessing(true);
      try {
        const res = await fetch('/api/ai/voice-fallback/turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            personaName: currentPersona.name,
            role: currentPersona.role,
            voice: currentPersona.voice,
            systemInstruction: buildPersonaSystemInstruction(currentPersona, currentMood),
            moodDirective: buildMoodProsodyDirective(currentMood),
            history: transcriptionRef.current.slice(-12).map((t) => ({
              role: t.role,
              text: t.text,
            })),
            silentMode: silentModeRef.current,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Fallback voice turn failed.');
        }

        const nowId = Date.now();
        setTranscription((prev) => [
          ...prev,
          {
            id: `fb-user-${nowId}`,
            role: 'user',
            text: data.userText,
            transport: 'fallback-turn',
            finalized: true,
          },
          {
            id: `fb-model-${nowId}`,
            role: 'model',
            text: data.replyText,
            transport: 'fallback-turn',
            finalized: true,
          },
        ]);

        if (Array.isArray(data.executionItems) && data.executionItems.length > 0) {
          setExecutionArtifacts((prev) => [
            {
              id: `py-fb-${nowId}`,
              task: data.userText,
              items: data.executionItems,
              createdAt: new Date().toISOString(),
            },
            ...prev.slice(0, 11),
          ]);
        }

        if (data.audioBase64 && !silentModeRef.current) {
          if (fallbackAudioElRef.current) {
            fallbackAudioElRef.current.pause();
          }
          const url = createPlayableAudioUrl(data.audioBase64, data.mimeType || 'audio/wav');
          const audio = new Audio(url);
          fallbackAudioElRef.current = audio;
          audio.onplay = () => setAudioLevel(0.62);
          audio.onended = () => {
            setAudioLevel(0);
            URL.revokeObjectURL(url);
          };
          audio.onerror = () => {
            setAudioLevel(0);
            URL.revokeObjectURL(url);
          };
          await audio.play().catch(() => {});
        }
      } catch (err: any) {
        toast.error(err?.message || 'Bidirectional fallback turn failed.');
      } finally {
        setIsFallbackProcessing(false);
      }
    },
    []
  );

  const sendTextTurn = useCallback(
    async (text: string, enableCodeExecution = false) => {
      const clean = text.trim();
      if (!clean) return;

      // If Live WebSocket is active, barge-in cleanly via sendClientContent (Cyberdad247/gemini-live)
      if (isConnected && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        closeTranscriptSlot('user');
        clearScheduledOutput();
        setTranscription((prev) => [
          ...prev,
          {
            id: `user-txt-${Date.now()}`,
            role: 'user',
            text: clean,
            transport: silentModeRef.current ? 'live-silent' : 'live-ws',
            finalized: true,
          },
        ]);
        wsRef.current.send(
          JSON.stringify({
            type: 'client_content',
            turns: [{ role: 'user', parts: [{ text: clean }] }],
            turnComplete: true,
          })
        );
        return;
      }

      // Otherwise route through resilient Bidirectional Fallback Turn
      await executeFallbackTurn({ text: clean, enableCodeExecution });
    },
    [isConnected, closeTranscriptSlot, clearScheduledOutput, executeFallbackTurn]
  );

  const startFallbackVoiceCapture = useCallback(async () => {
    if (isFallbackRecording || isFallbackProcessing) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      fallbackChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) fallbackChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setIsFallbackRecording(false);
        setAudioLevel(0);
        const blob = new Blob(fallbackChunksRef.current, { type: mimeType });
        if (blob.size < 200) return;
        const buffer = await blob.arrayBuffer();
        const base64 = arrayBufferToBase64(buffer);
        await executeFallbackTurn({ audioBase64: base64, mimeType });
      };
      fallbackRecorderRef.current = recorder;
      recorder.start();
      setIsFallbackRecording(true);
      setAudioLevel(0.45);
    } catch (err: any) {
      toast.error(err?.message || 'Microphone access denied.');
    }
  }, [isFallbackRecording, isFallbackProcessing, executeFallbackTurn]);

  const stopFallbackVoiceCapture = useCallback(() => {
    if (fallbackRecorderRef.current && fallbackRecorderRef.current.state !== 'inactive') {
      fallbackRecorderRef.current.stop();
    }
  }, []);

  const toggleSilentOutputMode = useCallback((next?: boolean) => {
    setSilentOutputMode((prev) => {
      const resolved = typeof next === 'boolean' ? next : !prev;
      silentModeRef.current = resolved;
      if (resolved) {
        clearScheduledOutput();
        if (fallbackAudioElRef.current) fallbackAudioElRef.current.pause();
      }
      setTransportMode((cur) =>
        cur === 'fallback-turn' ? 'fallback-turn' : resolved ? 'live-silent' : 'live-ws'
      );
      return resolved;
    });
  }, [clearScheduledOutput]);

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return {
    isConnected,
    isConnecting,
    connect,
    disconnect,
    updateConfig,
    activeMood,
    setMood: setActiveMood,
    updateMood,
    transcription,
    audioLevel,
    // Bidirectional Fallback & Cyberdad247/gemini-live capabilities
    transportMode,
    setTransportMode,
    silentOutputMode,
    toggleSilentOutputMode,
    isFallbackRecording,
    isFallbackProcessing,
    startFallbackVoiceCapture,
    stopFallbackVoiceCapture,
    sendTextTurn,
    executionArtifacts,
  };
}
