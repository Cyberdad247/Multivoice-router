import { 
  collection, 
  doc, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  getDocs, 
  query, 
  where, 
  serverTimestamp, 
  orderBy,
  limit,
  addDoc,
  writeBatch,
  onSnapshot
} from 'firebase/firestore';
import { db, auth } from './firebase';
import { Persona } from '../types/persona';
import { VocalLicense } from '../types/license';
import { ArtemisTestRun } from '../types/artemis';
import {
  VpsConnectionProfile,
  CrusadeMission,
  AiMediaAsset,
  AudioTranscriptRecord,
  IntelMapPin,
  CrusadeGameScore,
  TacticalIntelEntity,
  HermesSystemTelemetry,
  VpsTelemetryRecord,
  SshCommandMacro,
  SshMacroCategory,
} from '../types/ecosystem';

export interface FirestoreErrorInfo {
  error: string;
  operationType: 'create' | 'update' | 'delete' | 'list' | 'get' | 'write';
  path: string | null;
  authInfo: {
    userId: string | null;
    email: string | null;
    emailVerified: boolean;
    isAnonymous: boolean;
  }
}

export function handleFirestoreError(error: any, operation: FirestoreErrorInfo['operationType'], path: string | null): never {
  const user = auth.currentUser;
  const errorInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType: operation,
    path,
    authInfo: {
      userId: user?.uid || null,
      email: user?.email || null,
      emailVerified: user?.emailVerified || false,
      isAnonymous: user?.isAnonymous || false,
    }
  };
  throw new Error(JSON.stringify(errorInfo));
}

export const personaService = {
  async savePersona(persona: Persona) {
    if (!auth.currentUser) return;
    const path = `personas/${persona.id}`;
    try {
      const docRef = doc(db, 'personas', persona.id);
      await setDoc(docRef, {
        ...persona,
        ownerId: auth.currentUser.uid,
        updatedAt: serverTimestamp()
      }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, 'write', path);
    }
  },

  async savePersonas(personasToSave: Persona[]) {
    if (!auth.currentUser || personasToSave.length === 0) return;
    const path = 'personas/batch';
    try {
      const batch = writeBatch(db);
      for (const persona of personasToSave) {
        const docRef = doc(db, 'personas', persona.id);
        batch.set(docRef, {
          ...persona,
          ownerId: auth.currentUser.uid,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }
      await batch.commit();
    } catch (e) {
      handleFirestoreError(e, 'write', path);
    }
  },

  async deletePersona(personaId: string) {
    const path = `personas/${personaId}`;
    try {
      await deleteDoc(doc(db, 'personas', personaId));
    } catch (e) {
      handleFirestoreError(e, 'delete', path);
    }
  },

  async listPersonas(): Promise<Persona[]> {
    if (!auth.currentUser) return [];
    const path = 'personas';
    try {
      const q = query(
        collection(db, 'personas'), 
        where('ownerId', '==', auth.currentUser.uid),
        orderBy('updatedAt', 'desc')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => doc.data() as Persona);
    } catch (e) {
      handleFirestoreError(e, 'list', path);
    }
  }
};

export const transcriptService = {
  async saveTranscript(personaId: string, messages: any[]) {
    if (!auth.currentUser) return;
    const path = 'transcripts';
    try {
      await addDoc(collection(db, 'transcripts'), {
        id: crypto.randomUUID(),
        personaId,
        ownerId: auth.currentUser.uid,
        messages,
        createdAt: serverTimestamp()
      });
    } catch (e) {
      handleFirestoreError(e, 'create', path);
    }
  }
};

export const vocalLicenseService = {
  async saveLicense(license: VocalLicense): Promise<void> {
    if (!auth.currentUser) return;
    const path = `vocal_licenses/${license.id}`;
    try {
      const docRef = doc(db, 'vocal_licenses', license.id);
      await setDoc(docRef, {
        ...license,
        ownerId: auth.currentUser.uid,
        createdAt: serverTimestamp()
      }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, 'write', path);
    }
  },

  async getLicense(licenseId: string): Promise<VocalLicense | null> {
    const path = `vocal_licenses/${licenseId}`;
    try {
      const q = query(
        collection(db, 'vocal_licenses'),
        where('id', '==', licenseId),
        limit(1)
      );
      const snapshot = await getDocs(q);
      if (snapshot.empty) return null;
      return snapshot.docs[0].data() as VocalLicense;
    } catch (e) {
      handleFirestoreError(e, 'get', path);
    }
  },

  async listLicenses(personaId?: string): Promise<VocalLicense[]> {
    if (!auth.currentUser) return [];
    const path = 'vocal_licenses';
    try {
      const constraints: any[] = [where('ownerId', '==', auth.currentUser.uid)];
      if (personaId) {
        constraints.push(where('personaId', '==', personaId));
      }
      const q = query(collection(db, 'vocal_licenses'), ...constraints);
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => doc.data() as VocalLicense);
    } catch (e) {
      handleFirestoreError(e, 'list', path);
    }
  }
};

export const artemisService = {
  async saveTestRun(run: ArtemisTestRun): Promise<void> {
    if (!auth.currentUser) return;
    const path = `artemis_test_runs/${run.id}`;
    try {
      const docRef = doc(db, 'artemis_test_runs', run.id);
      await setDoc(docRef, {
        ...run,
        ownerId: auth.currentUser.uid,
        createdAt: serverTimestamp()
      }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, 'write', path);
    }
  },

  async listTestRuns(personaId?: string): Promise<ArtemisTestRun[]> {
    if (!auth.currentUser) return [];
    const path = 'artemis_test_runs';
    try {
      const constraints: any[] = [where('ownerId', '==', auth.currentUser.uid)];
      if (personaId) {
        constraints.push(where('personaId', '==', personaId));
      }
      const q = query(collection(db, 'artemis_test_runs'), ...constraints);
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => doc.data() as ArtemisTestRun);
    } catch (e) {
      handleFirestoreError(e, 'list', path);
    }
  }
};

