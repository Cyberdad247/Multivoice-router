import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Radio,
  Volume2,
  VolumeX,
  FileAudio,
  Send,
  Loader2,
  Download,
  Trash2,
  Brain,
  Code2,
  Users,
  Square,
  Upload,
  BookmarkCheck,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona, MoodDescriptor } from '../../types/persona';
import { AudioTranscriptRecord } from '../../types/ecosystem';
import {
  LiveExecutionArtifact,
  LiveTranscriptEntry,
  LiveTransportMode,
} from '../../hooks/use-gemini-live';
import { PRESET_MOODS } from '../../constants/moods';
import { arrayBufferToBase64, createPlayableAudioUrl } from '../../lib/audio-utils';
import { audioTranscriptService } from '../../lib/firestore';
import { ragService } from '../../services/rag-service';

interface VoiceAudioLabViewProps {
  personas: Persona[];
  selectedPersona: Persona;
  onSelectPersona: (persona: Persona) => void;
  activeMood: MoodDescriptor;
  onMoodChange: (mood: MoodDescriptor, personaId?: string) => void;
  isLiveConnected: boolean;
  isLiveConnecting: boolean;
  onToggleLiveVoice: () => void;
  transcription: LiveTranscriptEntry[];
  audioLevel: number;
  transportMode: LiveTransportMode;
  silentOutputMode: boolean;
  onToggleSilentOutput: () => void;
  isFallbackRecording: boolean;
  isFallbackProcessing: boolean;
  onStartFallbackCapture: () => void;
  onStopFallbackCapture: () => void;
  onSendTextTurn: (text: string, enableCodeExecution?: boolean) => Promise<void>;
  executionArtifacts: LiveExecutionArtifact[];
  isAuthenticated: boolean;
}

type VoiceLabSubTab = 'live-console' | 'multi-tts' | 'transcriber';

const VOICE_OPTIONS = ['Zephyr', 'Fenrir', 'Charon', 'Kore', 'Puck', 'Aoede'] as const;

