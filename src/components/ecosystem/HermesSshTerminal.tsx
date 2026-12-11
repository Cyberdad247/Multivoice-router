import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import {
  Plug,
  Unplug,
  Trash2,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  Eye,
  EyeOff,
  Upload,
  Loader2,
  KeyRound,
  Lock,
  Server,
  CornerDownLeft,
  RefreshCw,
  BookMarked,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DEFAULT_SSH_MACROS,
  SshCommandMacro,
  VpsConnectionProfile,
} from '../../types/ecosystem';
import { sshMacroService } from '../../lib/firestore';
import { SshMacroDrawer } from './SshMacroDrawer';

export interface HermesSshConfig {
  hasServerSshKey: boolean;
  defaultSshUser: string;
  defaultSshPort: number;
}

export type SshConnectionState = 'disconnected' | 'connecting' | 'connected';

export interface SshSocketProbeState {
  status: 'online' | 'offline' | 'checking';
  host: string;
  port: number;
  latencyMs?: number;
  banner?: string;
  error?: string;
  checkedAt?: string;
}

interface HermesSshTerminalProps {
  vpsProfile: VpsConnectionProfile;
  vpsNodes?: VpsConnectionProfile[];
  onSelectVpsNode?: (node: VpsConnectionProfile) => void;
  sshConfig?: HermesSshConfig;
  socketStatus?: SshSocketProbeState;
  onRecheckSocket?: () => void;
  onSessionStateChange?: (state: SshConnectionState) => void;
  onTargetChange?: (target: { host: string; port: number }) => void;
  isAuthenticated?: boolean;
}

type SshAuthMethod = 'password' | 'privateKey' | 'serverKey';

const QUICK_SSH_COMMANDS = [
  { label: 'Uptime & RAM', cmd: 'uptime && free -h' },
  { label: 'Hermes Status', cmd: 'systemctl status hermes --no-pager' },
  { label: 'Containers', cmd: 'docker ps --format "table {{.Names}}\\t{{.Status}}\\t{{.Ports}}"' },
  { label: 'Disk Usage', cmd: 'df -h' },
  { label: 'Open Ports', cmd: 'ss -tulpn' },
];