export const vpsNodeService = {
  async saveNode(node: VpsConnectionProfile): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = node.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128) || 'camelot-vps-primary';
    const path = `vps_nodes/${safeId}`;
    try {
      const docRef = doc(db, 'vps_nodes', safeId);
      await setDoc(docRef, {
        id: safeId,
        name: (node.name || 'Camelot VPS Hub').trim().slice(0, 120),
        hostname: (node.hostname || 'camelot-vps').trim().slice(0, 128),
        publicHost: (node.publicHost || '').trim().slice(0, 256),
        tailscaleHost: (node.tailscaleHost || '').trim().slice(0, 256),
        protocol: node.protocol === 'http' ? 'http' : 'https',
        hermesPort: Number(node.hermesPort) || 443,
        gatewayPort: Number(node.gatewayPort) || 8642,
        bifrostPort: Number(node.bifrostPort) || 8443,
        vncPort: Number(node.vncPort) || 5901,
        ollamaPort: Number(node.ollamaPort) || 11434,
        qdrantPort: Number(node.qdrantPort) || 6333,
        networkRoute: node.networkRoute === 'tailscale' ? 'tailscale' : 'public',
        ownerId: auth.currentUser.uid,
        updatedAt: serverTimestamp()
      }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, 'write', path);
    }
  },

  async listNodes(): Promise<VpsConnectionProfile[]> {
    if (!auth.currentUser) return [];
    const path = 'vps_nodes';
    try {
      const q = query(
        collection(db, 'vps_nodes'),
        where('ownerId', '==', auth.currentUser.uid)
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(d => d.data() as VpsConnectionProfile);
    } catch (e) {
      handleFirestoreError(e, 'list', path);
    }
  }
};