export function VoiceAudioLabView({
  personas,
  selectedPersona,
  onSelectPersona,
  activeMood,
  onMoodChange,
  isLiveConnected,
  isLiveConnecting,
  onToggleLiveVoice,
  transcription,
  audioLevel,
  transportMode,
  silentOutputMode,
  onToggleSilentOutput,
  isFallbackRecording,
  isFallbackProcessing,
  onStartFallbackCapture,
  onStopFallbackCapture,
  onSendTextTurn,
  executionArtifacts,
  isAuthenticated,
}: VoiceAudioLabViewProps) {
  const [subTab, setSubTab] = useState<VoiceLabSubTab>('live-console');

  // Live Console + Fallback Text / Python Barge-in
  const [textInput, setTextInput] = useState('');
  const [enablePythonCalc, setEnablePythonCalc] = useState(false);

  // Cloudbrain RAG Quick Recall
  const [ragQuery, setRagQuery] = useState('');
  const [ragMatches, setRagMatches] = useState<
    Array<{ title: string; category: string; similarity: number; content: string }>
  >([]);
  const [isSearchingRag, setIsSearchingRag] = useState(false);

  // Multi-Voice TTS Studio
  const [ttsMode, setTtsMode] = useState<'single' | 'dialogue'>('single');
  const [ttsSpeed, setTtsSpeed] = useState<'standard' | 'fast'>('standard');
  const [speaker1Voice, setSpeaker1Voice] = useState<string>(selectedPersona.voice || 'Fenrir');
  const [speaker2Voice, setSpeaker2Voice] = useState<string>('Zephyr');
  const [speaker1Name, setSpeaker1Name] = useState<string>(selectedPersona.name);
  const [speaker2Name, setSpeaker2Name] = useState<string>('Sir Codex');
  const [ttsScript, setTtsScript] = useState<string>(
    `Citadel telemetry confirmed. All sovereign memory channels are synchronized and ready for deployment.`
  );
  const [isSynthesizingTts, setIsSynthesizingTts] = useState(false);
  const [ttsResult, setTtsResult] = useState<{ url: string; model: string; voice: string } | null>(
    null
  );

  // Field Transcriber (gemini-3.5-transcribe)
  const [isRecordingTranscribe, setIsRecordingTranscribe] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptDraft, setTranscriptDraft] = useState('');
  const [transcriptTitle, setTranscriptTitle] = useState('Field Briefing Recording');
  const [savedTranscripts, setSavedTranscripts] = useState<AudioTranscriptRecord[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSpeaker1Voice(selectedPersona.voice || 'Zephyr');
    setSpeaker1Name(selectedPersona.name);
  }, [selectedPersona.id, selectedPersona.voice, selectedPersona.name]);

  useEffect(() => {
    return () => {
      if (ttsResult?.url) URL.revokeObjectURL(ttsResult.url);
    };
  }, [ttsResult?.url]);

  const loadSavedTranscripts = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const list = await audioTranscriptService.listTranscripts();
      setSavedTranscripts(list);
    } catch (err) {
      console.warn('Could not load saved transcripts:', err);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadSavedTranscripts();
  }, [loadSavedTranscripts]);

  const handleRagSearch = async () => {
    if (!ragQuery.trim() || isSearchingRag) return;
    setIsSearchingRag(true);
    try {
      const results = await ragService.searchPersonaRag(selectedPersona, ragQuery.trim(), {
        category: 'all',
        topK: 4,
      });
      setRagMatches(
        results.map((r) => ({
          title: r.chunk.title,
          category: r.chunk.category,
          similarity: r.similarity,
          content: r.chunk.content,
        }))
      );
    } catch {
      toast.error('RAG memory lookup failed.');
    } finally {
      setIsSearchingRag(false);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    const msg = textInput.trim();
    setTextInput('');
    await onSendTextTurn(msg, enablePythonCalc);
  };

  const handleSynthesizeTts = async () => {
    if (!ttsScript.trim() || isSynthesizingTts) return;
    setIsSynthesizingTts(true);
    try {
      const res = await fetch('/api/ai/tts/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: ttsScript.trim(),
          mode: ttsMode,
          speedMode: ttsSpeed,
          voice: speaker1Voice,
          secondVoice: speaker2Voice,
          speaker1Name,
          speaker2Name,
          moodDirective: `${activeMood.label} (${activeMood.tone}): pitch ${activeMood.prosody.pitch}, tempo ${activeMood.prosody.tempo}, cadence ${activeMood.prosody.cadence}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'TTS synthesis failed');
      }
      if (ttsResult?.url) URL.revokeObjectURL(ttsResult.url);
      const url = createPlayableAudioUrl(data.audio, data.mimeType || 'audio/wav');
      setTtsResult({ url, model: data.model, voice: data.voice });
      toast.success(`Synthesized audio via ${data.model}.`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to synthesize voice.');
    } finally {
      setIsSynthesizingTts(false);
    }
  };

  const runTranscription = async (audioBase64: string, mimeType: string, sourceLabel: string) => {
    setIsTranscribing(true);
    try {
      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64, mimeType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Transcription failed.');
      setTranscriptDraft(data.transcript || '');
      setTranscriptTitle(sourceLabel);
      toast.success('Audio transcribed via Gemini 3.5 Transcribe.');
    } catch (err: any) {
      toast.error(err?.message || 'Transcription failed.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleToggleTranscribeMic = async () => {
    if (isRecordingTranscribe) {
      recorderRef.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const rec = new MediaRecorder(stream, { mimeType });
      recordedChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setIsRecordingTranscribe(false);
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        const buf = await blob.arrayBuffer();
        await runTranscription(
          arrayBufferToBase64(buf),
          mimeType,
          `Mic Note (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
        );
      };
      recorderRef.current = rec;
      rec.start();
      setIsRecordingTranscribe(true);
    } catch (err: any) {
      toast.error(err?.message || 'Microphone access denied.');
    }
  };

  const handleSaveTranscript = async () => {
    if (!transcriptDraft.trim()) return;
    const record: AudioTranscriptRecord = {
      id: `tr_${Date.now().toString(36)}`,
      title: transcriptTitle.trim() || 'Field Transcript',
      sourceType: 'mic',
      personaName: selectedPersona.name,
      transcript: transcriptDraft.trim(),
      createdAt: new Date().toISOString(),
    };
    setSavedTranscripts((prev) => [record, ...prev]);
    if (!isAuthenticated) {
      toast.info('Transcript saved locally for this session.');
      return;
    }
    try {
      await audioTranscriptService.saveTranscript(record);
      toast.success('Transcript archived to Vault.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save transcript.');
    }
  };

  const handleSaveLiveSessionTranscript = async () => {
    if (transcription.length === 0) return;
    const formatted = transcription
      .map(
        (entry) =>
          `[${entry.role === 'user' ? 'Commander' : selectedPersona.name}] ${entry.text.trim()}`
      )
      .join('\n\n');
    const record: AudioTranscriptRecord = {
      id: `tr_live_${Date.now().toString(36)}`,
      title: `Live Session · ${selectedPersona.name} (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
      sourceType: 'live',
      personaName: selectedPersona.name,
      transcript: formatted,
      createdAt: new Date().toISOString(),
    };
    setSavedTranscripts((prev) => [record, ...prev]);
    if (!isAuthenticated) {
      toast.info('Live transcript saved for this session.');
      return;
    }
    try {
      await audioTranscriptService.saveTranscript(record);
      toast.success('Live voice session transcript archived to Vault.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save live session transcript.');
    }
  };

  const handleCommitTranscriptToRag = async (record: AudioTranscriptRecord) => {
    try {
      await ragService.addMemoryToCloudBrain(selectedPersona, {
        title: record.title,
        content: record.transcript,
        category: 'cloudbrain',
        tags: ['transcript', 'field_audio'],
      });
      toast.success(`Indexed "${record.title}" into ${selectedPersona.name}'s Cloud Brain.`);
    } catch {
      toast.error('Failed to index transcript into Cloud Brain.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#d0b27a]">
            Camelot AI Suite · Live Speech, Resilient Fallback & Cloud Brain
          </p>
          <h2 className="font-serif text-2xl font-medium text-[#f0eee8] mt-1">
            Voice & Audio Lab
          </h2>
          <p className="text-xs text-[#939ba9] mt-1">
            Gemini 3.8 Live bidirectional audio with Cyberdad247/gemini-live fallback pipeline, multi-voice TTS, and field transcription.
          </p>
        </div>

        <div className="flex items-center gap-1 border border-white/10 rounded-md p-1 bg-[#0d1117]">
          {(
            [
              { id: 'live-console', label: 'Live & Fallback', icon: Radio },
              { id: 'multi-tts', label: 'Multi-Voice TTS', icon: Users },
              { id: 'transcriber', label: 'Field Transcriber', icon: FileAudio },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: LIVE VOICE + BIDIRECTIONAL FALLBACK + PERSONA SWITCH + RAG */}
      {subTab === 'live-console' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left Control Column */}
          <div className="xl:col-span-5 space-y-4">
            {/* Transport & Connection Deck */}
            <div className="bg-[#0d1117] border border-white/10 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#f0eee8]">Bidirectional Transport</span>
                <span className="text-[11px] font-mono text-[#d0b27a]">
                  {isLiveConnected
                    ? silentOutputMode
                      ? 'LIVE WS · SILENT TEXT'
                      : 'LIVE WS · 24KHZ AUDIO'
                    : transportMode === 'fallback-turn'
                      ? 'FALLBACK TURN ENGINE'
                      : 'STANDBY'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onToggleLiveVoice}
                  disabled={isLiveConnecting}
                  className={`inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-md text-xs font-medium transition-colors ${
                    isLiveConnected
                      ? 'bg-rose-500/20 border border-rose-500/40 text-rose-200 hover:bg-rose-500/30'
                      : 'bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab]'
                  }`}
                >
                  {isLiveConnecting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isLiveConnected ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                  <span>
                    {isLiveConnecting
                      ? 'Connecting...'
                      : isLiveConnected
                        ? 'Disconnect Live'
                        : 'Start Gemini Live'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={
                    isFallbackRecording ? onStopFallbackCapture : onStartFallbackCapture
                  }
                  disabled={isFallbackProcessing}
                  className={`inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-md text-xs font-medium border transition-colors ${
                    isFallbackRecording
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-white/15 bg-[#080b10] text-[#f0eee8] hover:border-[#d0b27a]/60'
                  }`}
                >
                  {isFallbackProcessing ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#d0b27a]" />
                  ) : isFallbackRecording ? (
                    <Square className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 text-[#d0b27a]" />
                  )}
                  <span>
                    {isFallbackProcessing
                      ? 'Synthesizing...'
                      : isFallbackRecording
                        ? 'Stop & Send Turn'
                        : 'Fallback Voice Turn'}
                  </span>
                </button>
              </div>

              {/* Silent Output Mode Toggle + Live Signal Meter */}
              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={onToggleSilentOutput}
                  className="inline-flex items-center gap-1.5 text-xs text-[#939ba9] hover:text-[#f0eee8]"
                >
                  {silentOutputMode ? (
                    <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#d0b27a]" />
                  )}
                  <span>
                    {silentOutputMode ? 'Silent Text Mode (Audio Muted)' : 'Spoken Audio Enabled'}
                  </span>
                </button>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-[#939ba9]">LVL</span>
                  <div className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#d0b27a] transition-all duration-75"
                      style={{ width: `${Math.min(100, Math.round(audioLevel * 100))}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Instant Persona & Emotional Prosody Context Switcher */}
            <div className="bg-[#0d1117] border border-white/10 rounded-lg p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-mono uppercase text-[#939ba9] mb-1.5">
                  Active Knight Persona (Instant Context Switch)
                </label>
                <select
                  value={selectedPersona.id}
                  onChange={(e) => {
                    const next = personas.find((p) => p.id === e.target.value);
                    if (next) onSelectPersona(next);
                  }}
                  className="w-full rounded-md bg-[#080b10] border border-white/10 px-3 py-2 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                >
                  {personas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.role} ({p.voice})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-mono uppercase text-[#939ba9]">
                    Vocal Inflection & Prosody Profile
                  </label>
                  <span className="text-[11px] font-mono text-[#efdaab]">{activeMood.label}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {PRESET_MOODS.slice(0, 6).map((preset) => {
                    const isSelected = activeMood.id === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onMoodChange(preset, selectedPersona.id)}
                        className={`px-2.5 py-2 rounded border text-left text-xs transition-colors ${
                          isSelected
                            ? 'border-[#d0b27a] bg-[#d0b27a]/15 text-[#efdaab]'
                            : 'border-white/10 bg-[#080b10] text-[#939ba9] hover:text-[#f0eee8]'
                        }`}
                      >
                        <div className="font-medium truncate">{preset.label}</div>
                        <div className="text-[10px] opacity-75 truncate">
                          {preset.prosody.tempo} · {preset.prosody.pitch}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Dedicated Persona RAG Cloud Brain Recall */}
            <div className="bg-[#0d1117] border border-white/10 rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#f0eee8]">
                <Brain className="w-4 h-4 text-[#d0b27a]" />
                <span>{selectedPersona.name} · Cloud Brain RAG Recall</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={ragQuery}
                  onChange={(e) => setRagQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleRagSearch()}
                  placeholder="Query persona memories & tenets..."
                  className="flex-1 rounded-md bg-[#080b10] border border-white/10 px-3 py-1.5 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                />
                <button
                  type="button"
                  onClick={handleRagSearch}
                  disabled={isSearchingRag}
                  className="px-3 py-1.5 rounded-md border border-white/15 text-xs text-[#efdaab] hover:border-[#d0b27a]/60"
                >
                  {isSearchingRag ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Recall'}
                </button>
              </div>
              {ragMatches.length > 0 && (
                <div className="space-y-2 max-h-40 overflow-y-auto pt-1">
                  {ragMatches.map((m, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded border border-white/10 bg-[#080b10] text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] text-[#d0b27a]">
                        <span>{m.title}</span>
                        <span>{Math.round(m.similarity * 100)}%</span>
                      </div>
                      <p className="text-[#939ba9] line-clamp-2">{m.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Live Transcript + Delegated Python Execution Artifacts */}
          <div className="xl:col-span-7 flex flex-col gap-4">
            <div className="bg-[#0d1117] border border-white/10 rounded-lg p-5 flex flex-col min-h-[380px] max-h-[480px]">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                <span className="text-xs font-medium text-[#f0eee8]">
                  Chronological Voice & Text Stream
                </span>
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] font-mono text-[#939ba9]">
                    {transcription.length} turn(s)
                  </span>
                  {transcription.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSaveLiveSessionTranscript}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#d0b27a]/40 bg-[#d0b27a]/10 text-[11px] font-medium text-[#efdaab] hover:bg-[#d0b27a]/20 transition-colors"
                    >
                      <BookmarkCheck className="w-3.5 h-3.5" />
                      <span>Save Transcript</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto py-3 space-y-3">
                {transcription.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-12">
                    <Radio className="w-8 h-8 text-[#d0b27a]/40 mb-2" />
                    <p className="text-sm text-[#f0eee8]">Ready for Live or Fallback Conversation</p>
                    <p className="text-xs text-[#939ba9] max-w-md mt-1">
                      Connect Gemini 3.8 Live for 24kHz real-time voice, use Fallback Voice Turn for HTTP-resilient audio, or send a typed barge-in below.
                    </p>
                  </div>
                ) : (
                  transcription.map((entry) => (
                    <div
                      key={entry.id}
                      className={`p-3 rounded-md border text-xs leading-relaxed ${
                        entry.role === 'user'
                          ? 'bg-[#080b10] border-white/10 ml-6'
                          : 'bg-[#d0b27a]/[0.06] border-[#d0b27a]/25 mr-6'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono uppercase mb-1">
                        <span className={entry.role === 'user' ? 'text-[#939ba9]' : 'text-[#efdaab]'}>
                          {entry.role === 'user' ? 'Commander' : selectedPersona.name}
                        </span>
                        <span className="text-[#939ba9]/70">{entry.transport || 'live-ws'}</span>
                      </div>
                      <p className="text-[#f0eee8] whitespace-pre-wrap">{entry.text}</p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSendText} className="pt-3 border-t border-white/10 space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder={
                      isLiveConnected
                        ? 'Send text barge-in to active Live session...'
                        : 'Send prompt through Bidirectional Voice Fallback...'
                    }
                    className="flex-1 rounded-md bg-[#080b10] border border-white/10 px-3 py-2 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  />
                  <button
                    type="submit"
                    disabled={!textInput.trim() || isFallbackProcessing}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#d0b27a] text-[#080b10] font-medium text-xs hover:bg-[#efdaab] disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </div>
                <label className="inline-flex items-center gap-2 text-[11px] text-[#939ba9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enablePythonCalc}
                    onChange={(e) => setEnablePythonCalc(e.target.checked)}
                    className="accent-[#d0b27a]"
                  />
                  <Code2 className="w-3.5 h-3.5 text-[#d0b27a]" />
                  <span>Enable managed Python execution & matplotlib plotting (Cyberdad247/gemini-live delegation)</span>
                </label>
              </form>
            </div>

            {/* Delegated Python Execution Artifacts (from Live or Fallback) */}
            {executionArtifacts.length > 0 && (
              <div className="bg-[#0d1117] border border-white/10 rounded-lg p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium text-[#efdaab]">
                  <Code2 className="w-4 h-4" />
                  <span>Managed Python Execution & Plots ({executionArtifacts.length})</span>
                </div>
                <div className="space-y-3 max-h-72 overflow-y-auto">
                  {executionArtifacts.map((art) => (
                    <div key={art.id} className="p-3 rounded-md border border-white/10 bg-[#080b10] space-y-2">
                      <div className="text-[11px] font-mono text-[#d0b27a]">{art.task}</div>
                      {art.items.map((item, idx) => {
                        if (item.type === 'code') {
                          return (
                            <pre
                              key={idx}
                              className="p-2.5 rounded bg-black/70 border border-white/10 text-[11px] font-mono text-emerald-200 overflow-x-auto"
                            >
                              {item.text}
                            </pre>
                          );
                        }
                        if (item.type === 'result') {
                          return (
                            <pre
                              key={idx}
                              className="p-2.5 rounded bg-white/[0.03] text-[11px] font-mono text-[#f0eee8] overflow-x-auto"
                            >
                              {item.text}
                            </pre>
                          );
                        }
                        if (item.type === 'image') {
                          return (
                            <img
                              key={idx}
                              src={`data:${item.mimeType};base64,${item.data}`}
                              alt="Delegated Python Matplotlib Output"
                              className="max-h-64 rounded border border-white/10"
                            />
                          );
                        }
                        return (
                          <p key={idx} className="text-xs text-[#939ba9]">
                            {item.text}
                          </p>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MULTI-VOICE SYNTHESIS STUDIO */}
      {subTab === 'multi-tts' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-6 bg-[#0d1117] border border-white/10 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[#f0eee8]">Synthesis Configuration</h3>
              <span className="text-[11px] font-mono text-[#939ba9]">
                {ttsMode === 'single' && ttsSpeed === 'fast'
                  ? 'gemini-3.8-flash-lite-tts'
                  : 'gemini-3.8-flash-tts'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTtsMode('single')}
                className={`px-3 py-2 rounded-md border text-xs font-medium ${
                  ttsMode === 'single'
                    ? 'border-[#d0b27a] bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'border-white/10 bg-[#080b10] text-[#939ba9]'
                }`}
              >
                Single Persona Voice
              </button>
              <button
                type="button"
                onClick={() => {
                  setTtsMode('dialogue');
                  setTtsScript(
                    `${speaker1Name}: Telemetry confirms the outer relay is holding steady.\n${speaker2Name}: Understood. Routing cryptographic proofs to the World Tree archive now.`
                  );
                }}
                className={`px-3 py-2 rounded-md border text-xs font-medium ${
                  ttsMode === 'dialogue'
                    ? 'border-[#d0b27a] bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'border-white/10 bg-[#080b10] text-[#939ba9]'
                }`}
              >
                Dual-Speaker Dialogue
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-mono uppercase text-[#939ba9] mb-1">
                  {ttsMode === 'dialogue' ? 'Speaker 1 Voice' : 'Assigned Voice'}
                </label>
                <select
                  value={speaker1Voice}
                  onChange={(e) => setSpeaker1Voice(e.target.value)}
                  className="w-full rounded-md bg-[#080b10] border border-white/10 px-2.5 py-2 text-xs text-[#f0eee8]"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              {ttsMode === 'dialogue' ? (
                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#939ba9] mb-1">
                    Speaker 2 Voice
                  </label>
                  <select
                    value={speaker2Voice}
                    onChange={(e) => setSpeaker2Voice(e.target.value)}
                    className="w-full rounded-md bg-[#080b10] border border-white/10 px-2.5 py-2 text-xs text-[#f0eee8]"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#939ba9] mb-1">
                    Engine Profile
                  </label>
                  <select
                    value={ttsSpeed}
                    onChange={(e) => setTtsSpeed(e.target.value as 'standard' | 'fast')}
                    className="w-full rounded-md bg-[#080b10] border border-white/10 px-2.5 py-2 text-xs text-[#f0eee8]"
                  >
                    <option value="standard">Flash TTS (Expressive Studio)</option>
                    <option value="fast">Flash Lite TTS (Low Latency)</option>
                  </select>
                </div>
              )}
            </div>

            {ttsMode === 'dialogue' && (
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={speaker1Name}
                  onChange={(e) => setSpeaker1Name(e.target.value)}
                  placeholder="Speaker 1 label"
                  className="rounded-md bg-[#080b10] border border-white/10 px-2.5 py-1.5 text-xs text-[#f0eee8]"
                />
                <input
                  type="text"
                  value={speaker2Name}
                  onChange={(e) => setSpeaker2Name(e.target.value)}
                  placeholder="Speaker 2 label"
                  className="rounded-md bg-[#080b10] border border-white/10 px-2.5 py-1.5 text-xs text-[#f0eee8]"
                />
              </div>
            )}

            <textarea
              value={ttsScript}
              onChange={(e) => setTtsScript(e.target.value)}
              rows={5}
              placeholder="Enter spoken script (for dialogue, prefix lines with SpeakerName: ...)"
              className="w-full rounded-md bg-[#080b10] border border-white/10 px-3 py-2.5 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
            />

            <button
              type="button"
              onClick={handleSynthesizeTts}
              disabled={isSynthesizingTts || !ttsScript.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#d0b27a] text-[#080b10] font-medium text-xs hover:bg-[#efdaab] disabled:opacity-50"
            >
              {isSynthesizingTts ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Synthesizing 24kHz WAV...</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4" />
                  <span>Synthesize Audio</span>
                </>
              )}
            </button>
          </div>

          <div className="xl:col-span-6 bg-[#0d1117] border border-white/10 rounded-lg p-5 flex flex-col justify-between min-h-[340px]">
            {ttsResult ? (
              <div className="space-y-4">
                <div className="p-4 rounded-md border border-white/10 bg-[#080b10] space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#efdaab]">Voice Output · {ttsResult.voice}</span>
                    <span className="font-mono text-[#939ba9]">{ttsResult.model}</span>
                  </div>
                  <audio src={ttsResult.url} controls autoPlay className="w-full" />
                </div>
                <a
                  href={ttsResult.url}
                  download={`camelot-tts-${Date.now()}.wav`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/15 text-xs text-[#f0eee8] hover:border-[#d0b27a]/60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download 24kHz WAV</span>
                </a>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
                <Volume2 className="w-9 h-9 text-[#d0b27a]/40 mb-3" />
                <p className="font-serif text-lg text-[#f0eee8]">Multi-Voice Synthesis Ready</p>
                <p className="text-xs text-[#939ba9] max-w-sm mt-1">
                  Inflects automatically with {selectedPersona.name}&apos;s active prosody profile ({activeMood.label}).
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: FIELD MIC TRANSCRIBER & VAULT */}
      {subTab === 'transcriber' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-6 bg-[#0d1117] border border-white/10 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[#f0eee8]">Capture & Transcribe</h3>
              <span className="text-[11px] font-mono text-[#939ba9]">gemini-3.5-transcribe</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleToggleTranscribeMic}
                disabled={isTranscribing}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-xs font-medium ${
                  isRecordingTranscribe
                    ? 'bg-rose-500/20 border border-rose-500/40 text-rose-200'
                    : 'bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab]'
                }`}
              >
                {isRecordingTranscribe ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop & Transcribe</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>Record Microphone</span>
                  </>
                )}
              </button>

              <input
                ref={audioFileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const buf = await file.arrayBuffer();
                  await runTranscription(arrayBufferToBase64(buf), file.type || 'audio/mpeg', file.name);
                }}
              />
              <button
                type="button"
                onClick={() => audioFileInputRef.current?.click()}
                disabled={isTranscribing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-md border border-white/15 text-xs text-[#f0eee8] hover:border-[#d0b27a]/60"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Audio File</span>
              </button>
            </div>

            {isTranscribing && (
              <div className="flex items-center gap-2 text-xs text-[#efdaab]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Transcribing audio via Gemini 3.5 Transcribe...</span>
              </div>
            )}

            <input
              type="text"
              value={transcriptTitle}
              onChange={(e) => setTranscriptTitle(e.target.value)}
              placeholder="Transcript title"
              className="w-full rounded-md bg-[#080b10] border border-white/10 px-3 py-2 text-xs text-[#f0eee8]"
            />

            <textarea
              value={transcriptDraft}
              onChange={(e) => setTranscriptDraft(e.target.value)}
              rows={7}
              placeholder="Transcribed field audio will appear here..."
              className="w-full rounded-md bg-[#080b10] border border-white/10 px-3 py-2.5 text-xs text-[#f0eee8] leading-relaxed"
            />

            <button
              type="button"
              onClick={handleSaveTranscript}
              disabled={!transcriptDraft.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#d0b27a]/50 bg-[#d0b27a]/15 text-[#efdaab] text-xs font-medium hover:bg-[#d0b27a]/25 disabled:opacity-40"
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              <span>Archive Transcript</span>
            </button>
          </div>

          <div className="xl:col-span-6 bg-[#0d1117] border border-white/10 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[#f0eee8]">
                Archived Transcripts ({savedTranscripts.length})
              </h3>
            </div>
            {savedTranscripts.length === 0 ? (
              <div className="py-16 text-center text-xs text-[#939ba9]">
                No transcripts archived yet. Record a briefing or upload an audio clip to begin.
              </div>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-y-auto">
                {savedTranscripts.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-md border border-white/10 bg-[#080b10] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#efdaab] truncate">{item.title}</span>
                      <span className="text-[10px] font-mono text-[#939ba9]">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-xs text-[#f0eee8] whitespace-pre-wrap line-clamp-4">
                      {item.transcript}
                    </p>
                    <div className="flex items-center justify-between pt-2 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => handleCommitTranscriptToRag(item)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#d0b27a] hover:underline"
                      >
                        <Brain className="w-3 h-3" />
                        <span>Index to {selectedPersona.name}&apos;s Cloud Brain</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setSavedTranscripts((prev) => prev.filter((t) => t.id !== item.id));
                          if (isAuthenticated) {
                            await audioTranscriptService.deleteTranscript(item.id).catch(() => {});
                          }
                        }}
                        className="text-[11px] text-[#939ba9] hover:text-rose-400 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