function extractHostFromProfile(profile: VpsConnectionProfile): string {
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

export function HermesSshTerminal({
  vpsProfile,
  vpsNodes = [],
  onSelectVpsNode,
  sshConfig,
  socketStatus,
  onRecheckSocket,
  onSessionStateChange,
  onTargetChange,
  isAuthenticated = false,
}: HermesSshTerminalProps) {
  const availableNodes = useMemo(() => {
    const map = new Map<string, VpsConnectionProfile>();
    map.set(vpsProfile.id, vpsProfile);
    for (const node of vpsNodes) {
      if (node?.id && !map.has(node.id)) {
        map.set(node.id, node);
      }
    }
    return Array.from(map.values());
  }, [vpsProfile, vpsNodes]);

  const derivedHost = useMemo(() => extractHostFromProfile(vpsProfile), [vpsProfile]);

  const [selectedNodeId, setSelectedNodeId] = useState<string>(vpsProfile.id);
  const [sshHost, setSshHost] = useState<string>(derivedHost);
  const [hostManuallyEdited, setHostManuallyEdited] = useState(false);
  const [sshPort, setSshPort] = useState<number>(sshConfig?.defaultSshPort || 22);
  const [sshUser, setSshUser] = useState<string>(sshConfig?.defaultSshUser || 'root');
  const [authMethod, setAuthMethod] = useState<SshAuthMethod>(
    sshConfig?.hasServerSshKey ? 'serverKey' : 'password'
  );
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [privateKey, setPrivateKey] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);

  const [connectionState, setConnectionState] = useState<SshConnectionState>('disconnected');
  const [connectedTarget, setConnectedTarget] = useState<string | null>(null);
  const [hostFingerprint, setHostFingerprint] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [copiedSelection, setCopiedSelection] = useState(false);
  const [isMacroDrawerOpen, setIsMacroDrawerOpen] = useState(true);
  const [customMacros, setCustomMacros] = useState<SshCommandMacro[]>([]);
  const [isLoadingMacros, setIsLoadingMacros] = useState(false);

  const allMacros = useMemo(
    () => [...customMacros, ...DEFAULT_SSH_MACROS],
    [customMacros]
  );

  const terminalContainerRef = useRef<HTMLDivElement | null>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const connectionStateRef = useRef<SshConnectionState>('disconnected');
  const keyFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    connectionStateRef.current = connectionState;
    onSessionStateChange?.(connectionState);
  }, [connectionState, onSessionStateChange]);

  useEffect(() => {
    return () => {
      onSessionStateChange?.('disconnected');
    };
  }, [onSessionStateChange]);

  // Report active SSH host/port changes back to parent tab header monitor
  useEffect(() => {
    onTargetChange?.({ host: sshHost.trim(), port: Number(sshPort) || 22 });
  }, [sshHost, sshPort, onTargetChange]);

  // Sync defaults from server config once available
  useEffect(() => {
    if (!sshConfig) return;
    if (sshConfig.hasServerSshKey) {
      setAuthMethod((prev) => (prev === 'password' && !password ? 'serverKey' : prev));
    }
    if (sshConfig.defaultSshUser && sshUser === 'root') {
      setSshUser(sshConfig.defaultSshUser);
    }
    if (sshConfig.defaultSshPort && sshPort === 22) {
      setSshPort(sshConfig.defaultSshPort);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sshConfig?.hasServerSshKey, sshConfig?.defaultSshUser, sshConfig?.defaultSshPort]);

  // Keep SSH host synced to active VPS node unless user edited manually
  useEffect(() => {
    setSelectedNodeId(vpsProfile.id);
    if (!hostManuallyEdited) {
      setSshHost(derivedHost);
    }
  }, [vpsProfile.id, derivedHost, hostManuallyEdited]);

  const writeBanner = useCallback((term: XTerm) => {
    term.writeln('\x1b[38;2;208;178;122mCamelot Hermes SSH Terminal (Xterm.js + SSH2 PTY)\x1b[0m');
    term.writeln(
      '\x1b[38;2;147;155;169mSelect an active VPS node, enter SSH credentials above, and click Connect.\x1b[0m'
    );
    term.writeln(
      '\x1b[38;2;147;155;169mCredentials stay in session memory only and outbound hosts are validated on the server.\x1b[0m'
    );
    term.writeln('');
  }, []);

  // Initialize Xterm.js instance once on mount
  useEffect(() => {
    const container = terminalContainerRef.current;
    if (!container) return;

    const term = new XTerm({
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily:
        '"JetBrains Mono", "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      fontSize: 13,
      lineHeight: 1.35,
      scrollback: 5000,
      allowProposedApi: false,
      theme: {
        background: '#06080c',
        foreground: '#f0eee8',
        cursor: '#d0b27a',
        cursorAccent: '#06080c',
        selectionBackground: 'rgba(208, 178, 122, 0.28)',
        selectionForeground: '#f0eee8',
        black: '#11161f',
        red: '#f87171',
        green: '#34d399',
        yellow: '#efdaab',
        blue: '#60a5fa',
        magenta: '#c084fc',
        cyan: '#22d3ee',
        white: '#e5e7eb',
        brightBlack: '#6b7280',
        brightRed: '#fca5a5',
        brightGreen: '#6ee7b7',
        brightYellow: '#fde68a',
        brightBlue: '#93c5fd',
        brightMagenta: '#d8b4fe',
        brightCyan: '#67e8f9',
        brightWhite: '#ffffff',
      },
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(webLinksAddon);
    term.open(container);

    const rafId = requestAnimationFrame(() => {
      try {
        fitAddon.fit();
      } catch {
        // ignore if container is temporarily hidden
      }
    });

    writeBanner(term);

    const dataDisposable = term.onData((data) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && connectionStateRef.current === 'connected') {
        ws.send(JSON.stringify({ type: 'input', data }));
      }
    });

    const resizeDisposable = term.onResize(({ cols, rows }) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && connectionStateRef.current === 'connected') {
        ws.send(JSON.stringify({ type: 'resize', cols, rows }));
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      try {
        fitAddon.fit();
      } catch {
        // ignore resize errors during collapse
      }
    });
    resizeObserver.observe(container);

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      dataDisposable.dispose();
      resizeDisposable.dispose();
      if (wsRef.current) {
        try {
          if (wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'disconnect' }));
          }
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      term.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
    };
  }, [writeBanner]);

  // Load persisted custom SSH macros when signed in
  useEffect(() => {
    if (!isAuthenticated) {
      setIsLoadingMacros(false);
      return;
    }
    let cancelled = false;
    setIsLoadingMacros(true);
    sshMacroService
      .listMacros()
      .then((rows) => {
        if (!cancelled) {
          setCustomMacros(rows);
        }
      })
      .catch(() => {
        // Fallback silently to starter macros + session state
      })
      .finally(() => {
        if (!cancelled) setIsLoadingMacros(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  // Refit terminal when expanded/collapsed height or Macro Drawer visibility changes
  useEffect(() => {
    const fastTimer = setTimeout(() => {
      try {
        fitAddonRef.current?.fit();
      } catch {
        // ignore
      }
    }, 60);
    const settleTimer = setTimeout(() => {
      try {
        fitAddonRef.current?.fit();
      } catch {
        // ignore
      }
    }, 180);
    return () => {
      clearTimeout(fastTimer);
      clearTimeout(settleTimer);
    };
  }, [isExpanded, isMacroDrawerOpen]);

  const handleNodeSelection = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    const chosen = availableNodes.find((n) => n.id === nodeId);
    if (!chosen) return;
    setHostManuallyEdited(false);
    setSshHost(extractHostFromProfile(chosen));
    onSelectVpsNode?.(chosen);
  };

  const handleDisconnect = useCallback(() => {
    const ws = wsRef.current;
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'disconnect' }));
        }
        ws.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setConnectionState('disconnected');
    setConnectedTarget(null);
  }, []);

  const handleConnect = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const trimmedHost = sshHost.trim();
    const trimmedUser = sshUser.trim();
    const portNum = Number(sshPort) || 22;

    if (!trimmedHost) {
      toast.error('Enter a VPS hostname or IP address to connect over SSH.');
      return;
    }
    if (!trimmedUser) {
      toast.error('Enter an SSH username.');
      return;
    }
    if (authMethod === 'password' && !password) {
      toast.error('Enter an SSH password or switch to Private Key authentication.');
      return;
    }
    if (authMethod === 'privateKey' && !privateKey.trim()) {
      toast.error('Paste or upload a PEM/OpenSSH private key.');
      return;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setLastError(null);
    setHostFingerprint(null);
    setConnectionState('connecting');

    const term = xtermRef.current;
    try {
      fitAddonRef.current?.fit();
    } catch {
      // ignore
    }

    const cols = term?.cols || 100;
    const rows = term?.rows || 30;

    term?.writeln(
      `\r\n\x1b[38;2;208;178;122m[SSH]\x1b[0m Opening WebSocket tunnel to ${trimmedUser}@${trimmedHost}:${portNum}...`
    );

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/ws/ssh`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      ws.send(
        JSON.stringify({
          type: 'connect',
          host: trimmedHost,
          port: portNum,
          username: trimmedUser,
          authMethod,
          password: authMethod === 'password' ? password : undefined,
          privateKey: authMethod === 'privateKey' ? privateKey : undefined,
          passphrase: authMethod === 'privateKey' && passphrase ? passphrase : undefined,
          cols,
          rows,
        })
      );
    };

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) return;
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.type === 'data' && typeof msg.data === 'string') {
          xtermRef.current?.write(msg.data);
        } else if (msg.type === 'status' && msg.status === 'connecting') {
          xtermRef.current?.writeln(
            `\x1b[38;2;147;155;169m[SSH] Resolved ${msg.host} (${msg.resolvedIp}:${msg.port}), authenticating as ${msg.username}...\x1b[0m`
          );
        } else if (msg.type === 'host_key' && msg.fingerprint) {
          setHostFingerprint(String(msg.fingerprint));
          xtermRef.current?.writeln(
            `\x1b[38;2;147;155;169m[SSH] Remote host key fingerprint: ${msg.fingerprint}\x1b[0m`
          );
        } else if (msg.type === 'connected') {
          setConnectionState('connected');
          const label = `${msg.username}@${msg.host}:${msg.port}`;
          setConnectedTarget(label);
          xtermRef.current?.writeln(
            `\x1b[38;2;52;211;153m[SSH] Interactive PTY ready (${label})\x1b[0m\r\n`
          );
          xtermRef.current?.focus();
          toast.success(`SSH connected to ${label}`);
        } else if (msg.type === 'error') {
          const errMsg = String(msg.message || 'SSH connection failed.');
          setLastError(errMsg);
          setConnectionState('disconnected');
          setConnectedTarget(null);
          xtermRef.current?.writeln(`\r\n\x1b[38;2;248;113;113m[SSH Error] ${errMsg}\x1b[0m\r\n`);
          toast.error(errMsg);
        } else if (msg.type === 'closed') {
          const reason = String(msg.reason || 'SSH session closed.');
          setConnectionState('disconnected');
          setConnectedTarget(null);
          xtermRef.current?.writeln(`\r\n\x1b[38;2;208;178;122m[SSH] ${reason}\x1b[0m\r\n`);
        }
      } catch {
        // ignore non-JSON frames
      }
    };

    ws.onerror = () => {
      if (wsRef.current !== ws) return;
      const msg = 'WebSocket SSH bridge encountered a transport error.';
      setLastError(msg);
      setConnectionState('disconnected');
      setConnectedTarget(null);
      xtermRef.current?.writeln(`\r\n\x1b[38;2;248;113;113m[SSH Error] ${msg}\x1b[0m\r\n`);
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
        if (connectionStateRef.current !== 'disconnected') {
          setConnectionState('disconnected');
          setConnectedTarget(null);
        }
      }
    };
  };

  const handleSendQuickCommand = (command: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || connectionState !== 'connected') {
      toast.info('Connect to a VPS node first to run terminal commands.');
      return;
    }
    ws.send(JSON.stringify({ type: 'input', data: `${command}\n` }));
    xtermRef.current?.focus();
  };

  const handleRunMacro = (macro: SshCommandMacro) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || connectionState !== 'connected') {
      toast.info('Connect to an active VPS node first to trigger macros.');
      return;
    }
    const normalized = macro.commands.replace(/\r\n/g, '\n').trim();
    if (!normalized) return;
    ws.send(JSON.stringify({ type: 'input', data: `${normalized}\n` }));
    xtermRef.current?.focus();
    toast.success(`Triggered "${macro.name}" on ${connectedTarget || sshHost || 'active node'}`);
  };

  const handleSaveMacro = async (
    macroInput: Omit<SshCommandMacro, 'builtIn' | 'updatedAt'>
  ) => {
    const normalized: SshCommandMacro = {
      ...macroInput,
      builtIn: false,
      updatedAt: new Date().toISOString(),
    };

    if (isAuthenticated) {
      try {
        const saved = await sshMacroService.saveMacro(normalized);
        setCustomMacros((prev) => {
          const exists = prev.some((m) => m.id === saved.id);
          return exists
            ? prev.map((m) => (m.id === saved.id ? saved : m))
            : [saved, ...prev];
        });
        toast.success(`Saved macro "${saved.name}" to your library.`);
        return;
      } catch (err: any) {
        toast.error(err?.message || 'Failed to save macro to cloud library.');
        throw err;
      }
    }

    setCustomMacros((prev) => {
      const exists = prev.some((m) => m.id === normalized.id);
      return exists
        ? prev.map((m) => (m.id === normalized.id ? normalized : m))
        : [normalized, ...prev];
    });
    toast.success(`Saved macro "${normalized.name}" for this session.`);
  };

  const handleDeleteMacro = async (macroId: string) => {
    if (isAuthenticated) {
      try {
        await sshMacroService.deleteMacro(macroId);
      } catch (err: any) {
        toast.error(err?.message || 'Failed to delete macro from cloud library.');
        return;
      }
    }
    setCustomMacros((prev) => prev.filter((m) => m.id !== macroId));
    toast.success('Deleted macro from library.');
  };

  const handleSendInterrupt = () => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || connectionState !== 'connected') return;
    ws.send(JSON.stringify({ type: 'input', data: '\x03' }));
    xtermRef.current?.focus();
  };

  const handleClearTerminal = () => {
    xtermRef.current?.clear();
    xtermRef.current?.focus();
  };

  const handleCopySelection = () => {
    const selection = xtermRef.current?.getSelection() || '';
    if (!selection) {
      toast.info('Highlight text inside the terminal to copy.');
      return;
    }
    navigator.clipboard?.writeText(selection);
    setCopiedSelection(true);
    toast.success('Copied terminal selection.');
    setTimeout(() => setCopiedSelection(false), 1500);
  };

  const handleKeyFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 64 * 1024) {
      toast.error('Key file is too large (max 64 KB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setPrivateKey(content);
      toast.success(`Loaded key "${file.name}" into session memory.`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {/* SSH Connection Form Surface */}
      <form
        onSubmit={handleConnect}
        className="p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium text-[#f0eee8]">Direct VPS SSH Session</span>
            <div className="flex items-center gap-2 text-xs font-mono text-[#939ba9]">
              <span
                className={`w-2 h-2 rounded-full ${
                  connectionState === 'connected'
                    ? 'bg-emerald-400'
                    : connectionState === 'connecting'
                    ? 'bg-[#d0b27a] animate-pulse'
                    : 'bg-white/25'
                }`}
              />
              <span
                className={
                  connectionState === 'connected'
                    ? 'text-emerald-400'
                    : connectionState === 'connecting'
                    ? 'text-[#efdaab]'
                    : 'text-[#939ba9]'
                }
              >
                {connectionState === 'connected'
                  ? `Connected · ${connectedTarget}`
                  : connectionState === 'connecting'
                  ? 'Authenticating...'
                  : 'Disconnected'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {connectionState === 'connected' || connectionState === 'connecting' ? (
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-red-500/15 border border-red-500/40 text-red-300 hover:bg-red-500/25 transition-colors whitespace-nowrap"
              >
                <Unplug className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            ) : (
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] transition-colors whitespace-nowrap"
              >
                <Plug className="w-3.5 h-3.5" />
                <span>Connect</span>
              </button>
            )}
          </div>
        </div>

        {/* Target Node, Host, Port, Username */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-3">
            <label className="block text-xs text-[#939ba9] mb-1">Active VPS Node</label>
            <select
              value={selectedNodeId}
              onChange={(e) => handleNodeSelection(e.target.value)}
              disabled={connectionState !== 'disconnected'}
              className="w-full h-9 px-2.5 rounded-md bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a] disabled:opacity-60"
            >
              {availableNodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.name} ({extractHostFromProfile(node) || 'unset'})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs text-[#939ba9] mb-1">SSH Hostname or IP</label>
            <input
              type="text"
              value={sshHost}
              onChange={(e) => {
                setHostManuallyEdited(true);
                setSshHost(e.target.value);
              }}
              disabled={connectionState !== 'disconnected'}
              placeholder="vps.your-domain.com or 100.x.y.z"
              className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a] disabled:opacity-60"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs text-[#939ba9] mb-1">SSH Port</label>
            <input
              type="number"
              min={1}
              max={65535}
              value={sshPort}
              onChange={(e) => setSshPort(Number(e.target.value) || 22)}
              disabled={connectionState !== 'disconnected'}
              className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono tabular-nums text-[#f0eee8] focus:outline-none focus:border-[#d0b27a] disabled:opacity-60"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs text-[#939ba9] mb-1">Username</label>
            <input
              type="text"
              value={sshUser}
              onChange={(e) => setSshUser(e.target.value)}
              disabled={connectionState !== 'disconnected'}
              placeholder="root"
              autoComplete="username"
              className="w-full h-9 px-3 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a] disabled:opacity-60"
            />
          </div>
        </div>

        {/* Authentication Method + Credentials */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start pt-1">
          <div className="md:col-span-4">
            <label className="block text-xs text-[#939ba9] mb-1">Authentication Method</label>
            <div className="inline-flex w-full items-center p-0.5 rounded-md bg-[#080b10] border border-white/10">
              <button
                type="button"
                disabled={connectionState !== 'disconnected'}
                onClick={() => setAuthMethod('password')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                  authMethod === 'password'
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                } disabled:opacity-60`}
              >
                <Lock className="w-3 h-3" />
                <span>Password</span>
              </button>
              <button
                type="button"
                disabled={connectionState !== 'disconnected'}
                onClick={() => setAuthMethod('privateKey')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                  authMethod === 'privateKey'
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                } disabled:opacity-60`}
              >
                <KeyRound className="w-3 h-3" />
                <span>Private Key</span>
              </button>
              {sshConfig?.hasServerSshKey && (
                <button
                  type="button"
                  disabled={connectionState !== 'disconnected'}
                  onClick={() => setAuthMethod('serverKey')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                    authMethod === 'serverKey'
                      ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  } disabled:opacity-60`}
                >
                  <Server className="w-3 h-3" />
                  <span>Server Key</span>
                </button>
              )}
            </div>
          </div>

          <div className="md:col-span-8">
            {authMethod === 'password' && (
              <div>
                <label className="block text-xs text-[#939ba9] mb-1">
                  SSH Password (memory-only, never stored)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={connectionState !== 'disconnected'}
                    placeholder="Enter VPS SSH password"
                    autoComplete="current-password"
                    className="w-full h-9 pl-3 pr-9 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a] disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#939ba9] hover:text-[#f0eee8]"
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {authMethod === 'privateKey' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-[#939ba9]">
                    PEM / OpenSSH Private Key (memory-only)
                  </label>
                  <div>
                    <input
                      ref={keyFileInputRef}
                      type="file"
                      accept=".pem,.key,.ppk,text/plain"
                      onChange={handleKeyFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={connectionState !== 'disconnected'}
                      onClick={() => keyFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 text-xs text-[#efdaab] hover:underline disabled:opacity-50"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Load Key File</span>
                    </button>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={privateKey}
                  onChange={(e) => setPrivateKey(e.target.value)}
                  disabled={connectionState !== 'disconnected'}
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                  className="w-full p-2.5 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] placeholder:text-[#939ba9]/50 focus:outline-none focus:border-[#d0b27a] disabled:opacity-60 resize-y"
                />
                <div className="relative">
                  <input
                    type={showPassphrase ? 'text' : 'password'}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    disabled={connectionState !== 'disconnected'}
                    placeholder="Optional key passphrase"
                    className="w-full h-9 pl-3 pr-9 rounded-md bg-[#080b10] border border-white/10 text-xs font-mono text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a] disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassphrase((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#939ba9] hover:text-[#f0eee8]"
                    title={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                  >
                    {showPassphrase ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {authMethod === 'serverKey' && (
              <div className="h-9 px-3 rounded-md bg-[#080b10] border border-white/10 flex items-center text-xs text-[#939ba9]">
                Authenticating with server-side <code className="font-mono text-[#efdaab] mx-1">HERMES_SSH_PRIVATE_KEY</code> without exposing key bytes to the browser.
              </div>
            )}
          </div>
        </div>

        {/* Footer metadata line */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs text-[#939ba9]">
          <div className="flex flex-wrap items-center gap-2 font-mono">
            <span>PTY: xterm-256color</span>
            <span aria-hidden="true">·</span>
            <span>Bridge: /ws/ssh</span>
            {hostFingerprint && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#efdaab] truncate max-w-xs" title={hostFingerprint}>
                  {hostFingerprint}
                </span>
              </>
            )}
          </div>
          {lastError ? (
            <span className="text-red-400 truncate max-w-md" title={lastError}>
              {lastError}
            </span>
          ) : (
            <span>DNS &amp; host policy blocks loopback, metadata, and RFC1918 ranges</span>
          )}
        </div>
      </form>

      {/* Embedded Xterm.js Viewport Surface */}
      <div className="rounded-lg bg-[#06080c] border border-white/15 overflow-hidden flex flex-col">
        {/* Terminal Toolbar */}
        <div className="px-4 py-2.5 border-b border-white/10 bg-[#0d1117] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono shrink-0" title={socketStatus?.banner || socketStatus?.error || undefined}>
              <span
                className={`w-2 h-2 rounded-full ${
                  connectionState === 'connected' || socketStatus?.status === 'online'
                    ? 'bg-emerald-400'
                    : connectionState === 'connecting' || socketStatus?.status === 'checking'
                    ? 'bg-[#d0b27a] animate-pulse'
                    : 'bg-red-400/80'
                }`}
              />
              <span
                className={
                  connectionState === 'connected' || socketStatus?.status === 'online'
                    ? 'text-emerald-400'
                    : connectionState === 'connecting' || socketStatus?.status === 'checking'
                    ? 'text-[#efdaab]'
                    : 'text-red-400/90'
                }
              >
                {connectionState === 'connected'
                  ? 'Online'
                  : connectionState === 'connecting'
                  ? 'Connecting'
                  : socketStatus?.status === 'online'
                  ? 'Online'
                  : socketStatus?.status === 'checking'
                  ? 'Checking'
                  : 'Offline'}
              </span>
              {socketStatus?.status === 'online' && socketStatus.latencyMs !== undefined && (
                <span className="text-[#939ba9] tabular-nums">· {socketStatus.latencyMs} ms</span>
              )}
            </span>
            <span className="text-white/20" aria-hidden="true">|</span>
            <span className="font-mono text-[#f0eee8] truncate">
              {connectedTarget || `${sshUser || 'root'}@${sshHost || 'unassigned'}:${sshPort}`}
            </span>
            {connectionState === 'connecting' && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#d0b27a]" />
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onRecheckSocket && (
              <button
                type="button"
                onClick={onRecheckSocket}
                disabled={socketStatus?.status === 'checking'}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/25 disabled:opacity-40 transition-colors"
                title="Re-probe SSH socket reachability"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    socketStatus?.status === 'checking' ? 'animate-spin' : ''
                  }`}
                />
                <span>Check</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSendInterrupt}
              disabled={connectionState !== 'connected'}
              className="px-2.5 py-1 rounded border border-white/10 font-mono text-[11px] text-[#939ba9] hover:text-[#f0eee8] hover:border-white/25 disabled:opacity-40 transition-colors"
              title="Send SIGINT (Ctrl+C)"
            >
              Ctrl+C
            </button>
            <button
              type="button"
              onClick={handleCopySelection}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/25 transition-colors"
            >
              {copiedSelection ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>Copy</span>
            </button>
            <button
              type="button"
              onClick={handleClearTerminal}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/25 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
            <button
              type="button"
              onClick={() => setIsMacroDrawerOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border transition-colors ${
                isMacroDrawerOpen
                  ? 'border-[#d0b27a]/50 bg-[#d0b27a]/15 text-[#efdaab]'
                  : 'border-white/10 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/25'
              }`}
              title="Toggle Macro Library drawer"
            >
              <BookMarked className="w-3.5 h-3.5" />
              <span>Macros ({allMacros.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/25 transition-colors"
            >
              {isExpanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              <span>{isExpanded ? 'Standard' : 'Expand'}</span>
            </button>
          </div>
        </div>

        {/* Quick VPS Diagnostic Commands */}
        <div className="px-4 py-2 border-b border-white/10 bg-[#080b10] flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#939ba9] mr-1">Quick Commands:</span>
          {QUICK_SSH_COMMANDS.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={connectionState !== 'connected'}
              onClick={() => handleSendQuickCommand(item.cmd)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0d1117] border border-white/10 text-[#f0eee8]/85 hover:text-[#efdaab] hover:border-[#d0b27a]/40 disabled:opacity-40 disabled:hover:text-[#f0eee8]/85 disabled:hover:border-white/10 transition-colors"
              title={item.cmd}
            >
              <span>{item.label}</span>
              <CornerDownLeft className="w-3 h-3 opacity-60" />
            </button>
          ))}
        </div>

        {/* Xterm.js Mount Canvas + Docked Macro Library Drawer */}
        <div className="flex flex-col lg:flex-row min-w-0">
          <div
            ref={terminalContainerRef}
            onClick={() => xtermRef.current?.focus()}
            className={`flex-1 min-w-0 px-3 py-2.5 bg-[#06080c] transition-[height] duration-150 ${
              isExpanded ? 'h-[66vh] min-h-[460px]' : 'h-[400px]'
            }`}
          />

          {isMacroDrawerOpen && (
            <SshMacroDrawer
              macros={allMacros}
              isConnected={connectionState === 'connected'}
              isAuthenticated={isAuthenticated}
              isLoadingMacros={isLoadingMacros}
              isExpanded={isExpanded}
              connectedTarget={connectedTarget}
              onRunMacro={handleRunMacro}
              onSaveMacro={handleSaveMacro}
              onDeleteMacro={handleDeleteMacro}
              onClose={() => setIsMacroDrawerOpen(false)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
