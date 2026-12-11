import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Layers,
  Eye,
  Compass,
} from 'lucide-react';
import { Persona } from '../../types/persona';
import {
  CamelotVpsBlueprint,
  CloudbrainContextPacket,
  CrusadeMission,
  SentinelLease,
  SwarmDispatchResult,
  VpsConnectionProfile,
  VpsServiceProbeResult,
} from '../../types/ecosystem';

export type WorldTreeLayerFilter = 'all' | 'vps' | 'cloudbrain' | 'knights';
export type WorldTreeCameraPreset = 'overview' | 'cloudbrain' | 'spine' | 'vault';

export interface SpatialTreeNode {
  id: string;
  label: string;
  shortTag: string;
  layer: 1 | 2 | 3 | 4 | 5;
  group: 'vps' | 'cloudbrain' | 'knights';
  category: 'knight' | 'mission' | 'vps' | 'cloudbrain' | 'ledger' | 'evidence';
  port?: number;
  runtimeClass?: string;
  status: string;
  probeState?: 'online' | 'offline' | 'blocked' | 'untested';
  boundary: string;
  angle: number;
  radius: number;
  colorHex: number;
}

interface ThreeWorldTreeCloudBrainProps {
  personas: Persona[];
  selectedPersona: Persona;
  missions: CrusadeMission[];
  vpsProfile: VpsConnectionProfile;
  serviceProbes: VpsServiceProbeResult[];
  leases: SentinelLease[];
  swarmHistory: SwarmDispatchResult[];
  blueprint: CamelotVpsBlueprint | null;
  compiledPackets: CloudbrainContextPacket[];
  heightClassName?: string;
  onSelectNode?: (node: SpatialTreeNode | null) => void;
}

// Pre-allocated math helpers outside render loop (zero per-frame GC)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _dummy = new THREE.Object3D();

const LAYER_BASE_Y: Record<1 | 2 | 3 | 4 | 5, number> = {
  5: 0.9, // Vault & Ledger Root
  4: 2.0, // Souls & Shadow Subspace
  3: 3.1, // Mesh & Bifrost v2
  2: 4.3, // Cloud Brain Cortex
  1: 5.5, // Glass & Knights Canopy
};

const LAYER_NAMES: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: '01 · Glass & Knights Canopy',
  2: '02 · Cloud Brain Cortex',
  3: '03 · Mesh & Bifrost v2',
  4: '04 · Souls & Shadow Subspace',
  5: '05 · Vault & Ledger Root',
};

const CAMERA_PRESETS: Record<
  WorldTreeCameraPreset,
  { pos: [number, number, number]; target: [number, number, number]; label: string }
