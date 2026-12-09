import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Check,
  Search,
  ArrowUpRight,
  GitBranch,
  Box,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona } from '../../types/persona';
import {
  CamelotVpsBlueprint,
  CrusadeMission,
  EcosystemTab,
  SentinelLease,
  SwarmDispatchResult,
  VpsConnectionProfile,
  VpsServiceProbeResult,
  WorldTreeEdge,
  WorldTreeNode,
} from '../../types/ecosystem';
import { ThreeWorldTreeCloudBrain } from './ThreeWorldTreeCloudBrain';
import { PersonaMemoryD3Graph } from './PersonaMemoryD3Graph';

interface WorldTreeNexusViewProps {
  personas: Persona[];
  selectedPersona: Persona;
  onSelectPersona?: (persona: Persona) => void;
  missions: CrusadeMission[];
  vpsProfile: VpsConnectionProfile;
  serviceProbes: VpsServiceProbeResult[];
  leases: SentinelLease[];
  swarmHistory: SwarmDispatchResult[];
  onNavigateTab: (tab: EcosystemTab) => void;
}

const OMNI_LAYERS: {
  layer: number;
  name: string;
  subtitle: string;
  summary: string;
  targetTab: EcosystemTab;
  targetLabel: string;
}[] = [
  {
    layer: 1,
    name: '01. Glass',
    subtitle: 'Multivoice Ingress & Crusade Command Board',
    summary:
      'Human-facing voice carousel, dynamic mood prosody controls, and Project Crusade campaign workspace.',
    targetTab: 'crusade',
    targetLabel: 'Open Crusade Board',
  },
  {
    layer: 2,
    name: '02. Cognitive Apex',
    subtitle: 'Tactical Swarm, Bifrost Routing & Iron Gate v2',
    summary:
      'Multi-Knight swarm synthesis, semantic route switching, and Ed25519 capability lease verification.',
    targetTab: 'swarm-voice',
    targetLabel: 'Open Swarm & Voice Ops',
  },
  {
    layer: 3,
    name: '03. Mesh',
    subtitle: 'Tailscale Fabric & Hermes VPS Gateway',
    summary:
      'Encrypted transport plane connecting Knight Armor to your self-hosted Hermes OpenAI-compatible gateway.',
    targetTab: 'hermes',
    targetLabel: 'Open Hermes Interface',
  },
  {
    layer: 4,
    name: '04. Souls',
    subtitle: 'Camelot-VPS Daemons & 8GB Scarcity Protocol',
    summary:
      'Parallel daemon health probing, 32-bin Zero-Copy IPC memory slabs, and 8-phase VPS provisioning.',
    targetTab: 'vps-hub',
    targetLabel: 'Open VPS Health Deck',
  },
  {
    layer: 5,
    name: '05. Vault',
    subtitle: 'World Tree Neo4j Graph, Qdrant & Provenance Ledger',
    summary:
      'Bi-temporal entity relationships, 1024-dim Qdrant context packets, and SHA-256 verification receipts.',
    targetTab: 'sentinel',
    targetLabel: 'Open Sentinel Policy',
  },
];

const CATEGORY_COLORS: Record<WorldTreeNode['category'], string> = {
  knight: '#efdaab',
  mission: '#d0b27a',
  vps: '#88c5d7',
  lease: '#4ade80',
  receipt: '#c084fc',
};

