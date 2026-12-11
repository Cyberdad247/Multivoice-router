import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plug,
  Play,
  Copy,
  Check,
  RefreshCw,
  Terminal,
  Code2,
  Eye,
  EyeOff,
  Loader2,
  Database,
  Server,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona } from '../../types/persona';
import { VpsConnectionProfile } from '../../types/ecosystem';
import { ragService } from '../../services/rag-service';

interface NotebookLmRuntimeStatus {
  mcpConfigured: boolean;
  defaultMcpUrl: string | null;
  hasServerMcpToken: boolean;
  pythonVersion: string | null;
  notebooklmPyInstalled: boolean;
  notebooklmPyVersion: string | null;
  cliBinary: string | null;
  storageStateConfigured: boolean;
}

interface DiscoveredMcpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, any>;
}

interface NotebookLmMcpBridgeProps {
  persona?: Persona;
  vpsProfile?: VpsConnectionProfile;
  hasServerSshKey?: boolean;
  defaultSshUser?: string;
  defaultSshPort?: number;
  onIngestedToRag?: () => void;
}

type BridgeMode = 'mcp' | 'python';
type PyAction =
  | 'list_notebooks'
  | 'create_notebook'
  | 'list_sources'
  | 'add_url_source'
  | 'ask_notebook'
  | 'generate_audio';

const PRESET_MCP_TOOLS: { name: string; description: string; sampleArgs: Record<string, any> }[] = [
  {
    name: 'notebook_list',
    description: 'List notebooks in your NotebookLM library',
    sampleArgs: {},
  },
  {
    name: 'notebook_create',
    description: 'Create a new NotebookLM notebook',
    sampleArgs: { title: 'Camelot Sovereign Briefing' },
  },
  {
    name: 'notebook_query',
    description: 'Ask a grounded RAG question against a NotebookLM notebook',
    sampleArgs: { notebook_id: '', query: 'Summarize the key architectural decisions and open risks.' },
  },
  {
    name: 'source_add',
    description: 'Ingest a URL or document source into a notebook',
    sampleArgs: { notebook_id: '', url: 'https://example.com/briefing' },
  },
  {
    name: 'audio_overview_create',
    description: 'Trigger an Audio Overview (podcast) generation',
    sampleArgs: { notebook_id: '', format: 'deep_dive', confirm: true },
  },
];

const PY_ACTIONS: { id: PyAction; label: string; description: string }[] = [
  { id: 'list_notebooks', label: 'List Notebooks', description: 'Fetch all notebooks from storage session' },
  { id: 'create_notebook', label: 'Create Notebook', description: 'Create a new notebook container' },
  { id: 'list_sources', label: 'List Sources', description: 'Inspect indexed sources inside a notebook' },
  { id: 'add_url_source', label: 'Add URL Source', description: 'Ingest a webpage or YouTube URL' },
  { id: 'ask_notebook', label: 'Ask Notebook (RAG)', description: 'Query citations from notebook sources' },
  { id: 'generate_audio', label: 'Generate Audio Overview', description: 'Start a NotebookLM Audio Overview task' },
];

function extractCleanVpsHost(profile?: VpsConnectionProfile): string {
  if (!profile) return '';
  const raw =
    profile.networkRoute === 'tailscale'
      ? profile.tailscaleHost || profile.publicHost
      : profile.publicHost || profile.tailscaleHost;
  return (raw || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '');
}

