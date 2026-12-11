import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildVpsBaseUrl,
  HermesSystemTelemetry,
  HermesTelemetrySample,
  VpsConnectionProfile,
} from '../types/ecosystem';
import { telemetryHistoryService } from '../lib/firestore';

interface UseHermesTelemetryOptions {
  vpsProfile: VpsConnectionProfile;
  hermesToken?: string;
  initialIntervalMs?: number;
  enabled?: boolean;
  persistToFirestore?: boolean;
  persistThrottleMs?: number;
}

export interface UseHermesTelemetryResult {
  telemetry: HermesSystemTelemetry | null;
  history: HermesTelemetrySample[];
  transport: 'sse' | 'poll';
  isListening: boolean;
  isLoading: boolean;
  isPaused: boolean;
  intervalMs: number;
  targetBaseUrl: string | null;
  setIntervalMs: (ms: number) => void;
  togglePause: () => void;
  refreshNow: () => Promise<void>;
}

const MAX_HISTORY = 24;

export function useHermesTelemetry({
  vpsProfile,
  hermesToken = '',
  initialIntervalMs = 5000,
  enabled = true,
  persistToFirestore = false,
  persistThrottleMs = 30000,
}: UseHermesTelemetryOptions): UseHermesTelemetryResult {
  const [telemetry, setTelemetry] = useState<HermesSystemTelemetry | null>(null);
  const [history, setHistory] = useState<HermesTelemetrySample[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [intervalMs, setIntervalMs] = useState(initialIntervalMs);
  const lastPersistedAtRef = useRef<number>(0);

  const targetBaseUrl = useMemo(() => buildVpsBaseUrl(vpsProfile), [vpsProfile]);
  const hasCustomClientToken = hermesToken.trim().length > 0;
  // EventSource cannot attach custom headers; use authenticated POST polling when a client Bearer token is set, otherwise native SSE stream.
  const transport: 'sse' | 'poll' = hasCustomClientToken ? 'poll' : 'sse';

  const appendSnapshot = useCallback(
    (snapshot: HermesSystemTelemetry) => {
      setTelemetry(snapshot);
      setIsLoading(false);
      setHistory((prev) => {
        const nextSample: HermesTelemetrySample = {
          timestamp: snapshot.checkedAt,
          latencyMs: snapshot.latencyMs,
          cpuLoadPct: snapshot.cpuLoadPct,
          memoryPct: snapshot.memoryPct,
        };
        return [...prev.slice(-(MAX_HISTORY - 1)), nextSample];
      });

      if (persistToFirestore) {
        const now = Date.now();
        if (now - lastPersistedAtRef.current >= persistThrottleMs) {
          lastPersistedAtRef.current = now;
          telemetryHistoryService.recordSnapshot(vpsProfile.id, snapshot).catch(() => {
            // Silently ignore transient write failures during background telemetry capture
          });
        }
      }
    },
    [persistToFirestore, persistThrottleMs, vpsProfile.id]
  );

  const fetchOnce = useCallback(async () => {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (hermesToken.trim()) {
        headers['x-hermes-token'] = hermesToken.trim();
      }
      const res = await fetch('/api/hermes/telemetry', {
        method: 'POST',
        headers,
        body: JSON.stringify({ baseUrl: targetBaseUrl || '' }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as HermesSystemTelemetry;
      appendSnapshot(data);
    } catch {
      setIsLoading(false);
    }
  }, [targetBaseUrl, hermesToken, appendSnapshot]);

  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || isPaused) {
      setIsListening(false);
      return;
    }

    if (transport === 'sse' && typeof EventSource !== 'undefined') {
      const params = new URLSearchParams();
      if (targetBaseUrl) params.set('baseUrl', targetBaseUrl);
      params.set('intervalMs', String(intervalMs));

      const es = new EventSource(`/api/hermes/telemetry/stream?${params.toString()}`);

      const handleTelemetryEvent = (ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(ev.data) as HermesSystemTelemetry;
          appendSnapshot(parsed);
          setIsListening(true);
        } catch {
          // Ignore malformed event chunk
        }
      };

      es.addEventListener('telemetry', handleTelemetryEvent as EventListener);
      es.onopen = () => {
        setIsListening(true);
      };
      es.onerror = () => {
        setIsListening(false);
      };

      return () => {
        es.removeEventListener('telemetry', handleTelemetryEvent as EventListener);
        es.close();
        setIsListening(false);
      };
    }

    // Authenticated polling mode (supports custom x-hermes-token header)
    let cancelled = false;
    setIsListening(true);

    const run = async () => {
      if (cancelled) return;
      await fetchOnce();
    };

    run();
    pollTimerRef.current = window.setInterval(run, intervalMs);

    return () => {
      cancelled = true;
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      setIsListening(false);
    };
  }, [enabled, isPaused, transport, targetBaseUrl, intervalMs, appendSnapshot, fetchOnce]);

  const togglePause = useCallback(() => {
    setIsPaused((prev) => !prev);
  }, []);

  const refreshNow = useCallback(async () => {
    setIsLoading(true);
    await fetchOnce();
  }, [fetchOnce]);

  return {
    telemetry,
    history,
    transport,
    isListening,
    isLoading,
    isPaused,
    intervalMs,
    targetBaseUrl,
    setIntervalMs,
    togglePause,
    refreshNow,
  };
}
