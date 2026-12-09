import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  Brain,
  Database,
  GitBranch,
  Layers,
  Loader2,
  Maximize2,
  Network,
  Plus,
  RefreshCw,
  Search,
  Server,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona } from '../../types/persona';
import {
  CloudbrainInfraStatus,
  CloudbrainStackLayer,
  CloudbrainStackModule,
  PersonaMemoryAssociationGraphResponse,
  PersonaMemoryGraphLink,
  PersonaMemoryGraphNode,
  VpsConnectionProfile,
} from '../../types/ecosystem';
import { RagChunkCategory } from '../../types/rag';
import { ragService } from '../../services/rag-service';

interface PersonaMemoryD3GraphProps {
  personas: Persona[];
  selectedPersona: Persona;
  onSelectPersona?: (persona: Persona) => void;
  vpsProfile?: VpsConnectionProfile;
  heightClassName?: string;
}

type BrainMode = 'hybrid' | 'notebooklm' | 'open-notebook';
type LayoutMode = 'tiered' | 'network' | 'force';
type NodeFilterMode = 'all' | 'persona-memory' | 'cloudbrain-stack';

interface SimNode extends PersonaMemoryGraphNode, d3.SimulationNodeDatum {
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
}

interface SimLink extends d3.SimulationLinkDatum<SimNode> {
  id: string;
  source: string | SimNode;
  target: string | SimNode;
  relation: string;
  strength: number;
  matchedTerms: string[];
  linkType: PersonaMemoryGraphLink['linkType'];
  active: boolean;
}

const NODE_COLORS: Record<string, string> = {
  persona: '#efdaab',
  attribute: '#d0b27a',
  memory: '#34d399',
  cloudbrain: '#a78bfa',
  source: '#38bdf8',
  'twin-brain': '#f59e0b',
  'fabric-vector': '#38bdf8',
  'memory-graph': '#34d399',
  'repo-tool-intel': '#c084fc',
};

const STACK_LAYER_LABELS: Record<CloudbrainStackLayer, string> = {
  'twin-brain': 'Twin-Brain Notebooks',
  'fabric-vector': 'Redis Go & Qdrant',
  'memory-graph': 'MemPalace · OpenViking · Graphite',
  'repo-tool-intel': 'Graphify · Understand-Anything · CLI-Anything',
};

function getNodeColor(node: PersonaMemoryGraphNode): string {
  if (node.kind === 'persona') return NODE_COLORS.persona;
  if (node.kind === 'attribute') return NODE_COLORS.attribute;
  if (node.kind === 'fact') return NODE_COLORS[node.subKind] || NODE_COLORS.memory;
  if (node.kind === 'cloudbrain-module' && node.stackLayer) {
    return NODE_COLORS[node.stackLayer] || '#88c5d7';
  }
  return '#939ba9';
}

function getNodeRadius(node: PersonaMemoryGraphNode): number {
  if (node.kind === 'persona') return 26;
  if (node.kind === 'cloudbrain-module') return 17;
  if (node.kind === 'attribute') return 15;
  return 11 + Math.round(node.resonance * 6);
}