function buildPythonSnippet(params: {
  action: PyAction;
  notebookId: string;
  title: string;
  url: string;
  question: string;
  instructions: string;
}): string {
  const nbId = params.notebookId || '<NOTEBOOK_ID>';
  const title = (params.title || 'Camelot Research Notebook').replace(/"/g, '\\"');
  const url = (params.url || 'https://example.com/spec').replace(/"/g, '\\"');
  const question = (params.question || 'Summarize the key findings with citations.').replace(/"/g, '\\"');
  const instructions = (params.instructions || 'Focus on architecture and security tradeoffs.').replace(/"/g, '\\"');

  let body = '';
  switch (params.action) {
    case 'list_notebooks':
      body = `        notebooks = await client.notebooks.list()\n        for nb in notebooks:\n            print(nb.id, nb.title)`;
      break;
    case 'create_notebook':
      body = `        nb = await client.notebooks.create("${title}")\n        print("Created:", nb.id, nb.title)`;
      break;
    case 'list_sources':
      body = `        sources = await client.sources.list("${nbId}")\n        for src in sources:\n            print(src.id, src.title)`;
      break;
    case 'add_url_source':
      body = `        src = await client.sources.add_url("${nbId}", "${url}", wait=True)\n        print("Added source:", src.id, src.title)`;
      break;
    case 'ask_notebook':
      body = `        result = await client.chat.ask("${nbId}", "${question}")\n        print(result.answer)`;
      break;
    case 'generate_audio':
      body = `        status = await client.artifacts.generate_audio(\n            "${nbId}",\n            instructions="${instructions}",\n        )\n        print("Audio task:", status.task_id)`;
      break;
  }

  return `import asyncio
from notebooklm import NotebookLMClient

async def main():
    async with await NotebookLMClient.from_storage() as client:
${body}

if __name__ == "__main__":
    asyncio.run(main())`;
}

function buildCliSnippet(params: {
  action: PyAction;
  notebookId: string;
  title: string;
  url: string;
  question: string;
  instructions: string;
}): string {
  const nbId = params.notebookId || '<NOTEBOOK_ID>';
  const q = (s: string) => JSON.stringify(s);
  switch (params.action) {
    case 'list_notebooks':
      return `notebooklm list`;
    case 'create_notebook':
      return `notebooklm create ${q(params.title || 'Camelot Research Notebook')}`;
    case 'list_sources':
      return `notebooklm source list --notebook ${q(nbId)}`;
    case 'add_url_source':
      return `notebooklm source add ${q(params.url || 'https://example.com/spec')} --notebook ${q(nbId)}`;
    case 'ask_notebook':
      return `notebooklm ask ${q(params.question || 'Summarize the key findings.')} --notebook ${q(nbId)}`;
    case 'generate_audio':
      return `notebooklm generate audio ${q(params.instructions || 'Deep dive overview')} --notebook ${q(nbId)}`;
  }
}

export function NotebookLmMcpBridge({
  persona,
  vpsProfile,
  hasServerSshKey = false,
  defaultSshUser = 'root',
  defaultSshPort = 22,
  onIngestedToRag,
}: NotebookLmMcpBridgeProps) {
  const [mode, setMode] = useState<BridgeMode>('mcp');
  const [runtimeStatus, setRuntimeStatus] = useState<NotebookLmRuntimeStatus | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);

  // MCP State
  const suggestedMcpUrl = useMemo(() => {
    if (runtimeStatus?.defaultMcpUrl) return runtimeStatus.defaultMcpUrl;
    const host = extractCleanVpsHost(vpsProfile);
    if (!host) return '';
    return `${vpsProfile?.protocol || 'https'}://${host}:8484/mcp`;
  }, [runtimeStatus?.defaultMcpUrl, vpsProfile]);

  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpToken, setMcpToken] = useState('');
  const [showMcpToken, setShowMcpToken] = useState(false);
  const [mcpSessionId, setMcpSessionId] = useState<string | null>(null);
  const [mcpConnected, setMcpConnected] = useState(false);
  const [mcpServerLabel, setMcpServerLabel] = useState<string | null>(null);
  const [mcpTools, setMcpTools] = useState<DiscoveredMcpTool[]>([]);
  const [isConnectingMcp, setIsConnectingMcp] = useState(false);

  const [selectedToolName, setSelectedToolName] = useState('notebook_list');
  const [toolArgsJson, setToolArgsJson] = useState('{}');
  const [isCallingTool, setIsCallingTool] = useState(false);
  const [mcpOutput, setMcpOutput] = useState<string | null>(null);
  const [mcpLatencyMs, setMcpLatencyMs] = useState<number | null>(null);
  const [mcpError, setMcpError] = useState<string | null>(null);

  // notebooklm-py State
  const [pyAction, setPyAction] = useState<PyAction>('list_notebooks');
  const [pyNotebookId, setPyNotebookId] = useState(persona?.notebookConfig?.id || '');
  const [pyTitle, setPyTitle] = useState(persona ? `${persona.name} Research Vault` : 'Camelot Research Vault');
  const [pyUrl, setPyUrl] = useState('');
  const [pyQuestion, setPyQuestion] = useState('');
  const [pyInstructions, setPyInstructions] = useState('Highlight strategic decisions, architecture, and key citations.');
  const [pyTarget, setPyTarget] = useState<'local' | 'vps-ssh'>('local');

  // Optional VPS SSH creds for remote notebooklm-py execution (memory-only)
  const [sshHost, setSshHost] = useState(() => extractCleanVpsHost(vpsProfile));
  const [sshPort, setSshPort] = useState(defaultSshPort);
  const [sshUser, setSshUser] = useState(defaultSshUser);
  const [sshAuthMethod, setSshAuthMethod] = useState<'password' | 'serverKey'>(
    hasServerSshKey ? 'serverKey' : 'password'
  );
  const [sshPassword, setSshPassword] = useState('');
  const [showSshPassword, setShowSshPassword] = useState(false);

  const [isRunningPy, setIsRunningPy] = useState(false);
  const [pyOutput, setPyOutput] = useState<string | null>(null);
  const [pyError, setPyError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadRuntimeStatus = useCallback(async () => {
    setIsLoadingStatus(true);
    try {
      const res = await fetch('/api/notebooklm/status');
      if (res.ok) {
        const data: NotebookLmRuntimeStatus = await res.json();
        setRuntimeStatus(data);
        if (!data.notebooklmPyInstalled && extractCleanVpsHost(vpsProfile)) {
          setPyTarget('vps-ssh');
        }
      }
    } catch {
      // ignore transient errors
    } finally {
      setIsLoadingStatus(false);
    }
  }, [vpsProfile]);

  useEffect(() => {
    loadRuntimeStatus();
  }, [loadRuntimeStatus]);

  useEffect(() => {
    if (!mcpUrl && suggestedMcpUrl) {
      setMcpUrl(suggestedMcpUrl);
    }
  }, [suggestedMcpUrl, mcpUrl]);

  useEffect(() => {
    const cleanHost = extractCleanVpsHost(vpsProfile);
    if (cleanHost && !sshHost) {
      setSshHost(cleanHost);
    }
  }, [vpsProfile, sshHost]);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    toast.success('Copied to clipboard.');
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleConnectMcp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const targetUrl = mcpUrl.trim();
    if (!targetUrl) {
      toast.error('Enter your NotebookLM MCP HTTP endpoint URL first.');
      return;
    }

    setIsConnectingMcp(true);
    setMcpError(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (mcpToken.trim()) {
        headers['x-notebooklm-mcp-token'] = mcpToken.trim();
      }
      const res = await fetch('/api/notebooklm/mcp/connect', {
        method: 'POST',
        headers,
        body: JSON.stringify({ mcpUrl: targetUrl }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data?.error || `MCP handshake failed (HTTP ${res.status})`);
      }

      setMcpConnected(true);
      setMcpSessionId(data.sessionId || null);
      setMcpLatencyMs(data.latencyMs ?? null);
      const serverLabel = data.serverInfo?.name
        ? `${data.serverInfo.name}${data.serverInfo.version ? ` v${data.serverInfo.version}` : ''}`
        : 'NotebookLM MCP';
      setMcpServerLabel(serverLabel);

      const discovered: DiscoveredMcpTool[] = Array.isArray(data.tools) ? data.tools : [];
      setMcpTools(discovered);
      if (discovered.length > 0) {
        setSelectedToolName(discovered[0].name);
      }
      toast.success(`Connected to ${serverLabel} (${discovered.length} tools discovered).`);
    } catch (err: any) {
      setMcpConnected(false);
      setMcpError(err?.message || 'Could not connect to NotebookLM MCP server.');
      toast.error(err?.message || 'NotebookLM MCP connection failed.');
    } finally {
      setIsConnectingMcp(false);
    }
  };

  const handleSelectMcpTool = (name: string) => {
    setSelectedToolName(name);
    const preset = PRESET_MCP_TOOLS.find((t) => t.name === name);
    if (preset) {
      const args = { ...preset.sampleArgs };
      if ('notebook_id' in args && pyNotebookId) {
        args.notebook_id = pyNotebookId;
      }
      setToolArgsJson(JSON.stringify(args, null, 2));
      return;
    }
    const discovered = mcpTools.find((t) => t.name === name);
    const props = discovered?.inputSchema?.properties;
    if (props && typeof props === 'object') {
      const skeleton: Record<string, any> = {};
      for (const [k, schema] of Object.entries<any>(props)) {
        skeleton[k] =
          k.includes('notebook') && pyNotebookId
            ? pyNotebookId
            : schema?.type === 'boolean'
            ? false
            : schema?.type === 'number'
            ? 0
            : '';
      }
      setToolArgsJson(JSON.stringify(skeleton, null, 2));
    } else {
      setToolArgsJson('{}');
    }
  };

  const handleCallMcpTool = async () => {
    const targetUrl = mcpUrl.trim();
    if (!targetUrl) {
      toast.error('Enter your NotebookLM MCP endpoint URL first.');
      return;
    }

    let parsedArgs: Record<string, any> = {};
    try {
      parsedArgs = toolArgsJson.trim() ? JSON.parse(toolArgsJson) : {};
    } catch {
      toast.error('Tool arguments must be valid JSON.');
      return;
    }

    setIsCallingTool(true);
    setMcpError(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (mcpToken.trim()) {
        headers['x-notebooklm-mcp-token'] = mcpToken.trim();
      }
      const res = await fetch('/api/notebooklm/mcp/call', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mcpUrl: targetUrl,
          toolName: selectedToolName,
          arguments: parsedArgs,
          sessionId: mcpSessionId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data?.error || `MCP tool call failed (HTTP ${res.status})`);
      }

      if (data.sessionId) setMcpSessionId(data.sessionId);
      setMcpLatencyMs(data.latencyMs ?? null);
      setMcpOutput(JSON.stringify(data.result, null, 2));
      toast.success(`Executed MCP tool "${selectedToolName}" (${data.latencyMs ?? 0} ms).`);
    } catch (err: any) {
      setMcpError(err?.message || 'MCP tool call failed.');
      toast.error(err?.message || 'MCP tool call failed.');
    } finally {
      setIsCallingTool(false);
    }
  };

  const handleRunPythonAction = async () => {
    setIsRunningPy(true);
    setPyError(null);
    setPyOutput(null);

    try {
      const body: Record<string, any> = {
        action: pyAction,
        target: pyTarget,
        notebookId: pyNotebookId.trim(),
        title: pyTitle.trim(),
        url: pyUrl.trim(),
        question: pyQuestion.trim(),
        instructions: pyInstructions.trim(),
      };

      if (pyTarget === 'vps-ssh') {
        body.ssh = {
          host: sshHost.trim(),
          port: Number(sshPort) || 22,
          username: sshUser.trim(),
          authMethod: sshAuthMethod,
          password: sshAuthMethod === 'password' ? sshPassword : undefined,
        };
      }

      const res = await fetch('/api/notebooklm/py/exec', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data?.error || `Execution failed (HTTP ${res.status})`);
      }

      setPyOutput(JSON.stringify(data.data ?? data, null, 2));
      toast.success(`notebooklm-py "${pyAction}" completed (${data.latencyMs ?? 0} ms).`);
    } catch (err: any) {
      setPyError(err?.message || 'notebooklm-py execution failed.');
      toast.error(err?.message || 'notebooklm-py execution failed.');
    } finally {
      setIsRunningPy(false);
    }
  };

  const handleIngestOutputToRag = async (content: string, sourceLabel: string) => {
    if (!persona || !content.trim()) return;
    try {
      await ragService.addMemoryToCloudBrain(persona, {
        title: `NotebookLM ${sourceLabel}`,
        content: content.slice(0, 6000),
        category: 'cloudbrain',
        tags: ['notebooklm', sourceLabel.toLowerCase().replace(/\s+/g, '_')],
      });
      onIngestedToRag?.();
      toast.success(`Saved output into ${persona.name}'s RAG memory bank.`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not ingest into RAG memory.');
    }
  };

  const pythonSnippet = useMemo(
    () =>
      buildPythonSnippet({
        action: pyAction,
        notebookId: pyNotebookId,
        title: pyTitle,
        url: pyUrl,
        question: pyQuestion,
        instructions: pyInstructions,
      }),
    [pyAction, pyNotebookId, pyTitle, pyUrl, pyQuestion, pyInstructions]
  );

  const cliSnippet = useMemo(
    () =>
      buildCliSnippet({
        action: pyAction,
        notebookId: pyNotebookId,
        title: pyTitle,
        url: pyUrl,
        question: pyQuestion,
        instructions: pyInstructions,
      }),
    [pyAction, pyNotebookId, pyTitle, pyUrl, pyQuestion, pyInstructions]
  );

  const mcpClientConfigSnippet = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            notebooklm: mcpUrl.trim()
              ? {
                  type: 'streamable-http',
                  url: mcpUrl.trim(),
                }
              : {
                  command: 'uvx',
                  args: ['--from', 'notebooklm-mcp-cli', 'notebooklm-mcp'],
                },
          },
        },
        null,
        2
      ),
    [mcpUrl]
  );

  const availableToolOptions = mcpTools.length > 0
    ? mcpTools
    : PRESET_MCP_TOOLS.map((t) => ({ name: t.name, description: t.description }));

  return (
    <div className="space-y-4">
      {/* Header & Runtime Diagnostics */}
      <div className="p-4 rounded-lg bg-[#0d1117] border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-medium text-[#f0eee8]">
              NotebookLM MCP &amp; notebooklm-py Bridge
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#939ba9]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    mcpConnected ? 'bg-emerald-400' : 'bg-white/25'
                  }`}
                />
                <span className={mcpConnected ? 'text-emerald-400' : 'text-[#939ba9]'}>
                  MCP: {mcpConnected ? `${mcpServerLabel} (${mcpTools.length} tools)` : 'Disconnected'}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Python: {runtimeStatus?.pythonVersion || 'Checking...'}
              </span>
              <span aria-hidden="true">·</span>
              <span className={runtimeStatus?.notebooklmPyInstalled ? 'text-emerald-400' : 'text-[#efdaab]'}>
                notebooklm-py:{' '}
                {runtimeStatus?.notebooklmPyInstalled
                  ? runtimeStatus.notebooklmPyVersion || 'Installed'
                  : 'Remote / VPS mode'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-md bg-[#080b10] border border-white/10">
              <button
                type="button"
                onClick={() => setMode('mcp')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  mode === 'mcp'
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                <Plug className="w-3.5 h-3.5" />
                <span>NotebookLM MCP</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('python')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  mode === 'python'
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>notebooklm.py</span>
              </button>
            </div>
            <button
              type="button"
              onClick={loadRuntimeStatus}
              disabled={isLoadingStatus}
              className="p-2 rounded-md border border-white/10 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/25 transition-colors"
              title="Refresh runtime status"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStatus ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* MODE 1: NotebookLM MCP (JSON-RPC 2.0 Streamable HTTP) */}
      {mode === 'mcp' && (
        <div className="space-y-4">
          <form
            onSubmit={handleConnectMcp}
            className="p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-6">
                <label className="block text-xs text-[#939ba9] mb-1">
                  NotebookLM MCP Endpoint (Streamable HTTP / JSON-RPC 2.0)
                </label>
                <input
                  type="text"
                  value={mcpUrl}
                  onChange={(e) => setMcpUrl(e.target.value)}
                  placeholder="https://your-vps.example.com:8484/mcp"
                  className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
                />
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs text-[#939ba9] mb-1">
                  Bearer Token{' '}
                  {runtimeStatus?.hasServerMcpToken ? '(Server token active)' : '(Memory-only)'}
                </label>
                <div className="relative">
                  <input
                    type={showMcpToken ? 'text' : 'password'}
                    value={mcpToken}
                    onChange={(e) => setMcpToken(e.target.value)}
                    placeholder={
                      runtimeStatus?.hasServerMcpToken
                        ? 'Using NOTEBOOKLM_MCP_TOKEN'
                        : 'Optional MCP bearer token'
                    }
                    className="w-full h-9 pl-3 pr-9 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMcpToken((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#939ba9] hover:text-[#f0eee8]"
                  >
                    {showMcpToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={isConnectingMcp}
                  className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-60 whitespace-nowrap"
                >
                  {isConnectingMcp ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plug className="w-3.5 h-3.5" />
                  )}
                  <span>Connect</span>
                </button>
              </div>
            </div>

            {mcpError && (
              <div className="text-xs text-red-400 font-mono bg-red-500/10 border border-red-500/25 rounded px-3 py-2">
                {mcpError}
              </div>
            )}
          </form>

          {/* Tool Runner + MCP Setup */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#f0eee8]">
                  MCP Tool Invocation (`tools/call`)
                </span>
                {mcpLatencyMs !== null && (
                  <span className="text-xs font-mono tabular-nums text-[#939ba9]">
                    Last RTT: {mcpLatencyMs} ms
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-8">
                  <select
                    value={selectedToolName}
                    onChange={(e) => handleSelectMcpTool(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  >
                    {availableToolOptions.map((tool) => (
                      <option key={tool.name} value={tool.name}>
                        {tool.name}
                        {tool.description ? ` — ${tool.description.slice(0, 48)}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <button
                    type="button"
                    onClick={handleCallMcpTool}
                    disabled={isCallingTool}
                    className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-60 whitespace-nowrap"
                  >
                    {isCallingTool ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>Invoke Tool</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#939ba9] mb-1">JSON Arguments</label>
                <textarea
                  rows={5}
                  value={toolArgsJson}
                  onChange={(e) => setToolArgsJson(e.target.value)}
                  className="w-full p-3 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                />
              </div>

              {mcpOutput && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-emerald-400 font-mono">JSON-RPC Response</span>
                    <div className="flex items-center gap-3">
                      {persona && (
                        <button
                          type="button"
                          onClick={() => handleIngestOutputToRag(mcpOutput, `MCP ${selectedToolName}`)}
                          className="inline-flex items-center gap-1 text-[#efdaab] hover:underline"
                        >
                          <Database className="w-3 h-3" />
                          <span>Save to {persona.name} RAG</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopy(mcpOutput, 'mcp-out')}
                        className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#f0eee8]"
                      >
                        {copiedId === 'mcp-out' ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>
                  <pre className="p-3 rounded-md bg-[#06080c] border border-white/10 text-xs font-mono text-[#f0eee8]/90 max-h-60 overflow-auto leading-relaxed">
                    {mcpOutput}
                  </pre>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#f0eee8]">Start NotebookLM MCP on VPS</span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      'uv tool install notebooklm-mcp-cli && nlm login && notebooklm-mcp --transport http --host 0.0.0.0 --port 8484',
                      'mcp-vps-cmd'
                    )
                  }
                  className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#efdaab]"
                >
                  {copiedId === 'mcp-vps-cmd' ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>Copy</span>
                </button>
              </div>
              <pre className="p-3 rounded-md bg-[#080b10] border border-white/10 text-[11px] font-mono text-[#efdaab]/90 overflow-x-auto leading-relaxed">
{`uv tool install notebooklm-mcp-cli
nlm login
notebooklm-mcp --transport http --port 8484`}
              </pre>

              <div className="flex items-center justify-between text-xs pt-2 border-t border-white/10">
                <span className="font-medium text-[#f0eee8]">Client `mcp.json` Config</span>
                <button
                  type="button"
                  onClick={() => handleCopy(mcpClientConfigSnippet, 'mcp-json')}
                  className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#efdaab]"
                >
                  {copiedId === 'mcp-json' ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>Copy</span>
                </button>
              </div>
              <pre className="p-3 rounded-md bg-[#080b10] border border-white/10 text-[11px] font-mono text-[#f0eee8]/85 overflow-x-auto leading-relaxed">
                {mcpClientConfigSnippet}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: notebooklm-py SDK & CLI Bridge */}
      {mode === 'python' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#f0eee8]">
                notebooklm-py Action Runner
              </span>
              <div className="inline-flex items-center p-0.5 rounded bg-[#080b10] border border-white/10 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPyTarget('local')}
                  className={`px-2.5 py-1 rounded transition-colors ${
                    pyTarget === 'local'
                      ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  Local Server
                </button>
                <button
                  type="button"
                  onClick={() => setPyTarget('vps-ssh')}
                  className={`px-2.5 py-1 rounded transition-colors ${
                    pyTarget === 'vps-ssh'
                      ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  VPS over SSH
                </button>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#939ba9] mb-1">Action</label>
                <select
                  value={pyAction}
                  onChange={(e) => setPyAction(e.target.value as PyAction)}
                  className="w-full h-9 px-2.5 rounded-md bg-[#080b10] border border-white/10 text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                >
                  {PY_ACTIONS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label} — {a.description}
                    </option>
                  ))}
                </select>
              </div>

              {['list_sources', 'add_url_source', 'ask_notebook', 'generate_audio'].includes(pyAction) && (
                <div>
                  <label className="block text-[#939ba9] mb-1">Notebook ID</label>
                  <input
                    type="text"
                    value={pyNotebookId}
                    onChange={(e) => setPyNotebookId(e.target.value)}
                    placeholder="Notebook UUID from list_notebooks"
                    className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 font-mono text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  />
                </div>
              )}

              {pyAction === 'create_notebook' && (
                <div>
                  <label className="block text-[#939ba9] mb-1">Notebook Title</label>
                  <input
                    type="text"
                    value={pyTitle}
                    onChange={(e) => setPyTitle(e.target.value)}
                    className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  />
                </div>
              )}

              {pyAction === 'add_url_source' && (
                <div>
                  <label className="block text-[#939ba9] mb-1">Source URL (HTTP/HTTPS)</label>
                  <input
                    type="text"
                    value={pyUrl}
                    onChange={(e) => setPyUrl(e.target.value)}
                    placeholder="https://example.com/article"
                    className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 font-mono text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  />
                </div>
              )}

              {pyAction === 'ask_notebook' && (
                <div>
                  <label className="block text-[#939ba9] mb-1">Grounded Question</label>
                  <textarea
                    rows={3}
                    value={pyQuestion}
                    onChange={(e) => setPyQuestion(e.target.value)}
                    placeholder="Ask NotebookLM to synthesize across your notebook sources..."
                    className="w-full p-2.5 rounded-md bg-[#080b10] border border-white/10 text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  />
                </div>
              )}

              {pyAction === 'generate_audio' && (
                <div>
                  <label className="block text-[#939ba9] mb-1">Audio Overview Instructions</label>
                  <textarea
                    rows={2}
                    value={pyInstructions}
                    onChange={(e) => setPyInstructions(e.target.value)}
                    className="w-full p-2.5 rounded-md bg-[#080b10] border border-white/10 text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                  />
                </div>
              )}

              {pyTarget === 'vps-ssh' && (
                <div className="p-3 rounded-md bg-[#080b10] border border-white/10 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[#efdaab] font-medium">
                    <Server className="w-3.5 h-3.5" />
                    <span>Remote VPS SSH Target (Memory-Only)</span>
                  </div>
                  <div className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={sshHost}
                      onChange={(e) => setSshHost(e.target.value)}
                      placeholder="vps.example.com"
                      className="col-span-6 h-8 px-2.5 rounded bg-[#0d1117] border border-white/10 font-mono text-[#f0eee8]"
                    />
                    <input
                      type="number"
                      value={sshPort}
                      onChange={(e) => setSshPort(Number(e.target.value) || 22)}
                      className="col-span-2 h-8 px-2 rounded bg-[#0d1117] border border-white/10 font-mono tabular-nums text-[#f0eee8]"
                    />
                    <input
                      type="text"
                      value={sshUser}
                      onChange={(e) => setSshUser(e.target.value)}
                      placeholder="root"
                      className="col-span-4 h-8 px-2.5 rounded bg-[#0d1117] border border-white/10 font-mono text-[#f0eee8]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    {hasServerSshKey && (
                      <select
                        value={sshAuthMethod}
                        onChange={(e) => setSshAuthMethod(e.target.value as 'password' | 'serverKey')}
                        className="h-8 px-2 rounded bg-[#0d1117] border border-white/10 text-[#f0eee8]"
                      >
                        <option value="serverKey">Server Key</option>
                        <option value="password">Password</option>
                      </select>
                    )}
                    {sshAuthMethod === 'password' && (
                      <div className="relative flex-1">
                        <input
                          type={showSshPassword ? 'text' : 'password'}
                          value={sshPassword}
                          onChange={(e) => setSshPassword(e.target.value)}
                          placeholder="SSH password (memory-only)"
                          className="w-full h-8 pl-2.5 pr-8 rounded bg-[#0d1117] border border-white/10 font-mono text-[#f0eee8]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSshPassword((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#939ba9] hover:text-[#f0eee8]"
                        >
                          {showSshPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleRunPythonAction}
                disabled={isRunningPy}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-4 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-60"
              >
                {isRunningPy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>
                  {pyTarget === 'vps-ssh' ? 'Run notebooklm-py on VPS' : 'Run notebooklm-py Locally'}
                </span>
              </button>

              {pyError && (
                <div className="text-xs text-red-400 font-mono bg-red-500/10 border border-red-500/25 rounded px-3 py-2">
                  {pyError}
                </div>
              )}

              {pyOutput && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-emerald-400 font-mono">notebooklm-py Output</span>
                    <div className="flex items-center gap-3">
                      {persona && (
                        <button
                          type="button"
                          onClick={() => handleIngestOutputToRag(pyOutput, `py ${pyAction}`)}
                          className="inline-flex items-center gap-1 text-[#efdaab] hover:underline"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Save to {persona.name} RAG</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopy(pyOutput, 'py-out')}
                        className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#f0eee8]"
                      >
                        {copiedId === 'py-out' ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>
                  <pre className="p-3 rounded-md bg-[#06080c] border border-white/10 text-xs font-mono text-[#f0eee8]/90 max-h-56 overflow-auto">
                    {pyOutput}
                  </pre>
                </div>
              )}
            </div>
          </div>

          {/* Generated Python SDK + CLI + Install Snippets */}
          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#f0eee8]">
                  <Code2 className="w-3.5 h-3.5 text-[#d0b27a]" />
                  <span>notebooklm.py Async Client Script</span>
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(pythonSnippet, 'py-code')}
                  className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#efdaab]"
                >
                  {copiedId === 'py-code' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copy Python</span>
                </button>
              </div>
              <pre className="p-4 text-xs font-mono text-[#f0eee8]/90 overflow-x-auto leading-relaxed">
                {pythonSnippet}
              </pre>
            </div>

            <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#f0eee8]">
                  <Terminal className="w-3.5 h-3.5 text-[#d0b27a]" />
                  <span>CLI Equivalent &amp; VPS Setup</span>
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(cliSnippet, 'cli-code')}
                  className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#efdaab]"
                >
                  {copiedId === 'cli-code' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copy CLI</span>
                </button>
              </div>
              <div className="p-4 space-y-3">
                <pre className="p-3 rounded bg-[#080b10] border border-white/10 text-xs font-mono text-[#efdaab] overflow-x-auto">
                  {cliSnippet}
                </pre>
                <div className="text-[11px] text-[#939ba9] space-y-1">
                  <div>Install &amp; authenticate once on your VPS or local machine:</div>
                  <pre className="p-2.5 rounded bg-[#080b10] border border-white/10 font-mono text-[#f0eee8]/80 overflow-x-auto">
{`pip install "notebooklm-py[browser]"
playwright install chromium
notebooklm login`}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