export function WorldTreeNexusView({
  personas,
  selectedPersona,
  onSelectPersona,
  missions,
  vpsProfile,
  serviceProbes,
  leases,
  swarmHistory,
  onNavigateTab,
}: WorldTreeNexusViewProps) {
  const [activeLayer, setActiveLayer] = useState<number>(5);
  const [viewMode, setViewMode] = useState<'3d' | 'd3-memory' | '2d'>('3d');
  const [vpsBlueprint, setVpsBlueprint] = useState<CamelotVpsBlueprint | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | WorldTreeNode['category']>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [copiedPacket, setCopiedPacket] = useState(false);

  useEffect(() => {
    fetch('/api/camelot-vps/blueprint')
      .then((r) => (r.ok ? r.json() : null))
      .then((bp) => {
        if (bp) setVpsBlueprint(bp);
      })
      .catch(() => {});
  }, []);

  // Dynamically construct live World Tree nodes and edges from real workspace entities
  const { nodes, edges } = useMemo(() => {
    const builtNodes: WorldTreeNode[] = [];
    const builtEdges: WorldTreeEdge[] = [];

    // Row 1 (y=70): Knights
    const visibleKnights = personas.slice(0, 5);
    visibleKnights.forEach((p, idx) => {
      const mood = p.mood || p.attributes?.mood;
      builtNodes.push({
        id: `knight:${p.id}`,
        label: p.name,
        category: 'knight',
        subtitle: `${p.role} · ${mood?.label || 'Composed'}`,
        status: p.id === selectedPersona.id ? 'Active Persona' : 'Standby',
        layer: 1,
        x: 100 + idx * 140,
        y: 65,
        metadata: {
          personaId: p.id,
          voice: p.voice,
          mood: mood?.label || 'Composed',
          sourcesCount: p.sources?.length || 0,
        },
      });
    });

    // Row 2 (y=175): Crusade Missions
    missions.slice(0, 4).forEach((m, idx) => {
      const done = m.milestones.filter((ms) => ms.done).length;
      const nodeId = `mission:${m.id}`;
      builtNodes.push({
        id: nodeId,
        label: m.codename,
        category: 'mission',
        subtitle: m.title,
        status: `${m.stage} (${done}/${m.milestones.length})`,
        layer: 2,
        x: 130 + idx * 175,
        y: 175,
        metadata: {
          missionId: m.id,
          stage: m.stage,
          priority: m.priority,
          route: m.targetRoute,
          milestonesDone: done,
        },
      });

      m.assignedKnightIds.forEach((kid) => {
        if (builtNodes.some((n) => n.id === `knight:${kid}`)) {
          builtEdges.push({
            id: `e-${kid}-${m.id}`,
            from: `knight:${kid}`,
            to: nodeId,
            relation: 'ASSIGNED_TO',
          });
        }
      });
    });

    // Row 3 (y=285): VPS Node + Leases + Receipts
    const vpsNodeId = `vps:${vpsProfile.id}`;
    const onlineServices = serviceProbes.filter((s) => s.status === 'online').length;
    builtNodes.push({
      id: vpsNodeId,
      label: vpsProfile.hostname || 'camelot-vps',
      category: 'vps',
      subtitle: `${vpsProfile.networkRoute} · :${vpsProfile.gatewayPort}`,
      status:
        serviceProbes.length > 0
          ? `${onlineServices}/${serviceProbes.length} daemons online`
          : 'Configured',
      layer: 3,
      x: 150,
      y: 285,
      metadata: {
        protocol: vpsProfile.protocol,
        route: vpsProfile.networkRoute,
        gatewayPort: vpsProfile.gatewayPort,
        qdrantPort: vpsProfile.qdrantPort,
      },
    });

    missions.slice(0, 4).forEach((m) => {
      if (m.targetRoute === 'hermes-vps') {
        builtEdges.push({
          id: `e-${m.id}-vps`,
          from: `mission:${m.id}`,
          to: vpsNodeId,
          relation: 'ROUTES_TO',
        });
      }
    });

    leases.slice(0, 2).forEach((lease, idx) => {
      const lid = `lease:${lease.leaseId}`;
      builtNodes.push({
        id: lid,
        label: lease.leaseId.slice(0, 12),
        category: 'lease',
        subtitle: `${lease.agentName} (${lease.allowedEffects.length} effects)`,
        status: lease.revoked ? 'Revoked' : 'Ed25519 Verified',
        layer: 4,
        x: 360 + idx * 170,
        y: 285,
        metadata: {
          agentId: lease.agentId,
          signature: lease.signature,
          revoked: Boolean(lease.revoked),
        },
      });
      if (builtNodes.some((n) => n.id === `knight:${lease.agentId}`)) {
        builtEdges.push({
          id: `e-${lease.agentId}-${lease.leaseId}`,
          from: `knight:${lease.agentId}`,
          to: lid,
          relation: 'HOLDS_LEASE',
        });
      }
    });

    const latestRun = swarmHistory[0];
    if (latestRun) {
      const rid = `receipt:${latestRun.runId}`;
      builtNodes.push({
        id: rid,
        label: latestRun.runId.slice(0, 12),
        category: 'receipt',
        subtitle: `SHA-256 ${latestRun.receiptHash.slice(0, 14)}…`,
        status: `${latestRun.source} · ${latestRun.totalLatencyMs}ms`,
        layer: 5,
        x: 680,
        y: 285,
        metadata: {
          model: latestRun.model,
          receiptHash: latestRun.receiptHash,
          briefingsCount: latestRun.briefings.length,
        },
      });
      if (latestRun.missionId && builtNodes.some((n) => n.id === `mission:${latestRun.missionId}`)) {
        builtEdges.push({
          id: `e-mission-receipt`,
          from: `mission:${latestRun.missionId}`,
          to: rid,
          relation: 'ATTESTED_BY',
        });
      }
    }

    return { nodes: builtNodes, edges: builtEdges };
  }, [personas, selectedPersona.id, missions, vpsProfile, serviceProbes, leases, swarmHistory]);

  const filteredNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return nodes.filter((n) => {
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        n.label.toLowerCase().includes(q) ||
        n.subtitle.toLowerCase().includes(q) ||
        n.status.toLowerCase().includes(q)
      );
    });
  }, [nodes, categoryFilter, searchQuery]);

  const selectedNode = useMemo(
    () =>
      filteredNodes.find((n) => n.id === selectedNodeId) ||
      nodes.find((n) => n.id === selectedNodeId) ||
      filteredNodes[0] ||
      nodes[0] ||
      null,
    [filteredNodes, nodes, selectedNodeId]
  );

  const connectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return edges.filter((e) => e.from === selectedNode.id || e.to === selectedNode.id);
  }, [edges, selectedNode]);

  const contextPacketJson = useMemo(() => {
    const activeMood = selectedPersona.mood || selectedPersona.attributes?.mood;
    return JSON.stringify(
      {
        schema: 'camelot.worldtree.context.v1',
        qdrantCollection: 'camelot_context_v1',
        dimensions: 1024,
        selectedEntity: selectedNode
          ? {
              id: selectedNode.id,
              category: selectedNode.category,
              label: selectedNode.label,
              status: selectedNode.status,
              attributes: selectedNode.metadata,
            }
          : null,
        activeKnight: {
          id: selectedPersona.id,
          name: selectedPersona.name,
          voice: selectedPersona.voice,
          mood: activeMood?.label || 'Composed',
          prosody: activeMood?.prosody || null,
        },
        graphStats: {
          nodes: nodes.length,
          edges: edges.length,
          activeCampaigns: missions.filter((m) => m.stage === 'active').length,
          activeLeases: leases.filter((l) => !l.revoked).length,
        },
      },
      null,
      2
    );
  }, [selectedNode, selectedPersona, nodes.length, edges.length, missions, leases]);

  const currentLayerInfo = OMNI_LAYERS.find((l) => l.layer === activeLayer) || OMNI_LAYERS[4];

  const handleCopyPacket = () => {
    navigator.clipboard?.writeText(contextPacketJson);
    setCopiedPacket(true);
    toast.success('Copied World Tree Context Packet JSON.');
    setTimeout(() => setCopiedPacket(false), 1600);
  };

  return (
    <div className="space-y-6">
      {/* 5-Layer Camelot-OS Omni-Nexus Strip */}
      <div className="rounded-lg bg-[#0d1117] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-medium text-[#f0eee8]">
              Camelot-OS 5-Layer Omni-Nexus Architecture
            </h3>
            <p className="text-xs text-[#939ba9]">
              Inspect each architectural layer from Voice Citadel ingress down to World Tree
              provenance storage.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab(currentLayerInfo.targetTab)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[#d0b27a]/40 text-[#efdaab] hover:bg-[#d0b27a]/10 whitespace-nowrap"
          >
            <span>{currentLayerInfo.targetLabel}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          {OMNI_LAYERS.map((layer) => {
            const active = layer.layer === activeLayer;
            return (
              <button
                key={layer.layer}
                type="button"
                onClick={() => setActiveLayer(layer.layer)}
                className={`p-3 rounded-md border text-left transition-colors ${
                  active
                    ? 'bg-[#d0b27a]/12 border-[#d0b27a]/60 text-[#efdaab]'
                    : 'bg-[#080b10] border-white/10 text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                <div className="text-xs font-medium">{layer.name}</div>
                <div className="text-[11px] opacity-80 mt-0.5 line-clamp-2">{layer.subtitle}</div>
              </button>
            );
          })}
        </div>

        <div className="text-xs text-[#939ba9] pt-1 border-t border-white/10">
          <span className="text-[#f0eee8] font-medium">{currentLayerInfo.name}:</span>{' '}
          {currentLayerInfo.summary}
        </div>
      </div>

      {/* World Tree Knowledge Graph & Provenance Explorer */}
      {viewMode === 'd3-memory' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-mono text-[#939ba9]">
              Active View: D3 Persona Memory Associations & VPS CloudBrain Stack
            </div>
            <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#0d1117] border border-white/10">
              <button
                type="button"
                onClick={() => setViewMode('3d')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium text-[#939ba9] hover:text-[#f0eee8] transition-colors"
              >
                <Box className="w-3 h-3" />
                <span>3D Tree</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('d3-memory')}
                className="px-2.5 py-1 rounded text-xs font-medium bg-[#d0b27a]/20 text-[#efdaab] transition-colors"
              >
                Memory D3
              </button>
              <button
                type="button"
                onClick={() => setViewMode('2d')}
                className="px-2.5 py-1 rounded text-xs font-medium text-[#939ba9] hover:text-[#f0eee8] transition-colors"
              >
                2D Graph
              </button>
            </div>
          </div>
          <PersonaMemoryD3Graph
            personas={personas}
            selectedPersona={selectedPersona}
            onSelectPersona={onSelectPersona}
            vpsProfile={vpsProfile}
          />
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive SVG / 3D Knowledge Graph */}
        <div className="lg:col-span-7 rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#f0eee8]">
              <GitBranch className="w-3.5 h-3.5 text-[#d0b27a]" />
              <span>World Tree Cloud Brain Graph</span>
              <span className="font-mono text-[#939ba9] tabular-nums">
                ({filteredNodes.length} nodes · {edges.length} edges)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#080b10] border border-white/10">
                <button
                  type="button"
                  onClick={() => setViewMode('3d')}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                    viewMode === '3d'
                      ? 'bg-[#d0b27a]/20 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  <Box className="w-3 h-3" />
                  <span>3D</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('d3-memory')}
                  className="px-2 py-1 rounded text-[11px] font-medium text-[#939ba9] hover:text-[#f0eee8] transition-colors"
                >
                  Memory D3
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('2d')}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                    viewMode === '2d'
                      ? 'bg-[#d0b27a]/20 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  2D
                </button>
              </div>

              {viewMode === '2d' && (
                <div className="relative w-44">
                  <Search className="w-3.5 h-3.5 text-[#939ba9] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter nodes..."
                    className="w-full h-7 pl-8 pr-2 rounded bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
                  />
                </div>
              )}
            </div>
          </div>

          {viewMode === '3d' ? (
            <div className="p-3 bg-[#080b10]">
              <ThreeWorldTreeCloudBrain
                personas={personas}
                selectedPersona={selectedPersona}
                missions={missions}
                vpsProfile={vpsProfile}
                serviceProbes={serviceProbes}
                leases={leases}
                swarmHistory={swarmHistory}
                blueprint={vpsBlueprint}
                compiledPackets={[]}
                heightClassName="h-[460px]"
                onSelectNode={(n) => {
                  if (n && nodes.some((existing) => existing.id === n.id)) {
                    setSelectedNodeId(n.id);
                  }
                }}
              />
            </div>
          ) : (
            <>
          {/* Category Filter Bar */}
          <div className="px-4 py-2 border-b border-white/10 flex flex-wrap items-center gap-1.5 bg-[#080b10]/50">
            {(['all', 'knight', 'mission', 'vps', 'lease', 'receipt'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded text-xs capitalize transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                {cat === 'all' ? 'All Entities' : `${cat}s`}
              </button>
            ))}
          </div>

          {/* Interactive SVG Canvas */}
          <div className="bg-[#080b10] p-3 overflow-x-auto">
            <svg
              viewBox="0 0 780 350"
              className="w-full min-w-[580px] h-[330px]"
              role="img"
              aria-label="World Tree Knowledge Graph"
            >
              {/* Subtle layer guide lines */}
              {[65, 175, 285].map((yPos, idx) => (
                <line
                  key={yPos}
                  x1={20}
                  y1={yPos}
                  x2={760}
                  y2={yPos}
                  stroke="rgba(255,255,255,0.05)"
                  strokeDasharray="4 4"
                />
              ))}

              {/* Edges */}
              {edges.map((edge) => {
                const fromNode = nodes.find((n) => n.id === edge.from);
                const toNode = nodes.find((n) => n.id === edge.to);
                if (!fromNode || !toNode) return null;
                const isHighlighted =
                  selectedNode &&
                  (edge.from === selectedNode.id || edge.to === selectedNode.id);
                return (
                  <line
                    key={edge.id}
                    x1={fromNode.x}
                    y1={fromNode.y}
                    x2={toNode.x}
                    y2={toNode.y}
                    stroke={isHighlighted ? '#d0b27a' : 'rgba(255,255,255,0.14)'}
                    strokeWidth={isHighlighted ? 2 : 1}
                  />
                );
              })}

              {/* Nodes */}
              {filteredNodes.map((node) => {
                const isSelected = selectedNode?.id === node.id;
                const strokeColor = CATEGORY_COLORS[node.category];
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={-60}
                      y={-22}
                      width={120}
                      height={44}
                      rx={6}
                      fill={isSelected ? '#151c27' : '#0d1117'}
                      stroke={isSelected ? '#efdaab' : strokeColor}
                      strokeOpacity={isSelected ? 1 : 0.45}
                      strokeWidth={isSelected ? 1.8 : 1}
                    />
                    <text
                      x={0}
                      y={-3}
                      textAnchor="middle"
                      fill="#f0eee8"
                      fontSize="11"
                      fontWeight={isSelected ? '600' : '500'}
                      fontFamily="Manrope, sans-serif"
                    >
                      {node.label.length > 15 ? `${node.label.slice(0, 14)}…` : node.label}
                    </text>
                    <text
                      x={0}
                      y={13}
                      textAnchor="middle"
                      fill="#939ba9"
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {node.category.toUpperCase()}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
            </>
          )}
        </div>

        {/* Right: Bi-Temporal Inspector & Context Packet */}
        <div className="lg:col-span-5 space-y-5">
          {selectedNode && (
            <div className="p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-4">
              <div className="border-b border-white/10 pb-3">
                <div className="text-xs font-mono text-[#d0b27a] uppercase">
                  {selectedNode.category} · Layer 0{selectedNode.layer}
                </div>
                <h4 className="mt-1 font-serif text-xl font-medium text-[#f0eee8]">
                  {selectedNode.label}
                </h4>
                <div className="text-xs text-[#939ba9] mt-0.5">
                  {selectedNode.subtitle} · {selectedNode.status}
                </div>
              </div>

              <div className="divide-y divide-white/10 text-xs">
                {Object.entries(selectedNode.metadata).map(([k, v]) => (
                  <div key={k} className="py-2 flex items-center justify-between gap-3">
                    <span className="text-[#939ba9] font-mono">{k}</span>
                    <span className="font-mono text-[#f0eee8] truncate max-w-[200px]">
                      {String(v)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <div className="text-xs text-[#939ba9]">
                  Linked Provenance Edges ({connectedEdges.length})
                </div>
                {connectedEdges.length === 0 ? (
                  <div className="text-xs text-[#939ba9]/70">No linked edges for this node.</div>
                ) : (
                  <div className="space-y-1 font-mono text-[11px] text-[#939ba9]">
                    {connectedEdges.slice(0, 6).map((edge) => (
                      <div key={edge.id} className="truncate">
                        {edge.from} —[{edge.relation}]→ {edge.to}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* World Tree Context Packet Preview */}
          <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-xs">
              <span className="font-medium text-[#f0eee8]">
                World Tree Context Packet (camelot_context_v1)
              </span>
              <button
                type="button"
                onClick={handleCopyPacket}
                className="inline-flex items-center gap-1 text-[#939ba9] hover:text-[#efdaab]"
              >
                {copiedPacket ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>Copy JSON</span>
              </button>
            </div>
            <pre className="p-3.5 max-h-52 overflow-auto text-[11px] font-mono text-[#f0eee8]/85 bg-[#080b10] leading-relaxed">
              {contextPacketJson}
            </pre>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
