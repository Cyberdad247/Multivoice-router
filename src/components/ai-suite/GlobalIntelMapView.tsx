import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Globe,
  MapPin,
  Search,
  Compass,
  Plus,
  Trash2,
  ExternalLink,
  Loader2,
  Server,
  Radio,
  Crosshair,
  Radar,
  Shield,
  Navigation,
  Activity,
  Layers,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona } from '../../types/persona';
import {
  IntelMapPin,
  TacticalEntityKind,
  TacticalEntityStatus,
  TacticalIntelEntity,
  VpsConnectionProfile,
  VpsServiceProbeResult,
} from '../../types/ecosystem';
import { intelPinService, tacticalIntelService } from '../../lib/firestore';

interface GlobalIntelMapViewProps {
  vpsProfile: VpsConnectionProfile;
  isAuthenticated: boolean;
  personas?: Persona[];
  serviceProbes?: VpsServiceProbeResult[];
}

const SEED_INTEL_PINS: IntelMapPin[] = [
  {
    id: 'seed-pin-us-west',
    title: 'Citadel Primary Relay (US-West)',
    category: 'vps',
    lat: 37.7749,
    lng: -122.4194,
    summary: 'Primary Hermes gateway & World Tree sync anchor.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'seed-pin-eu-central',
    title: 'Bifröst Mesh Anchor (Frankfurt)',
    category: 'beacon',
    lat: 50.1109,
    lng: 8.6821,
    summary: 'European Tailscale low-latency inference relay.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'seed-pin-ap-east',
    title: 'Sentinel Watchtower (Tokyo)',
    category: 'intel',
    lat: 35.6762,
    lng: 139.6503,
    summary: 'APAC field verification & edge telemetry outpost.',
    updatedAt: new Date().toISOString(),
  },
];

function createDefaultTacticalEntities(vpsProfile: VpsConnectionProfile): TacticalIntelEntity[] {
  const activeHost =
    (vpsProfile.networkRoute === 'tailscale' ? vpsProfile.tailscaleHost : vpsProfile.publicHost).trim() ||
    'camelot-vps-hub.tailnet.ts.net';

  return [
    {
      id: 'tac-vps-us-west',
      kind: 'vps-node',
      callsign: 'VPS-ALPHA',
      title: 'Camelot Primary Control Plane (SF)',
      status: 'active',
      lat: 37.7749,
      lng: -122.4194,
      region: 'US-West · Pacific',
      host: activeHost,
      latencyMs: 24,
      coverageRadiusKm: 1100,
      runtimeClass: 'R0-Control',
      lastReport: 'Epoch Fencer, Sentinel, VFS Guardian & Receipt Ledger online.',
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'tac-vps-eu-frankfurt',
      kind: 'vps-node',
      callsign: 'VPS-BIFROST',
      title: 'Bifröst v2 Go Transport Hub (Frankfurt)',
      status: 'active',
      lat: 50.1109,
      lng: 8.6821,
      region: 'EU-Central · Rhein',
      host: 'bifrost-eu.camelot-vps.net',
      latencyMs: 38,
      coverageRadiusKm: 950,
      runtimeClass: 'R1-Transport',
      lastReport: 'P0–P4 signed envelope lanes nominal; zero replay faults.',
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'tac-vps-ap-tokyo',
      kind: 'vps-node',
      callsign: 'VPS-SHADOW',
      title: 'Shadow Subspace Node (Tokyo)',
      status: 'deployed',
      lat: 35.6762,
      lng: 139.6503,
      region: 'AP-East · Kanto',
      host: 'shadow-ap.camelot-vps.net',
      latencyMs: 52,
      coverageRadiusKm: 850,
      runtimeClass: 'R2-WasmPill',
      lastReport: 'Wasmtime fuel bounds locked; R6 fail-closed invariant verified.',
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'tac-agent-merlin',
      kind: 'field-agent',
      callsign: 'MERLIN-Ω',
      title: 'Sovereign Orchestrator Recon Cell',
      status: 'active',
      lat: 40.7128,
      lng: -74.006,
      region: 'US-East · Atlantic',
      assignedPersonaId: 'merlin-omega',
      runtimeClass: 'R4-Field',
      lastReport: 'Synthesizing regional telemetry and Cloudbrain context packets.',
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'tac-agent-gideon',
      kind: 'field-agent',
      callsign: 'GIDEON-07',
      title: 'Sir Gideon Verification Unit',
      status: 'deployed',
      lat: 51.5072,
      lng: -0.1276,
      region: 'UK · Thames Sector',
      assignedPersonaId: 'sir-gideon',
      runtimeClass: 'R4-Field',
      lastReport: 'Auditing Ed25519 receipt signatures across EU ingress relays.',
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'tac-agent-codex',
      kind: 'field-agent',
      callsign: 'CODEX-04',
      title: 'Sir Codex Wasm Edge Forward Unit',
      status: 'alert',
      lat: 1.3521,
      lng: 103.8198,
      region: 'SEA · Strait Relay',
      assignedPersonaId: 'sir-codex',
      runtimeClass: 'R4-Field',
      lastReport: 'Elevated latency detected on transit hop; rerouting via Bifrost P1.',
      updatedAt: new Date().toISOString(),
    },
  ];
}

function getStatusAccent(status: TacticalEntityStatus) {
  switch (status) {
    case 'active':
      return { dot: 'bg-emerald-400', text: 'text-emerald-300', ring: '#34d399', border: 'border-emerald-400/60' };
    case 'deployed':
      return { dot: 'bg-sky-400', text: 'text-sky-300', ring: '#38bdf8', border: 'border-sky-400/60' };
    case 'alert':
      return { dot: 'bg-amber-400', text: 'text-amber-300', ring: '#f59e0b', border: 'border-amber-400/75' };
    default:
      return { dot: 'bg-slate-400', text: 'text-slate-300', ring: '#94a3b8', border: 'border-white/25' };
  }
}

function distanceSq(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dLat = a.lat - b.lat;
  const dLng = a.lng - b.lng;
  return dLat * dLat + dLng * dLng;
}