export const crusadeMissionService = {
  async saveMission(mission: CrusadeMission): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = mission.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    const path = `crusade_missions/${safeId}`;
    try {
      const docRef = doc(db, 'crusade_missions', safeId);
      await setDoc(docRef, {
        id: safeId,
        title: (mission.title || 'Untitled Campaign').trim().slice(0, 160),
        codename: (mission.codename || 'OPERATION CAMELOT').trim().slice(0, 80),
        objective: (mission.objective || '').trim().slice(0, 1200),
        stage: ['staging', 'active', 'review', 'completed'].includes(mission.stage)
          ? mission.stage
          : 'staging',
        priority: ['critical', 'high', 'standard'].includes(mission.priority)
          ? mission.priority
          : 'standard',
        assignedKnightIds: (mission.assignedKnightIds || []).slice(0, 12),
        milestones: (mission.milestones || []).slice(0, 30).map(m => ({
          id: String(m.id || '').slice(0, 64),
          title: String(m.title || '').slice(0, 200),
          done: Boolean(m.done)
        })),
        targetRoute: mission.targetRoute === 'hermes-vps' ? 'hermes-vps' : 'citadel-swarm',
        lastReceiptHash: mission.lastReceiptHash ? String(mission.lastReceiptHash).slice(0, 128) : null,
        ownerId: auth.currentUser.uid,
        updatedAt: serverTimestamp()
      }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, 'write', path);
    }
  },

  async listMissions(): Promise<CrusadeMission[]> {
    if (!auth.currentUser) return [];
    const path = 'crusade_missions';
    try {
      const q = query(
        collection(db, 'crusade_missions'),
        where('ownerId', '==', auth.currentUser.uid)
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(d => d.data() as CrusadeMission);
    } catch (e) {
      handleFirestoreError(e, 'list', path);
    }
  },

  async deleteMission(missionId: string): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = missionId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    const path = `crusade_missions/${safeId}`;
    try {
      await deleteDoc(doc(db, 'crusade_missions', safeId));
    } catch (e) {
      handleFirestoreError(e, 'delete', path);
    }
  }
};

export const aiMediaService = {
  async saveAsset(asset: AiMediaAsset): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = asset.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    const path = `ai_media_assets/${safeId}`;
    // Avoid exceeding Firestore's 1MB document limit for large inline videos/tracks
    const safeDataUrl =
      asset.dataUrl && asset.dataUrl.length < 750_000 ? asset.dataUrl : undefined;
    try {
      await setDoc(doc(db, 'ai_media_assets', safeId), {
        id: safeId,
        kind: asset.kind,
        model: asset.model.slice(0, 100),
        prompt: asset.prompt.slice(0, 2000),
        aspectRatio: asset.aspectRatio || null,
        resolution: asset.resolution || null,
        duration: asset.duration || null,
        lyrics: asset.lyrics ? asset.lyrics.slice(0, 4000) : null,
        dataUrl: safeDataUrl || null,
        ownerId: auth.currentUser.uid,
        createdAt: serverTimestamp(),
      });
    } catch (e) {
      handleFirestoreError(e, 'create', path);
    }
  },

  async listAssets(): Promise<AiMediaAsset[]> {
    if (!auth.currentUser) return [];
    const path = 'ai_media_assets';
    try {
      const q = query(
        collection(db, 'ai_media_assets'),
        where('ownerId', '==', auth.currentUser.uid),
        limit(30)
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map((d) => {
        const data = d.data() as any;
        return {
          id: data.id,
          kind: data.kind,
          model: data.model,
          prompt: data.prompt,
          aspectRatio: data.aspectRatio || undefined,
          resolution: data.resolution || undefined,
          duration: data.duration || undefined,
          lyrics: data.lyrics || undefined,
          dataUrl: data.dataUrl || undefined,
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
        };
      });
    } catch (e) {
      handleFirestoreError(e, 'list', path);
    }
  },

  async deleteAsset(assetId: string): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = assetId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    try {
      await deleteDoc(doc(db, 'ai_media_assets', safeId));
    } catch (e) {
      handleFirestoreError(e, 'delete', `ai_media_assets/${safeId}`);
    }
  },
};

