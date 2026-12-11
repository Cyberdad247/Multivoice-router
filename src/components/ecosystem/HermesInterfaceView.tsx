import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  RefreshCw,
  ExternalLink,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Eye,
  EyeOff,
  Save,
  Loader2,
  Activity,
  Server,
  Terminal,
  Plug,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona } from '../../types/persona';
import {
  HermesChatMessage,
  HermesProbeResult,
  VpsConnectionProfile,
  buildVpsBaseUrl,
  isValidHttpUrl,
} from '../../types/ecosystem';
import {
  HermesSshConfig,
  HermesSshTerminal,
  SshConnectionState,
  SshSocketProbeState,
} from './HermesSshTerminal';
import { NotebookLmMcpBridge } from './NotebookLmMcpBridge';

interface HermesInterfaceViewProps {
  vpsProfile: VpsConnectionProfile;
  vpsNodes?: VpsConnectionProfile[];
  onUpdateProfile: (next: VpsConnectionProfile) => void;
  onSaveProfile: () => Promise<void>;
  isAuthenticated: boolean;
  selectedPersona: Persona;
  hermesToken: string;
  onHermesTokenChange: (token: string) => void;
  prefilledPrompt?: string;
  onClearPrefilledPrompt?: () => void;
  hasServerApiKey: boolean;
  sshConfig?: HermesSshConfig;
}

type HermesSubTab = 'console' | 'ssh' | 'notebooklm' | 'embedded' | 'gateway';

const QUICK_PROMPTS = [
  'Report active Camelot-VPS daemon health, memory headroom, and pending tasks.',
  'Summarize recent World Tree memory insertions and Qdrant index status.',
  'Draft a zero-downtime restart plan for Bifrost and Hermes sidecar units.',
];

