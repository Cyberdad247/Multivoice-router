import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  Layers,
  Loader2,
  Maximize2,
  Plus,
  RefreshCw,
  Search,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona } from '../../types/persona';
import {
  CloudbrainStackLayer,
  CloudbrainStackModule,
  PersonaMemoryAssociationGraphResponse,
  PersonaMemoryGraphLink,
  PersonaMemoryGraphNode,
  VpsConnectionProfile,
} from '../../types/ecosystem';
import { RagChunkCategory } from '../../types/rag';
import { ragService } from '../../services/rag-service';

interface D3PersonaMemoryGraphProps {
  personas: Persona[];
  selectedPersona: Persona;
  onSelectPersona?: (persona: Persona) => void;
  vpsProfile: VpsConnectionProfile;
  heightClassName?: string;
}

type LayoutMode = 'force' | 'concentric' | 'flow';
type GraphScope = 'all' | 'memory-only' | 'stack-focus';
type BrainMode = 'hybrid' | 'notebooklm' | 'open-notebook';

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

const NODE_PALETTE = {
  persona: { fill: '#2a2315', stroke: '#efdaab', text: '#efdaab' },
  attribute: { fill: '#1f1b13', stroke: '#d0b27a', text: '#f0eee8' },
  factMemory: { fill: '#0e241d', stroke: '#34d399', text: '#d1fae5' },
  factCloudbrain: { fill: '#0e202c', stroke: '#38bdf8', text: '#e0f2fe' },
  factSource: { fill: '#211530', stroke: '#c084fc', text: '#f3e8ff' },
  stackTwinBrain: { fill: '#271c0d', stroke: '#f59e0b', text: '#fef3c7' },
  stackFabric: { fill: '#0d222d', stroke: '#38bdf8', text: '#e0f2fe' },
  stackMemoryGraph: { fill: '#1b1630', stroke: '#a78bfa', text: '#ede9fe' },
  stackRepoTool: { fill: '#0d261e', stroke: '#34d399', text: '#d1fae5' },
} as const;

const STACK_LAYER_ORDER: { id: CloudbrainStackLayer; label: string; accent: string }[] = [
  { id: 'twin-brain', label: 'Twin-Brain Notebooks', accent: '#f59e0b' },
  { id: 'fabric-vector', label: 'Redis+Go Fabric & Qdrant', accent: '#38bdf8' },
  { id: 'memory-graph', label: 'MemPalace · OpenViking · Graphite', accent: '#a78bfa' },
  { id: 'repo-tool-intel', label: 'Graphify · Understand-Anything · CLI-Anything', accent: '#34d399' },
];

function getNodeColors(node: PersonaMemoryGraphNode) {
  if (node.kind === 'persona') return NODE_PALETTE.persona;
  if (node.kind === 'attribute') return NODE_PALETTE.attribute;
  if (node.kind === 'fact') {
    if (node.subKind === 'cloudbrain') return NODE_PALETTE.factCloudbrain;
    if (node.subKind === 'source') return NODE_PALETTE.factSource;
    return NODE_PALETTE.factMemory;
  }
  switch (node.stackLayer) {
    case 'twin-brain':
      return NODE_PALETTE.stackTwinBrain;
    case 'fabric-vector':
      return NODE_PALETTE.stackFabric;
    case 'memory-graph':
      return NODE_PALETTE.stackMemoryGraph;
    default:
      return NODE_PALETTE.stackRepoTool;
  }
}

function getNodeRadius(node: PersonaMemoryGraphNode): number {
  if (node.kind === 'persona') return 24;
  if (node.kind === 'attribute') return 15;
  if (node.kind === 'cloudbrain-module') return 16;
  return 10 + Math.round(node.weight * 5);
}

function getEndpointId(endpoint: string | SimNode): string {
  return typeof endpoint === 'string' ? endpoint : endpoint.id;
}