export const audioTranscriptService = {
  async saveTranscript(record: AudioTranscriptRecord): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = record.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    const path = `audio_transcripts/${safeId}`;
    try {
      await setDoc(doc(db, 'audio_transcripts', safeId), {
        id: safeId,
        title: (record.title || 'Field Recording').slice(0, 160),
        sourceType: record.sourceType,
        personaName: record.personaName ? record.personaName.slice(0, 80) : null,
        durationSec: typeof record.durationSec === 'number' ? record.durationSec : null,
        transcript: record.transcript.slice(0, 20000),
        ownerId: auth.currentUser.uid,
        createdAt: serverTimestamp(),
      });
    } catch (e) {
      handleFirestoreError(e, 'create', path);
    }
  },

  async listTranscripts(): Promise<AudioTranscriptRecord[]> {
    if (!auth.currentUser) return [];
    try {
      const q = query(
        collection(db, 'audio_transcripts'),
        where('ownerId', '==', auth.currentUser.uid),
        limit(30)
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map((d) => {
        const data = d.data() as any;
        return {
          id: data.id,
          title: data.title,
          sourceType: data.sourceType,
          personaName: data.personaName || undefined,
          durationSec: data.durationSec || undefined,
          transcript: data.transcript,
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
        };
      });
    } catch (e) {
      handleFirestoreError(e, 'list', 'audio_transcripts');
    }
  },

  async deleteTranscript(id: string): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    try {
      await deleteDoc(doc(db, 'audio_transcripts', safeId));
    } catch (e) {
      handleFirestoreError(e, 'delete', `audio_transcripts/${safeId}`);
    }
  },
};