interface TacticalVectorLayerProps {
  enabled: boolean;
  showVpsNodes: boolean;
  showFieldAgents: boolean;
  entities: TacticalIntelEntity[];
}

function TacticalVectorLayer({
  enabled,
  showVpsNodes,
  showFieldAgents,
  entities,
}: TacticalVectorLayerProps) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');

  useEffect(() => {
    if (!enabled || !map || !mapsLib) return;

    const overlays: Array<google.maps.Circle | google.maps.Polyline> = [];
    const vpsNodes = entities.filter((e) => e.kind === 'vps-node');
    const fieldAgents = entities.filter((e) => e.kind === 'field-agent');

    // 1. Coverage perimeters around active/deployed VPS nodes
    if (showVpsNodes) {
      for (const node of vpsNodes) {
        const radiusMeters = Math.max(150_000, Math.min(2_500_000, (node.coverageRadiusKm || 800) * 1000));
        const accent = getStatusAccent(node.status);
        const circle = new mapsLib.Circle({
          map,
          center: { lat: node.lat, lng: node.lng },
          radius: radiusMeters,
          strokeColor: node.status === 'alert' ? '#f59e0b' : '#d0b27a',
          strokeOpacity: 0.55,
          strokeWeight: 1.25,
          fillColor: node.status === 'alert' ? accent.ring : '#d0b27a',
          fillOpacity: 0.09,
          clickable: false,
        });
        overlays.push(circle);
      }
    }

    // 2. Mesh relay polylines connecting VPS nodes and Field Agents to nearest active VPS node
    if (showVpsNodes && vpsNodes.length >= 2) {
      const backbonePath = vpsNodes.map((n) => ({ lat: n.lat, lng: n.lng }));
      const backbone = new mapsLib.Polyline({
        map,
        path: backbonePath,
        geodesic: true,
        strokeColor: '#d0b27a',
        strokeOpacity: 0.4,
        strokeWeight: 1.5,
        clickable: false,
      });
      overlays.push(backbone);
    }

    if (showFieldAgents && vpsNodes.length > 0) {
      for (const agent of fieldAgents) {
        let nearest = vpsNodes[0];
        let bestDist = distanceSq(agent, nearest);
        for (let i = 1; i < vpsNodes.length; i++) {
          const d = distanceSq(agent, vpsNodes[i]);
          if (d < bestDist) {
            bestDist = d;
            nearest = vpsNodes[i];
          }
        }
        const link = new mapsLib.Polyline({
          map,
          path: [
            { lat: agent.lat, lng: agent.lng },
            { lat: nearest.lat, lng: nearest.lng },
          ],
          geodesic: true,
          strokeColor: agent.status === 'alert' ? '#f59e0b' : '#38bdf8',
          strokeOpacity: 0,
          icons: [
            {
              icon: {
                path: 'M 0,-1 0,1',
                strokeOpacity: 0.7,
                scale: 2.5,
              },
              offset: '0',
              repeat: '14px',
            },
          ],
          clickable: false,
        });
        overlays.push(link);
      }
    }

    return () => {
      for (const overlay of overlays) {
        overlay.setMap(null);
      }
    };
  }, [enabled, showVpsNodes, showFieldAgents, entities, map, mapsLib]);

  return null;
}

interface MarkerWithInfoProps {
  pin: IntelMapPin;
  isSelected: boolean;
  onSelect: () => void;
  onClose: () => void;
  onDelete: (id: string) => void;
  onProbeNearby: (target: { title: string; lat: number; lng: number }) => void;
}