> = {
  overview: { pos: [9.6, 5.4, 10.6], target: [0, 3.1, 0], label: 'Overview' },
  cloudbrain: { pos: [5.4, 5.2, 5.6], target: [0, 4.4, 0], label: 'Cloud Brain' },
  spine: { pos: [6.8, 3.2, 6.2], target: [0, 2.8, 0], label: 'R0 Spine' },
  vault: { pos: [6.0, 1.9, 6.8], target: [0, 1.0, 0], label: 'Vault Root' },
};

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createBrushedMetalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1b2029';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      const lum = 22 + ((y * 17) % 18);
      ctx.fillStyle = `rgb(${lum}, ${lum + 3}, ${lum + 8})`;
      ctx.fillRect(0, y, 256, 1);
    }
    ctx.strokeStyle = 'rgba(208, 178, 122, 0.24)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.26)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRingGridTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(208, 178, 122, 0.22)';
    ctx.lineWidth = 1.5;
    for (const r of [72, 130, 188, 240]) {
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(208, 178, 122, 0.14)';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(a) * 56, 256 + Math.sin(a) * 56);
      ctx.lineTo(256 + Math.cos(a) * 246, 256 + Math.sin(a) * 246);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function ThreeWorldTreeCloudBrain({
  personas,
  selectedPersona,
  missions,
  vpsProfile,
  serviceProbes,
  leases,
  swarmHistory,
  blueprint,
  compiledPackets,
  heightClassName = 'h-[520px]',
  onSelectNode,
}: ThreeWorldTreeCloudBrainProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [explodeRatio, setExplodeRatio] = useState(0.18);
  const [layerFilter, setLayerFilter] = useState<WorldTreeLayerFilter>('all');
  const [activePreset, setActivePreset] = useState<WorldTreeCameraPreset>('overview');
  const [autoRotate, setAutoRotate] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('svc:cloudbrain-broker');

  // Build deterministic spatial topology from real Camelot-VPS + Workspace state
  const spatialNodes = useMemo<SpatialTreeNode[]>(() => {
    const list: SpatialTreeNode[] = [];

    const probeStatusOf = (id: string): SpatialTreeNode['probeState'] => {
      const found = serviceProbes.find((p) => p.id === id);
      return found ? found.status : 'untested';
    };

    const probeLabelOf = (id: string, fallback: string) => {
      const found = serviceProbes.find((p) => p.id === id);
      if (!found) return fallback;
      if (found.status === 'online') return `Online · ${found.latencyMs ?? 0}ms`;
      if (found.status === 'blocked') return 'Policy Blocked';
      return 'Offline';
    };

    // Layer 5: Vault & Ledger Root
    const vaultDefs = [
      {
        id: 'svc:receipt-service',
        probeId: 'receipt-service',
        label: 'Receipt Ledger',
        shortTag: ':3001',
        port: 3001,
        runtimeClass: 'R0 Control (Rust)',
        boundary: 'Append-only Ed25519 hash-chained audit record store.',
        colorHex: 0xc084fc,
      },
      {
        id: 'svc:vfs-guardian',
        probeId: 'vfs-guardian',
        label: 'VFS Guardian',
        shortTag: ':3003',
        port: 3003,
        runtimeClass: 'R0 Control (Rust)',
        boundary: 'Verifies lease/path/epoch & emits signed vfs-attestation/2.',
        colorHex: 0xd0b27a,
      },
      {
        id: 'vault:qdrant-vss',
        probeId: 'qdrant',
        label: 'SQLite-VSS / Qdrant',
        shortTag: `:${vpsProfile.qdrantPort}`,
        port: vpsProfile.qdrantPort,
        runtimeClass: 'P0 Memory Store',
        boundary: '1024-dim tenant-scoped vector & bi-temporal memory index.',
        colorHex: 0x38bdf8,
      },
      {
        id: 'vault:ledger-chain',
        probeId: 'minio',
        label: `Provenance (${swarmHistory.length + compiledPackets.length})`,
        shortTag: 'SHA-256',
        port: 9001,
        runtimeClass: 'Vault Archive',
        boundary: 'External content-addressed artifacts & MinIO provenance store.',
        colorHex: 0xa78bfa,
      },
    ];
    vaultDefs.forEach((d, idx) => {
      list.push({
        id: d.id,
        label: d.label,
        shortTag: d.shortTag,
        layer: 5,
        group: 'vps',
        category: 'ledger',
        port: d.port,
        runtimeClass: d.runtimeClass,
        status: probeLabelOf(d.probeId, 'Vault Ready'),
        probeState: probeStatusOf(d.probeId),
        boundary: d.boundary,
        angle: (idx / vaultDefs.length) * Math.PI * 2 + 0.35,
        radius: 3.1,
        colorHex: d.colorHex,
      });
    });

    // Layer 4: Souls & Shadow Subspace
    const soulsDefs = [
      {
        id: 'svc:epoch-fencer',
        probeId: 'epoch-fencer',
        label: 'Epoch Fencer',
        shortTag: ':3014',
        port: 3014,
        runtimeClass: 'R0 Control (Rust)',
        boundary: `Authority epoch #${blueprint?.authorityEpoch ?? 1} · Active brain: ${blueprint?.activeBrain || 'open-notebook'}`,
        colorHex: 0xefdaab,
      },
      {
        id: 'svc:state-service',
        probeId: 'state-service',
        label: 'Workspace State Spine',
        shortTag: ':3002',
        port: 3002,
        runtimeClass: 'R0 Control (Rust)',
        boundary: 'Authoritative mission state machine; blocks unreceipted transitions.',
        colorHex: 0xd0b27a,
      },
      {
        id: 'svc:camelot-shadowd',
        probeId: 'camelot-shadowd',
        label: 'Shadow Subspace',
        shortTag: ':4190',
        port: 4190,
        runtimeClass: 'R0 Control (Rust)',
        boundary: blueprint?.shadowAllowR6
          ? 'Loopback Shadow VFS · R6 Sovereign HITL Enabled.'
          : 'Loopback Shadow VFS · R6 Fail-Closed by default.',
        colorHex: 0xf59e0b,
      },
      {
        id: 'svc:node-agent',
        probeId: 'node-agent',
        label: 'Wasmtime Pill Agent',
        shortTag: ':3010',
        port: 3010,
        runtimeClass: 'R2 Wasmtime Pill',
        boundary: 'Fuel-metered Wasmtime + WASI governed sandbox executor.',
        colorHex: 0x34d399,
      },
    ];
    soulsDefs.forEach((d, idx) => {
      list.push({
        id: d.id,
        label: d.label,
        shortTag: d.shortTag,
        layer: 4,
        group: 'vps',
        category: 'vps',
        port: d.port,
        runtimeClass: d.runtimeClass,
        status: probeLabelOf(d.probeId, 'R0/R2 Guarded'),
        probeState: probeStatusOf(d.probeId),
        boundary: d.boundary,
        angle: (idx / soulsDefs.length) * Math.PI * 2 + 0.85,
        radius: 3.4,
        colorHex: d.colorHex,
      });
    });

    // Layer 3: Mesh & Bifrost v2
    const meshDefs = [
      {
        id: 'svc:bifrost-hub',
        probeId: 'bifrost-hub',
        label: 'Bifrost v2 Native Hub',
        shortTag: ':4188',
        port: 4188,
        runtimeClass: 'R1 Transport (Go)',
        boundary: 'P0–P4 signed envelopes (<= 8 KiB). Transport admission only.',
        colorHex: 0x38bdf8,
      },
      {
        id: 'svc:hermes-gw',
        probeId: 'hermes-gw',
        label: 'Hermes VPS Gateway',
        shortTag: `:${vpsProfile.gatewayPort}`,
        port: vpsProfile.gatewayPort,
        runtimeClass: 'Scoped Mesh Adapter',
        boundary: `${vpsProfile.networkRoute} route · ${vpsProfile.hostname || 'camelot-vps-hub'}`,
        colorHex: 0x60a5fa,
      },
      {
        id: 'svc:sentinel-leases',
        probeId: 'bifrost',
        label: `Sentinel Leases (${leases.filter((l) => !l.revoked).length})`,
        shortTag: 'Ed25519',
        port: vpsProfile.bifrostPort,
        runtimeClass: 'R0 Policy Authority',
        boundary: 'Short-lived manifest-bound capability leases & revocation gate.',
        colorHex: 0x4ade80,
      },
    ];
    meshDefs.forEach((d, idx) => {
      list.push({
        id: d.id,
        label: d.label,
        shortTag: d.shortTag,
        layer: 3,
        group: 'vps',
        category: 'vps',
        port: d.port,
        runtimeClass: d.runtimeClass,
        status: probeLabelOf(d.probeId, 'Mesh Active'),
        probeState: probeStatusOf(d.probeId),
        boundary: d.boundary,
        angle: (idx / meshDefs.length) * Math.PI * 2 + 0.25,
        radius: 3.55,
        colorHex: d.colorHex,
      });
    });

    // Layer 2: Cloud Brain Cortex + Dynamic Verified Context Packet Evidence Nodes
    const brainDefs = [
      {
        id: 'svc:cloudbrain-broker',
        probeId: 'cloudbrain-broker',
        label: 'Cloudbrain Broker',
        shortTag: ':3015',
        port: 3015,
        runtimeClass: 'R0 Context Compiler (Rust)',
        boundary: 'Compiles signed camelot-context-packet/1 (<= 8192 tokens) with L0–L3 tiers.',
        colorHex: 0xefdaab,
      },
      {
        id: 'svc:notebooklm-mcp',
        probeId: 'cloudbrain-broker',
        label: 'NotebookLM MCP Sidecar',
        shortTag: ':8484',
        port: 8484,
        runtimeClass: 'Loopback Evidence Provider',
        boundary: '127.0.0.1 loopback-only external_provider_evidence (non-authority).',
        colorHex: 0x34d399,
      },
      {
        id: 'svc:gideon',
        probeId: 'gideon',
        label: 'Sir Gideon Verifier',
        shortTag: ':3011',
        port: 3011,
        runtimeClass: 'R0 Control (Rust)',
        boundary: 'Independent PASS/FAIL/QUARANTINE verifier; cannot execute.',
        colorHex: 0xd0b27a,
      },
      {
        id: 'svc:arthur',
        probeId: 'arthur',
        label: 'Arthur Resolution Gate',
        shortTag: ':3013',
        port: 3013,
        runtimeClass: 'R0 Control (Rust)',
        boundary: 'Final RESOLVE / RETRY / REJECT gate consuming pinned Gideon verdicts.',
        colorHex: 0xfbbf24,
      },
    ];
    brainDefs.forEach((d, idx) => {
      list.push({
        id: d.id,
        label: d.label,
        shortTag: d.shortTag,
        layer: 2,
        group: 'cloudbrain',
        category: 'cloudbrain',
        port: d.port,
        runtimeClass: d.runtimeClass,
        status: probeLabelOf(d.probeId, 'Cloudbrain Ready'),
        probeState: probeStatusOf(d.probeId),
        boundary: d.boundary,
        angle: (idx / brainDefs.length) * Math.PI * 2 + 0.5,
        radius: 3.35,
        colorHex: d.colorHex,
      });
    });

    // Dynamically compiled Cloudbrain L2 Evidence Context Packets bloom into Layer 2 outer halo
    compiledPackets.slice(0, 6).forEach((pkt, idx) => {
      list.push({
        id: `pkt:${pkt.packetId}`,
        label: `Packet ${pkt.packetId.slice(0, 10)}`,
        shortTag: `${pkt.totalInputTokens} tok`,
        layer: 2,
        group: 'cloudbrain',
        category: 'evidence',
        runtimeClass: 'camelot-context-packet/1',
        status: `Signed · Epoch #${pkt.authorityEpoch}`,
        probeState: 'online',
        boundary: `${pkt.receiptRef} · ${pkt.signature.slice(0, 26)}…`,
        angle: (idx / Math.max(1, Math.min(6, compiledPackets.length))) * Math.PI * 2 + 0.9,
        radius: 4.55,
        colorHex: 0x34d399,
      });
    });

    // Layer 1: Glass, Knights & World Tree Projection API
    const topKnights = personas.slice(0, 4);
    const topMissions = missions.slice(0, 2);
    const canopyCount = topKnights.length + topMissions.length + 1;
    let canopyIdx = 0;

    list.push({
      id: 'svc:world-tree-api',
      label: 'World Tree Projection API',
      shortTag: ':3006',
      layer: 1,
      group: 'cloudbrain',
      category: 'cloudbrain',
      port: 3006,
      runtimeClass: 'R4 Experience (Go)',
      status: probeLabelOf('world-tree-api', 'Verified SSE Gateway'),
      probeState: probeStatusOf('world-tree-api'),
      boundary: 'Read-only verified snapshot & SSE stream; never fabricates state.',
      angle: (canopyIdx++ / canopyCount) * Math.PI * 2,
      radius: 2.65,
      colorHex: 0x38bdf8,
    });

    topKnights.forEach((p) => {
      const isSelected = p.id === selectedPersona.id;
      list.push({
        id: `knight:${p.id}`,
        label: p.name,
        shortTag: p.voice,
        layer: 1,
        group: 'knights',
        category: 'knight',
        runtimeClass: p.role,
        status: isSelected ? 'Active Knight' : 'Standby Persona',
        probeState: isSelected ? 'online' : 'untested',
        boundary: `L0 Identity bound · ${p.sources?.length || 0} RAG knowledge source(s).`,
        angle: (canopyIdx++ / canopyCount) * Math.PI * 2,
        radius: 2.85,
        colorHex: isSelected ? 0xefdaab : 0xd0b27a,
      });
    });

    topMissions.forEach((m) => {
      list.push({
        id: `mission:${m.id}`,
        label: m.codename,
        shortTag: m.stage,
        layer: 1,
        group: 'knights',
        category: 'mission',
        runtimeClass: `Crusade (${m.priority})`,
        status: `${m.stage} · ${m.targetRoute}`,
        probeState: m.stage === 'active' ? 'online' : 'untested',
        boundary: m.title,
        angle: (canopyIdx++ / canopyCount) * Math.PI * 2,
        radius: 3.15,
        colorHex: 0xfbbf24,
      });
    });

    return list;
  }, [
    personas,
    selectedPersona.id,
    missions,
    vpsProfile,
    serviceProbes,
    leases,
    swarmHistory.length,
    blueprint,
    compiledPackets,
  ]);

  const selectedNode = useMemo(
    () => spatialNodes.find((n) => n.id === selectedNodeId) || spatialNodes[0] || null,
    [spatialNodes, selectedNodeId]
  );

  useEffect(() => {
    onSelectNode?.(selectedNode);
  }, [selectedNode, onSelectNode]);

  // Refs synced to Three.js animation loop without tearing down WebGL context
  const stateRef = useRef({
    explodeTarget: explodeRatio,
    filter: layerFilter,
    autoRotate,
    selectedNodeId,
    nodes: spatialNodes,
    cameraGoalPos: null as THREE.Vector3 | null,
    cameraGoalTarget: null as THREE.Vector3 | null,
    latestPacketCount: compiledPackets.length,
  });

  stateRef.current.explodeTarget = explodeRatio;
  stateRef.current.filter = layerFilter;
  stateRef.current.autoRotate = autoRotate;
  stateRef.current.selectedNodeId = selectedNodeId;
  stateRef.current.nodes = spatialNodes;

  // Trigger camera glide when user picks a preset
  const applyCameraPreset = (preset: WorldTreeCameraPreset) => {
    setActivePreset(preset);
    const cfg = CAMERA_PRESETS[preset];
    stateRef.current.cameraGoalPos = new THREE.Vector3(...cfg.pos);
    stateRef.current.cameraGoalTarget = new THREE.Vector3(...cfg.target);
  };

  // Smoothly focus newly compiled Context Packet node in 3D canopy
  useEffect(() => {
    if (compiledPackets.length > stateRef.current.latestPacketCount && compiledPackets[0]) {
      const newestId = `pkt:${compiledPackets[0].packetId}`;
      setSelectedNodeId(newestId);
      const found = spatialNodes.find((n) => n.id === newestId);
      if (found) {
        const y = LAYER_BASE_Y[found.layer] + (3 - found.layer) * stateRef.current.explodeTarget * 0.85;
        const nx = Math.cos(found.angle) * found.radius;
        const nz = Math.sin(found.angle) * found.radius;
        stateRef.current.cameraGoalTarget = new THREE.Vector3(nx * 0.45, y, nz * 0.45);
        stateRef.current.cameraGoalPos = new THREE.Vector3(nx * 1.65 + 2.4, y + 1.8, nz * 1.65 + 2.4);
      }
    }
    stateRef.current.latestPacketCount = compiledPackets.length;
  }, [compiledPackets, spatialNodes]);

  // Keyboard shortcut 'H' to toggle collapsible bottom dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Build & manage Three.js WebGL scene once per mount; rebuild node groups cleanly when topology count changes
  const rebuildTopologyRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    rebuildTopologyRef.current?.();
  }, [spatialNodes]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = Math.max(320, mount.clientWidth);
    const height = Math.max(320, mount.clientHeight);
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      setWebglUnavailable(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070a10);
    scene.fog = new THREE.FogExp2(0x070a10, 0.032);

    // Mandatory studio environment reflections (RoomEnvironment PMREM) on all devices
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 120);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.2;
    controls.maxDistance = 24;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.autoRotate = !isSoftwareGl && stateRef.current.autoRotate;
    controls.autoRotateSpeed = 0.45;
    controls.update();

    // Cancel scripted camera glides when user drags manually
    const onControlsStart = () => {
      stateRef.current.cameraGoalPos = null;
      stateRef.current.cameraGoalTarget = null;
    };
    controls.addEventListener('start', onControlsStart);

    // Balanced 3-point warm/cool studio lighting
    const hemiLight = new THREE.HemisphereLight(0x8bb8e8, 0x10151f, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
    keyLight.position.set(8, 13, 9);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 34;
      keyLight.shadow.camera.left = -8;
      keyLight.shadow.camera.right = 8;
      keyLight.shadow.camera.top = 8;
      keyLight.shadow.camera.bottom = -8;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd0b27a, 1.05);
    rimLight.position.set(-9, 7, -8);
    scene.add(rimLight);

    // Procedural PBR textures
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const metalTex = createBrushedMetalTexture();
    metalTex.anisotropy = maxAniso;
    const shadowTex = createContactShadowTexture();
    const gridTex = createRingGridTexture();
    gridTex.anisotropy = maxAniso;

    // Shared calibrated PBR materials (varied roughness & metalness >= 0.25 contrast)
    const obsidianPlinthMat = new THREE.MeshStandardMaterial({
      color: 0x111722,
      map: metalTex,
      metalness: 0.45,
      roughness: 0.62,
    });
    const brushedGoldMat = new THREE.MeshPhysicalMaterial({
      color: 0xd0b27a,
      metalness: 0.94,
      roughness: 0.2,
      clearcoat: 0.45,
    });
    const darkTitaniumMat = new THREE.MeshStandardMaterial({
      color: 0x1a2230,
      metalness: 0.82,
      roughness: 0.34,
    });
    const goldWireMat = new THREE.MeshBasicMaterial({
      color: 0xefdaab,
      wireframe: true,
      transparent: true,
      opacity: 0.55,
    });

    const disposableGeos: THREE.BufferGeometry[] = [];
    const disposableMats: THREE.Material[] = [
      obsidianPlinthMat,
      brushedGoldMat,
      darkTitaniumMat,
      goldWireMat,
    ];
    const disposableTex: THREE.Texture[] = [metalTex, shadowTex, gridTex];

    // 1. Grounded Sovereign Plinth Base (y = 0, composite multi-part)
    const baseGroup = new THREE.Group();
    const contactShadowGeo = new THREE.PlaneGeometry(13.5, 13.5);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.6,
    });
    disposableGeos.push(contactShadowGeo);
    disposableMats.push(contactShadowMat);
    const shadowPlane = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.005;
    baseGroup.add(shadowPlane);

    const dialGeo = new THREE.PlaneGeometry(9.6, 9.6);
    const dialMat = new THREE.MeshBasicMaterial({
      map: gridTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    disposableGeos.push(dialGeo);
    disposableMats.push(dialMat);
    const dialPlane = new THREE.Mesh(dialGeo, dialMat);
    dialPlane.rotation.x = -Math.PI / 2;
    dialPlane.position.y = 0.03;
    baseGroup.add(dialPlane);

    const lowerPlinthGeo = new THREE.CylinderGeometry(3.8, 4.2, 0.24, 8);
    const upperPlinthGeo = new THREE.CylinderGeometry(2.3, 2.7, 0.22, 8);
    const plinthRingGeo = new THREE.TorusGeometry(2.52, 0.045, 12, 48);
    disposableGeos.push(lowerPlinthGeo, upperPlinthGeo, plinthRingGeo);

    const lowerPlinth = new THREE.Mesh(lowerPlinthGeo, obsidianPlinthMat);
    lowerPlinth.position.y = 0.12;
    lowerPlinth.receiveShadow = !isSoftwareGl;
    baseGroup.add(lowerPlinth);

    const upperPlinth = new THREE.Mesh(upperPlinthGeo, darkTitaniumMat);
    upperPlinth.position.y = 0.34;
    upperPlinth.castShadow = !isSoftwareGl;
    upperPlinth.receiveShadow = !isSoftwareGl;
    baseGroup.add(upperPlinth);

    const plinthRing = new THREE.Mesh(plinthRingGeo, brushedGoldMat);
    plinthRing.rotation.x = Math.PI / 2;
    plinthRing.position.y = 0.44;
    baseGroup.add(plinthRing);
    scene.add(baseGroup);

    // 2. Central Yggdrasil Authority Trunk (6 braided spline conduits + core column)
    const trunkGroup = new THREE.Group();
    const coreSpineGeo = new THREE.CylinderGeometry(0.16, 0.34, 5.5, 16);
    disposableGeos.push(coreSpineGeo);
    const coreSpine = new THREE.Mesh(coreSpineGeo, darkTitaniumMat);
    coreSpine.position.y = 3.1;
    coreSpine.castShadow = !isSoftwareGl;
    trunkGroup.add(coreSpine);

    for (let strand = 0; strand < 6; strand++) {
      const baseAngle = (strand / 6) * Math.PI * 2;
      const pts: THREE.Vector3[] = [];
      for (let step = 0; step <= 14; step++) {
        const t = step / 14;
        const y = 0.36 + t * 5.35;
        const r = THREE.MathUtils.lerp(0.62, 0.22, t) + Math.sin(t * Math.PI) * 0.14;
        const twist = baseAngle + t * Math.PI * 1.45;
        pts.push(new THREE.Vector3(Math.cos(twist) * r, y, Math.sin(twist) * r));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, 36, 0.042, 8, false);
      disposableGeos.push(tubeGeo);
      const strandMesh = new THREE.Mesh(
        tubeGeo,
        strand % 2 === 0 ? brushedGoldMat : obsidianPlinthMat
      );
      trunkGroup.add(strandMesh);
    }
    scene.add(trunkGroup);

    // 3. Sovereign Cloud Brain Core Astrolabe (tribute to WorldTreeScene.js golden icosahedron)
    const coreAstrolabe = new THREE.Group();
    coreAstrolabe.position.set(0, LAYER_BASE_Y[2], 0);

    const innerCrystalGeo = new THREE.IcosahedronGeometry(0.58, 1);
    const innerCrystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xd0b27a,
      emissive: 0x3b2c12,
      emissiveIntensity: 0.75,
      metalness: 0.85,
      roughness: 0.18,
      clearcoat: 1.0,
    });
    const outerCageGeo = new THREE.IcosahedronGeometry(0.86, 1);
    const gyroRing1Geo = new THREE.TorusGeometry(1.18, 0.028, 12, 64);
    const gyroRing2Geo = new THREE.TorusGeometry(1.38, 0.022, 12, 64);
    disposableGeos.push(innerCrystalGeo, outerCageGeo, gyroRing1Geo, gyroRing2Geo);
    disposableMats.push(innerCrystalMat);

    const innerCrystal = new THREE.Mesh(innerCrystalGeo, innerCrystalMat);
    const outerCage = new THREE.Mesh(outerCageGeo, goldWireMat);
    const gyroRing1 = new THREE.Mesh(gyroRing1Geo, brushedGoldMat);
    gyroRing1.rotation.x = Math.PI / 3;
    const gyroRing2 = new THREE.Mesh(gyroRing2Geo, darkTitaniumMat);
    gyroRing2.rotation.y = Math.PI / 4;
    gyroRing2.rotation.x = -Math.PI / 3;

    coreAstrolabe.add(innerCrystal, outerCage, gyroRing1, gyroRing2);
    scene.add(coreAstrolabe);

    // 4. Five Architectural Tier Collar Rings (explode vertically smoothly)
    const tierRings: { layer: 1 | 2 | 3 | 4 | 5; group: THREE.Group }[] = [];
    const collarGeo = new THREE.TorusGeometry(0.68, 0.032, 10, 40);
    const haloRingGeo = new THREE.TorusGeometry(3.25, 0.012, 8, 96);
    const haloRingMat = new THREE.MeshBasicMaterial({
      color: 0xd0b27a,
      transparent: true,
      opacity: 0.2,
    });
    disposableGeos.push(collarGeo, haloRingGeo);
    disposableMats.push(haloRingMat);

    ([1, 2, 3, 4, 5] as const).forEach((layerNum) => {
      const grp = new THREE.Group();
      grp.position.y = LAYER_BASE_Y[layerNum];
      const collar = new THREE.Mesh(collarGeo, brushedGoldMat);
      collar.rotation.x = Math.PI / 2;
      grp.add(collar);

      const outerOrbit = new THREE.Mesh(haloRingGeo, haloRingMat);
      outerOrbit.rotation.x = Math.PI / 2;
      outerOrbit.scale.setScalar(layerNum === 1 ? 0.92 : layerNum === 2 ? 1.08 : 1.0);
      grp.add(outerOrbit);

      scene.add(grp);
      tierRings.push({ layer: layerNum, group: grp });
    });

    // 5. Ambient Cloud Brain Memory Stardust Field
    const dustCount = 260;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.6 + Math.random() * 7.8;
      dustPositions[i * 3] = Math.cos(a) * r;
      dustPositions[i * 3 + 1] = 0.5 + Math.random() * 6.8;
      dustPositions[i * 3 + 2] = Math.sin(a) * r;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xd0b27a,
      size: 0.07,
      transparent: true,
      opacity: 0.45,
    });
    disposableGeos.push(dustGeo);
    disposableMats.push(dustMat);
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    dustPoints.frustumCulled = false;
    scene.add(dustPoints);

    // 6. Dynamic Node & Synaptic Conduit Registry
    const dynamicRoot = new THREE.Group();
    scene.add(dynamicRoot);

    interface NodeVisual {
      spec: SpatialTreeNode;
      group: THREE.Group;
      coreMesh: THREE.Mesh;
      haloMesh: THREE.Mesh;
      branchMesh: THREE.Mesh;
      curve: THREE.CatmullRomCurve3;
      basePos: THREE.Vector3;
    }

    let nodeVisuals: NodeVisual[] = [];
    let raycastProxies: THREE.Object3D[] = [];
    let dynamicGeos: THREE.BufferGeometry[] = [];
    let dynamicMats: THREE.Material[] = [];

    // Instanced telemetry pulses traveling along branches (zero draw-call bloat)
    const PULSE_COUNT = 64;
    const pulseGeo = new THREE.SphereGeometry(0.052, 10, 10);
    const pulseMat = new THREE.MeshBasicMaterial({ color: 0xefdaab });
    disposableGeos.push(pulseGeo);
    disposableMats.push(pulseMat);
    const pulseInstances = new THREE.InstancedMesh(pulseGeo, pulseMat, PULSE_COUNT);
    pulseInstances.frustumCulled = false;
    scene.add(pulseInstances);

    const pulseSeeds = Array.from({ length: PULSE_COUNT }, (_, i) => ({
      offset: (i / PULSE_COUNT) + Math.random() * 0.25,
      speed: 0.18 + (i % 5) * 0.045,
      branchIndex: i,
    }));

    // Reusable node part geometries
    const nodeOctGeo = new THREE.OctahedronGeometry(0.24, 0);
    const nodeIcoGeo = new THREE.IcosahedronGeometry(0.24, 0);
    const nodeCollarGeo = new THREE.TorusGeometry(0.32, 0.025, 10, 28);
    const nodeCapGeo = new THREE.CylinderGeometry(0.16, 0.21, 0.08, 6);
    const nodeHaloGeo = new THREE.TorusGeometry(0.44, 0.018, 8, 32);
    const proxyGeo = new THREE.SphereGeometry(0.46, 8, 8);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    disposableGeos.push(nodeOctGeo, nodeIcoGeo, nodeCollarGeo, nodeCapGeo, nodeHaloGeo, proxyGeo);
    disposableMats.push(proxyMat);

    const rebuildTopology = () => {
      // Clean previous dynamic objects
      for (const g of dynamicGeos) g.dispose();
      for (const m of dynamicMats) m.dispose();
      dynamicGeos = [];
      dynamicMats = [];
      while (dynamicRoot.children.length > 0) {
        dynamicRoot.remove(dynamicRoot.children[0]);
      }
      nodeVisuals = [];
      raycastProxies = [];

      const currentNodes = stateRef.current.nodes;
      for (const spec of currentNodes) {
        const x = Math.cos(spec.angle) * spec.radius;
        const z = Math.sin(spec.angle) * spec.radius;
        const baseY = LAYER_BASE_Y[spec.layer];

        const grp = new THREE.Group();
        grp.position.set(x, baseY, z);

        const coreMat = new THREE.MeshPhysicalMaterial({
          color: spec.colorHex,
          emissive: spec.probeState === 'online' ? 0x164e3a : spec.colorHex,
          emissiveIntensity: spec.probeState === 'online' ? 0.55 : 0.22,
          metalness: 0.65,
          roughness: 0.24,
          clearcoat: 0.7,
        });
        const haloMat = new THREE.MeshBasicMaterial({
          color: spec.colorHex,
          transparent: true,
          opacity: 0.35,
        });
        dynamicMats.push(coreMat, haloMat);

        // Composite 4-part node assembly
        const coreMesh = new THREE.Mesh(
          spec.category === 'cloudbrain' || spec.category === 'evidence' ? nodeIcoGeo : nodeOctGeo,
          coreMat
        );
        coreMesh.castShadow = !isSoftwareGl;

        const collar = new THREE.Mesh(nodeCollarGeo, brushedGoldMat);
        collar.rotation.x = Math.PI / 2;

        const baseCap = new THREE.Mesh(nodeCapGeo, darkTitaniumMat);
        baseCap.position.y = -0.24;

        const haloMesh = new THREE.Mesh(nodeHaloGeo, haloMat);
        haloMesh.rotation.x = Math.PI / 2;

        // Simplified raycast proxy on layer 1
        const proxy = new THREE.Mesh(proxyGeo, proxyMat);
        proxy.layers.set(1);
        proxy.userData.nodeId = spec.id;
        raycastProxies.push(proxy);

        grp.add(coreMesh, collar, baseCap, haloMesh, proxy);
        dynamicRoot.add(grp);

        // Curved synaptic branch connecting Trunk collar to this node
        const midX = x * 0.52;
        const midZ = z * 0.52;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, baseY - 0.12, 0),
          new THREE.Vector3(midX, baseY - 0.34, midZ),
          new THREE.Vector3(x, baseY - 0.24, z),
        ]);
        const branchGeo = new THREE.TubeGeometry(curve, 18, 0.022, 6, false);
        const branchMat = new THREE.MeshStandardMaterial({
          color: spec.colorHex,
          metalness: 0.6,
          roughness: 0.45,
          transparent: true,
          opacity: 0.52,
        });
        dynamicGeos.push(branchGeo);
        dynamicMats.push(branchMat);
        const branchMesh = new THREE.Mesh(branchGeo, branchMat);
        dynamicRoot.add(branchMesh);

        nodeVisuals.push({
          spec,
          group: grp,
          coreMesh,
          haloMesh,
          branchMesh,
          curve,
          basePos: new THREE.Vector3(x, baseY, z),
        });
      }
    };

    rebuildTopologyRef.current = rebuildTopology;
    rebuildTopology();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycasting for click-to-inspect (restricted to layer 1 proxies)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 6) return; // Ignore orbit drags
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(raycastProxies, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.nodeId as string | undefined;
        if (hitId) {
          setSelectedNodeId(hitId);
          const vis = nodeVisuals.find((v) => v.spec.id === hitId);
          if (vis) {
            stateRef.current.cameraGoalTarget = vis.group.position.clone().multiplyScalar(0.55);
            stateRef.current.cameraGoalTarget.y = vis.group.position.y;
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver for crisp container responsiveness
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, entry.contentRect.width);
        const h = Math.max(320, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(mount);

    // Animation loop with software-WebGL fence-sync pacing (`afterDraw`)
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let currentExplode = stateRef.current.explodeTarget;

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const st = stateRef.current;

      controls.autoRotate = !isSoftwareGl && st.autoRotate;

      // Smooth exponential damping for Exploded Architectural Layers
      currentExplode = THREE.MathUtils.damp(currentExplode, st.explodeTarget, 6.5, dt);

      // Update tier collar ring heights
      for (const tr of tierRings) {
        const layerOffset = (3 - tr.layer) * currentExplode * 0.95;
        tr.group.position.y = LAYER_BASE_Y[tr.layer] + layerOffset;
      }

      // Spin Sovereign Cloud Brain Astrolabe Core
      const brainLayerOffset = (3 - 2) * currentExplode * 0.95;
      coreAstrolabe.position.y = LAYER_BASE_Y[2] + brainLayerOffset;
      innerCrystal.rotation.y = elapsed * 0.42;
      innerCrystal.rotation.x = Math.sin(elapsed * 0.3) * 0.25;
      outerCage.rotation.y = -elapsed * 0.26;
      gyroRing1.rotation.z = elapsed * 0.55;
      gyroRing2.rotation.z = -elapsed * 0.42;
      dustPoints.rotation.y = elapsed * 0.03;

      // Update interactive nodes & layer filtering
      for (let i = 0; i < nodeVisuals.length; i++) {
        const nv = nodeVisuals[i];
        const visibleByFilter = st.filter === 'all' || nv.spec.group === st.filter;
        const isSelected = nv.spec.id === st.selectedNodeId;
        const layerOffset = (3 - nv.spec.layer) * currentExplode * 0.95;
        const bob = Math.sin(elapsed * 1.4 + i * 0.9) * 0.045;

        nv.group.visible = visibleByFilter;
        nv.branchMesh.visible = visibleByFilter;
        nv.group.position.y = nv.basePos.y + layerOffset + bob;
        nv.branchMesh.position.y = layerOffset;

        nv.coreMesh.rotation.y = elapsed * 0.6 + i;
        const targetScale = isSelected ? 1.28 : 1.0;
        const nextScale = THREE.MathUtils.damp(nv.group.scale.x, targetScale, 8, dt);
        nv.group.scale.setScalar(nextScale);

        const haloMat = nv.haloMesh.material as THREE.MeshBasicMaterial;
        haloMat.opacity = isSelected ? 0.92 : 0.25;
      }

      // Animate instanced data pulses flowing along synaptic branches
      const visibleCount = nodeVisuals.length;
      if (visibleCount > 0) {
        for (let i = 0; i < PULSE_COUNT; i++) {
          const seed = pulseSeeds[i];
          const nv = nodeVisuals[seed.branchIndex % visibleCount];
          if (!nv.branchMesh.visible) {
            _dummy.scale.setScalar(0.0001);
            _dummy.position.set(0, -100, 0);
            _dummy.updateMatrix();
            pulseInstances.setMatrixAt(i, _dummy.matrix);
            continue;
          }
          const t = (elapsed * seed.speed + seed.offset) % 1;
          nv.curve.getPointAt(t, _vec3A);
          const layerOffset = (3 - nv.spec.layer) * currentExplode * 0.95;
          _dummy.position.set(_vec3A.x, _vec3A.y + layerOffset, _vec3A.z);
          const pulseScale = Math.sin(t * Math.PI) * 1.05;
          _dummy.scale.setScalar(Math.max(0.05, pulseScale));
          _dummy.updateMatrix();
          pulseInstances.setMatrixAt(i, _dummy.matrix);
        }
        pulseInstances.instanceMatrix.needsUpdate = true;
      }

      // Smooth damped camera preset/node transitions (cancelled on arrival)
      if (st.cameraGoalPos) {
        _vec3B.copy(st.cameraGoalPos);
        camera.position.lerp(_vec3B, 1 - Math.exp(-5.5 * dt));
        if (camera.position.distanceTo(_vec3B) < 0.06) {
          st.cameraGoalPos = null;
        }
      }
      if (st.cameraGoalTarget) {
        _vec3C.copy(st.cameraGoalTarget);
        controls.target.lerp(_vec3C, 1 - Math.exp(-6.0 * dt));
        if (controls.target.distanceTo(_vec3C) < 0.05) {
          st.cameraGoalTarget = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      for (const g of dynamicGeos) g.dispose();
      for (const m of dynamicMats) m.dispose();
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTex) t.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  const onlineNodeCount = spatialNodes.filter((n) => n.probeState === 'online').length;

  return (
    <div
      className={`relative w-full ${heightClassName} rounded-lg border border-white/15 bg-[#070a10] overflow-hidden select-none`}
    >
      {/* Isolated WebGL Mount Container */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* Graceful WebGL Fallback */}
      {webglUnavailable && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#070a10] z-20">
          <Compass className="w-8 h-8 text-[#d0b27a] mb-2" />
          <p className="font-serif text-lg text-[#f0eee8]">3D World Tree Viewport Suspended</p>
          <p className="text-xs text-[#939ba9] max-w-md mt-1">
            WebGL context is currently unavailable on this display. Inspect live Camelot-VPS services and Cloudbrain packets below.
          </p>
        </div>
      )}

      {/* Minimal Top-Left Architectural Header (Zero viewport clutter, unboxed metadata) */}
      <div className="absolute top-3.5 left-4 z-10 pointer-events-none max-w-[78%]">
        <div className="font-serif text-base font-medium text-[#efdaab] leading-tight">
          Camelot World Tree · Cloud Brain 3D
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#939ba9]">
          <span>Epoch #{blueprint?.authorityEpoch ?? 1}</span>
          <span aria-hidden="true">·</span>
          <span>{spatialNodes.length} Nodes</span>
          <span aria-hidden="true">·</span>
          <span>{compiledPackets.length} Signed Packets</span>
          <span aria-hidden="true">·</span>
          <span>{onlineNodeCount} Active</span>
        </div>
      </div>

      {/* Unified Collapsible Bottom Control Dock (Zero backdrop-filter over WebGL, zero side occlusion) */}
      <div
        className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(920px,95%)] transition-transform duration-300 ease-out"
        style={{
          transform: dockCollapsed
            ? 'translate(-50%, calc(100% - 28px))'
            : 'translate(-50%, 0)',
        }}
      >
        {/* Collapse / Expand Handle */}
        <div className="flex justify-center mb-1">
          <button
            type="button"
            onClick={() => setDockCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-t-md bg-[#0d1117]/95 border border-b-0 border-white/15 text-[11px] font-mono text-[#efdaab] hover:bg-[#151c27]"
            title="Toggle 3D controls (Shortcut: H)"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show Controls (H)</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Hide Controls (H)</span>
              </>
            )}
          </button>
        </div>

        {/* Main Solid Obsidian Control Dock */}
        <div className="rounded-lg bg-[#0d1117]/95 border border-white/15 px-3.5 py-2.5 space-y-2.5 shadow-2xl">
          {/* Selected Node Compact Readout */}
          {selectedNode && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10 text-xs">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-medium text-[#f0eee8]">{selectedNode.label}</span>
                <span className="text-[#939ba9]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[11px] text-[#d0b27a]">
                  {LAYER_NAMES[selectedNode.layer]}
                </span>
                {selectedNode.port && (
                  <>
                    <span className="text-[#939ba9]" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-[11px] text-[#efdaab] tabular-nums">
                      :{selectedNode.port}
                    </span>
                  </>
                )}
              </div>
              <div className="text-[11px] font-mono text-[#939ba9] truncate max-w-[380px]">
                {selectedNode.status} — {selectedNode.boundary}
              </div>
            </div>
          )}

          {/* Controls Row: Camera Presets | Layer Filter | Explode Layers Slider */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Camera Presets */}
            <div className="flex items-center gap-1 flex-wrap">
              {(Object.keys(CAMERA_PRESETS) as WorldTreeCameraPreset[]).map((presetKey) => (
                <button
                  key={presetKey}
                  type="button"
                  onClick={() => applyCameraPreset(presetKey)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                    activePreset === presetKey
                      ? 'bg-[#d0b27a]/20 text-[#efdaab] border border-[#d0b27a]/60'
                      : 'bg-[#080b10] text-[#939ba9] border border-white/10 hover:text-[#f0eee8]'
                  }`}
                >
                  {CAMERA_PRESETS[presetKey].label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setAutoRotate((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap border transition-colors ${
                  autoRotate
                    ? 'bg-[#d0b27a]/15 text-[#efdaab] border-[#d0b27a]/50'
                    : 'bg-[#080b10] text-[#939ba9] border-white/10 hover:text-[#f0eee8]'
                }`}
                title="Toggle 3D orbit rotation"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Orbit</span>
              </button>
            </div>

            {/* Layer Scope Filter */}
            <div className="flex items-center gap-1">
              <Eye className="w-3.5 h-3.5 text-[#939ba9] mr-0.5 shrink-0" />
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'vps', label: 'R0/R1 VPS' },
                  { id: 'cloudbrain', label: 'Cloud Brain' },
                  { id: 'knights', label: 'Knights' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setLayerFilter(f.id)}
                  className={`px-2 py-1 rounded text-[11px] whitespace-nowrap transition-colors ${
                    layerFilter === f.id
                      ? 'bg-white/12 text-[#f0eee8] font-medium'
                      : 'text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Exploded Architectural Separation Slider */}
            <label className="flex items-center gap-2 text-[11px] font-mono text-[#939ba9]">
              <Layers className="w-3.5 h-3.5 text-[#d0b27a] shrink-0" />
              <span className="whitespace-nowrap">Explode</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(explodeRatio * 100)}
                onChange={(e) => setExplodeRatio(Number(e.target.value) / 100)}
                className="w-24 accent-[#d0b27a] cursor-pointer"
                aria-label="Explode 3D World Tree architectural layers"
              />
              <span className="w-8 text-right tabular-nums text-[#efdaab]">
                {Math.round(explodeRatio * 100)}%
              </span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