export const intelPinService = {
  async savePin(pin: IntelMapPin): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = pin.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    const path = `intel_map_pins/${safeId}`;
    try {
      await setDoc(
        doc(db, 'intel_map_pins', safeId),
        {
          id: safeId,
          title: (pin.title || 'Field Marker').slice(0, 160),
          category: pin.category,
          lat: Number(pin.lat),
          lng: Number(pin.lng),
          summary: (pin.summary || '').slice(0, 2000),
          host: pin.host ? pin.host.slice(0, 256) : null,
          sourceLinks: (pin.sourceLinks || []).slice(0, 10),
          ownerId: auth.currentUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (e) {
      handleFirestoreError(e, 'write', path);
    }
  },

  async listPins(): Promise<IntelMapPin[]> {
    if (!auth.currentUser) return [];
    try {
      const q = query(
        collection(db, 'intel_map_pins'),
        where('ownerId', '==', auth.currentUser.uid),
        limit(50)
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map((d) => {
        const data = d.data() as any;
        return {
          id: data.id,
          title: data.title,
          category: data.category,
          lat: Number(data.lat),
          lng: Number(data.lng),
          summary: data.summary || '',
          host: data.host || undefined,
          sourceLinks: Array.isArray(data.sourceLinks) ? data.sourceLinks : [],
          updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : undefined,
        };
      });
    } catch (e) {
      handleFirestoreError(e, 'list', 'intel_map_pins');
    }
  },

  subscribePins(
    onData: (pins: IntelMapPin[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    if (!auth.currentUser) return () => {};
    const q = query(
      collection(db, 'intel_map_pins'),
      where('ownerId', '==', auth.currentUser.uid),
      limit(50)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const mapped: IntelMapPin[] = snapshot.docs.map((d) => {
          const data = d.data() as any;
          return {
            id: data.id,
            title: data.title,
            category: data.category,
            lat: Number(data.lat),
            lng: Number(data.lng),
            summary: data.summary || '',
            host: data.host || undefined,
            sourceLinks: Array.isArray(data.sourceLinks) ? data.sourceLinks : [],
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : undefined,
          };
        });
        onData(mapped);
      },
      (err) => {
        onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    );
  },

  async deletePin(pinId: string): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = pinId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    try {
      await deleteDoc(doc(db, 'intel_map_pins', safeId));
    } catch (e) {
      handleFirestoreError(e, 'delete', `intel_map_pins/${safeId}`);
    }
  },
};

function sanitizeTacticalPayload(entity: TacticalIntelEntity, uid: string) {
  const safeId = entity.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128) || `tac_${Date.now().toString(36)}`;
  const lat = Number.isFinite(entity.lat) ? Math.max(-90, Math.min(90, Number(entity.lat))) : 0;
  const lng = Number.isFinite(entity.lng) ? Math.max(-180, Math.min(180, Number(entity.lng))) : 0;
  const latencyMs =
    typeof entity.latencyMs === 'number' && Number.isFinite(entity.latencyMs)
      ? Math.max(0, Math.min(60000, Math.round(entity.latencyMs)))
      : null;
  const coverageRadiusKm =
    typeof entity.coverageRadiusKm === 'number' && Number.isFinite(entity.coverageRadiusKm)
      ? Math.max(1, Math.min(5000, Math.round(entity.coverageRadiusKm)))
      : null;

  return {
    safeId,
    payload: {
      id: safeId,
      kind: entity.kind === 'field-agent' ? 'field-agent' : 'vps-node',
      callsign: (entity.callsign || 'NODE-01').trim().slice(0, 48) || 'NODE-01',
      title: (entity.title || 'Tactical Unit').trim().slice(0, 160) || 'Tactical Unit',
      status: ['active', 'deployed', 'alert', 'standby'].includes(entity.status)
        ? entity.status
        : 'active',
      lat,
      lng,
      region: (entity.region || 'Global Sector').trim().slice(0, 80) || 'Global Sector',
      host: entity.host ? entity.host.trim().slice(0, 256) : null,
      latencyMs,
      coverageRadiusKm,
      assignedPersonaId: entity.assignedPersonaId ? entity.assignedPersonaId.trim().slice(0, 100) : null,
      runtimeClass: entity.runtimeClass ? entity.runtimeClass.slice(0, 40) : null,
      lastReport: (entity.lastReport || 'Telemetry nominal.').trim().slice(0, 500),
      ownerId: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

export const tacticalIntelService = {
  subscribeEntities(
    onData: (entities: TacticalIntelEntity[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    if (!auth.currentUser) return () => {};
    const q = query(
      collection(db, 'tactical_intel_entities'),
      where('ownerId', '==', auth.currentUser.uid),
      limit(60)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const mapped: TacticalIntelEntity[] = snapshot.docs.map((d) => {
          const data = d.data() as any;
          return {
            id: data.id,
            kind: data.kind === 'field-agent' ? 'field-agent' : 'vps-node',
            callsign: data.callsign || 'UNIT',
            title: data.title || 'Tactical Unit',
            status: ['active', 'deployed', 'alert', 'standby'].includes(data.status)
              ? data.status
              : 'active',
            lat: Number(data.lat) || 0,
            lng: Number(data.lng) || 0,
            region: data.region || 'Global Sector',
            host: data.host || undefined,
            latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
            coverageRadiusKm:
              typeof data.coverageRadiusKm === 'number' ? data.coverageRadiusKm : undefined,
            assignedPersonaId: data.assignedPersonaId || undefined,
            runtimeClass: data.runtimeClass || undefined,
            lastReport: data.lastReport || '',
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : undefined,
          };
        });
        onData(mapped);
      },
      (err) => {
        onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    );
  },

  async saveEntity(entity: TacticalIntelEntity): Promise<void> {
    if (!auth.currentUser) return;
    const { safeId, payload } = sanitizeTacticalPayload(entity, auth.currentUser.uid);
    const path = `tactical_intel_entities/${safeId}`;
    try {
      await setDoc(doc(db, 'tactical_intel_entities', safeId), payload, { merge: true });
    } catch (e) {
      handleFirestoreError(e, 'write', path);
    }
  },

  async seedEntities(entities: TacticalIntelEntity[]): Promise<void> {
    if (!auth.currentUser || entities.length === 0) return;
    const uid = auth.currentUser.uid;
    try {
      const batch = writeBatch(db);
      for (const entity of entities.slice(0, 20)) {
        const { safeId, payload } = sanitizeTacticalPayload(entity, uid);
        batch.set(doc(db, 'tactical_intel_entities', safeId), payload, { merge: true });
      }
      await batch.commit();
    } catch (e) {
      handleFirestoreError(e, 'write', 'tactical_intel_entities/seed');
    }
  },

  async deleteEntity(entityId: string): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = entityId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    try {
      await deleteDoc(doc(db, 'tactical_intel_entities', safeId));
    } catch (e) {
      handleFirestoreError(e, 'delete', `tactical_intel_entities/${safeId}`);
    }
  },
};

export const gameScoreService = {
  async saveScore(score: CrusadeGameScore): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = score.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    const path = `game_scores/${safeId}`;
    try {
      await setDoc(doc(db, 'game_scores', safeId), {
        id: safeId,
        playerName: (score.playerName || 'Knight Commander').slice(0, 80),
        score: Math.max(0, Math.round(score.score)),
        turns: Math.max(1, Math.round(score.turns)),
        difficulty: score.difficulty,
        outcome: score.outcome,
        unitsSurvived: Math.max(0, Math.round(score.unitsSurvived)),
        ownerId: auth.currentUser.uid,
        createdAt: serverTimestamp(),
      });
    } catch (e) {
      handleFirestoreError(e, 'create', path);
    }
  },

  async listLeaderboard(): Promise<CrusadeGameScore[]> {
    if (!auth.currentUser) return [];
    try {
      const q = query(collection(db, 'game_scores'), limit(25));
      const snapshot = await getDocs(q);
      return snapshot.docs
        .map((d) => {
          const data = d.data() as any;
          return {
            id: data.id,
            playerName: data.playerName,
            score: Number(data.score) || 0,
            turns: Number(data.turns) || 1,
            difficulty: data.difficulty || 'knight',
            outcome: data.outcome || 'victory',
            unitsSurvived: Number(data.unitsSurvived) || 0,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 15);
    } catch (e) {
      handleFirestoreError(e, 'list', 'game_scores');
    }
  },
};

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function mapTelemetryDoc(d: any): VpsTelemetryRecord {
  const data = d.data() as any;
  return {
    id: String(data.id || d.id),
    nodeId: String(data.nodeId || 'camelot-vps-primary'),
    endpoint: String(data.endpoint || ''),
    source: data.source === 'hermes-vps' ? 'hermes-vps' : 'local-host',
    status: ['online', 'degraded', 'offline', 'local-fallback'].includes(data.status)
      ? data.status
      : 'local-fallback',
    latencyMs: clampNum(data.latencyMs, 0, 60000, 0),
    cpuLoadPct: clampNum(data.cpuLoadPct, 0, 100, 0),
    loadAvg1m: clampNum(data.loadAvg1m, 0, 256, 0),
    memoryPct: clampNum(data.memoryPct, 0, 100, 0),
    memoryUsedGb: clampNum(data.memoryUsedGb, 0, 1024, 0),
    memoryTotalGb: clampNum(data.memoryTotalGb, 0, 1024, 8),
    uptimeSec: clampNum(data.uptimeSec, 0, 1000000000, 0),
    modelsCount: Math.round(clampNum(data.modelsCount, 0, 500, 0)),
    activeAgents: Math.round(clampNum(data.activeAgents, 0, 500, 0)),
    queueDepth: Math.round(clampNum(data.queueDepth, 0, 10000, 0)),
    httpStatus: typeof data.httpStatus === 'number' ? data.httpStatus : null,
    recordedAt: data.recordedAt?.toDate
      ? data.recordedAt.toDate().toISOString()
      : typeof data.recordedAt === 'string'
        ? data.recordedAt
        : new Date().toISOString(),
  };
}

export const telemetryHistoryService = {
  async recordSnapshot(
    nodeId: string,
    snapshot: HermesSystemTelemetry
  ): Promise<VpsTelemetryRecord | null> {
    if (!auth.currentUser) return null;
    const rawId = `tel_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    const safeNodeId =
      (nodeId || 'camelot-vps-primary').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128) ||
      'camelot-vps-primary';
    const path = `vps_telemetry_history/${safeId}`;
    const safeHttpStatus =
      typeof snapshot.httpStatus === 'number' &&
      Number.isFinite(snapshot.httpStatus) &&
      snapshot.httpStatus >= 100 &&
      snapshot.httpStatus <= 599
        ? Math.round(snapshot.httpStatus)
        : null;

    const payload = {
      id: safeId,
      nodeId: safeNodeId,
      endpoint: String(snapshot.endpoint || 'local-host').slice(0, 256),
      source: snapshot.source === 'hermes-vps' ? 'hermes-vps' : 'local-host',
      status: ['online', 'degraded', 'offline', 'local-fallback'].includes(snapshot.status)
        ? snapshot.status
        : 'local-fallback',
      latencyMs: Math.round(clampNum(snapshot.latencyMs, 0, 60000, 0)),
      cpuLoadPct: Number(clampNum(snapshot.cpuLoadPct, 0, 100, 0).toFixed(1)),
      loadAvg1m: Number(clampNum(snapshot.loadAvg1m, 0, 256, 0).toFixed(2)),
      memoryPct: Number(clampNum(snapshot.memoryPct, 0, 100, 0).toFixed(1)),
      memoryUsedGb: Number(clampNum(snapshot.memoryUsedGb, 0, 1024, 0).toFixed(2)),
      memoryTotalGb: Number(clampNum(snapshot.memoryTotalGb, 0, 1024, 8).toFixed(2)),
      uptimeSec: Math.round(clampNum(snapshot.uptimeSec, 0, 1000000000, 0)),
      modelsCount: Math.round(clampNum(snapshot.modelsCount, 0, 500, 0)),
      activeAgents: Math.round(clampNum(snapshot.activeAgents, 0, 500, 0)),
      queueDepth: Math.round(clampNum(snapshot.queueDepth, 0, 10000, 0)),
      httpStatus: safeHttpStatus,
      ownerId: auth.currentUser.uid,
      recordedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'vps_telemetry_history', safeId), payload);
      return {
        ...payload,
        source: payload.source as 'hermes-vps' | 'local-host',
        status: payload.status as 'online' | 'degraded' | 'offline' | 'local-fallback',
        recordedAt: snapshot.checkedAt || new Date().toISOString(),
      };
    } catch (e) {
      handleFirestoreError(e, 'create', path);
    }
  },

  async listHistory(nodeId?: string, maxRecords = 120): Promise<VpsTelemetryRecord[]> {
    if (!auth.currentUser) return [];
    const path = 'vps_telemetry_history';
    try {
      const q = query(
        collection(db, 'vps_telemetry_history'),
        where('ownerId', '==', auth.currentUser.uid),
        limit(Math.max(10, Math.min(200, maxRecords)))
      );
      const snapshot = await getDocs(q);
      const rows = snapshot.docs
        .map(mapTelemetryDoc)
        .filter((r) => (!nodeId ? true : r.nodeId === nodeId))
        .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());
      return rows;
    } catch (e) {
      handleFirestoreError(e, 'list', path);
    }
  },

  subscribeHistory(
    onData: (records: VpsTelemetryRecord[]) => void,
    onError?: (err: Error) => void,
    nodeId?: string,
    maxRecords = 120
  ): () => void {
    if (!auth.currentUser) return () => {};
    const q = query(
      collection(db, 'vps_telemetry_history'),
      where('ownerId', '==', auth.currentUser.uid),
      limit(Math.max(10, Math.min(200, maxRecords)))
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const rows = snapshot.docs
          .map(mapTelemetryDoc)
          .filter((r) => (!nodeId ? true : r.nodeId === nodeId))
          .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());
        onData(rows);
      },
      (err) => {
        onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    );
  },

  async clearHistory(records: VpsTelemetryRecord[]): Promise<void> {
    if (!auth.currentUser || records.length === 0) return;
    const path = 'vps_telemetry_history/batch_delete';
    try {
      const batch = writeBatch(db);
      for (const rec of records.slice(0, 100)) {
        const safeId = rec.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
        batch.delete(doc(db, 'vps_telemetry_history', safeId));
      }
      await batch.commit();
    } catch (e) {
      handleFirestoreError(e, 'delete', path);
    }
  },
};

const VALID_MACRO_CATEGORIES: SshMacroCategory[] = [
  'docker',
  'system',
  'hermes',
  'network',
  'custom',
];

function mapSshMacroDoc(docSnap: any): SshCommandMacro {
  const data = docSnap.data();
  const updatedAt =
    data.updatedAt && typeof data.updatedAt.toDate === 'function'
      ? data.updatedAt.toDate().toISOString()
      : typeof data.updatedAt === 'string'
      ? data.updatedAt
      : new Date().toISOString();

  const category: SshMacroCategory = VALID_MACRO_CATEGORIES.includes(data.category)
    ? data.category
    : 'custom';

  return {
    id: String(data.id || docSnap.id),
    name: String(data.name || 'unnamed-macro'),
    description: String(data.description || ''),
    commands: String(data.commands || ''),
    category,
    builtIn: false,
    updatedAt,
  };
}

export const sshMacroService = {
  async listMacros(): Promise<SshCommandMacro[]> {
    if (!auth.currentUser) return [];
    const path = 'ssh_macros';
    try {
      const q = query(
        collection(db, 'ssh_macros'),
        where('ownerId', '==', auth.currentUser.uid),
        limit(100)
      );
      const snapshot = await getDocs(q);
      return snapshot.docs
        .map(mapSshMacroDoc)
        .sort((a, b) => {
          const tA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
          const tB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
          return tB - tA;
        });
    } catch (e) {
      handleFirestoreError(e, 'list', path);
    }
  },

  async saveMacro(macro: SshCommandMacro): Promise<SshCommandMacro> {
    if (!auth.currentUser) throw new Error('User must be authenticated to save SSH macros');

    const rawId =
      macro.id && !macro.id.startsWith('builtin-')
        ? macro.id
        : `macro_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    const name = String(macro.name || '').trim().slice(0, 80);
    const description = String(macro.description || '').trim().slice(0, 240);
    const commands = String(macro.commands || '').replace(/\r\n/g, '\n').trim().slice(0, 2000);
    const category: SshMacroCategory = VALID_MACRO_CATEGORIES.includes(macro.category)
      ? macro.category
      : 'custom';

    if (!name || !commands) {
      throw new Error('Macro name and bash commands are required.');
    }

    const path = `ssh_macros/${safeId}`;
    const payload = {
      id: safeId,
      name,
      description,
      commands,
      category,
      ownerId: auth.currentUser.uid,
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'ssh_macros', safeId), payload);
      return {
        id: safeId,
        name,
        description,
        commands,
        category,
        builtIn: false,
        updatedAt: new Date().toISOString(),
      };
    } catch (e) {
      handleFirestoreError(e, 'write', path);
    }
  },

  async deleteMacro(macroId: string): Promise<void> {
    if (!auth.currentUser) return;
    const safeId = String(macroId || '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    if (!safeId) return;
    const path = `ssh_macros/${safeId}`;
    try {
      await deleteDoc(doc(db, 'ssh_macros', safeId));
    } catch (e) {
      handleFirestoreError(e, 'delete', path);
    }
  },
};