export function D3PersonaMemoryGraph({
  personas,
  selectedPersona,
  onSelectPersona,
  vpsProfile,
  heightClassName = 'h-[540px]',
}: D3PersonaMemoryGraphProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const [graphData, setGraphData] = useState<PersonaMemoryAssociationGraphResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [brainMode, setBrainMode] = useState<BrainMode>('hybrid');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('force');
  const [graphScope, setGraphScope] = useState<GraphScope>('all');
  const [minStrength, setMinStrength] = useState<number>(0.2);
  const [probeInput, setProbeInput] = useState<string>('');
  const [activeQuery, setActiveQuery] = useState<string>('');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: 820,
    height: 540,
  });

  // Add Fact inline panel state
  const [showAddFact, setShowAddFact] = useState(false);
  const [newFactTitle, setNewFactTitle] = useState('');
  const [newFactContent, setNewFactContent] = useState('');
  const [newFactCategory, setNewFactCategory] = useState<RagChunkCategory>('cloudbrain');
  const [newFactTags, setNewFactTags] = useState('');
  const [committingFact, setCommittingFact] = useState(false);

  const activeHost =
    (vpsProfile.networkRoute === 'tailscale'
      ? vpsProfile.tailscaleHost
      : vpsProfile.publicHost
    ).trim() || vpsProfile.hostname || 'camelot-vps-hub';

  // Fetch & build real persona memory association graph from local RAG store + VPS CloudBrain API
  const buildMemoryGraph = useCallback(
    async (queryText: string, mode: BrainMode, forceReindex = false) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const indexedChunks = await ragService.indexPersona(selectedPersona, forceReindex);
        const similarityMap = new Map<string, number>();

        if (queryText.trim()) {
          const matches = await ragService.searchPersonaRag(selectedPersona, queryText.trim(), {
            topK: 14,
            minThreshold: 0.05,
            emitTelemetry: true,
          });
          matches.forEach((m) => similarityMap.set(m.chunk.id, m.similarity));
        }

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
          query: queryText.trim(),
          chunks: indexedChunks.map((c) => ({
            id: c.id,
            category: c.category,
            title: c.title,
            content: c.content,
            tags: c.tags,
            sourceRef: c.sourceRef,
            similarity: similarityMap.get(c.id),
          })),
        };

        const res = await fetch('/api/camelot-vps/cloudbrain/memory-graph', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to compute persona memory association graph.');
        }

        setGraphData(data as PersonaMemoryAssociationGraphResponse);
        setSelectedNodeId((prev) =>
          data.nodes?.some((n: PersonaMemoryGraphNode) => n.id === prev)
            ? prev
            : `persona:${selectedPersona.id}`
        );
      } catch (err: any) {
        setErrorMsg(err?.message || 'Unable to load persona memory graph.');
      } finally {
        setLoading(false);
      }
    },
    [selectedPersona]
  );

  useEffect(() => {
    buildMemoryGraph(activeQuery, brainMode, false);
  }, [buildMemoryGraph, activeQuery, brainMode]);

  // Measure SVG container cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(360, Math.floor(entry.contentRect.width));
        const h = Math.max(420, Math.floor(entry.contentRect.height));
        setDimensions((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Compute filtered nodes & links based on scope & minimum strength
  const { visibleNodes, visibleLinks } = useMemo(() => {
    if (!graphData) return { visibleNodes: [] as PersonaMemoryGraphNode[], visibleLinks: [] as PersonaMemoryGraphLink[] };

    const keptNodes = graphData.nodes.filter((n) => {
      if (graphScope === 'memory-only') {
        return n.kind !== 'cloudbrain-module';
      }
      if (graphScope === 'stack-focus') {
        return n.kind === 'persona' || n.kind === 'cloudbrain-module' || n.kind === 'fact';
      }
      return true;
    });

    const keptIds = new Set(keptNodes.map((n) => n.id));
    const keptLinks = graphData.links.filter((l) => {
      if (!keptIds.has(l.source) || !keptIds.has(l.target)) return false;
      if (l.linkType === 'attribute-fact' && l.strength < minStrength) return false;
      return true;
    });

    return { visibleNodes: keptNodes, visibleLinks: keptLinks };
  }, [graphData, graphScope, minStrength]);

  // Selected node & neighbor lookup for inspector
  const selectedNode = useMemo(
    () =>
      visibleNodes.find((n) => n.id === selectedNodeId) ||
      graphData?.nodes.find((n) => n.id === selectedNodeId) ||
      visibleNodes[0] ||
      null,
    [visibleNodes, graphData, selectedNodeId]
  );

  const selectedNodeNeighbors = useMemo(() => {
    if (!selectedNode || !graphData) return [];
    const nodeMap = new Map(graphData.nodes.map((n) => [n.id, n]));
    return visibleLinks
      .filter((l) => l.source === selectedNode.id || l.target === selectedNode.id)
      .map((l) => {
        const otherId = l.source === selectedNode.id ? l.target : l.source;
        const otherNode = nodeMap.get(otherId);
        return otherNode
          ? {
              link: l,
              node: otherNode,
              direction: l.source === selectedNode.id ? 'outbound' : 'inbound',
            }
          : null;
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .sort((a, b) => b.link.strength - a.link.strength);
  }, [selectedNode, graphData, visibleLinks]);

  // D3.js Force Simulation & SVG Rendering
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || visibleNodes.length === 0) return;

    const { width, height } = dimensions;
    const cx = width / 2;
    const cy = height / 2;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    // Subtle radial architectural grid defs
    const defs = svg.append('defs');
    const glowFilter = defs
      .append('filter')
      .attr('id', 'camelot-node-glow')
      .attr('x', '-40%')
      .attr('y', '-40%')
      .attr('width', '180%')
      .attr('height', '180%');
    glowFilter.append('feGaussianBlur').attr('stdDeviation', '3.5').attr('result', 'blur');
    const feMerge = glowFilter.append('feMerge');
    feMerge.append('feMergeNode').attr('in', 'blur');
    feMerge.append('feMergeNode').attr('in', 'SourceGraphic');

    // Root zoomable group
    const rootG = svg.append('g').attr('class', 'd3-zoom-root');

    // Background concentric rings or flow guide columns
    const guideG = rootG.append('g').attr('class', 'd3-guides').attr('pointer-events', 'none');
    if (layoutMode === 'concentric') {
      const radii = [
        { r: Math.min(width, height) * 0.17, label: 'L1 Attributes' },
        { r: Math.min(width, height) * 0.31, label: 'L2 RAG Facts' },
        { r: Math.min(width, height) * 0.44, label: 'L3 VPS CloudBrain Stack' },
      ];
      radii.forEach((ring) => {
        guideG
          .append('circle')
          .attr('cx', cx)
          .attr('cy', cy)
          .attr('r', ring.r)
          .attr('fill', 'none')
          .attr('stroke', 'rgba(208, 178, 122, 0.11)')
          .attr('stroke-dasharray', '4 5');
        guideG
          .append('text')
          .attr('x', cx)
          .attr('y', cy - ring.r - 6)
          .attr('text-anchor', 'middle')
          .attr('fill', 'rgba(147, 155, 169, 0.6)')
          .attr('font-size', '10px')
          .attr('font-family', 'JetBrains Mono, monospace')
          .text(ring.label);
      });
    } else if (layoutMode === 'flow') {
      const cols = [
        { x: width * 0.13, label: '01. Persona' },
        { x: width * 0.34, label: '02. Attributes' },
        { x: width * 0.6, label: '03. RAG Facts' },
        { x: width * 0.85, label: '04. CloudBrain Stack' },
      ];
      cols.forEach((col) => {
        guideG
          .append('line')
          .attr('x1', col.x)
          .attr('y1', 36)
          .attr('x2', col.x)
          .attr('y2', height - 24)
          .attr('stroke', 'rgba(255, 255, 255, 0.05)')
          .attr('stroke-dasharray', '3 5');
        guideG
          .append('text')
          .attr('x', col.x)
          .attr('y', 22)
          .attr('text-anchor', 'middle')
          .attr('fill', 'rgba(208, 178, 122, 0.65)')
          .attr('font-size', '10px')
          .attr('font-family', 'JetBrains Mono, monospace')
          .text(col.label);
      });
    }

    // Clone nodes & links for mutable D3 simulation
    const simNodes: SimNode[] = visibleNodes.map((n, idx) => {
      const angle = (idx / Math.max(1, visibleNodes.length)) * Math.PI * 2;
      const startR = n.tier === 0 ? 0 : n.tier === 1 ? 110 : n.tier === 2 ? 210 : 300;
      return {
        ...n,
        x: cx + Math.cos(angle) * startR,
        y: cy + Math.sin(angle) * startR,
      };
    });

    const simLinks: SimLink[] = visibleLinks.map((l) => ({
      ...l,
      source: l.source,
      target: l.target,
    }));

    // Link layer
    const linkG = rootG.append('g').attr('class', 'd3-links');
    const linkPaths = linkG
      .selectAll<SVGPathElement, SimLink>('path')
      .data(simLinks, (d) => d.id)
      .join('path')
      .attr('fill', 'none')
      .attr('stroke', (d) => {
        if (!d.active) return 'rgba(147, 155, 169, 0.16)';
        if (d.linkType === 'identity-binding') return 'rgba(239, 218, 171, 0.52)';
        if (d.linkType === 'attribute-fact') return 'rgba(208, 178, 122, 0.68)';
        if (d.linkType === 'fact-storage') return 'rgba(56, 189, 248, 0.36)';
        return 'rgba(167, 139, 250, 0.25)';
      })
      .attr('stroke-width', (d) => {
        if (d.linkType === 'attribute-fact') return 1.1 + d.strength * 2.4;
        if (d.linkType === 'identity-binding') return 1.8;
        if (d.linkType === 'stack-pipeline') return 1.1;
        return 1.25;
      })
      .attr('stroke-dasharray', (d) => (d.linkType === 'stack-pipeline' ? '4 4' : null))
      .attr('stroke-linecap', 'round');

    // Edge relation labels (shown on focus/hover)
    const linkLabelG = rootG.append('g').attr('class', 'd3-link-labels').attr('pointer-events', 'none');
    const linkLabels = linkLabelG
      .selectAll<SVGTextElement, SimLink>('text')
      .data(simLinks, (d) => d.id)
      .join('text')
      .attr('text-anchor', 'middle')
      .attr('font-size', '9px')
      .attr('font-family', 'JetBrains Mono, monospace')
      .attr('fill', '#efdaab')
      .attr('opacity', 0)
      .text((d) =>
        d.linkType === 'attribute-fact'
          ? `${Math.round(d.strength * 100)}% ${d.matchedTerms[0] ? `· ${d.matchedTerms[0]}` : ''}`
          : d.relation
      );

    // Node layer
    const nodeG = rootG.append('g').attr('class', 'd3-nodes');
    const nodeGroups = nodeG
      .selectAll<SVGGElement, SimNode>('g')
      .data(simNodes, (d) => d.id)
      .join('g')
      .attr('cursor', 'grab');

    // Draw distinct geometry per node kind
    nodeGroups.each(function (d) {
      const g = d3.select(this);
      const palette = getNodeColors(d);
      const r = getNodeRadius(d);

      if (d.kind === 'persona') {
        g.append('circle')
          .attr('r', r + 5)
          .attr('fill', 'none')
          .attr('stroke', '#d0b27a')
          .attr('stroke-opacity', 0.45)
          .attr('stroke-dasharray', '3 3');
        g.append('circle')
          .attr('class', 'node-shape')
          .attr('r', r)
          .attr('fill', palette.fill)
          .attr('stroke', palette.stroke)
          .attr('stroke-width', 2.2)
          .attr('filter', 'url(#camelot-node-glow)');
      } else if (d.kind === 'attribute') {
        // Rotated diamond for Behavioral Attributes
        g.append('rect')
          .attr('class', 'node-shape')
          .attr('x', -r * 0.85)
          .attr('y', -r * 0.85)
          .attr('width', r * 1.7)
          .attr('height', r * 1.7)
          .attr('rx', 3)
          .attr('transform', 'rotate(45)')
          .attr('fill', palette.fill)
          .attr('stroke', palette.stroke)
          .attr('stroke-width', 1.7);
      } else if (d.kind === 'cloudbrain-module') {
        // Architectural rounded hexagon-pill box for VPS CloudBrain stack modules
        g.append('rect')
          .attr('class', 'node-shape')
          .attr('x', -48)
          .attr('y', -13)
          .attr('width', 96)
          .attr('height', 26)
          .attr('rx', 5)
          .attr('fill', palette.fill)
          .attr('stroke', palette.stroke)
          .attr('stroke-width', 1.4);
      } else {
        // Crystalline circle for RAG-Stored Facts
        g.append('circle')
          .attr('class', 'node-shape')
          .attr('r', r)
          .attr('fill', palette.fill)
          .attr('stroke', palette.stroke)
          .attr('stroke-width', activeQuery && d.resonance >= 0.4 ? 2.4 : 1.5);
      }

      // Label text
      if (d.kind === 'cloudbrain-module') {
        g.append('text')
          .attr('text-anchor', 'middle')
          .attr('dy', '0.35em')
          .attr('font-size', '9.5px')
          .attr('font-weight', '600')
          .attr('font-family', 'JetBrains Mono, monospace')
          .attr('fill', palette.text)
          .attr('pointer-events', 'none')
          .text(d.label.length > 14 ? `${d.label.slice(0, 13)}…` : d.label);
      } else {
        g.append('text')
          .attr('text-anchor', 'middle')
          .attr('y', r + 14)
          .attr('font-size', d.kind === 'persona' ? '12px' : '10.5px')
          .attr('font-weight', d.kind === 'persona' || d.kind === 'attribute' ? '600' : '500')
          .attr('font-family', d.kind === 'persona' ? 'Cormorant Garamond, serif' : 'Manrope, sans-serif')
          .attr('fill', palette.text)
          .attr('pointer-events', 'none')
          .text(d.label.length > 22 ? `${d.label.slice(0, 21)}…` : d.label);
      }
    });

    // Interaction: click selects node; double-click unpins dragged node; hover highlights neighborhood
    nodeGroups
      .on('click', (event, d) => {
        event.stopPropagation();
        setSelectedNodeId(d.id);
      })
      .on('dblclick', (event, d) => {
        event.stopPropagation();
        d.fx = null;
        d.fy = null;
        simulation.alphaTarget(0.15).restart();
        setTimeout(() => simulation.alphaTarget(0), 250);
      })
      .on('mouseenter', (_event, d) => setHoveredNodeId(d.id))
      .on('mouseleave', () => setHoveredNodeId(null));

    // Configure D3 force simulation according to selected layout mode
    const simulation = d3
      .forceSimulation<SimNode>(simNodes)
      .force(
        'link',
        d3
          .forceLink<SimNode, SimLink>(simLinks)
          .id((d) => d.id)
          .distance((d) => {
            if (d.linkType === 'identity-binding') return 95;
            if (d.linkType === 'attribute-fact') return Math.max(85, 165 - d.strength * 75);
            if (d.linkType === 'fact-storage') return 135;
            return 125;
          })
          .strength((d) => (layoutMode === 'force' ? 0.35 + d.strength * 0.45 : 0.16))
      )
      .force('charge', d3.forceManyBody<SimNode>().strength(layoutMode === 'force' ? -430 : -260))
      .force(
        'collide',
        d3.forceCollide<SimNode>().radius((d) => (d.kind === 'cloudbrain-module' ? 54 : getNodeRadius(d) + 22))
      );

    if (layoutMode === 'force') {
      simulation.force('center', d3.forceCenter(cx, cy));
      simulation.force('x', d3.forceX<SimNode>(cx).strength(0.04));
      simulation.force('y', d3.forceY<SimNode>(cy).strength(0.05));
    } else if (layoutMode === 'concentric') {
      const baseR = Math.min(width, height);
      simulation.force(
        'radial',
        d3
          .forceRadial<SimNode>(
            (d) =>
              d.tier === 0 ? 0 : d.tier === 1 ? baseR * 0.17 : d.tier === 2 ? baseR * 0.31 : baseR * 0.44,
            cx,
            cy
          )
          .strength(0.85)
      );
    } else if (layoutMode === 'flow') {
      const colX = [width * 0.13, width * 0.34, width * 0.6, width * 0.85];
      simulation.force(
        'x',
        d3.forceX<SimNode>((d) => colX[d.tier] ?? cx).strength(0.92)
      );
      simulation.force('y', d3.forceY<SimNode>(cy).strength(0.12));
    }

    // D3 Drag behavior
    const drag = d3
      .drag<SVGGElement, SimNode>()
      .on('start', (event, d) => {
        if (!event.active) simulation.alphaTarget(0.28).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on('drag', (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on('end', (event) => {
        if (!event.active) simulation.alphaTarget(0);
      });

    nodeGroups.call(drag);

    // D3 Zoom & Pan behavior
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.45, 2.6])
      .on('zoom', (event) => {
        rootG.attr('transform', event.transform.toString());
      });
    zoomBehaviorRef.current = zoom;
    svg.call(zoom).on('dblclick.zoom', null);

    // Tick update: curved quadratic Bézier links + node transforms
    simulation.on('tick', () => {
      linkPaths.attr('d', (d) => {
        const s = d.source as SimNode;
        const t = d.target as SimNode;
        const sx = s.x ?? cx;
        const sy = s.y ?? cy;
        const tx = t.x ?? cx;
        const ty = t.y ?? cy;
        const dx = tx - sx;
        const dy = ty - sy;
        const dr = Math.sqrt(dx * dx + dy * dy) || 1;
        const curveOffset = d.linkType === 'attribute-fact' ? 18 : 12;
        const mx = (sx + tx) / 2 - (dy / dr) * curveOffset;
        const my = (sy + ty) / 2 + (dx / dr) * curveOffset;
        return `M${sx},${sy} Q${mx},${my} ${tx},${ty}`;
      });

      linkLabels
        .attr('x', (d) => {
          const s = d.source as SimNode;
          const t = d.target as SimNode;
          return ((s.x ?? cx) + (t.x ?? cx)) / 2;
        })
        .attr('y', (d) => {
          const s = d.source as SimNode;
          const t = d.target as SimNode;
          return ((s.y ?? cy) + (t.y ?? cy)) / 2 - 4;
        });

      nodeGroups.attr('transform', (d) => `translate(${d.x ?? cx}, ${d.y ?? cy})`);
    });

    return () => {
      simulation.stop();
    };
  }, [visibleNodes, visibleLinks, dimensions, layoutMode, activeQuery]);

  // Separate lightweight highlight pass when selectedNodeId or hoveredNodeId changes (no simulation restart!)
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);
    const focusId = hoveredNodeId || selectedNodeId;

    if (!focusId) {
      svg.selectAll('.d3-nodes g').attr('opacity', 1);
      svg.selectAll('.d3-links path').attr('opacity', 0.78);
      svg.selectAll('.d3-link-labels text').attr('opacity', 0);
      return;
    }

    const neighborIds = new Set<string>([focusId]);
    visibleLinks.forEach((l) => {
      if (l.source === focusId) neighborIds.add(l.target);
      if (l.target === focusId) neighborIds.add(l.source);
    });

    svg.selectAll<SVGGElement, SimNode>('.d3-nodes g').each(function (d) {
      const g = d3.select(this);
      const isFocused = d.id === focusId;
      const isNeighbor = neighborIds.has(d.id);
      g.attr('opacity', isNeighbor ? 1 : 0.22);
      g.select('.node-shape').attr(
        'stroke-width',
        isFocused ? 2.8 : d.kind === 'persona' ? 2.2 : 1.5
      );
    });

    svg.selectAll<SVGPathElement, SimLink>('.d3-links path').each(function (d) {
      const sId = getEndpointId(d.source);
      const tId = getEndpointId(d.target);
      const connected = sId === focusId || tId === focusId;
      d3.select(this).attr('opacity', connected ? 0.96 : 0.1);
    });

    svg.selectAll<SVGTextElement, SimLink>('.d3-link-labels text').each(function (d) {
      const sId = getEndpointId(d.source);
      const tId = getEndpointId(d.target);
      const connected = sId === focusId || tId === focusId;
      d3.select(this).attr('opacity', connected ? 0.92 : 0);
    });
  }, [selectedNodeId, hoveredNodeId, visibleLinks]);

  const handleZoom = (factor: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(200)
      .call(zoomBehaviorRef.current.scaleBy, factor);
  };

  const handleResetView = () => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(260)
      .call(zoomBehaviorRef.current.transform, d3.zoomIdentity);
  };

  const handleRunProbe = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(probeInput.trim());
  };

  const handleCommitFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFactTitle.trim() || !newFactContent.trim()) {
      toast.error('Enter both a title and fact content.');
      return;
    }
    setCommittingFact(true);
    try {
      const tags = newFactTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const created = await ragService.addMemoryToCloudBrain(selectedPersona, {
        title: newFactTitle.trim(),
        content: newFactContent.trim(),
        category: newFactCategory,
        tags: tags.length > 0 ? tags : [newFactCategory, 'cloudbrain'],
      });
      toast.success(`Stored "${created.title}" in ${selectedPersona.name}'s RAG & CloudBrain graph.`);
      setNewFactTitle('');
      setNewFactContent('');
      setNewFactTags('');
      setShowAddFact(false);
      await buildMemoryGraph(activeQuery, brainMode, false);
      setSelectedNodeId(`fact:${created.id}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to store new RAG fact.');
    } finally {
      setCommittingFact(false);
    }
  };

  const stackModulesByLayer = useMemo(() => {
    const mods = graphData?.stackModules || [];
    return STACK_LAYER_ORDER.map((layer) => ({
      ...layer,
      modules: mods.filter((m) => m.layer === layer.id),
    }));
  }, [graphData]);

  return (
    <div className="space-y-5">
      {/* Top Toolbar: Persona, Twin-Brain Mode, Layout, Probe & Add Fact */}
      <div className="rounded-lg bg-[#0d1117] border border-white/10 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-mono text-[#d0b27a]">
              D3 Force Association Graph · {activeHost} · Epoch #{graphData?.authorityEpoch ?? 1}
            </div>
            <h3 className="font-serif text-xl font-medium text-[#f0eee8] mt-0.5">
              Persona Memory Associations & VPS CloudBrain Stack
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Persona Switcher */}
            {personas.length > 0 && onSelectPersona && (
              <label className="flex items-center gap-1.5 text-xs text-[#939ba9]">
                <span className="sr-only">Select Persona</span>
                <select
                  value={selectedPersona.id}
                  onChange={(e) => {
                    const next = personas.find((p) => p.id === e.target.value);
                    if (next) onSelectPersona(next);
                  }}
                  className="h-8 px-2.5 rounded bg-[#080b10] border border-white/15 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                >
                  {personas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.role}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Twin-Brain Mode Selector */}
            <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#080b10] border border-white/10">
              {(
                [
                  { id: 'hybrid', label: 'Hybrid Twin-Brain' },
                  { id: 'notebooklm', label: 'NotebookLM' },
                  { id: 'open-notebook', label: 'Open-Notebook' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setBrainMode(mode.id)}
                  className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                    brainMode === mode.id
                      ? 'bg-[#d0b27a]/18 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowAddFact((v) => !v)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-[#d0b27a]/45 text-xs font-medium text-[#efdaab] hover:bg-[#d0b27a]/10 whitespace-nowrap transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Fact</span>
            </button>

            <button
              type="button"
              onClick={() => buildMemoryGraph(activeQuery, brainMode, true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-white/15 text-xs font-medium text-[#f0eee8] hover:border-white/30 disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>Sync RAG</span>
            </button>
          </div>
        </div>

        {/* Inline Add RAG Fact Drawer */}
        {showAddFact && (
          <form
            onSubmit={handleCommitFact}
            className="pt-3 border-t border-white/10 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-3 space-y-1">
              <label className="text-[11px] text-[#939ba9]">Fact Title</label>
              <input
                type="text"
                value={newFactTitle}
                onChange={(e) => setNewFactTitle(e.target.value)}
                placeholder="e.g., Qdrant Epoch Policy"
                className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/15 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
              />
            </div>
            <div className="md:col-span-4 space-y-1">
              <label className="text-[11px] text-[#939ba9]">Memory / RAG Fact Content</label>
              <input
                type="text"
                value={newFactContent}
                onChange={(e) => setNewFactContent(e.target.value)}
                placeholder="Enter a fact to associate with behavioral attributes..."
                className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/15 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="text-[11px] text-[#939ba9]">Store Category</label>
              <select
                value={newFactCategory}
                onChange={(e) => setNewFactCategory(e.target.value as RagChunkCategory)}
                className="w-full h-8 px-2 rounded bg-[#080b10] border border-white/15 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              >
                <option value="cloudbrain">CloudBrain (OpenViking)</option>
                <option value="memory">Core Memory (MemPalace)</option>
                <option value="source">Notebook Source (Graphify)</option>
              </select>
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="text-[11px] text-[#939ba9]">Tags (comma)</label>
              <input
                type="text"
                value={newFactTags}
                onChange={(e) => setNewFactTags(e.target.value)}
                placeholder="redis, sentinel"
                className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/15 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
              />
            </div>
            <div className="md:col-span-1 flex items-center gap-1.5">
              <button
                type="submit"
                disabled={committingFact}
                className="h-8 px-3 rounded bg-[#d0b27a] text-[#080b10] text-xs font-semibold hover:bg-[#efdaab] disabled:opacity-50 whitespace-nowrap"
              >
                {committingFact ? '...' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => setShowAddFact(false)}
                aria-label="Cancel adding fact"
                className="h-8 w-8 inline-flex items-center justify-center rounded border border-white/15 text-[#939ba9] hover:text-[#f0eee8]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}

        {/* Second Row: Semantic Probe, Scope, Layout Mode, Strength Threshold */}
        <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <form onSubmit={handleRunProbe} className="flex items-center gap-2 flex-1 min-w-[220px] max-w-md">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#939ba9] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={probeInput}
                onChange={(e) => setProbeInput(e.target.value)}
                placeholder="Probe memory resonance (e.g., strategy, voice, vps, rust)..."
                className="w-full h-8 pl-8 pr-3 rounded bg-[#080b10] border border-white/15 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
              />
            </div>
            <button
              type="submit"
              className="h-8 px-3 rounded bg-white/10 text-xs font-medium text-[#f0eee8] hover:bg-white/15 whitespace-nowrap"
            >
              Probe
            </button>
            {activeQuery && (
              <button
                type="button"
                onClick={() => {
                  setProbeInput('');
                  setActiveQuery('');
                }}
                className="h-8 px-2 text-xs text-[#939ba9] hover:text-[#efdaab] whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-3">
            {/* Scope Filter */}
            <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#080b10] border border-white/10">
              {(
                [
                  { id: 'all', label: 'Full Stack' },
                  { id: 'memory-only', label: 'Attributes & Facts' },
                  { id: 'stack-focus', label: 'CloudBrain Flow' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setGraphScope(s.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                    graphScope === s.id
                      ? 'bg-[#d0b27a]/18 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {/* Layout Selector */}
            <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#080b10] border border-white/10">
              {(
                [
                  { id: 'force', label: 'Force' },
                  { id: 'concentric', label: 'Concentric' },
                  { id: 'flow', label: 'Stack Flow' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setLayoutMode(mode.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                    layoutMode === mode.id
                      ? 'bg-[#d0b27a]/18 text-[#efdaab]'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {/* Association Threshold Slider */}
            <label className="flex items-center gap-2 text-xs text-[#939ba9] whitespace-nowrap">
              <span>Min link</span>
              <input
                type="range"
                min={0}
                max={80}
                step={5}
                value={Math.round(minStrength * 100)}
                onChange={(e) => setMinStrength(Number(e.target.value) / 100)}
                className="w-20 accent-[#d0b27a]"
              />
              <span className="font-mono tabular-nums text-[#f0eee8] w-8 text-right">
                {Math.round(minStrength * 100)}%
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Main Split: D3 Interactive Force Canvas (8 cols) + Node & Association Inspector (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left: D3 Interactive SVG Graph */}
        <div className="xl:col-span-8 rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden flex flex-col">
          {/* Unboxed legend & live tabular metrics header */}
          <div className="px-4 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-[#939ba9]">
              <span className="inline-flex items-center gap-1.5 text-[#efdaab]">
                <span className="w-2.5 h-2.5 rounded-full border border-[#efdaab] bg-[#2a2315]" />
                Persona
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rotate-45 border border-[#d0b27a] bg-[#1f1b13]" />
                Attribute
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full border border-[#34d399] bg-[#0e241d]" />
                Memory
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full border border-[#38bdf8] bg-[#0e202c]" />
                CloudBrain
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full border border-[#c084fc] bg-[#211530]" />
                Source
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-2.5 rounded-sm border border-[#a78bfa] bg-[#1b1630]" />
                VPS Stack
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleZoom(1.22)}
                title="Zoom in"
                className="h-7 w-7 inline-flex items-center justify-center rounded bg-[#080b10] border border-white/10 text-[#939ba9] hover:text-[#f0eee8]"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleZoom(0.82)}
                title="Zoom out"
                className="h-7 w-7 inline-flex items-center justify-center rounded bg-[#080b10] border border-white/10 text-[#939ba9] hover:text-[#f0eee8]"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleResetView}
                title="Reset pan and zoom"
                className="h-7 w-7 inline-flex items-center justify-center rounded bg-[#080b10] border border-white/10 text-[#939ba9] hover:text-[#f0eee8]"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* SVG Stage */}
          <div
            ref={containerRef}
            className={`relative w-full ${heightClassName} bg-[#080b10] select-none overflow-hidden`}
          >
            {errorMsg ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-sm text-rose-300">{errorMsg}</p>
                <button
                  type="button"
                  onClick={() => buildMemoryGraph(activeQuery, brainMode, false)}
                  className="px-3 py-1.5 rounded border border-white/15 text-xs text-[#f0eee8] hover:border-[#d0b27a]"
                >
                  Retry
                </button>
              </div>
            ) : (
              <>
                <svg
                  ref={svgRef}
                  width={dimensions.width}
                  height={dimensions.height}
                  className="block w-full h-full"
                  role="img"
                  aria-label={`D3 memory association graph for ${selectedPersona.name}`}
                />
                {loading && (
                  <div className="absolute inset-0 bg-[#080b10]/70 flex items-center justify-center">
                    <div className="flex items-center gap-2 text-xs font-mono text-[#efdaab]">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Computing D3 associations & CloudBrain routing...</span>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Bottom Strip: Unboxed tabular metrics & interaction hint */}
          <div className="px-4 py-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#939ba9]">
            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
              <span>{graphData?.metrics.attributeCount ?? 0} attributes</span>
              <span aria-hidden="true">·</span>
              <span>{graphData?.metrics.factCount ?? 0} RAG facts</span>
              <span aria-hidden="true">·</span>
              <span>{graphData?.metrics.associationCount ?? 0} bindings</span>
              <span aria-hidden="true">·</span>
              <span>avg {Math.round((graphData?.metrics.avgStrength ?? 0) * 100)}%</span>
              <span aria-hidden="true">·</span>
              <span>Qdrant {graphData?.metrics.qdrantVectors ?? 0} vec</span>
              <span aria-hidden="true">·</span>
              <span>Redis {graphData?.metrics.redisHotKeys ?? 0} keys</span>
            </div>
            <span className="text-[11px]">Drag nodes to pin · Double-click node to release · Scroll to zoom</span>
          </div>
        </div>

        {/* Right: Selected Node & Association Path Inspector */}
        <div className="xl:col-span-4 rounded-lg bg-[#0d1117] border border-white/10 p-5 flex flex-col justify-between space-y-4">
          {selectedNode ? (
            <>
              <div className="space-y-4">
                <div className="border-b border-white/10 pb-3">
                  <div className="text-xs font-mono text-[#d0b27a]">
                    {selectedNode.kind} · {selectedNode.subKind}
                  </div>
                  <h4 className="font-serif text-xl font-medium text-[#f0eee8] mt-1">
                    {selectedNode.label}
                  </h4>
                  <div className="text-[11px] font-mono text-[#939ba9] mt-1 break-all">
                    {selectedNode.cloudbrainUri}
                  </div>
                </div>

                <p className="text-xs text-[#f0eee8]/90 leading-relaxed">
                  {selectedNode.fullText}
                </p>

                <div className="grid grid-cols-3 gap-3 py-2.5 border-y border-white/10 text-xs">
                  <div>
                    <div className="text-[#939ba9] text-[11px]">Weight</div>
                    <div className="font-mono tabular-nums text-[#f0eee8] mt-0.5">
                      {Math.round(selectedNode.weight * 100)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[#939ba9] text-[11px]">Resonance</div>
                    <div className="font-mono tabular-nums text-[#efdaab] mt-0.5">
                      {Math.round(selectedNode.resonance * 100)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[#939ba9] text-[11px]">Connections</div>
                    <div className="font-mono tabular-nums text-[#f0eee8] mt-0.5">
                      {selectedNodeNeighbors.length}
                    </div>
                  </div>
                </div>

                {selectedNode.tags.length > 0 && (
                  <div className="text-xs text-[#939ba9]">
                    <span className="text-[#f0eee8]/80 font-medium">Concepts: </span>
                    <span className="font-mono">{selectedNode.tags.join(' · ')}</span>
                  </div>
                )}

                {/* Clickable Connected Associations */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#f0eee8]">Associated Nodes</span>
                    <span className="font-mono tabular-nums text-[#939ba9]">
                      {selectedNodeNeighbors.length} links
                    </span>
                  </div>
                  <div className="max-h-[225px] overflow-y-auto divide-y divide-white/10 border-t border-white/10">
                    {selectedNodeNeighbors.length === 0 ? (
                      <div className="py-3 text-xs text-[#939ba9]">
                        No active associations above the {Math.round(minStrength * 100)}% threshold.
                      </div>
                    ) : (
                      selectedNodeNeighbors.map(({ link, node }) => (
                        <button
                          key={link.id}
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          className="w-full py-2.5 text-left flex items-center justify-between gap-2 hover:bg-white/[0.03] px-1 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs text-[#f0eee8] truncate">{node.label}</div>
                            <div className="text-[11px] font-mono text-[#939ba9] truncate">
                              {link.relation} · {node.subKind}
                            </div>
                          </div>
                          <span className="text-xs font-mono tabular-nums text-[#efdaab] shrink-0">
                            {Math.round(link.strength * 100)}%
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {graphData?.receiptHash && (
                <div className="pt-3 border-t border-white/10 text-[11px] font-mono text-[#939ba9] flex items-center justify-between gap-2">
                  <span>Ledger Receipt</span>
                  <span className="truncate max-w-[180px] text-[#f0eee8]/80">
                    sha256:{graphData.receiptHash.slice(0, 16)}…
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="text-xs text-[#939ba9]">Select any node in the D3 graph to inspect its associations.</div>
          )}
        </div>
      </div>

      {/* VPS CloudBrain Dynamic Integration Architecture Matrix (All 10 Engines) */}
      <div className="rounded-lg bg-[#0d1117] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-[#f0eee8]">
              <Layers className="w-4 h-4 text-[#d0b27a]" />
              <span>VPS CloudBrain Dynamic Integration Architecture</span>
            </div>
            <p className="text-xs text-[#939ba9] mt-0.5">
              Select any engine below to focus its node and highlight connected persona attributes and RAG facts in the D3 graph.
            </p>
          </div>
          <div className="text-xs font-mono text-[#939ba9] tabular-nums">
            10 engines · Mode: {brainMode} · MemPalace {graphData?.metrics.memPalaceRooms ?? 3} rooms
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {stackModulesByLayer.map((group) => (
            <div key={group.id} className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[#f0eee8] pb-1.5 border-b border-white/10">
                <span
                  className="w-2 h-2 rounded-sm shrink-0"
                  style={{ backgroundColor: group.accent }}
                />
                <span className="truncate">{group.label}</span>
              </div>
              <div className="divide-y divide-white/10">
                {group.modules.map((mod: CloudbrainStackModule) => {
                  const nodeId = `stack:${mod.id}`;
                  const isSelected = selectedNode?.id === nodeId;
                  const isMuted =
                    (brainMode === 'open-notebook' && mod.id === 'notebooklm') ||
                    (brainMode === 'notebooklm' && mod.id === 'open-notebook');
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => {
                        if (graphScope === 'memory-only') setGraphScope('all');
                        setSelectedNodeId(nodeId);
                      }}
                      className={`w-full py-2.5 px-2 text-left transition-colors rounded ${
                        isSelected
                          ? 'bg-[#d0b27a]/12 text-[#efdaab]'
                          : 'hover:bg-white/[0.03] text-[#f0eee8]'
                      } ${isMuted ? 'opacity-50' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium truncate">{mod.name}</span>
                        <span className="text-[10px] font-mono text-[#939ba9] shrink-0">
                          {isMuted ? 'Standby' : 'Active'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[#939ba9] truncate mt-0.5">
                        {mod.uriScheme}
                      </div>
                      <div className="text-[11px] text-[#939ba9] line-clamp-2 mt-1">
                        {mod.role}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