export function HermesInterfaceView({
  vpsProfile,
  vpsNodes,
  onUpdateProfile,
  onSaveProfile,
  isAuthenticated,
  selectedPersona,
  hermesToken,
  onHermesTokenChange,
  prefilledPrompt,
  onClearPrefilledPrompt,
  hasServerApiKey,
  sshConfig,
}: HermesInterfaceViewProps) {
  const [subTab, setSubTab] = useState<HermesSubTab>('console');
  const [showToken, setShowToken] = useState(false);
  const [isProbing, setIsProbing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [probeResult, setProbeResult] = useState<HermesProbeResult | null>(null);

  // Chat state
  const [messages, setMessages] = useState<HermesChatMessage[]>([]);
  const [promptInput, setPromptInput] = useState('');
  const [selectedModel, setSelectedModel] = useState('hermes-agent');
  const [customModel, setCustomModel] = useState('');
  const [injectPersonaContext, setInjectPersonaContext] = useState(true);
  const [isSending, setIsSending] = useState(false);

  // Embedded UI state
  const [iframeNonce, setIframeNonce] = useState(0);
  const [isIframeExpanded, setIsIframeExpanded] = useState(false);

  // Host RAM / Scarcity profile for Gateway & Omarchy sub-tab
  const [hostProfile, setHostProfile] = useState<{
    systemRamGb: number;
    availableRamGb: number;
    cores: number;
    cpu: string;
  } | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);

  useEffect(() => {
    if (prefilledPrompt) {
      setPromptInput(prefilledPrompt);
      setSubTab('console');
      onClearPrefilledPrompt?.();
    }
  }, [prefilledPrompt, onClearPrefilledPrompt]);

  useEffect(() => {
    fetch('/api/llmfit/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.systemRamGb === 'number') {
          setHostProfile({
            systemRamGb: data.systemRamGb,
            availableRamGb: data.availableRamGb,
            cores: data.cores,
            cpu: data.cpu,
          });
        }
      })
      .catch(() => {});
  }, []);

  // Live SSH socket connectivity monitor for the selected Hermes VPS node
  const derivedSshHost = useMemo(() => {
    const raw =
      vpsProfile.networkRoute === 'tailscale'
        ? vpsProfile.tailscaleHost || vpsProfile.publicHost
        : vpsProfile.publicHost || vpsProfile.tailscaleHost;
    return (raw || '')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '');
  }, [vpsProfile.networkRoute, vpsProfile.publicHost, vpsProfile.tailscaleHost]);

  const [sshTargetOverride, setSshTargetOverride] = useState<{
    host: string;
    port: number;
  } | null>(null);
  const [sshSessionState, setSshSessionState] = useState<SshConnectionState>('disconnected');
  const [sshSocketProbe, setSshSocketProbe] = useState<SshSocketProbeState>({
    status: 'offline',
    host: '',
    port: sshConfig?.defaultSshPort || 22,
    error: 'No VPS host configured.',
  });
  const probeReqCounterRef = useRef(0);

  const monitoredSshHost = sshTargetOverride?.host ?? derivedSshHost;
  const monitoredSshPort = sshTargetOverride?.port ?? (sshConfig?.defaultSshPort || 22);

  // Clear custom host override when switching active VPS node or editing the main endpoint
  useEffect(() => {
    setSshTargetOverride((prev) =>
      prev ? { host: derivedSshHost, port: prev.port } : null
    );
  }, [vpsProfile.id, derivedSshHost]);

  const checkSshSocket = useCallback(async () => {
    const host = monitoredSshHost.trim();
    const port = monitoredSshPort || 22;
    const reqId = ++probeReqCounterRef.current;

    if (!host) {
      setSshSocketProbe({
        status: 'offline',
        host: '',
        port,
        error: 'No VPS host configured.',
        checkedAt: new Date().toISOString(),
      });
      return;
    }

    setSshSocketProbe((prev) => ({
      ...prev,
      status: prev.host === host && prev.port === port && prev.status === 'online' ? 'online' : 'checking',
      host,
      port,
    }));

    try {
      const res = await fetch('/api/hermes/ssh/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host, port }),
      });
      const data = await res.json();
      if (reqId !== probeReqCounterRef.current) return;

      setSshSocketProbe({
        status: data?.reachable ? 'online' : 'offline',
        host: data?.host || host,
        port: data?.port || port,
        latencyMs: typeof data?.latencyMs === 'number' ? data.latencyMs : undefined,
        banner: typeof data?.banner === 'string' ? data.banner : undefined,
        error: data?.reachable ? undefined : data?.error || `SSH socket unreachable on ${host}:${port}`,
        checkedAt: data?.checkedAt || new Date().toISOString(),
      });
    } catch (err: any) {
      if (reqId !== probeReqCounterRef.current) return;
      setSshSocketProbe({
        status: 'offline',
        host,
        port,
        error: err?.message || 'SSH socket probe failed.',
        checkedAt: new Date().toISOString(),
      });
    }
  }, [monitoredSshHost, monitoredSshPort]);

  // Debounced probe when selected node/host/port changes + 15s background heartbeat
  useEffect(() => {
    const debounceTimer = setTimeout(() => {
      checkSshSocket();
    }, 450);

    const intervalTimer = setInterval(() => {
      if (sshSessionState !== 'connected' && document.visibilityState === 'visible') {
        checkSshSocket();
      }
    }, 15000);

    return () => {
      clearTimeout(debounceTimer);
      clearInterval(intervalTimer);
    };
  }, [checkSshSocket, sshSessionState]);

  const isSshOnline = sshSessionState === 'connected' || sshSocketProbe.status === 'online';
  const isSshPending =
    sshSessionState === 'connecting' ||
    (!isSshOnline && sshSocketProbe.status === 'checking');

  const gatewayBaseUrl = useMemo(
    () => buildVpsBaseUrl(vpsProfile, vpsProfile.gatewayPort),
    [vpsProfile]
  );

  const hermesUiUrl = useMemo(
    () => buildVpsBaseUrl(vpsProfile, vpsProfile.hermesPort),
    [vpsProfile]
  );

  const safeIframeUrl = hermesUiUrl && isValidHttpUrl(hermesUiUrl) ? hermesUiUrl : null;
  const effectiveModel = customModel.trim() || selectedModel;

  const handleProbe = async () => {
    if (!gatewayBaseUrl) {
      toast.error('Enter a public or Tailscale VPS host before probing.');
      return;
    }
    setIsProbing(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (hermesToken.trim()) {
        headers['x-hermes-token'] = hermesToken.trim();
      }
      const res = await fetch('/api/hermes/probe', {
        method: 'POST',
        headers,
        body: JSON.stringify({ baseUrl: gatewayBaseUrl }),
      });
      const data: HermesProbeResult = await res.json();
      setProbeResult(data);

      if (data.reachable) {
        if (data.models?.length > 0) {
          setSelectedModel(data.models[0]);
        }
        toast.success(
          `Hermes VPS reachable (${data.latencyMs ?? 0} ms${
            data.models?.length ? ` · ${data.models.length} models` : ''
          })`
        );
      } else {
        toast.error(data.error || 'Hermes VPS did not respond.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to probe Hermes VPS.');
    } finally {
      setIsProbing(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveProfile();
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendChat = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const content = promptInput.trim();
    if (!content) return;

    if (!gatewayBaseUrl) {
      toast.error('Enter a valid VPS host URL above to connect to Hermes Agent.');
      return;
    }

    const userMsg: HermesChatMessage = {
      id: `msg_${Date.now().toString(36)}`,
      role: 'user',
      content,
      source: 'vps',
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setPromptInput('');
    setIsSending(true);

    try {
      const activeMood = selectedPersona.mood || selectedPersona.attributes?.mood;
      const outboundMessages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];

      if (injectPersonaContext) {
        outboundMessages.push({
          role: 'system',
          content: `Context Packet — Knight Persona: ${selectedPersona.name} (${selectedPersona.role}). Active Mood: ${
            activeMood?.label || 'Composed'
          } (${activeMood?.tone || selectedPersona.attributes?.tone || 'Measured'}). ${
            selectedPersona.systemInstruction || selectedPersona.description
          }`,
        });
      }

      for (const m of nextHistory.slice(-14)) {
        outboundMessages.push({ role: m.role, content: m.content });
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (hermesToken.trim()) {
        headers['x-hermes-token'] = hermesToken.trim();
      }

      const res = await fetch('/api/hermes/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          baseUrl: gatewayBaseUrl,
          model: effectiveModel,
          messages: outboundMessages,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Gateway returned HTTP ${res.status}`);
      }

      const assistantMsg: HermesChatMessage = {
        id: `msg_${Date.now().toString(36)}_res`,
        role: 'assistant',
        content: data.reply || '(Empty response)',
        model: data.model || effectiveModel,
        latencyMs: data.latencyMs,
        source: 'vps',
        receiptId: data.receiptId,
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      const errText = err?.message || 'Failed to reach Hermes VPS gateway.';
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_${Date.now().toString(36)}_err`,
          role: 'system',
          content: `Gateway Error: ${errText}`,
          source: 'local-preview',
          timestamp: new Date().toISOString(),
        },
      ]);
      toast.error(errText);
    } finally {
      setIsSending(false);
    }
  };

  const curlSnippet = `curl -sS "${gatewayBaseUrl || 'https://your-vps.example.com:8642'}/api/v1/chat/completions" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer <HERMES_API_KEY>" \\
  -d '{
    "model": "${effectiveModel}",
    "messages": [
      {"role": "system", "content": "Active Knight: ${selectedPersona.name}"},
      {"role": "user", "content": "Report Camelot-VPS operational status."}
    ]
  }'`;

  const pythonSnippet = `from openai import OpenAI
import os

client = OpenAI(
    base_url="${gatewayBaseUrl || 'https://your-vps.example.com:8642'}/api/v1",
    api_key=os.environ["HERMES_API_KEY"],
)

response = client.chat.completions.create(
    model="${effectiveModel}",
    messages=[
        {"role": "system", "content": "Active Knight: ${selectedPersona.name}"},
        {"role": "user", "content": "Summarize active Bifrost routes and Qdrant index health."},
    ],
)
print(response.choices[0].message.content)`;

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedSnippet(id);
    toast.success('Copied to clipboard.');
    setTimeout(() => setCopiedSnippet(null), 1600);
  };

  return (
    <div className="space-y-6">
      {/* VPS Connection Configuration Surface */}
      <div className="p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-[#f0eee8]">Hermes VPS Endpoint</span>
            <div className="inline-flex items-center p-0.5 rounded-md bg-[#080b10] border border-white/10">
              <button
                type="button"
                onClick={() => onUpdateProfile({ ...vpsProfile, networkRoute: 'public' })}
                className={`px-3 py-1 text-xs rounded whitespace-nowrap transition-colors ${
                  vpsProfile.networkRoute === 'public'
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                Public Route
              </button>
              <button
                type="button"
                onClick={() => onUpdateProfile({ ...vpsProfile, networkRoute: 'tailscale' })}
                className={`px-3 py-1 text-xs rounded whitespace-nowrap transition-colors ${
                  vpsProfile.networkRoute === 'tailscale'
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                Tailscale Mesh
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleProbe}
              disabled={isProbing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-60 whitespace-nowrap"
            >
              {isProbing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Activity className="w-3.5 h-3.5" />
              )}
              <span>Probe Connection</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60 hover:text-[#efdaab] whitespace-nowrap"
              title={
                isAuthenticated
                  ? 'Save non-secret VPS node profile to Firestore'
                  : 'Sign in to persist VPS node profile across sessions'
              }
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Node</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-2">
            <label className="block text-xs text-[#939ba9] mb-1">Protocol</label>
            <select
              value={vpsProfile.protocol}
              onChange={(e) =>
                onUpdateProfile({
                  ...vpsProfile,
                  protocol: e.target.value === 'http' ? 'http' : 'https',
                })
              }
              className="w-full h-9 px-2.5 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
            >
              <option value="https">https://</option>
              <option value="http">http://</option>
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs text-[#939ba9] mb-1">
              {vpsProfile.networkRoute === 'tailscale'
                ? 'Tailscale Host / MagicDNS'
                : 'Public VPS Domain or IP'}
            </label>
            <input
              type="text"
              value={
                vpsProfile.networkRoute === 'tailscale'
                  ? vpsProfile.tailscaleHost
                  : vpsProfile.publicHost
              }
              onChange={(e) =>
                onUpdateProfile(
                  vpsProfile.networkRoute === 'tailscale'
                    ? { ...vpsProfile, tailscaleHost: e.target.value }
                    : { ...vpsProfile, publicHost: e.target.value }
                )
              }
              placeholder={
                vpsProfile.networkRoute === 'tailscale'
                  ? 'camelot-vps.tailnet.ts.net'
                  : 'hermes.your-vps.example.com'
              }
              className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs text-[#939ba9] mb-1">Gateway Port</label>
            <input
              type="number"
              min={1}
              max={65535}
              value={vpsProfile.gatewayPort}
              onChange={(e) =>
                onUpdateProfile({
                  ...vpsProfile,
                  gatewayPort: Number(e.target.value) || 8642,
                })
              }
              className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono tabular-nums text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs text-[#939ba9] mb-1">
              Session Bearer Token {hasServerApiKey ? '(Server HERMES_API_KEY active)' : '(Memory-only)'}
            </label>
            <div className="relative">
              <input
                type={showToken ? 'text' : 'password'}
                value={hermesToken}
                onChange={(e) => onHermesTokenChange(e.target.value)}
                placeholder={
                  hasServerApiKey
                    ? 'Using server HERMES_API_KEY automatically'
                    : 'Optional Bearer token (never saved to storage)'
                }
                className="w-full h-9 pl-3 pr-9 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#939ba9] hover:text-[#f0eee8]"
                title={showToken ? 'Hide token' : 'Show token'}
              >
                {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Live Probe Status Line */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
          <div className="flex items-center gap-2 text-[#939ba9] font-mono">
            {probeResult ? (
              <>
                <span
                  className={`w-2 h-2 rounded-full ${
                    probeResult.reachable ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                />
                <span className={probeResult.reachable ? 'text-emerald-400' : 'text-red-400'}>
                  {probeResult.reachable ? 'Reachable' : 'Unreachable'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-md">{probeResult.endpoint}</span>
                {probeResult.latencyMs !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{probeResult.latencyMs} ms</span>
                  </>
                )}
              </>
            ) : (
              <span>
                Target Gateway: {gatewayBaseUrl || 'Enter a public or Tailscale VPS host'}
              </span>
            )}
          </div>
          <span className="text-[#939ba9]">
            Server proxy enforces HTTPS/HTTP outbound validation and blocks private metadata ranges
          </span>
        </div>
      </div>

      {/* Sub-view Segmented Control */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="inline-flex items-center p-0.5 rounded-md bg-[#0d1117] border border-white/10">
          <button
            type="button"
            onClick={() => setSubTab('console')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
              subTab === 'console'
                ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                : 'text-[#939ba9] hover:text-[#f0eee8]'
            }`}
          >
            Agent Console
          </button>
          <button
            type="button"
            onClick={() => setSubTab('ssh')}
            title={
              sshSessionState === 'connected'
                ? `SSH session online (${monitoredSshHost}:${monitoredSshPort})`
                : sshSocketProbe.status === 'online'
                ? `SSH socket online (${monitoredSshHost}:${monitoredSshPort}${
                    sshSocketProbe.latencyMs !== undefined ? ` · ${sshSocketProbe.latencyMs} ms` : ''
                  }${sshSocketProbe.banner ? ` · ${sshSocketProbe.banner}` : ''})`
                : sshSocketProbe.error || 'SSH socket offline'
            }
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
              subTab === 'ssh'
                ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                : 'text-[#939ba9] hover:text-[#f0eee8]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>SSH Terminal</span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono">
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full ${
                  isSshOnline
                    ? 'bg-emerald-400'
                    : isSshPending
                    ? 'bg-[#d0b27a] animate-pulse'
                    : 'bg-red-400/80'
                }`}
              />
              <span
                className={
                  isSshOnline
                    ? 'text-emerald-400'
                    : isSshPending
                    ? 'text-[#efdaab]'
                    : 'text-[#939ba9]'
                }
              >
                {isSshOnline ? 'Online' : isSshPending ? 'Checking' : 'Offline'}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('notebooklm')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
              subTab === 'notebooklm'
                ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                : 'text-[#939ba9] hover:text-[#f0eee8]'
            }`}
          >
            <Plug className="w-3.5 h-3.5" />
            <span>NotebookLM MCP</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('embedded')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
              subTab === 'embedded'
                ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                : 'text-[#939ba9] hover:text-[#f0eee8]'
            }`}
          >
            Embedded UI
          </button>
          <button
            type="button"
            onClick={() => setSubTab('gateway')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
              subTab === 'gateway'
                ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                : 'text-[#939ba9] hover:text-[#f0eee8]'
            }`}
          >
            Gateway & Omarchy
          </button>
        </div>

        {subTab === 'console' && (
          <div className="flex items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-2 text-[#939ba9] cursor-pointer">
              <input
                type="checkbox"
                checked={injectPersonaContext}
                onChange={(e) => setInjectPersonaContext(e.target.checked)}
                className="accent-[#d0b27a]"
              />
              <span>Inject {selectedPersona.name} & Mood Context</span>
            </label>
          </div>
        )}
      </div>

      {/* Sub-Tab 1: Live Agent Console */}
      {subTab === 'console' && (
        <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden flex flex-col">
          {/* Model Bar */}
          <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#080b10]/60">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-[#939ba9]">Model</span>
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="h-8 px-2.5 rounded bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8]"
              >
                {(probeResult?.models?.length
                  ? probeResult.models
                  : ['hermes-agent', 'qwen2.5:14b', 'gemma2:9b', 'deepseek-r1:14b']
                ).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                placeholder="Or override model ID..."
                className="h-8 px-2.5 rounded bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] placeholder:text-[#939ba9]/60 w-44"
              />
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                className="text-xs text-[#939ba9] hover:text-[#f0eee8]"
              >
                Clear Conversation
              </button>
            )}
          </div>

          {/* Messages Feed */}
          <div className="p-5 min-h-[300px] max-h-[420px] overflow-y-auto space-y-4">
            {messages.length === 0 ? (
              <div className="py-10 text-center space-y-4">
                <Server className="w-6 h-6 text-[#d0b27a] mx-auto" />
                <div className="text-sm font-medium text-[#f0eee8]">
                  Hermes Agent OpenAI-Compatible Console
                </div>
                <p className="text-xs text-[#939ba9] max-w-md mx-auto">
                  Enter your VPS host above and dispatch prompts directly through the server-side
                  gateway proxy.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {QUICK_PROMPTS.map((qp, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setPromptInput(qp)}
                      className="px-3 py-1.5 rounded-md text-xs bg-[#080b10] border border-white/10 text-[#939ba9] hover:text-[#efdaab] hover:border-[#d0b27a]/40 transition-colors text-left max-w-xs truncate"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-3.5 rounded-md border text-xs space-y-1.5 ${
                    msg.role === 'user'
                      ? 'bg-[#d0b27a]/8 border-[#d0b27a]/30 ml-8'
                      : msg.role === 'system'
                      ? 'bg-red-500/10 border-red-500/30 text-red-300'
                      : 'bg-[#080b10] border-white/10 mr-8'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#939ba9]">
                    <span>
                      {msg.role === 'user'
                        ? `Operator (${selectedPersona.name})`
                        : msg.role === 'system'
                        ? 'Gateway Diagnostic'
                        : `Hermes · ${msg.model || effectiveModel}`}
                    </span>
                    <div className="flex items-center gap-2">
                      {msg.latencyMs !== undefined && (
                        <span className="tabular-nums">{msg.latencyMs} ms</span>
                      )}
                      {msg.receiptId && <span>{msg.receiptId}</span>}
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.content, msg.id)}
                        className="hover:text-[#f0eee8]"
                        title="Copy message"
                      >
                        {copiedSnippet === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="text-sm text-[#f0eee8] whitespace-pre-wrap leading-relaxed">
                    {msg.content}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Prompt Composer */}
          <form
            onSubmit={handleSendChat}
            className="p-3 border-t border-white/10 bg-[#080b10] flex items-center gap-2"
          >
            <input
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              placeholder="Send a prompt to your remote Hermes Agent VPS..."
              className="flex-1 h-10 px-3 rounded-md bg-[#0d1117] border border-white/10 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/70 focus:outline-none focus:border-[#d0b27a]"
            />
            <button
              type="submit"
              disabled={isSending}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isSending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>Send Prompt</span>
            </button>
          </form>
        </div>
      )}

      {/* Sub-Tab 2: Direct VPS SSH Terminal (Xterm.js) */}
      {subTab === 'ssh' && (
        <HermesSshTerminal
          vpsProfile={vpsProfile}
          vpsNodes={vpsNodes}
          onSelectVpsNode={onUpdateProfile}
          sshConfig={sshConfig}
          socketStatus={sshSocketProbe}
          onRecheckSocket={checkSshSocket}
          onSessionStateChange={setSshSessionState}
          onTargetChange={setSshTargetOverride}
          isAuthenticated={isAuthenticated}
        />
      )}

      {/* Sub-Tab 3: NotebookLM MCP & notebooklm.py Bridge */}
      {subTab === 'notebooklm' && (
        <NotebookLmMcpBridge
          persona={selectedPersona}
          vpsProfile={vpsProfile}
          hasServerSshKey={sshConfig?.hasServerSshKey}
          defaultSshUser={sshConfig?.defaultSshUser}
          defaultSshPort={sshConfig?.defaultSshPort}
        />
      )}

      {/* Sub-Tab 4: Validated Embedded Hermes UI */}
      {subTab === 'embedded' && (
        <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-[#939ba9] truncate">
              {safeIframeUrl || 'No valid HTTP/HTTPS Hermes UI URL configured'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!safeIframeUrl}
                onClick={() => setIframeNonce((n) => n + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8] disabled:opacity-40"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reload</span>
              </button>
              <button
                type="button"
                disabled={!safeIframeUrl}
                onClick={() => setIsIframeExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8] disabled:opacity-40"
              >
                {isIframeExpanded ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
                <span>{isIframeExpanded ? 'Standard' : 'Expand'}</span>
              </button>
              {safeIframeUrl && (
                <a
                  href={safeIframeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#d0b27a]/40 text-[#efdaab] hover:bg-[#d0b27a]/10"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open External</span>
                </a>
              )}
            </div>
          </div>

          {safeIframeUrl ? (
            <iframe
              key={`${safeIframeUrl}-${iframeNonce}`}
              src={safeIframeUrl}
              title="Hermes Agent Remote Interface"
              sandbox="allow-scripts allow-same-origin allow-forms"
              referrerPolicy="no-referrer"
              className={`w-full bg-[#080b10] border-0 ${
                isIframeExpanded ? 'h-[72vh]' : 'h-[480px]'
              }`}
            />
          ) : (
            <div className="p-12 text-center space-y-2.5">
              <div className="text-sm font-medium text-[#f0eee8]">
                Configure a Hermes VPS Host to Mount Embedded UI
              </div>
              <p className="text-xs text-[#939ba9] max-w-md mx-auto">
                Enter your public HTTPS domain or Tailscale MagicDNS hostname in the connection bar
                above. Only validated HTTP and HTTPS endpoints can be rendered in the embedded
                viewport.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Sub-Tab 3: Gateway Snippets & Omarchy Bridge */}
      {subTab === 'gateway' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-xs">
                <span className="font-medium text-[#f0eee8]">cURL Gateway Request</span>
                <button
                  type="button"
                  onClick={() => handleCopy(curlSnippet, 'curl')}
                  className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#efdaab]"
                >
                  {copiedSnippet === 'curl' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copy</span>
                </button>
              </div>
              <pre className="p-4 text-xs font-mono text-[#f0eee8]/90 overflow-x-auto leading-relaxed">
                {curlSnippet}
              </pre>
            </div>

            <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-xs">
                <span className="font-medium text-[#f0eee8]">Python OpenAI SDK Client</span>
                <button
                  type="button"
                  onClick={() => handleCopy(pythonSnippet, 'python')}
                  className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#efdaab]"
                >
                  {copiedSnippet === 'python' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copy</span>
                </button>
              </div>
              <pre className="p-4 text-xs font-mono text-[#f0eee8]/90 overflow-x-auto leading-relaxed">
                {pythonSnippet}
              </pre>
            </div>
          </div>

          <div className="lg:col-span-5 p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-4">
            <div>
              <h3 className="font-serif text-lg font-medium text-[#f0eee8]">
                Omarchy Cartridge Bridge
              </h3>
              <p className="text-xs text-[#939ba9] mt-1 leading-relaxed">
                Headless container profile for running the Hermes VPS adapter under Camelot-OS 8GB
                memory scarcity bounds.
              </p>
            </div>

            <div className="divide-y divide-white/10 border-t border-b border-white/10 text-xs">
              <div className="py-2.5 flex justify-between">
                <span className="text-[#939ba9]">Cartridge ID</span>
                <span className="font-mono text-[#efdaab]">omarchy-vps-hermes-v1</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#939ba9]">Memory Containment Ceiling</span>
                <span className="font-mono tabular-nums text-[#f0eee8]">8.0 GB</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#939ba9]">Active Host RAM</span>
                <span className="font-mono tabular-nums text-[#f0eee8]">
                  {hostProfile
                    ? `${hostProfile.availableRamGb} GB free / ${hostProfile.systemRamGb} GB`
                    : 'Profiling host...'}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#939ba9]">Host CPU Cores</span>
                <span className="font-mono tabular-nums text-[#f0eee8]">
                  {hostProfile ? `${hostProfile.cores} logical cores` : '—'}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#939ba9]">Gateway Port</span>
                <span className="font-mono tabular-nums text-[#f0eee8]">
                  :{vpsProfile.gatewayPort}
                </span>
              </div>
            </div>

            <p className="text-xs text-[#939ba9] leading-relaxed">
              Set <code className="font-mono text-[#f0eee8]">HERMES_VPS_URL</code> and{' '}
              <code className="font-mono text-[#f0eee8]">HERMES_API_KEY</code> in your server
              environment variables to auto-bind every Camelot Hub screen without entering tokens
              manually.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