function hexagonPath(r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 6;
    pts.push(`${(Math.cos(angle) * r).toFixed(1)},${(Math.sin(angle) * r).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
}

function diamondPath(r: number): string {
  return `M0,${-r} L${r},0 L0,${r} L${-r},0 Z`;
}

export function PersonaMemoryD3Graph({
  personas,
  selectedPersona,
  onSelectPersona,
  vpsProfile,
  heightClassName = 'h-[520px]',
}: PersonaMemoryD3GraphProps) {
  const [graphData, setGraphData] = useState<PersonaMemoryAssociationGraphResponse | null>(null);
  const [infraStatus, setInfraStatus] = useState<CloudbrainInfraStatus | null>(null);
  const [probingInfra, setProbingInfra] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [brainMode, setBrainMode] = useState<BrainMode>('hybrid');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('network');
  const [filterMode, setFilterMode] = useState<NodeFilterMode>('all');
  const [minStrength, setMinStrength] = useState<number>(0.2);
  const [queryDraft, setQueryDraft] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  // Quick Add RAG Fact composer
  const [isAddingFact, setIsAddingFact] = useState(false);
  const [factTitle, setFactTitle] = useState('');
  const [factContent, setFactContent] = useState('');
  const [factCategory, setFactCategory] = useState<RagChunkCategory>('memory');
  const [factTags, setFactTags] = useState('');
  const [savingFact, setSavingFact] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [dimensions, setDimensions] = useState({ width: 900, height: 520 });

  // Measure SVG container responsively
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 100 && rect.height > 100) {
        setDimensions({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Build association graph via local RAG index + VPS CloudBrain backend
  const buildMemoryGraph = useCallback(
    async (queryStr: string, mode: BrainMode, forceReindex = false) => {
      setLoading(true);
      setError(null);
      try {
        const indexedChunks = await ragService.indexPersona(selectedPersona, forceReindex);
        let similarityById = new Map<string, number>();

        if (queryStr.trim().length > 0) {
          const searchMatches = await ragService.searchPersonaRag(selectedPersona, queryStr, {
            topK: 16,
            minThreshold: 0.05,
            emitTelemetry: false,
          });
          similarityById = new Map(searchMatches.map((m) => [m.chunk.id, m.similarity]));
        }

        const activeVpsHost = vpsProfile
          ? (vpsProfile.networkRoute === 'tailscale'
              ? vpsProfile.tailscaleHost
              : vpsProfile.publicHost
            ).trim()
          : '';

        const activeMood = selectedPersona.mood || selectedPersona.attributes?.mood;
        const payload = {
          persona: {
            id: selectedPersona.id,
            name: selectedPersona.name,
            role: selectedPersona.role,
            voice: selectedPersona.voice,
            moodLabel: activeMood?.label || 'Architectural',
            personality: selectedPersona.attributes?.personality || '',
            tone: selectedPersona.attributes?.tone || '',
            expertise: selectedPersona.attributes?.expertise || [],
            traits: selectedPersona.traits || [],
          },
          brainMode: mode,
          query: queryStr.trim(),
          vpsHost: activeVpsHost || undefined,
          vpsProtocol: vpsProfile?.protocol || 'http',
          qdrantPort: vpsProfile?.qdrantPort || 6333,
          bifrostPort: vpsProfile?.bifrostPort || 4188,
          chunks: indexedChunks.map((c) => ({
            id: c.id,
            category: c.category,
            title: c.title,
            content: c.content,
            tags: c.tags,
            sourceRef: c.sourceRef,
            similarity: similarityById.get(c.id),
          })),
        };

        const res = await fetch('/api/camelot-vps/cloudbrain/memory-graph', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `Memory graph request failed (${res.status})`);
        }

        const data = (await res.json()) as PersonaMemoryAssociationGraphResponse;
        setGraphData(data);
        if (data.infraStatus) {
          setInfraStatus(data.infraStatus);
        }
        setSelectedNodeId((prev) =>
          data.nodes.some((n) => n.id === prev) ? prev : data.nodes[0]?.id || ''
        );
      } catch (err: any) {
        setError(err?.message || 'Unable to compute Persona Memory Association Graph.');
      } finally {
        setLoading(false);
      }
    },
    [selectedPersona, vpsProfile]
  );

  const handleSyncInfra = useCallback(async () => {
    setProbingInfra(true);
    try {
      const host = vpsProfile
        ? (vpsProfile.networkRoute === 'tailscale'
            ? vpsProfile.tailscaleHost
            : vpsProfile.publicHost
          ).trim()
        : '';
      const res = await fetch('/api/camelot-vps/cloudbrain/infra-probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host,
          protocol: vpsProfile?.protocol || 'http',
          qdrantPort: vpsProfile?.qdrantPort || 6333,
          bifrostPort: vpsProfile?.bifrostPort || 4188,
          personaId: selectedPersona.id,
          localVectors: graphData?.metrics.qdrantVectors || 16,
          localKeys: graphData?.metrics.redisHotKeys || 24,
        }),
      });
      if (!res.ok) throw new Error(`Infra probe failed (${res.status})`);
      const probed = (await res.json()) as CloudbrainInfraStatus;
      setInfraStatus(probed);
      toast.success(
        probed.mode === 'live-vps'
          ? `Probed Camelot-VPS (${probed.host}): Qdrant ${probed.qdrant.status} · Redis Go ${probed.redis.status}`
          : `Synced local-mesh Redis & Qdrant (${probed.qdrant.pointsCount} vectors · ${probed.redis.hotKeys} hot keys)`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Unable to probe Camelot-VPS Redis/Qdrant.');
    } finally {
      setProbingInfra(false);
    }
  }, [vpsProfile, selectedPersona.id, graphData?.metrics.qdrantVectors, graphData?.metrics.redisHotKeys]);

  useEffect(() => {
    buildMemoryGraph(activeQuery, brainMode, false);
  }, [buildMemoryGraph, activeQuery, brainMode]);

  // Filter nodes & links based on UI controls & active layout mode
  const { visibleNodes, visibleLinks } = useMemo(() => {
    if (!graphData) return { visibleNodes: [] as PersonaMemoryGraphNode[], visibleLinks: [] as PersonaMemoryGraphLink[] };

    const isNetworkFocused = layoutMode === 'network' && filterMode === 'all';
    const nodes = graphData.nodes.filter((n) => {
      if (filterMode === 'persona-memory') {
        return n.kind !== 'cloudbrain-module';
      }
      if (filterMode === 'cloudbrain-stack') {
        return n.kind === 'cloudbrain-module' || n.kind === 'fact';
      }
      if (isNetworkFocused) {
        // In Network View, foreground Behavioral Attributes, RAG Facts, Persona Core,
        // and the live Camelot-VPS Redis Go & Qdrant infrastructure hubs
        if (n.kind === 'cloudbrain-module') {
          return n.moduleId === 'redis-go' || n.moduleId === 'qdrant';
        }
        return true;
      }
      return true;
    });

    const nodeSet = new Set(nodes.map((n) => n.id));
    const links = graphData.links.filter((l) => {
      if (!nodeSet.has(l.source) || !nodeSet.has(l.target)) return false;
      if (layoutMode === 'tiered' && (l.linkType === 'fact-fact' || l.linkType === 'attribute-attribute')) {
        return false;
      }
      if (
        (l.linkType === 'attribute-fact' ||
          l.linkType === 'fact-fact' ||
          l.linkType === 'attribute-attribute') &&
        l.strength < minStrength
      ) {
        return false;
      }
      return true;
    });

    return { visibleNodes: nodes, visibleLinks: links };
  }, [graphData, filterMode, minStrength, layoutMode]);

  const activeFocusId = hoveredNodeId || selectedNodeId;

  const focusNeighborhood = useMemo(() => {
    const neighborIds = new Set<string>();
    const edgeIds = new Set<string>();
    if (!activeFocusId) return { neighborIds, edgeIds };
    neighborIds.add(activeFocusId);
    visibleLinks.forEach((l) => {
      if (l.source === activeFocusId || l.target === activeFocusId) {
        neighborIds.add(l.source);
        neighborIds.add(l.target);
        edgeIds.add(l.id);
      }
    });
    return { neighborIds, edgeIds };
  }, [activeFocusId, visibleLinks]);

  // Render & simulate D3 force graph
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || visibleNodes.length === 0) return;

    const { width, height } = dimensions;
    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const defs = svg.append('defs');

    // Subtle dot grid pattern
    const pattern = defs
      .append('pattern')
      .attr('id', 'camelot-d3-grid')
      .attr('width', 28)
      .attr('height', 28)
      .attr('patternUnits', 'userSpaceOnUse');
    pattern
      .append('circle')
      .attr('cx', 14)
      .attr('cy', 14)
      .attr('r', 0.8)
      .attr('fill', 'rgba(208, 178, 122, 0.14)');

    // Directional arrowheads for Network View relational edges
    const markerSpecs = [
      { id: 'arrow-gold', color: '#efdaab' },
      { id: 'arrow-emerald', color: '#34d399' },
      { id: 'arrow-sky', color: '#38bdf8' },
    ];
    markerSpecs.forEach((m) => {
      defs
        .append('marker')
        .attr('id', m.id)
        .attr('viewBox', '0 -4 8 8')
        .attr('refX', 18)
        .attr('refY', 0)
        .attr('markerWidth', 5)
        .attr('markerHeight', 5)
        .attr('orient', 'auto')
        .append('path')
        .attr('d', 'M0,-3.2L7,0L0,3.2')
        .attr('fill', m.color)
        .attr('fill-opacity', 0.65);
    });

    svg
      .append('rect')
      .attr('width', width)
      .attr('height', height)
      .attr('fill', 'url(#camelot-d3-grid)');

    const zoomLayer = svg.append('g').attr('class', 'd3-zoom-layer');

    // Optional tier lane guides in Tiered Flow layout or dual-basin guides in Network View
    if (layoutMode === 'tiered') {
      const tiers = [
        { x: width * 0.11, label: '00. Persona Core' },
        { x: width * 0.32, label: '01. Behavioral Attributes' },
        { x: width * 0.58, label: '02. RAG-Stored Facts' },
        { x: width * 0.85, label: '03. VPS CloudBrain Stack' },
      ];
      const guides = zoomLayer.append('g').attr('class', 'tier-guides');
      tiers.forEach((t) => {
        guides
          .append('line')
          .attr('x1', t.x)
          .attr('y1', 28)
          .attr('x2', t.x)
          .attr('y2', height - 20)
          .attr('stroke', 'rgba(255,255,255,0.05)')
          .attr('stroke-dasharray', '4 5');
        guides
          .append('text')
          .attr('x', t.x)
          .attr('y', 18)
          .attr('text-anchor', 'middle')
          .attr('fill', 'rgba(147,155,169,0.75)')
          .attr('font-size', '10px')
          .attr('font-family', 'JetBrains Mono, monospace')
          .text(t.label);
      });
    } else if (layoutMode === 'network') {
      const networkGuides = zoomLayer.append('g').attr('class', 'network-guides');
      const basins = [
        { cx: width * 0.27, cy: height * 0.5, rx: Math.min(130, width * 0.16), ry: Math.min(175, height * 0.36), label: 'BEHAVIORAL ATTRIBUTES' },
        { cx: width * 0.61, cy: height * 0.5, rx: Math.min(165, width * 0.2), ry: Math.min(185, height * 0.38), label: 'RAG-STORED FACT NETWORK' },
      ];
      basins.forEach((b) => {
        networkGuides
          .append('ellipse')
          .attr('cx', b.cx)
          .attr('cy', b.cy)
          .attr('rx', b.rx)
          .attr('ry', b.ry)
          .attr('fill', 'rgba(208, 178, 122, 0.02)')
          .attr('stroke', 'rgba(208, 178, 122, 0.11)')
          .attr('stroke-dasharray', '4 6');
        networkGuides
          .append('text')
          .attr('x', b.cx)
          .attr('y', Math.max(20, b.cy - b.ry - 10))
          .attr('text-anchor', 'middle')
          .attr('fill', 'rgba(208, 178, 122, 0.72)')
          .attr('font-size', '9.5px')
          .attr('font-family', 'JetBrains Mono, monospace')
          .text(b.label);
      });
      networkGuides
        .append('text')
        .attr('x', width * 0.88)
        .attr('y', 22)
        .attr('text-anchor', 'middle')
        .attr('fill', 'rgba(56, 189, 248, 0.82)')
        .attr('font-size', '9.5px')
        .attr('font-family', 'JetBrains Mono, monospace')
        .text('CAMELOT-VPS REDIS · QDRANT');
    }

    const tierX = (tier: number) => {
      if (tier === 0) return width * 0.11;
      if (tier === 1) return width * 0.32;
      if (tier === 2) return width * 0.58;
      return width * 0.85;
    };

    const networkAnchor = (n: PersonaMemoryGraphNode, idx: number): { x: number; y: number } => {
      if (n.kind === 'persona') return { x: width * 0.1, y: height * 0.5 };
      if (n.kind === 'attribute') {
        const angle = (idx * 0.9) - Math.PI / 2;
        return {
          x: width * 0.28 + Math.cos(angle) * 58,
          y: height * 0.5 + Math.sin(angle) * Math.min(height * 0.32, 130),
        };
      }
      if (n.kind === 'fact') {
        const angle = idx * 0.75;
        return {
          x: width * 0.61 + Math.cos(angle) * 85,
          y: height * 0.5 + Math.sin(angle) * Math.min(height * 0.34, 145),
        };
      }
      if (n.moduleId === 'redis-go') return { x: width * 0.88, y: height * 0.34 };
      if (n.moduleId === 'qdrant') return { x: width * 0.88, y: height * 0.68 };
      return { x: width * 0.88, y: height * 0.5 + Math.sin(idx) * 120 };
    };

    const simNodes: SimNode[] = visibleNodes.map((n, idx) => {
      if (layoutMode === 'network') {
        const pos = networkAnchor(n, idx);
        return { ...n, x: pos.x, y: pos.y };
      }
      return {
        ...n,
        x: layoutMode === 'tiered' ? tierX(n.tier) : width / 2 + Math.cos(idx) * 140,
        y: height / 2 + Math.sin(idx * 1.4) * Math.min(height * 0.34, 150),
      };
    });

    const simLinks: SimLink[] = visibleLinks.map((l) => ({
      ...l,
      source: l.source,
      target: l.target,
    }));

    const simulation = d3
      .forceSimulation<SimNode>(simNodes)
      .force(
        'link',
        d3
          .forceLink<SimNode, SimLink>(simLinks)
          .id((d) => d.id)
          .distance((d) => {
            if (d.linkType === 'identity-binding') return layoutMode === 'tiered' ? 115 : 95;
            if (d.linkType === 'attribute-fact') return Math.max(95, 175 - d.strength * 65);
            if (d.linkType === 'fact-fact') return Math.max(72, 128 - d.strength * 45);
            if (d.linkType === 'attribute-attribute') return Math.max(68, 118 - d.strength * 40);
            if (d.linkType === 'stack-pipeline') return 85;
            return 135;
          })
          .strength((d) => {
            if (layoutMode === 'tiered') return 0.16;
            if (d.linkType === 'fact-fact' || d.linkType === 'attribute-attribute') {
              return 0.2 + d.strength * 0.22;
            }
            return 0.24 + d.strength * 0.26;
          })
      )
      .force(
        'charge',
        d3.forceManyBody<SimNode>().strength((d) => {
          if (d.kind === 'persona') return -420;
          if (d.kind === 'cloudbrain-module') return -260;
          return layoutMode === 'network' ? -245 : -210;
        })
      )
      .force(
        'collide',
        d3.forceCollide<SimNode>().radius((d) => getNodeRadius(d) + 20)
      );

    if (layoutMode === 'tiered') {
      simulation
        .force('x', d3.forceX<SimNode>((d) => tierX(d.tier)).strength(0.72))
        .force('y', d3.forceY<SimNode>(height / 2).strength(0.08));
    } else if (layoutMode === 'network') {
      simulation
        .force(
          'x',
          d3
            .forceX<SimNode>((d) => {
              if (d.kind === 'persona') return width * 0.1;
              if (d.kind === 'attribute') return width * 0.28;
              if (d.kind === 'fact') return width * 0.61;
              return width * 0.88;
            })
            .strength((d) => (d.kind === 'cloudbrain-module' || d.kind === 'persona' ? 0.65 : 0.34))
        )
        .force(
          'y',
          d3
            .forceY<SimNode>((d) => {
              if (d.moduleId === 'redis-go') return height * 0.34;
              if (d.moduleId === 'qdrant') return height * 0.68;
              return height * 0.5;
            })
            .strength((d) => (d.moduleId === 'redis-go' || d.moduleId === 'qdrant' ? 0.52 : 0.09))
        );
    } else {
      simulation
        .force('center', d3.forceCenter(width / 2, height / 2))
        .force('x', d3.forceX<SimNode>(width / 2).strength(0.05))
        .force('y', d3.forceY<SimNode>(height / 2).strength(0.05));
    }

    // Links layer
    const linkGroup = zoomLayer.append('g').attr('class', 'd3-links');
    const linkSelection = linkGroup
      .selectAll<SVGPathElement, SimLink>('path')
      .data(simLinks, (d) => d.id)
      .join('path')
      .attr('fill', 'none')
      .attr('stroke', (d) => {
        if (!d.active) return 'rgba(147, 155, 169, 0.14)';
        if (d.linkType === 'attribute-fact') return '#efdaab';
        if (d.linkType === 'fact-fact') return '#34d399';
        if (d.linkType === 'attribute-attribute') return '#f59e0b';
        if (d.linkType === 'identity-binding') return '#d0b27a';
        if (d.linkType === 'stack-pipeline') return '#38bdf8';
        return '#38bdf8';
      })
      .attr('stroke-dasharray', (d) => {
        if (d.linkType === 'fact-fact') return '5 3';
        if (d.linkType === 'attribute-attribute') return '2 3';
        if (d.linkType === 'stack-pipeline') return '3 4';
        return null;
      })
      .attr('marker-end', (d) => {
        if (layoutMode !== 'network' || !d.active) return null;
        if (d.linkType === 'attribute-fact') return 'url(#arrow-gold)';
        if (d.linkType === 'fact-storage') return 'url(#arrow-sky)';
        return null;
      })
      .attr('stroke-width', (d) => 0.9 + d.strength * 2.1)
      .attr('stroke-opacity', (d) => (d.active ? 0.28 + d.strength * 0.44 : 0.12));

    // Edge relation labels (shown on focused edges)
    const linkLabelGroup = zoomLayer.append('g').attr('class', 'd3-link-labels');
    const linkLabelSelection = linkLabelGroup
      .selectAll<SVGTextElement, SimLink>('text')
      .data(simLinks, (d) => d.id)
      .join('text')
      .attr('text-anchor', 'middle')
      .attr('fill', '#efdaab')
      .attr('font-size', '9px')
      .attr('font-family', 'JetBrains Mono, monospace')
      .attr('pointer-events', 'none')
      .attr('opacity', 0)
      .text((d) => `${d.relation} · ${Math.round(d.strength * 100)}%`);

    // Nodes layer
    const nodeGroup = zoomLayer.append('g').attr('class', 'd3-nodes');
    const nodeSelection = nodeGroup
      .selectAll<SVGGElement, SimNode>('g')
      .data(simNodes, (d) => d.id)
      .join('g')
      .attr('cursor', 'grab')
      .on('click', (_ev, d) => {
        setSelectedNodeId(d.id);
      })
      .on('mouseenter', (_ev, d) => {
        setHoveredNodeId(d.id);
      })
      .on('mouseleave', () => {
        setHoveredNodeId(null);
      });

    // Draw distinct geometric glyphs per node kind
    nodeSelection.each(function (d) {
      const g = d3.select(this);
      const r = getNodeRadius(d);
      const color = getNodeColor(d);

      if (d.kind === 'persona') {
        g.append('circle')
          .attr('r', r + 6)
          .attr('fill', 'none')
          .attr('stroke', color)
          .attr('stroke-opacity', 0.35)
          .attr('stroke-dasharray', '3 3');
        g.append('circle')
          .attr('r', r)
          .attr('fill', '#141923')
          .attr('stroke', color)
          .attr('stroke-width', 2.2);
      } else if (d.kind === 'attribute') {
        g.append('path')
          .attr('d', diamondPath(r + 2))
          .attr('fill', '#121720')
          .attr('stroke', color)
          .attr('stroke-width', 1.7);
      } else if (d.kind === 'cloudbrain-module') {
        if (layoutMode === 'network' && (d.moduleId === 'redis-go' || d.moduleId === 'qdrant')) {
          g.append('path')
            .attr('d', hexagonPath(r + 6))
            .attr('fill', 'none')
            .attr('stroke', '#38bdf8')
            .attr('stroke-opacity', 0.4)
            .attr('stroke-dasharray', '3 3');
        }
        g.append('path')
          .attr('d', hexagonPath(r))
          .attr('fill', '#0d131c')
          .attr('stroke', color)
          .attr('stroke-width', 1.6);
      } else {
        // RAG Fact node
        g.append('circle')
          .attr('r', r)
          .attr('fill', '#0f161e')
          .attr('stroke', color)
          .attr('stroke-width', 1.5);
        g.append('circle')
          .attr('r', Math.max(3, r * 0.34))
          .attr('fill', color)
          .attr('fill-opacity', 0.65);
      }

      // Label
      g.append('text')
        .attr('dy', r + 13)
        .attr('text-anchor', 'middle')
        .attr('fill', '#f0eee8')
        .attr('font-size', d.kind === 'persona' ? '11.5px' : '10px')
        .attr('font-weight', d.kind === 'persona' || d.kind === 'cloudbrain-module' ? '600' : '500')
        .attr('font-family', 'Manrope, sans-serif')
        .attr('pointer-events', 'none')
        .text(d.label.length > 22 ? `${d.label.slice(0, 21)}…` : d.label);

      // Compact tier/subkind tag under persona & cloudbrain modules
      if (d.kind === 'persona' || d.kind === 'cloudbrain-module') {
        g.append('text')
          .attr('dy', r + 24)
          .attr('text-anchor', 'middle')
          .attr('fill', 'rgba(147,155,169,0.78)')
          .attr('font-size', '8.5px')
          .attr('font-family', 'JetBrains Mono, monospace')
          .attr('pointer-events', 'none')
          .text(d.kind === 'persona' ? 'ACTIVE PERSONA' : d.subKind.slice(0, 22));
      }
    });

    // Drag behavior
    const drag = d3
      .drag<SVGGElement, SimNode>()
      .on('start', (event, d) => {
        if (!event.active) simulation.alphaTarget(0.25).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on('drag', (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on('end', (event, d) => {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      });

    nodeSelection.call(drag);

    // Zoom & pan
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.45, 2.6])
      .on('zoom', (event) => {
        zoomLayer.attr('transform', event.transform.toString());
      });

    zoomBehaviorRef.current = zoom;
    svg.call(zoom);

    simulation.on('tick', () => {
      linkSelection.attr('d', (d) => {
        const s = d.source as SimNode;
        const t = d.target as SimNode;
        const sx = s.x ?? 0;
        const sy = s.y ?? 0;
        const tx = t.x ?? 0;
        const ty = t.y ?? 0;
        const dx = tx - sx;
        const dy = ty - sy;
        const dr = Math.sqrt(dx * dx + dy * dy) * 1.45;
        if (
          d.linkType === 'stack-pipeline' ||
          d.linkType === 'fact-fact' ||
          d.linkType === 'attribute-attribute'
        ) {
          return `M${sx},${sy}A${dr},${dr} 0 0,1 ${tx},${ty}`;
        }
        const mx = (sx + tx) / 2;
        return `M${sx},${sy} C${mx},${sy} ${mx},${ty} ${tx},${ty}`;
      });

      linkLabelSelection
        .attr('x', (d) => (((d.source as SimNode).x ?? 0) + ((d.target as SimNode).x ?? 0)) / 2)
        .attr('y', (d) => (((d.source as SimNode).y ?? 0) + ((d.target as SimNode).y ?? 0)) / 2 - 4);

      nodeSelection.attr('transform', (d) => `translate(${d.x ?? 0},${d.y ?? 0})`);
    });

    // Warm start layout cleanly so initial render is readable quickly
    for (let i = 0; i < 40; i++) {
      simulation.tick();
    }

    return () => {
      simulation.stop();
    };
  }, [visibleNodes, visibleLinks, dimensions, layoutMode]);

  // Fast highlight update without restarting simulation
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);

    const hasFocus = Boolean(activeFocusId);

    svg
      .selectAll<SVGGElement, SimNode>('.d3-nodes > g')
      .transition()
      .duration(140)
      .attr('opacity', (d) => {
        if (!hasFocus) return 1;
        return focusNeighborhood.neighborIds.has(d.id) ? 1 : 0.2;
      });

    svg
      .selectAll<SVGPathElement, SimLink>('.d3-links > path')
      .transition()
      .duration(140)
      .attr('stroke-opacity', (d) => {
        if (!hasFocus) return d.active ? 0.24 + d.strength * 0.42 : 0.12;
        return focusNeighborhood.edgeIds.has(d.id) ? 0.92 : 0.06;
      })
      .attr('stroke-width', (d) => {
        if (hasFocus && focusNeighborhood.edgeIds.has(d.id)) {
          return 1.6 + d.strength * 2.4;
        }
        return 0.9 + d.strength * 2.1;
      });

    svg
      .selectAll<SVGTextElement, SimLink>('.d3-link-labels > text')
      .transition()
      .duration(140)
      .attr('opacity', (d) => (hasFocus && focusNeighborhood.edgeIds.has(d.id) ? 0.92 : 0));
  }, [activeFocusId, focusNeighborhood]);

  const handleZoomBy = (factor: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current).transition().duration(200).call(zoomBehaviorRef.current.scaleBy, factor);
  };

  const handleResetZoom = () => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(220)
      .call(zoomBehaviorRef.current.transform, d3.zoomIdentity);
  };

  const handleQuerySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(queryDraft.trim());
  };

  const handleAddFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factTitle.trim() || !factContent.trim()) {
      toast.error('Provide both a title and fact content to store in RAG.');
      return;
    }
    setSavingFact(true);
    try {
      const parsedTags = factTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await ragService.addMemoryToCloudBrain(selectedPersona, {
        title: factTitle.trim(),
        content: factContent.trim(),
        category: factCategory,
        tags: parsedTags.length > 0 ? parsedTags : [factCategory, 'mempalace'],
      });
      toast.success(`Stored "${factTitle.trim()}" into ${selectedPersona.name}'s RAG & CloudBrain graph.`);
      setFactTitle('');
      setFactContent('');
      setFactTags('');
      setIsAddingFact(false);
      await buildMemoryGraph(activeQuery, brainMode, false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to store fact in RAG.');
    } finally {
      setSavingFact(false);
    }
  };

  const selectedNode = useMemo(() => {
    if (!graphData) return null;
    return graphData.nodes.find((n) => n.id === selectedNodeId) || graphData.nodes[0] || null;
  }, [graphData, selectedNodeId]);

  const selectedNodeConnections = useMemo(() => {
    if (!graphData || !selectedNode) return [];
    return graphData.links
      .filter((l) => l.source === selectedNode.id || l.target === selectedNode.id)
      .map((l) => {
        const peerId = l.source === selectedNode.id ? l.target : l.source;
        const peer = graphData.nodes.find((n) => n.id === peerId);
        return { link: l, peer };
      })
      .filter((item): item is { link: PersonaMemoryGraphLink; peer: PersonaMemoryGraphNode } => Boolean(item.peer))
      .sort((a, b) => b.link.strength - a.link.strength);
  }, [graphData, selectedNode]);

  const stackModulesByLayer = useMemo(() => {
    const groups: Record<CloudbrainStackLayer, CloudbrainStackModule[]> = {
      'twin-brain': [],
      'fabric-vector': [],
      'memory-graph': [],
      'repo-tool-intel': [],
    };
    (graphData?.stackModules || []).forEach((m) => {
      if (groups[m.layer]) groups[m.layer].push(m);
    });
    return groups;
  }, [graphData?.stackModules]);

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Persona Selector, Twin-Brain Mode, Layout & Semantic Query */}
      <div className="rounded-lg bg-[#0d1117] border border-white/10 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-lg font-medium text-[#f0eee8]">
              Persona Memory Associations & VPS CloudBrain Fabric
            </h3>
            <p className="text-xs text-[#939ba9] mt-0.5">
              D3 force graph mapping {selectedPersona.name}&apos;s behavioral attributes and RAG-stored facts across NotebookLM, Open-Notebook, Redis Go, Qdrant, MemPalace, OpenViking, Graphite, Graphify, Understand-Anything, and CLI-Anything.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {personas.length > 1 && onSelectPersona && (
              <select
                aria-label="Select Persona"
                value={selectedPersona.id}
                onChange={(e) => {
                  const found = personas.find((p) => p.id === e.target.value);
                  if (found) onSelectPersona(found);
                }}
                className="h-8 px-2.5 rounded-md bg-[#080b10] border border-white/15 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              >
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.role}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setIsAddingFact((prev) => !prev)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAddingFact ? 'Close Fact Form' : 'Add RAG Fact'}</span>
            </button>

            <button
              type="button"
              onClick={() => buildMemoryGraph(activeQuery, brainMode, true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60 hover:text-[#efdaab] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>Re-index</span>
            </button>
          </div>
        </div>

        {/* Inline Add RAG Fact Drawer */}
        {isAddingFact && (
          <form
            onSubmit={handleAddFact}
            className="p-4 rounded-md bg-[#080b10] border border-[#d0b27a]/40 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-[#efdaab]">
                Commit New Fact into {selectedPersona.name}&apos;s RAG + MemPalace + Qdrant Index
              </div>
              <button
                type="button"
                onClick={() => setIsAddingFact(false)}
                className="text-[#939ba9] hover:text-[#f0eee8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                required
                maxLength={100}
                value={factTitle}
                onChange={(e) => setFactTitle(e.target.value)}
                placeholder="Fact title (e.g., Bifrost Epoch Failover Rule)"
                className="h-8 px-3 rounded bg-[#0d1117] border border-white/10 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              />
              <select
                value={factCategory}
                onChange={(e) => setFactCategory(e.target.value as RagChunkCategory)}
                className="h-8 px-2.5 rounded bg-[#0d1117] border border-white/10 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              >
                <option value="memory">Core Memory (MemPalace + Redis Go)</option>
                <option value="cloudbrain">CloudBrain Log (OpenViking + Notebook)</option>
                <option value="source">Notebook Source (NotebookLM + Graphify)</option>
              </select>
              <input
                type="text"
                value={factTags}
                onChange={(e) => setFactTags(e.target.value)}
                placeholder="Tags (comma separated, e.g., rust, qdrant, cli)"
                className="h-8 px-3 rounded bg-[#0d1117] border border-white/10 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              />
            </div>
            <textarea
              rows={2}
              required
              maxLength={800}
              value={factContent}
              onChange={(e) => setFactContent(e.target.value)}
              placeholder="Enter factual knowledge, operational memory, or repository insight to bind against behavioral attributes..."
              className="w-full p-2.5 rounded bg-[#0d1117] border border-white/10 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddingFact(false)}
                className="px-3 py-1.5 rounded text-xs text-[#939ba9] hover:text-[#f0eee8] border border-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingFact}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-50"
              >
                {savingFact && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>Store &amp; Re-link Graph</span>
              </button>
            </div>
          </form>
        )}

        {/* Controls Bar: Query, Brain Mode, Layout, Filter & Threshold */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
          <form onSubmit={handleQuerySubmit} className="flex items-center gap-2 flex-1 min-w-[240px] max-w-md">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#939ba9] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={queryDraft}
                onChange={(e) => setQueryDraft(e.target.value)}
                placeholder="Probe semantic resonance (e.g., sentinel, rust, voice)..."
                className="w-full h-8 pl-8 pr-7 rounded-md bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
              />
              {queryDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setQueryDraft('');
                    setActiveQuery('');
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#939ba9] hover:text-[#f0eee8]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="h-8 px-3 rounded-md text-xs font-medium border border-[#d0b27a]/40 text-[#efdaab] hover:bg-[#d0b27a]/10 whitespace-nowrap shrink-0"
            >
              Trace
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            {/* Twin-Brain Mode Switch */}
            <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#080b10] border border-white/10">
              {(
                [
                  { id: 'hybrid', label: 'Twin-Brain Hybrid' },
                  { id: 'notebooklm', label: 'NotebookLM' },
                  { id: 'open-notebook', label: 'Open-Notebook' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setBrainMode(m.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                    brainMode === m.id
                      ? 'bg-[#d0b27a]/20 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Layout Mode Switch (including Toggleable Relational Network View) */}
            <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#080b10] border border-white/10">
              <button
                type="button"
                onClick={() => setLayoutMode('network')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                  layoutMode === 'network'
                    ? 'bg-[#d0b27a]/22 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                <Network className="w-3 h-3" />
                <span>Network View</span>
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('tiered')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                  layoutMode === 'tiered'
                    ? 'bg-[#d0b27a]/20 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                4-Tier Flow
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('force')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                  layoutMode === 'force'
                    ? 'bg-[#d0b27a]/20 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                Force Cluster
              </button>
            </div>
          </div>
        </div>

        {/* Camelot-VPS Redis / Qdrant Live Infrastructure Bridge Bar */}
        {infraStatus && (
          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#efdaab]">
                <Server className="w-3.5 h-3.5 text-[#d0b27a]" />
                <span>Camelot-VPS:</span>
                <span className="text-[#f0eee8]">{infraStatus.host}</span>
              </span>
              <span className="text-[#939ba9]">
                Qdrant{' '}
                <span className="text-sky-400">{infraStatus.qdrant.collection}</span>{' '}
                <span className="tabular-nums text-[#f0eee8]">
                  ({infraStatus.qdrant.pointsCount} vec · {infraStatus.qdrant.vectorDim}d
                  {typeof infraStatus.qdrant.latencyMs === 'number'
                    ? ` · ${infraStatus.qdrant.latencyMs}ms`
                    : ''}
                  )
                </span>{' '}
                <span
                  className={
                    infraStatus.qdrant.status === 'online'
                      ? 'text-emerald-400'
                      : infraStatus.qdrant.status === 'local-mesh'
                        ? 'text-[#efdaab]'
                        : 'text-rose-400'
                  }
                >
                  [{infraStatus.qdrant.status}]
                </span>
              </span>
              <span className="text-[#939ba9]">
                Redis Go{' '}
                <span className="text-emerald-400">{infraStatus.redis.streamChannel}</span>{' '}
                <span className="tabular-nums text-[#f0eee8]">
                  ({infraStatus.redis.hotKeys} keys
                  {typeof infraStatus.redis.latencyMs === 'number'
                    ? ` · ${infraStatus.redis.latencyMs}ms`
                    : ''}
                  )
                </span>{' '}
                <span
                  className={
                    infraStatus.redis.status === 'online'
                      ? 'text-emerald-400'
                      : infraStatus.redis.status === 'local-mesh'
                        ? 'text-[#efdaab]'
                        : 'text-rose-400'
                  }
                >
                  [{infraStatus.redis.status}]
                </span>
              </span>
            </div>

            <button
              type="button"
              onClick={handleSyncInfra}
              disabled={probingInfra}
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded border border-sky-400/35 text-[11px] font-medium text-sky-300 hover:bg-sky-400/10 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
            >
              {probingInfra ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Database className="w-3 h-3" />
              )}
              <span>Sync Redis / Qdrant</span>
            </button>
          </div>
        )}
      </div>

      {/* Summary Telemetry Strip (Unboxed Tabular Numerals) */}
      {graphData && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-px bg-white/10 border border-white/10 rounded-lg overflow-hidden">
          <div className="bg-[#0d1117] px-4 py-3">
            <div className="text-[11px] text-[#939ba9]">Behavioral Attributes</div>
            <div className="mt-0.5 text-lg font-mono tabular-nums text-[#efdaab]">
              {graphData.metrics.attributeCount}
            </div>
          </div>
          <div className="bg-[#0d1117] px-4 py-3">
            <div className="text-[11px] text-[#939ba9]">RAG-Stored Facts</div>
            <div className="mt-0.5 text-lg font-mono tabular-nums text-emerald-400">
              {graphData.metrics.factCount}
            </div>
          </div>
          <div className="bg-[#0d1117] px-4 py-3">
            <div className="text-[11px] text-[#939ba9]">Relational Links · Cross</div>
            <div className="mt-0.5 text-lg font-mono tabular-nums text-[#f0eee8]">
              {graphData.metrics.associationCount}{' '}
              <span className="text-xs text-emerald-400">
                +{graphData.metrics.relationalCrossLinks ?? 0} cross
              </span>
            </div>
          </div>
          <div className="bg-[#0d1117] px-4 py-3">
            <div className="text-[11px] text-[#939ba9]">Qdrant Vectors · Redis Hot</div>
            <div className="mt-0.5 text-lg font-mono tabular-nums text-sky-400">
              {graphData.metrics.qdrantVectors}{' '}
              <span className="text-xs text-[#939ba9]">/ {graphData.metrics.redisHotKeys} keys</span>
            </div>
          </div>
          <div className="bg-[#0d1117] px-4 py-3 col-span-2 md:col-span-1">
            <div className="text-[11px] text-[#939ba9]">MemPalace Rooms · Epoch</div>
            <div className="mt-0.5 text-lg font-mono tabular-nums text-[#f0eee8]">
              {graphData.metrics.memPalaceRooms}{' '}
              <span className="text-xs text-[#d0b27a]">· #{graphData.authorityEpoch}</span>
            </div>
          </div>
        </div>
      )}

      {/* Main Split: D3 Interactive Canvas (8 cols) + Node & CloudBrain Inspector (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: D3 SVG Graph Canvas */}
        <div className="xl:col-span-8 rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'all', label: 'Full Fabric' },
                  { id: 'persona-memory', label: 'Attributes & RAG Facts' },
                  { id: 'cloudbrain-stack', label: 'RAG → CloudBrain Stack' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    filterMode === f.id
                      ? 'bg-[#d0b27a]/18 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-[11px] text-[#939ba9]">
                <span>Min Link</span>
                <input
                  type="range"
                  min={0}
                  max={75}
                  step={5}
                  value={Math.round(minStrength * 100)}
                  onChange={(e) => setMinStrength(Number(e.target.value) / 100)}
                  className="w-20 accent-[#d0b27a]"
                />
                <span className="font-mono tabular-nums text-[#efdaab] w-8">
                  {Math.round(minStrength * 100)}%
                </span>
              </label>

              <div className="flex items-center gap-1 border-l border-white/10 pl-2">
                <button
                  type="button"
                  onClick={() => handleZoomBy(1.22)}
                  title="Zoom In"
                  className="p-1.5 rounded text-[#939ba9] hover:text-[#f0eee8] hover:bg-white/5"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleZoomBy(0.82)}
                  title="Zoom Out"
                  className="p-1.5 rounded text-[#939ba9] hover:text-[#f0eee8] hover:bg-white/5"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleResetZoom}
                  title="Reset View"
                  className="p-1.5 rounded text-[#939ba9] hover:text-[#f0eee8] hover:bg-white/5"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Interactive SVG Mount */}
          <div ref={containerRef} className={`relative w-full ${heightClassName} bg-[#080b10]`}>
            {loading && !graphData ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-[#939ba9]">
                <Loader2 className="w-5 h-5 animate-spin text-[#d0b27a]" />
                <span>Indexing persona attributes and RAG vectors…</span>
              </div>
            ) : error ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <div className="text-sm text-red-400">{error}</div>
                <button
                  type="button"
                  onClick={() => buildMemoryGraph(activeQuery, brainMode, false)}
                  className="px-3 py-1.5 rounded text-xs bg-[#d0b27a] text-[#080b10] font-medium"
                >
                  Retry Graph Sync
                </button>
              </div>
            ) : (
              <svg
                ref={svgRef}
                width={dimensions.width}
                height={dimensions.height}
                className="w-full h-full block select-none"
                role="img"
                aria-label={`D3 Persona Memory Association Graph for ${selectedPersona.name}`}
              />
            )}
          </div>

          {/* Legend Strip */}
          <div className="px-4 py-2.5 border-t border-white/10 bg-[#0d1117] flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#939ba9]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rotate-45 border border-[#d0b27a] bg-[#121720]" />
                <span>Behavioral Attribute</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                <span>RAG Fact</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 border border-sky-400 bg-[#0d131c]" />
                <span>Redis Go / Qdrant</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0 border-t border-[#efdaab]" />
                <span>Attr ↔ Fact</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0 border-t border-dashed border-emerald-400" />
                <span>Fact ↔ Fact</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0 border-t border-dotted border-amber-400" />
                <span>Attr ↔ Attr</span>
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#939ba9]/80">
              {layoutMode === 'network' ? 'Network View active · ' : ''}Drag nodes · Scroll to zoom · Click to inspect
            </span>
          </div>
        </div>

        {/* Right: Selected Node & Association Provenance Inspector */}
        <div className="xl:col-span-4 space-y-5">
          {selectedNode ? (
            <div className="rounded-lg bg-[#0d1117] border border-white/10 p-5 space-y-4">
              <div className="border-b border-white/10 pb-3">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#d0b27a]">
                  <span className="uppercase">
                    Tier 0{selectedNode.tier} · {selectedNode.kind}
                  </span>
                  <span className="tabular-nums text-[#939ba9]">
                    Resonance {Math.round(selectedNode.resonance * 100)}%
                  </span>
                </div>
                <h4 className="mt-1 font-serif text-xl font-medium text-[#f0eee8] leading-snug">
                  {selectedNode.label}
                </h4>
                <div className="text-xs text-[#939ba9] mt-0.5">{selectedNode.subKind}</div>
              </div>

              <p className="text-xs text-[#f0eee8]/85 leading-relaxed">{selectedNode.fullText}</p>

              <div className="divide-y divide-white/10 text-xs border-t border-white/10">
                <div className="py-2 flex items-center justify-between gap-2">
                  <span className="text-[#939ba9]">CloudBrain URI</span>
                  <span className="font-mono text-[11px] text-[#efdaab] truncate max-w-[210px]">
                    {selectedNode.cloudbrainUri}
                  </span>
                </div>
                {selectedNode.sourceRef && (
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#939ba9]">Storage / Endpoint</span>
                    <span className="font-mono text-[11px] text-[#f0eee8] truncate max-w-[210px]">
                      {selectedNode.sourceRef}
                    </span>
                  </div>
                )}
                {selectedNode.tags.length > 0 && (
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#939ba9]">Indexed Terms</span>
                    <span className="font-mono text-[11px] text-[#939ba9] truncate max-w-[210px]">
                      {selectedNode.tags.join(' · ')}
                    </span>
                  </div>
                )}
              </div>

              {/* Connected Associations List */}
              <div className="pt-3 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between text-xs text-[#939ba9]">
                  <span className="inline-flex items-center gap-1.5">
                    <GitBranch className="w-3.5 h-3.5 text-[#d0b27a]" />
                    <span>Connected Associations</span>
                  </span>
                  <span className="font-mono tabular-nums">{selectedNodeConnections.length}</span>
                </div>

                {selectedNodeConnections.length === 0 ? (
                  <div className="text-xs text-[#939ba9]/70">
                    No active edges at the current strength threshold.
                  </div>
                ) : (
                  <div className="divide-y divide-white/10 border border-white/10 rounded-md bg-[#080b10] max-h-60 overflow-y-auto">
                    {selectedNodeConnections.slice(0, 10).map(({ link, peer }) => (
                      <button
                        key={link.id}
                        type="button"
                        onClick={() => setSelectedNodeId(peer.id)}
                        className="w-full text-left px-3 py-2 hover:bg-white/[0.04] transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-[#f0eee8] truncate">{peer.label}</div>
                          <div className="text-[10px] font-mono text-[#939ba9] truncate">
                            {link.relation}
                            {link.matchedTerms.length > 0
                              ? ` · ${link.matchedTerms.slice(0, 2).join(', ')}`
                              : ''}
                          </div>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-[#efdaab] shrink-0">
                          {Math.round(link.strength * 100)}%
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {graphData && (
            <div className="rounded-lg bg-[#0d1117] border border-white/10 p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-[#939ba9]">
                <span className="inline-flex items-center gap-1.5">
                  <Brain className="w-3.5 h-3.5 text-[#d0b27a]" />
                  <span>Graph Receipt Hash</span>
                </span>
                <span className="font-mono text-[11px] text-[#efdaab]">
                  Epoch #{graphData.authorityEpoch}
                </span>
              </div>
              <div className="font-mono text-[11px] text-[#f0eee8]/80 truncate">
                sha256:{graphData.receiptHash}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Dynamic VPS CloudBrain Architecture Matrix (All 10 Integrated Engines) */}
      {graphData && graphData.stackModules.length > 0 && (
        <div className="rounded-lg bg-[#0d1117] border border-white/10 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-medium text-[#f0eee8]">
                <Layers className="w-4 h-4 text-[#d0b27a]" />
                <span>VPS CloudBrain Dynamic Integration Stack</span>
              </div>
              <div className="text-xs text-[#939ba9] mt-0.5">
                Click any CloudBrain subsystem to isolate its persona attribute and RAG fact bindings inside the D3 graph above.
              </div>
            </div>
            <div className="text-xs font-mono text-[#939ba9] tabular-nums">
              {graphData.stackModules.length} engines · Mode: {brainMode}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {(['twin-brain', 'fabric-vector', 'memory-graph', 'repo-tool-intel'] as const).map(
              (layerKey) => (
                <div key={layerKey} className="space-y-2">
                  <div className="text-[11px] font-mono text-[#d0b27a] border-b border-white/10 pb-1.5">
                    {STACK_LAYER_LABELS[layerKey]}
                  </div>
                  <div className="space-y-2">
                    {stackModulesByLayer[layerKey].map((mod) => {
                      const stackNodeId = `stack:${mod.id}`;
                      const isSelected = selectedNodeId === stackNodeId;
                      const isMuted =
                        (brainMode === 'open-notebook' && mod.id === 'notebooklm') ||
                        (brainMode === 'notebooklm' && mod.id === 'open-notebook');
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => {
                            if (filterMode === 'persona-memory') setFilterMode('all');
                            setSelectedNodeId(stackNodeId);
                          }}
                          className={`w-full text-left p-3 rounded-md border transition-colors ${
                            isSelected
                              ? 'bg-[#d0b27a]/12 border-[#d0b27a]/70'
                              : 'bg-[#080b10] border-white/10 hover:border-white/25'
                          } ${isMuted ? 'opacity-50' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[#f0eee8] truncate">
                              {mod.name}
                            </span>
                            <Database className="w-3 h-3 text-[#939ba9] shrink-0" />
                          </div>
                          <div className="text-[11px] font-mono text-[#d0b27a]/85 mt-0.5 truncate">
                            {mod.runtime}
                          </div>
                          <p className="text-[11px] text-[#939ba9] mt-1 line-clamp-2 leading-snug">
                            {mod.role}
                          </p>
                          <div className="text-[10px] font-mono text-[#939ba9]/75 mt-1.5 truncate">
                            {mod.uriScheme}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
