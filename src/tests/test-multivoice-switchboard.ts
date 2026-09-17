import assert from 'node:assert/strict';
import { planKnightSwitchboardSession } from '../voice/multivoice-session';
import { planVoiceRender } from '../voice/omnivoice-router';
import { getVoiceProfile } from '../voice/voice-profile-registry';
import { buildCanonicalToken, signSessionEnvelope, verifySessionEnvelope } from '../bifrost/session-token';
import { SessionJournal } from '../bifrost/observability/session-journal';
import type { BifrostSessionClaims } from '../bifrost/types';

console.log('--- Camelot Multi-Persona Voice Switchboard & Bifrost Test ---');

// 1. Verify Knight Voice Profiles
const sonus = getVoiceProfile('sonus_narrator');
assert.ok(sonus, 'Sir Sonus profile must be registered');
assert.equal(sonus?.displayName, 'Sir Sonus');
assert.equal(sonus?.knightId, 'sir_sonus');
assert.equal(sonus?.engine, 'kokoro_onnx');

const hermes = getVoiceProfile('hermes_prime');
assert.ok(hermes, 'Sir Hermes Prime profile must be registered');
assert.equal(hermes?.displayName, 'Sir Hermes Prime');
assert.equal(hermes?.knightId, 'sir_hermes');

const mnemosyne = getVoiceProfile('mnemosyne_archivist');
assert.ok(mnemosyne, 'Lady Mnemosyne profile must be registered');
assert.equal(mnemosyne?.displayName, 'Lady Mnemosyne Ω');
assert.equal(mnemosyne?.knightId, 'lady_mnemosyne');

console.log('✓ Verified Knight Voice Profiles (Sonus, Hermes, Mnemosyne)');

// 2. Plan Multi-Persona Switchboard Session
const session = planKnightSwitchboardSession(
  'Tripartite Memory Sync & Bifrost Voice Dispatch',
  'Apex Sovereign Voice Switchboard Session'
);

assert.equal(session.speakers.length, 3);
assert.equal(session.turns.length, 4);
assert.equal(session.turns[0].speakerId, 'sonus_narrator');
assert.equal(session.turns[1].speakerId, 'hermes_prime');
assert.equal(session.turns[2].speakerId, 'mnemosyne_archivist');
assert.equal(session.turns[3].speakerId, 'sonus_narrator');

console.log(`✓ Planned Switchboard Session with ${session.turns.length} dynamic turns across 3 personas`);

// 3. Render Voice Plans & Cost Tier Assertions
let cacheWarm = false;
for (let i = 0; i < session.turns.length; i++) {
  const turn = session.turns[i];
  const renderPlan = planVoiceRender({
    speakerId: turn.speakerId,
    text: turn.text,
    mode: 'council',
    destination: 'local_playback',
    budget: { preferLocal: true, allowPaid: false }
  }, cacheWarm);

  console.log(`  Turn ${i + 1} [${turn.displayName} | ${turn.role}]:`);
  console.log(`    Engine: ${renderPlan.selectedEngine}`);
  console.log(`    Tier: ${renderPlan.selectedTier} (Est. Cost: $${renderPlan.estimatedCostUsd})`);
  console.log(`    CacheKey: ${renderPlan.cacheKey}`);
  console.log(`    Content: "${renderPlan.transcript.slice(0, 55)}..."`);

  assert.equal(renderPlan.selectedTier, 'local_free');
  assert.equal(renderPlan.selectedEngine, 'kokoro_onnx');
  assert.equal(renderPlan.estimatedCostUsd, 0);
  assert.equal(renderPlan.requiresApproval, false);
}
console.log('✓ All turns validated for 0-cost local Kokoro ONNX synthesis');

// 4. Bifrost Crossing & Session Journal Recording
const testSecret = 'bifrost-sonus-switchboard-secret-2026';
const claims: BifrostSessionClaims = {
  sessionId: session.sessionId,
  requestId: `req_${session.sessionId}`,
  deviceId: 'desktop_primary',
  transport: 'sunshine_moonlight',
  fidelity: 'voice_interactive' as any,
  scopes: ['audio_out', 'telemetry_stream'] as any,
  riskClass: 'L0_READ' as any,
  issuedBy: 'sir_sonus',
  notBefore: new Date(Date.now() - 5000),
  notAfter: new Date(Date.now() + 60000),
  maxIdleSeconds: 300,
};

const canonical = buildCanonicalToken(claims);
const envelope = signSessionEnvelope(claims, testSecret);
assert.ok(envelope.signature);

const verification = verifySessionEnvelope(envelope, testSecret);
assert.equal(verification.ok, true, 'Bifrost envelope must be verified by Heimdall');

// Record to SessionJournal
const journal = new SessionJournal();
const entry1 = journal.append({
  kind: 'session_issued',
  sessionId: session.sessionId,
  deviceId: claims.deviceId,
  actor: 'sir_sonus',
  summary: `Multi-persona voice session dispatched: ${session.title} (${session.turns.length} turns)`,
  riskClass: 'L0_READ',
  transport: 'sunshine_moonlight',
  scopes: ['audio_out'],
  detail: {
    turns: session.turns.length,
    speakers: session.speakers.map(s => s.displayName),
    selectedTier: 'local_free',
    engine: 'kokoro_onnx',
  },
});

const entry2 = journal.append({
  kind: 'action_authorized',
  sessionId: session.sessionId,
  deviceId: claims.deviceId,
  actor: 'sir_hermes',
  summary: 'Runic packet dispatched via Bifrost bridge with Triple-QFT compression',
  riskClass: 'L0_READ',
  scopes: ['audio_out'],
});

const entry3 = journal.append({
  kind: 'profile_adapted',
  sessionId: session.sessionId,
  deviceId: claims.deviceId,
  actor: 'lady_mnemosyne',
  summary: 'Tripartite memory anchors verified against World Tree Root (a0a4bfb9) and Open-Notebook crystals',
  riskClass: 'L0_READ',
  scopes: ['audio_out'],
});

const entries = journal.forSession(session.sessionId);
assert.equal(entries.length, 3);
assert.equal(entries[0].actor, 'sir_sonus');
assert.equal(entries[1].actor, 'sir_hermes');
assert.equal(entries[2].actor, 'lady_mnemosyne');

const { verifyJournalChain } = await import('../bifrost/observability/session-journal');
const chainStatus = verifyJournalChain(journal.all());
assert.equal(chainStatus.ok, true, 'Journal cryptographic chain must be unbroken');

console.log('✓ Bifrost Session Envelope signed, verified, and chained in cryptographic SessionJournal');
console.log(`  Journal Chain Head: ${chainStatus.headHash.slice(0, 24)}... (3 linked events)`);
console.log('\n🌟 Multi-Persona Voice Switchboard Live Test Passed 100%!');