function IntelMarker({
  pin,
  isSelected,
  onSelect,
  onClose,
  onDelete,
  onProbeNearby,
}: MarkerWithInfoProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const colors =
    pin.category === 'vps'
      ? { bg: '#d0b27a', border: '#efdaab', glyph: '#080b10' }
      : pin.category === 'beacon'
        ? { bg: '#38bdf8', border: '#bae6fd', glyph: '#080b10' }
        : { bg: '#34d399', border: '#a7f3d0', glyph: '#080b10' };

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: pin.lat, lng: pin.lng }}
        title={pin.title}
        zIndex={isSelected ? 900 : 100}
        onClick={onSelect}
      >
        <Pin background={colors.bg} borderColor={colors.border} glyphColor={colors.glyph} />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} pixelOffset={[0, -4]} onCloseClick={onClose}>
          <div className="min-w-[210px] max-w-[260px] text-[#111827] p-1 space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-amber-800">
              {pin.category}
            </div>
            <div className="font-semibold text-sm leading-snug">{pin.title}</div>
            <div className="text-[11px] font-mono text-slate-600">
              {pin.lat.toFixed(4)}, {pin.lng.toFixed(4)}
            </div>
            {pin.summary && <p className="text-xs text-slate-700 leading-relaxed">{pin.summary}</p>}
            <div className="flex items-center justify-between pt-2 border-t border-slate-200 gap-2">
              <button
                type="button"
                onClick={() => onProbeNearby(pin)}
                className="text-xs font-medium text-amber-900 hover:underline"
              >
                Maps Grounding
              </button>
              {!pin.id.startsWith('seed-') && (
                <button
                  type="button"
                  onClick={() => onDelete(pin.id)}
                  className="text-xs text-rose-700 hover:underline"
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface TacticalMarkerProps {
  entity: TacticalIntelEntity;
  isSelected: boolean;
  onSelect: () => void;
  onClose: () => void;
  onUpdateStatus: (entity: TacticalIntelEntity, status: TacticalEntityStatus) => void;
  onBroadcastPing: (entity: TacticalIntelEntity) => void;
  onDelete: (id: string) => void;
  onProbeNearby: (target: { title: string; lat: number; lng: number }) => void;
}

function TacticalEntityMarker({
  entity,
  isSelected,
  onSelect,
  onClose,
  onUpdateStatus,
  onBroadcastPing,
  onDelete,
  onProbeNearby,
}: TacticalMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const accent = getStatusAccent(entity.status);
  const isVps = entity.kind === 'vps-node';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: entity.lat, lng: entity.lng }}
        title={`${entity.callsign} — ${entity.title}`}
        zIndex={isSelected ? 1000 : isVps ? 500 : 400}
        onClick={onSelect}
      >
        <div
          className={`flex items-center gap-1.5 px-2 py-1 rounded border shadow-lg transition-transform cursor-pointer select-none ${
            isVps
              ? 'bg-[#080b10]/95 border-[#d0b27a] text-[#efdaab]'
              : `bg-[#0d1117]/95 ${accent.border} text-[#f0eee8]`
          } ${isSelected ? 'scale-110 ring-2 ring-[#efdaab]/60' : 'hover:scale-105'}`}
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${accent.dot}`} />
          {isVps ? (
            <Server className="w-3 h-3 text-[#d0b27a] shrink-0" />
          ) : (
            <Shield className="w-3 h-3 text-sky-300 shrink-0" />
          )}
          <span className="text-[10px] font-mono font-semibold tracking-wider whitespace-nowrap">
            {entity.callsign}
          </span>
          {isVps && entity.latencyMs !== undefined && (
            <span className="text-[9px] font-mono text-[#939ba9] tabular-nums">
              {entity.latencyMs}ms
            </span>
          )}
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} pixelOffset={[0, -6]} onCloseClick={onClose}>
          <div className="min-w-[240px] max-w-[290px] text-[#111827] p-1 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-wider font-semibold text-amber-900">
                {isVps ? 'Active VPS Node' : 'Field Agent'} · {entity.callsign}
              </span>
              {entity.runtimeClass && (
                <span className="text-[10px] font-mono text-slate-500">{entity.runtimeClass}</span>
              )}
            </div>

            <div className="font-semibold text-sm leading-snug">{entity.title}</div>

            <div className="text-[11px] font-mono text-slate-600 space-y-0.5">
              <div>
                {entity.region} · {entity.lat.toFixed(4)}, {entity.lng.toFixed(4)}
              </div>
              {entity.host && <div className="truncate">Host: {entity.host}</div>}
              {entity.latencyMs !== undefined && <div>Latency: {entity.latencyMs} ms</div>}
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">{entity.lastReport}</p>

            {/* Live Status Switcher */}
            <div className="flex items-center gap-1 pt-1">
              {(['active', 'deployed', 'alert', 'standby'] as TacticalEntityStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onUpdateStatus(entity, st)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase border ${
                    entity.status === st
                      ? 'bg-slate-900 text-amber-200 border-slate-900'
                      : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200 gap-2">
              <button
                type="button"
                onClick={() => onBroadcastPing(entity)}
                className="text-xs font-medium text-sky-800 hover:underline"
              >
                Ping Telemetry
              </button>
              <button
                type="button"
                onClick={() => onProbeNearby(entity)}
                className="text-xs font-medium text-amber-900 hover:underline"
              >
                Maps Grounding
              </button>
              <button
                type="button"
                onClick={() => onDelete(entity.id)}
                className="text-xs text-rose-700 hover:underline"
              >
                Remove
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function GlobalIntelMapView({
  vpsProfile,
  isAuthenticated,
  personas = [],
  serviceProbes = [],
}: GlobalIntelMapViewProps) {
  const envMapsKey = ((import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY as string) || '';
  const [mapsApiKey, setMapsApiKey] = useState<string>(envMapsKey);
  const [isLoadingKey, setIsLoadingKey] = useState(!envMapsKey);

  // Tactical Overlay controls
  const [tacticalOverlayEnabled, setTacticalOverlayEnabled] = useState(true);
  const [showVpsNodes, setShowVpsNodes] = useState(true);
  const [showFieldAgents, setShowFieldAgents] = useState(true);
  const [showMeshVectors, setShowMeshVectors] = useState(true);

  const [pins, setPins] = useState<IntelMapPin[]>(SEED_INTEL_PINS);
  const [tacticalEntities, setTacticalEntities] = useState<TacticalIntelEntity[]>(() =>
    createDefaultTacticalEntities(vpsProfile)
  );
  const seededOnceRef = useRef(false);

  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [selectedTacticalId, setSelectedTacticalId] = useState<string | null>(null);
  const [pendingCoords, setPendingCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Click-to-deploy form state
  const [deployMode, setDeployMode] = useState<'pin' | TacticalEntityKind>('field-agent');
  const [newTitle, setNewTitle] = useState('');
  const [newCallsign, setNewCallsign] = useState('AGENT-09');
  const [newRegion, setNewRegion] = useState('Field Sector');
  const [newPinCategory, setNewPinCategory] = useState<IntelMapPin['category']>('intel');
  const [newPersonaId, setNewPersonaId] = useState<string>(personas[0]?.id || 'merlin-omega');
  const [newNotes, setNewNotes] = useState('');

  // Grounding state
  const [groundingTab, setGroundingTab] = useState<'maps' | 'search'>('maps');
  const [groundingQuery, setGroundingQuery] = useState(
    'Major cloud data center hubs and fiber internet exchanges nearby'
  );
  const [isRunningGrounding, setIsRunningGrounding] = useState(false);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [searchResult, setSearchResult] = useState<{
    text: string;
    sources: Array<{ title: string; uri: string }>;
  } | null>(null);
  const [mapsResult, setMapsResult] = useState<{
    text: string;
    places: Array<{
      title: string;
      uri: string;
      placeId: string;
      reviews: Array<{ title: string; uri: string; snippet: string }>;
    }>;
  } | null>(null);

  useEffect(() => {
    if (mapsApiKey) {
      setIsLoadingKey(false);
      return;
    }
    fetch('/api/maps/key')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.apiKey) setMapsApiKey(data.apiKey);
      })
      .catch(() => {})
      .finally(() => setIsLoadingKey(false));
  }, [mapsApiKey]);

  // Real-time subscriptions when signed in
  useEffect(() => {
    if (!isAuthenticated) return;

    const unsubPins = intelPinService.subscribePins(
      (cloudPins) => {
        setPins(cloudPins.length > 0 ? [...cloudPins, ...SEED_INTEL_PINS] : SEED_INTEL_PINS);
      },
      (err) => console.warn('Pin listener error:', err)
    );

    const unsubTactical = tacticalIntelService.subscribeEntities(
      (cloudEntities) => {
        if (cloudEntities.length === 0 && !seededOnceRef.current) {
          seededOnceRef.current = true;
          const initial = createDefaultTacticalEntities(vpsProfile);
          setTacticalEntities(initial);
          tacticalIntelService.seedEntities(initial).catch(() => {});
        } else if (cloudEntities.length > 0) {
          setTacticalEntities(cloudEntities);
        }
      },
      (err) => console.warn('Tactical listener error:', err)
    );

    return () => {
      unsubPins();
      unsubTactical();
    };
  }, [isAuthenticated, vpsProfile]);

  // Enrich primary VPS node live telemetry from serviceProbes when available
  const enrichedTacticalEntities = useMemo(() => {
    const onlineProbes = serviceProbes.filter((p) => p.status === 'online');
    const avgLatency =
      onlineProbes.length > 0
        ? Math.round(
            onlineProbes.reduce((acc, p) => acc + (p.latencyMs ?? 0), 0) / onlineProbes.length
          )
        : undefined;

    return tacticalEntities.map((entity) => {
      if (entity.id === 'tac-vps-us-west' && serviceProbes.length > 0) {
        return {
          ...entity,
          host:
            (vpsProfile.networkRoute === 'tailscale'
              ? vpsProfile.tailscaleHost
              : vpsProfile.publicHost
            ).trim() || entity.host,
          latencyMs: avgLatency ?? entity.latencyMs,
          status: (onlineProbes.length > 0 ? 'active' : 'alert') as TacticalEntityStatus,
          lastReport: `${onlineProbes.length}/${serviceProbes.length} Camelot-VPS daemons online via live probe.`,
        };
      }
      return entity;
    });
  }, [tacticalEntities, serviceProbes, vpsProfile]);

  const visibleTacticalEntities = useMemo(() => {
    if (!tacticalOverlayEnabled) return [];
    return enrichedTacticalEntities.filter((e) => {
      if (e.kind === 'vps-node' && !showVpsNodes) return false;
      if (e.kind === 'field-agent' && !showFieldAgents) return false;
      return true;
    });
  }, [tacticalOverlayEnabled, enrichedTacticalEntities, showVpsNodes, showFieldAgents]);

  const vpsCount = enrichedTacticalEntities.filter((e) => e.kind === 'vps-node').length;
  const agentCount = enrichedTacticalEntities.filter((e) => e.kind === 'field-agent').length;

  const selectedAnchor = useMemo(() => {
    if (userLocation) {
      return {
        title: `My Location (${userLocation.lat.toFixed(3)}, ${userLocation.lng.toFixed(3)})`,
        lat: userLocation.lat,
        lng: userLocation.lng,
      };
    }
    if (selectedTacticalId) {
      const tac = enrichedTacticalEntities.find((e) => e.id === selectedTacticalId);
      if (tac) return { title: `${tac.callsign} (${tac.title})`, lat: tac.lat, lng: tac.lng };
    }
    const pin = pins.find((p) => p.id === selectedPinId) || pins[0];
    return pin ? { title: pin.title, lat: pin.lat, lng: pin.lng } : null;
  }, [userLocation, selectedTacticalId, enrichedTacticalEntities, selectedPinId, pins]);

  const handleUseBrowserLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Browser geolocation is unavailable in this environment.');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        setIsLocating(false);
        toast.success(`Location anchor set to ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}.`);
      },
      (err) => {
        setIsLocating(false);
        toast.error(err?.message || 'Unable to acquire browser location.');
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const handlePinGroundingFinding = async (params: {
    title: string;
    summary: string;
    sourceLinks: Array<{ title: string; uri: string }>;
  }) => {
    const anchor = selectedAnchor || { lat: 37.7749, lng: -122.4194, title: 'Citadel Primary Relay' };
    const pin: IntelMapPin = {
      id: `pin_gnd_${Date.now().toString(36)}`,
      title: params.title.slice(0, 150),
      category: 'grounding',
      lat: anchor.lat,
      lng: anchor.lng,
      summary: params.summary.slice(0, 1800),
      sourceLinks: params.sourceLinks.slice(0, 6),
      updatedAt: new Date().toISOString(),
    };
    setPins((prev) => [pin, ...prev]);
    setSelectedPinId(pin.id);
    setSelectedTacticalId(null);

    if (isAuthenticated) {
      try {
        await intelPinService.savePin(pin);
        toast.success(`Pinned finding "${pin.title}" to Global Intel Map.`);
      } catch (err: any) {
        toast.error(err?.message || 'Pinned locally; cloud save failed.');
      }
    } else {
      toast.info(`Pinned finding "${pin.title}" for this session.`);
    }
  };

  const handleDeploySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingCoords || !newTitle.trim()) return;

    if (deployMode === 'pin') {
      const pin: IntelMapPin = {
        id: `pin_${Date.now().toString(36)}`,
        title: newTitle.trim(),
        category: newPinCategory,
        lat: pendingCoords.lat,
        lng: pendingCoords.lng,
        summary: newNotes.trim() || 'Field intelligence outpost.',
        updatedAt: new Date().toISOString(),
      };

      setPins((prev) => [pin, ...prev]);
      setSelectedPinId(pin.id);
      setSelectedTacticalId(null);
      setPendingCoords(null);
      setNewTitle('');
      setNewNotes('');

      if (isAuthenticated) {
        try {
          await intelPinService.savePin(pin);
          toast.success(`Pinned "${pin.title}" to Global Intel Map.`);
        } catch (err: any) {
          toast.error(err?.message || 'Pin added locally; cloud save failed.');
        }
      } else {
        toast.info(`Pinned "${pin.title}" for this session.`);
      }
      return;
    }

    const isVps = deployMode === 'vps-node';
    const entity: TacticalIntelEntity = {
      id: `tac_${Date.now().toString(36)}`,
      kind: deployMode,
      callsign:
        newCallsign.trim().toUpperCase().slice(0, 48) || (isVps ? 'VPS-EDGE' : 'AGENT-01'),
      title: newTitle.trim(),
      status: isVps ? 'active' : 'deployed',
      lat: pendingCoords.lat,
      lng: pendingCoords.lng,
      region: newRegion.trim() || 'Field Sector',
      host: isVps ? vpsProfile.publicHost || vpsProfile.tailscaleHost || 'edge.camelot-vps.net' : undefined,
      latencyMs: isVps ? 32 : undefined,
      coverageRadiusKm: isVps ? 750 : undefined,
      assignedPersonaId: !isVps ? newPersonaId : undefined,
      runtimeClass: isVps ? 'R1-Transport' : 'R4-Field',
      lastReport:
        newNotes.trim() ||
        (isVps ? 'Edge Camelot-VPS node commissioned.' : 'Field agent deployed and reporting.'),
      updatedAt: new Date().toISOString(),
    };

    setTacticalEntities((prev) => [entity, ...prev]);
    setTacticalOverlayEnabled(true);
    setSelectedTacticalId(entity.id);
    setSelectedPinId(null);
    setPendingCoords(null);
    setNewTitle('');
    setNewNotes('');

    if (isAuthenticated) {
      try {
        await tacticalIntelService.saveEntity(entity);
        toast.success(`Deployed ${entity.callsign} to live Tactical Overlay.`);
      } catch (err: any) {
        toast.error(err?.message || 'Deployed locally; failed to persist.');
      }
    } else {
      toast.info(`Deployed ${entity.callsign} for this session.`);
    }
  };

  const handleUpdateTacticalStatus = async (
    entity: TacticalIntelEntity,
    status: TacticalEntityStatus
  ) => {
    const updated: TacticalIntelEntity = {
      ...entity,
      status,
      lastReport: `Status transitioned to ${status.toUpperCase()} at ${new Date().toLocaleTimeString()}.`,
      updatedAt: new Date().toISOString(),
    };
    setTacticalEntities((prev) => prev.map((e) => (e.id === entity.id ? updated : e)));
    if (isAuthenticated) {
      try {
        await tacticalIntelService.saveEntity(updated);
        toast.success(`${entity.callsign} status -> ${status.toUpperCase()}`);
      } catch (err: any) {
        toast.error(err?.message || 'Failed to update tactical status.');
      }
    }
  };

  const handleBroadcastPing = async (entity: TacticalIntelEntity) => {
    const isVps = entity.kind === 'vps-node';
    const deltaLat = isVps ? 0 : (Math.random() - 0.5) * 0.45;
    const deltaLng = isVps ? 0 : (Math.random() - 0.5) * 0.45;
    const nextLatency = isVps ? Math.max(12, Math.round(18 + Math.random() * 44)) : undefined;

    const updated: TacticalIntelEntity = {
      ...entity,
      lat: Math.max(-85, Math.min(85, entity.lat + deltaLat)),
      lng: Math.max(-179, Math.min(179, entity.lng + deltaLng)),
      latencyMs: nextLatency,
      lastReport: isVps
        ? `Heartbeat verified (${nextLatency}ms) · Receipt chain synced at ${new Date().toLocaleTimeString()}.`
        : `Field beacon received at ${new Date().toLocaleTimeString()} — perimeter clear.`,
      updatedAt: new Date().toISOString(),
    };
    setTacticalEntities((prev) => prev.map((e) => (e.id === entity.id ? updated : e)));
    if (isAuthenticated) {
      try {
        await tacticalIntelService.saveEntity(updated);
        toast.success(`Telemetry ping synced for ${entity.callsign}.`);
      } catch (err: any) {
        toast.error(err?.message || 'Failed to sync ping.');
      }
    } else {
      toast.info(`Updated telemetry for ${entity.callsign}.`);
    }
  };

  const handleDeleteTacticalEntity = async (id: string) => {
    setTacticalEntities((prev) => prev.filter((e) => e.id !== id));
    if (selectedTacticalId === id) setSelectedTacticalId(null);
    if (isAuthenticated) {
      await tacticalIntelService.deleteEntity(id).catch(() => {});
    }
    toast.info('Removed unit from Tactical Overlay.');
  };

  const handleDeletePin = async (id: string) => {
    setPins((prev) => prev.filter((p) => p.id !== id));
    if (selectedPinId === id) setSelectedPinId(null);
    if (isAuthenticated && !id.startsWith('seed-')) {
      await intelPinService.deletePin(id).catch(() => {});
    }
  };

  const runGroundingQuery = async (overrideQuery?: string, coords?: { lat: number; lng: number }) => {
    const q = (overrideQuery ?? groundingQuery).trim();
    if (!q || isRunningGrounding) return;
    setIsRunningGrounding(true);

    try {
      if (groundingTab === 'search') {
        const res = await fetch('/api/ai/grounding/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Search grounding failed');
        setSearchResult({ text: data.text || '', sources: data.sources || [] });
      } else {
        const targetCoords =
          coords || (selectedAnchor ? { lat: selectedAnchor.lat, lng: selectedAnchor.lng } : undefined);
        const res = await fetch('/api/ai/grounding/maps', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: q,
            latitude: targetCoords?.lat,
            longitude: targetCoords?.lng,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Maps grounding failed');
        setMapsResult({ text: data.text || '', places: data.places || [] });
      }
    } catch (err: any) {
      toast.error(err?.message || 'Grounding request failed.');
    } finally {
      setIsRunningGrounding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Tactical Overlay Toggle */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#d0b27a]">
            Camelot AI Suite · Geospatial Operations
          </p>
          <h2 className="font-serif text-2xl font-medium text-[#f0eee8] mt-1">
            Global Intel & Maps
          </h2>
          <p className="text-xs text-[#939ba9] mt-1">
            Toggle the Tactical Overlay to monitor real-time Camelot-VPS nodes and deployed field agents, or click the map to deploy new units.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Primary Tactical Overlay Toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={tacticalOverlayEnabled}
            onClick={() => setTacticalOverlayEnabled((prev) => !prev)}
            className={`inline-flex items-center gap-2.5 px-4 py-2 rounded-md border text-xs font-medium transition-colors ${
              tacticalOverlayEnabled
                ? 'bg-[#d0b27a]/20 border-[#d0b27a] text-[#efdaab]'
                : 'bg-[#0d1117] border-white/15 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/30'
            }`}
          >
            <Radar className="w-4 h-4" />
            <span>Tactical Overlay</span>
            <span
              className={`ml-1 font-mono text-[10px] uppercase px-1.5 py-0.5 rounded ${
                tacticalOverlayEnabled
                  ? 'bg-[#d0b27a] text-[#080b10] font-semibold'
                  : 'bg-white/10 text-[#939ba9]'
              }`}
            >
              {tacticalOverlayEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <div className="text-xs font-mono text-[#939ba9] flex items-center gap-3 px-3 py-2 rounded-md bg-[#0d1117] border border-white/10">
            <span className="inline-flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-[#d0b27a]" />
              <span>{vpsCount} VPS</span>
            </span>
            <span className="text-white/15">|</span>
            <span className="inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-sky-300" />
              <span>{agentCount} Agents</span>
            </span>
          </div>
        </div>
      </div>

      {/* Tactical Layer Sub-Filters */}
      {tacticalOverlayEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-[#0d1117] border border-[#d0b27a]/30 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[#d0b27a] mr-1">
              <Layers className="w-3.5 h-3.5" />
              <span>Live Layers</span>
            </span>
            <button
              type="button"
              onClick={() => setShowVpsNodes((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs transition-colors ${
                showVpsNodes
                  ? 'bg-[#d0b27a]/15 border-[#d0b27a]/60 text-[#efdaab]'
                  : 'bg-[#080b10] border-white/10 text-[#939ba9]'
              }`}
            >
              <Server className="w-3 h-3" />
              <span>Active VPS Nodes ({vpsCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setShowFieldAgents((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs transition-colors ${
                showFieldAgents
                  ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                  : 'bg-[#080b10] border-white/10 text-[#939ba9]'
              }`}
            >
              <Shield className="w-3 h-3" />
              <span>Field Agents ({agentCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMeshVectors((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs transition-colors ${
                showMeshVectors
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                  : 'bg-[#080b10] border-white/10 text-[#939ba9]'
              }`}
            >
              <Navigation className="w-3 h-3" />
              <span>Mesh & Perimeters</span>
            </button>
          </div>
          <span className="font-mono text-[11px] text-[#939ba9]">
            Click map to deploy VPS node, Field Agent, or Intel Pin
          </span>
        </div>
      )}

      {/* Main Layout: Map (7 cols) + Intelligence Grounding Deck (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-lg border border-white/15 overflow-hidden bg-[#0d1117]">
            {isLoadingKey ? (
              <div className="h-[480px] flex items-center justify-center gap-2 text-xs text-[#939ba9]">
                <Loader2 className="w-4 h-4 animate-spin text-[#d0b27a]" />
                <span>Initializing Google Maps Platform...</span>
              </div>
            ) : mapsApiKey ? (
              <div className="h-[480px] w-full">
                <APIProvider apiKey={mapsApiKey} libraries={['marker', 'maps']}>
                  <GoogleMap
                    defaultCenter={{ lat: 36.0, lng: 10.0 }}
                    defaultZoom={2}
                    mapId="DEMO_MAP_ID"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    gestureHandling="greedy"
                    disableDefaultUI={false}
                    onClick={(ev) => {
                      const latLng = ev.detail?.latLng;
                      if (latLng) {
                        setPendingCoords({ lat: latLng.lat, lng: latLng.lng });
                        setNewTitle(
                          deployMode === 'vps-node'
                            ? `Camelot Edge VPS (${latLng.lat.toFixed(1)}, ${latLng.lng.toFixed(1)})`
                            : deployMode === 'field-agent'
                              ? `Field Recon Unit (${latLng.lat.toFixed(1)}, ${latLng.lng.toFixed(1)})`
                              : `Field Outpost (${latLng.lat.toFixed(1)}, ${latLng.lng.toFixed(1)})`
                        );
                      }
                    }}
                  >
                    {/* Tactical Vector Layer: Coverage Circles + Geodesic Mesh Links */}
                    <TacticalVectorLayer
                      enabled={tacticalOverlayEnabled && showMeshVectors}
                      showVpsNodes={showVpsNodes}
                      showFieldAgents={showFieldAgents}
                      entities={enrichedTacticalEntities}
                    />

                    {/* Standard Pins (always visible as base layer) */}
                    {pins.map((pin) => (
                      <IntelMarker
                        key={pin.id}
                        pin={pin}
                        isSelected={selectedPinId === pin.id}
                        onSelect={() => {
                          setSelectedPinId(pin.id);
                          setSelectedTacticalId(null);
                        }}
                        onClose={() => setSelectedPinId(null)}
                        onDelete={handleDeletePin}
                        onProbeNearby={(target) => {
                          setGroundingTab('maps');
                          const q = `Key infrastructure, tech hubs, and transit points near ${target.title}`;
                          setGroundingQuery(q);
                          runGroundingQuery(q, { lat: target.lat, lng: target.lng });
                        }}
                      />
                    ))}

                    {/* Real-Time Tactical Overlay Markers: Active VPS Nodes & Field Agents */}
                    {visibleTacticalEntities.map((entity) => (
                      <TacticalEntityMarker
                        key={entity.id}
                        entity={entity}
                        isSelected={selectedTacticalId === entity.id}
                        onSelect={() => {
                          setSelectedTacticalId(entity.id);
                          setSelectedPinId(null);
                        }}
                        onClose={() => setSelectedTacticalId(null)}
                        onUpdateStatus={handleUpdateTacticalStatus}
                        onBroadcastPing={handleBroadcastPing}
                        onDelete={handleDeleteTacticalEntity}
                        onProbeNearby={(target) => {
                          setGroundingTab('maps');
                          const q = `Major cloud infrastructure, fiber routes, and transit points near ${target.title}`;
                          setGroundingQuery(q);
                          runGroundingQuery(q, { lat: target.lat, lng: target.lng });
                        }}
                      />
                    ))}

                    {pendingCoords && (
                      <AdvancedMarker position={pendingCoords} title="Deployment Target">
                        <Pin background="#f59e0b" borderColor="#fef3c7" glyphColor="#080b10" />
                      </AdvancedMarker>
                    )}
                  </GoogleMap>
                </APIProvider>
              </div>
            ) : (
              <div className="h-[480px] flex flex-col items-center justify-center text-center p-6 space-y-2">
                <Globe className="w-9 h-9 text-[#d0b27a]/50" />
                <p className="font-serif text-lg text-[#f0eee8]">Google Maps Key Required</p>
                <p className="text-xs text-[#939ba9] max-w-md">
                  Set <code className="font-mono text-[#efdaab]">VITE_GOOGLE_MAPS_API_KEY</code> in Settings &gt; Secrets to enable the interactive map canvas.
                </p>
              </div>
            )}
          </div>

          {/* Click-to-Deploy Quick Form */}
          {pendingCoords && (
            <form
              onSubmit={handleDeploySubmit}
              className="bg-[#0d1117] border border-[#d0b27a]/40 rounded-lg p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#efdaab] inline-flex items-center gap-1.5">
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>
                    Deploy at {pendingCoords.lat.toFixed(4)}, {pendingCoords.lng.toFixed(4)}
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  {(['field-agent', 'vps-node', 'pin'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setDeployMode(mode)}
                      className={`px-2 py-1 rounded text-[11px] font-mono border ${
                        deployMode === mode
                          ? 'bg-[#d0b27a]/20 border-[#d0b27a] text-[#efdaab]'
                          : 'bg-[#080b10] border-white/10 text-[#939ba9]'
                      }`}
                    >
                      {mode === 'field-agent'
                        ? 'Field Agent'
                        : mode === 'vps-node'
                          ? 'VPS Node'
                          : 'Intel Pin'}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPendingCoords(null)}
                    className="ml-2 text-xs text-[#939ba9] hover:text-[#f0eee8]"
                  >
                    Cancel
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Unit or outpost title"
                  required
                  className="sm:col-span-2 rounded-md bg-[#080b10] border border-white/10 px-3 py-1.5 text-xs text-[#f0eee8]"
                />
                {deployMode === 'pin' ? (
                  <select
                    value={newPinCategory}
                    onChange={(e) => setNewPinCategory(e.target.value as IntelMapPin['category'])}
                    className="rounded-md bg-[#080b10] border border-white/10 px-2.5 py-1.5 text-xs text-[#f0eee8]"
                  >
                    <option value="vps">VPS Node</option>
                    <option value="beacon">Mesh Relay</option>
                    <option value="intel">Field Intel</option>
                    <option value="grounding">Grounding Anchor</option>
                  </select>
                ) : (
                  <input
                    type="text"
                    value={newCallsign}
                    onChange={(e) => setNewCallsign(e.target.value)}
                    placeholder={deployMode === 'vps-node' ? 'VPS-EDGE' : 'AGENT-09'}
                    className="rounded-md bg-[#080b10] border border-white/10 px-3 py-1.5 text-xs font-mono text-[#f0eee8]"
                  />
                )}
              </div>

              {deployMode !== 'pin' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={newRegion}
                    onChange={(e) => setNewRegion(e.target.value)}
                    placeholder="Region label (e.g. EU-West)"
                    className="rounded-md bg-[#080b10] border border-white/10 px-3 py-1.5 text-xs text-[#f0eee8]"
                  />
                  {deployMode === 'field-agent' && personas.length > 0 && (
                    <select
                      value={newPersonaId}
                      onChange={(e) => setNewPersonaId(e.target.value)}
                      className="rounded-md bg-[#080b10] border border-white/10 px-2.5 py-1.5 text-xs text-[#f0eee8]"
                    >
                      {personas.map((p) => (
                        <option key={p.id} value={p.id}>
                          Assign Knight: {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Initial operational telemetry or notes..."
                  className="flex-1 rounded-md bg-[#080b10] border border-white/10 px-3 py-1.5 text-xs text-[#f0eee8]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#d0b27a] text-[#080b10] text-xs font-semibold hover:bg-[#efdaab]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{deployMode === 'pin' ? 'Save Pin' : 'Deploy Unit'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Tactical Roster & Pinned Outposts */}
          <div className="bg-[#0d1117] border border-white/10 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-[#f0eee8]">
                {tacticalOverlayEnabled
                  ? 'Live Tactical Roster (VPS Nodes & Field Agents)'
                  : 'Pinned Nodes & Field Outposts'}
              </div>
              <span className="text-[11px] font-mono text-[#939ba9]">
                {tacticalOverlayEnabled
                  ? `${visibleTacticalEntities.length} active markers`
                  : `${pins.length} base pins`}
              </span>
            </div>

            {tacticalOverlayEnabled ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto">
                {visibleTacticalEntities.map((entity) => {
                  const accent = getStatusAccent(entity.status);
                  const isSelected = selectedTacticalId === entity.id;
                  return (
                    <div
                      key={entity.id}
                      onClick={() => {
                        setSelectedTacticalId(entity.id);
                        setSelectedPinId(null);
                      }}
                      className={`p-2.5 rounded-md border cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'border-[#d0b27a]/65 bg-[#d0b27a]/10'
                          : 'border-white/10 bg-[#080b10] hover:border-white/25'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${accent.dot}`} />
                          <span className="text-[11px] font-mono font-semibold text-[#efdaab]">
                            {entity.callsign}
                          </span>
                          <span className="text-xs text-[#f0eee8] truncate">{entity.title}</span>
                        </div>
                        <div className="text-[10px] font-mono text-[#939ba9] mt-0.5 truncate">
                          {entity.kind === 'vps-node' ? 'VPS' : 'AGENT'} · {entity.region}
                          {entity.latencyMs !== undefined ? ` · ${entity.latencyMs}ms` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="Broadcast telemetry ping"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleBroadcastPing(entity);
                          }}
                          className="text-[#939ba9] hover:text-[#efdaab] p-1"
                        >
                          <Activity className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Remove unit"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteTacticalEntity(entity.id);
                          }}
                          className="text-[#939ba9] hover:text-rose-400 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto">
                {pins.map((pin) => (
                  <div
                    key={pin.id}
                    onClick={() => setSelectedPinId(pin.id)}
                    className={`p-2.5 rounded-md border cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                      selectedPinId === pin.id
                        ? 'border-[#d0b27a]/60 bg-[#d0b27a]/10'
                        : 'border-white/10 bg-[#080b10] hover:border-white/25'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#f0eee8] truncate">{pin.title}</div>
                      <div className="text-[10px] font-mono text-[#939ba9]">
                        {pin.category} · {pin.lat.toFixed(2)}, {pin.lng.toFixed(2)}
                      </div>
                    </div>
                    {!pin.id.startsWith('seed-') && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeletePin(pin.id);
                        }}
                        className="text-[#939ba9] hover:text-rose-400 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Grounding Intelligence Panel */}
        <div className="xl:col-span-5 bg-[#0d1117] border border-white/10 rounded-lg p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setGroundingTab('maps')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium ${
                  groundingTab === 'maps'
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Maps Grounding</span>
              </button>
              <button
                type="button"
                onClick={() => setGroundingTab('search')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium ${
                  groundingTab === 'search'
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search Grounding</span>
              </button>
            </div>
            <span className="text-[11px] font-mono text-[#939ba9]">gemini-4-hydrogen</span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runGroundingQuery();
            }}
            className="space-y-2.5"
          >
            <textarea
              value={groundingQuery}
              onChange={(e) => setGroundingQuery(e.target.value)}
              rows={3}
              placeholder={
                groundingTab === 'maps'
                  ? 'Ask about real-world locations, infrastructure, or venues around the selected tactical unit...'
                  : 'Query live web intelligence with verified Google Search citations...'
              }
              className="w-full rounded-md bg-[#080b10] border border-white/10 px-3 py-2 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              {groundingTab === 'maps' ? (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-mono text-[#939ba9] truncate max-w-[180px]">
                    Anchor: {selectedAnchor?.title || 'Global'}
                  </span>
                  <button
                    type="button"
                    onClick={userLocation ? () => setUserLocation(null) : handleUseBrowserLocation}
                    disabled={isLocating}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/15 bg-[#080b10] text-[10px] font-mono text-[#efdaab] hover:border-[#d0b27a]/60 shrink-0"
                  >
                    {isLocating ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Crosshair className="w-3 h-3" />
                    )}
                    <span>{userLocation ? 'Clear GPS' : 'Use My Location'}</span>
                  </button>
                </div>
              ) : (
                <span className="text-[11px] font-mono text-[#939ba9]">Live Web Index</span>
              )}
              <button
                type="submit"
                disabled={isRunningGrounding || !groundingQuery.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#d0b27a] text-[#080b10] font-medium text-xs hover:bg-[#efdaab] disabled:opacity-50"
              >
                {isRunningGrounding ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Querying...</span>
                  </>
                ) : (
                  <>
                    <Radio className="w-3.5 h-3.5" />
                    <span>Run Intelligence</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Grounding Results */}
          <div className="flex-1 overflow-y-auto space-y-4 max-h-[460px] pt-1">
            {groundingTab === 'maps' && mapsResult && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-md border border-white/10 bg-[#080b10] text-xs text-[#f0eee8] whitespace-pre-wrap leading-relaxed">
                  {mapsResult.text}
                </div>
                {mapsResult.places.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-mono uppercase text-[#d0b27a]">
                      Verified Google Maps Places ({mapsResult.places.length})
                    </p>
                    {mapsResult.places.map((place, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-md border border-white/10 bg-[#080b10] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#f0eee8]">{place.title}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                handlePinGroundingFinding({
                                  title: place.title,
                                  summary:
                                    place.reviews[0]?.snippet ||
                                    `Grounded Google Maps location near ${selectedAnchor?.title || 'selected anchor'}.`,
                                  sourceLinks: place.uri
                                    ? [{ title: place.title, uri: place.uri }]
                                    : [],
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#d0b27a]/40 bg-[#d0b27a]/10 text-[10px] font-mono text-[#efdaab] hover:bg-[#d0b27a]/20"
                            >
                              <MapPin className="w-2.5 h-2.5" />
                              <span>Pin</span>
                            </button>
                            {place.uri && (
                              <a
                                href={place.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-[#efdaab] hover:underline"
                              >
                                <span>Maps</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                        {place.reviews.length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-white/10">
                            {place.reviews.map((rev, rIdx) => (
                              <div key={rIdx} className="text-[11px] text-[#939ba9]">
                                {rev.snippet && <p className="line-clamp-2">{rev.snippet}</p>}
                                {rev.uri && (
                                  <a
                                    href={rev.uri}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#d0b27a] hover:underline inline-flex items-center gap-1"
                                  >
                                    <span>View Review</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {groundingTab === 'search' && searchResult && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-md border border-white/10 bg-[#080b10] space-y-2.5">
                  <p className="text-xs text-[#f0eee8] whitespace-pre-wrap leading-relaxed">
                    {searchResult.text}
                  </p>
                  <div className="flex justify-end pt-1 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() =>
                        handlePinGroundingFinding({
                          title: groundingQuery.trim() || 'Search Intelligence Brief',
                          summary: searchResult.text,
                          sourceLinks: searchResult.sources,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#d0b27a]/40 bg-[#d0b27a]/10 text-[11px] font-medium text-[#efdaab] hover:bg-[#d0b27a]/20"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>Pin Finding to Map</span>
                    </button>
                  </div>
                </div>
                {searchResult.sources.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-mono uppercase text-[#d0b27a]">
                      Search Citations ({searchResult.sources.length})
                    </p>
                    {searchResult.sources.map((src, idx) => (
                      <a
                        key={idx}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 p-2.5 rounded-md border border-white/10 bg-[#080b10] hover:border-[#d0b27a]/50 text-xs text-[#f0eee8]"
                      >
                        <span className="truncate">{src.title}</span>
                        <ExternalLink className="w-3.5 h-3.5 text-[#d0b27a] shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {((groundingTab === 'maps' && !mapsResult) ||
              (groundingTab === 'search' && !searchResult)) && (
              <div className="py-12 text-center text-xs text-[#939ba9]">
                Submit a query above or select any tactical marker&apos;s{' '}
                <strong className="text-[#efdaab]">Maps Grounding</strong> action to retrieve live citations.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
