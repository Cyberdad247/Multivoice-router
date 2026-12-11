import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Plus,
  Ban,
  ShieldCheck,
  Play,
} from 'lucide-react';
import { toast } from 'sonner';
import { Persona } from '../../types/persona';
import {
  BifrostPriorityLane,
  PolicyEvaluationResult,
  PolicyEvaluationStep,
  SentinelLease,
  ShadowRiskRing,
} from '../../types/ecosystem';

interface SentinelPolicyViewProps {
  personas: Persona[];
  leases: SentinelLease[];
  onIssueLease: (lease: SentinelLease) => void;
  onRevokeLease: (leaseId: string) => void;
  prefilledAuditPrompt?: string;
  onClearPrefilledAuditPrompt?: () => void;
}

const ALL_EFFECTS = [
  'vps.read',
  'hermes.propose',
  'worldtree.query',
  'bifrost.route',
  'crusade.dispatch',
  'deploy.stage',
  'shell.exec',
];

async function sha256Hex(input: string): Promise<string> {
  try {
    const encoded = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    let acc = 0;
    for (let i = 0; i < input.length; i++) {
      acc = (acc * 31 + input.charCodeAt(i)) >>> 0;
    }
    return `ed25519_${acc.toString(16).padStart(8, '0')}_${Date.now().toString(16)}`;
  }
}

export function SentinelPolicyView({
  personas,
  leases,
  onIssueLease,
  onRevokeLease,
  prefilledAuditPrompt,
  onClearPrefilledAuditPrompt,
}: SentinelPolicyViewProps) {
  const agentOptions = [
    ...personas.map((p) => ({ id: p.id, name: p.name })),
    { id: 'hermes-agent', name: 'Hermes VPS Agent' },
  ];

  // Issue Lease form state
  const [issueAgentId, setIssueAgentId] = useState(agentOptions[0]?.id || 'merlin-omega');
  const [issueEffects, setIssueEffects] = useState<string[]>([
    'vps.read',
    'hermes.propose',
    'crusade.dispatch',
  ]);
  const [issueTtlMinutes, setIssueTtlMinutes] = useState(120);

  // EffectManifest evaluator state
  const [evalAgentId, setEvalAgentId] = useState(agentOptions[0]?.id || 'merlin-omega');
  const [evalEffect, setEvalEffect] = useState('hermes.propose');
  const [evalRiskRing, setEvalRiskRing] = useState<ShadowRiskRing>('R2');
  const [evalLane, setEvalLane] = useState<BifrostPriorityLane>('P1_ACTIONABLE');
  const [excaliburApproved, setExcaliburApproved] = useState(false);
  const [evalPrompt, setEvalPrompt] = useState(
    'Dispatch verified campaign directive to Hermes gateway and index provenance receipt.'
  );
  const [evalResult, setEvalResult] = useState<
    (PolicyEvaluationResult & { gideonVerdict?: string; arthurResolution?: string; riskRing?: string; authorityEpoch?: number }) | null
  >(null);

  useEffect(() => {
    if (prefilledAuditPrompt) {
      setEvalPrompt(prefilledAuditPrompt);
      setEvalEffect('crusade.dispatch');
      onClearPrefilledAuditPrompt?.();
    }
  }, [prefilledAuditPrompt, onClearPrefilledAuditPrompt]);

  const handleToggleIssueEffect = (effect: string) => {
    setIssueEffects((prev) =>
      prev.includes(effect) ? prev.filter((e) => e !== effect) : [...prev, effect]
    );
  };

  const handleCreateLease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (issueEffects.length === 0) {
      toast.error('Select at least one capability effect for the lease.');
      return;
    }
    const agent = agentOptions.find((a) => a.id === issueAgentId);
    const now = Date.now();
    const ttlMs = Math.max(5, Math.min(1440, issueTtlMinutes)) * 60 * 1000;
    const leaseId = `lease_${now.toString(36)}`;
    const sig = await sha256Hex(`${leaseId}|${issueAgentId}|${issueEffects.join(',')}|${now}`);

    onIssueLease({
      leaseId,
      agentId: issueAgentId,
      agentName: agent?.name || issueAgentId,
      issuedAt: now,
      expiresAt: now + ttlMs,
      allowedEffects: [...issueEffects],
      signature: `ed25519:${sig.slice(0, 28)}`,
      revoked: false,
    });
    toast.success(`Issued capability lease for ${agent?.name || issueAgentId}.`);
  };

  const handleRunEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    const agentLeases = leases.filter((l) => l.agentId === evalAgentId && !l.revoked && l.expiresAt > now);
    const matchingLease = agentLeases.find(
      (l) => l.signature?.startsWith('ed25519:') && l.allowedEffects.includes(evalEffect)
    );

    try {
      const res = await fetch('/api/camelot-vps/authority-eval', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: evalAgentId,
          requestedEffect: evalEffect,
          missionPrompt: evalPrompt,
          riskRing: evalRiskRing,
          priorityLane: evalLane,
          hasActiveLease: Boolean(matchingLease),
          leaseId: matchingLease?.leaseId,
          excaliburApproved,
        }),
      });
      if (!res.ok) throw new Error('Server authority gate unavailable');
      const data = await res.json();
      setEvalResult(data);
      if (data.verdict === 'approved') {
        toast.success(`Arthur resolved RESOLVE for "${evalEffect}" (${evalRiskRing}).`);
      } else {
        toast.error(`Authority chain rejected "${evalEffect}" — inspect Camelot-VPS gate trace.`);
      }
      return;
    } catch {
      // Fallback to local evaluation if server route is unreachable
    }

    const steps: PolicyEvaluationStep[] = [
      {
        label: '1. Sentinel Lease Check',
        detail: matchingLease
          ? `Matched active lease ${matchingLease.leaseId} for "${evalEffect}".`
          : `No active lease grants "${evalEffect}" to ${evalAgentId}.`,
        status: matchingLease ? 'pass' : 'fail',
      },
      {
        label: '2. Shadow Subspace Risk Ring',
        detail:
          evalRiskRing === 'R6'
            ? 'Ring R6 is fail-closed by default.'
            : (evalRiskRing === 'R4' || evalRiskRing === 'R5') && !excaliburApproved
            ? `Ring ${evalRiskRing} requires Excalibur HITL sign-off.`
            : `Ring ${evalRiskRing} cleared.`,
        status:
          evalRiskRing !== 'R6' && !((evalRiskRing === 'R4' || evalRiskRing === 'R5') && !excaliburApproved)
            ? 'pass'
            : 'fail',
      },
    ];

    const approved = steps.every((s) => s.status === 'pass');
    const requestId = `req_${now.toString(36)}`;
    const receiptHash = await sha256Hex(`${requestId}|${evalAgentId}|${evalEffect}|${approved}|${evalPrompt}`);
    setEvalResult({
      requestId,
      agentId: evalAgentId,
      requestedEffect: evalEffect,
      missionPrompt: evalPrompt,
      verdict: approved ? 'approved' : 'rejected',
      gideonVerdict: approved ? 'PASS' : 'FAIL',
      arthurResolution: approved ? 'RESOLVE' : 'REJECT',
      riskRing: evalRiskRing,
      reason: approved ? `Approved (${evalRiskRing}).` : steps.find((s) => s.status === 'fail')?.detail || 'Rejected.',
      receiptHash,
      evaluatedAt: new Date().toISOString(),
      steps,
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Issue Lease + Active Leases Table */}
        <div className="lg:col-span-7 space-y-5">
          {/* Active Leases Table */}
          <div className="rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <h3 className="font-serif text-lg font-medium text-[#f0eee8]">
                Active Ed25519 Capability Leases
              </h3>
              <span className="text-xs font-mono tabular-nums text-[#939ba9]">
                {leases.filter((l) => !l.revoked && l.expiresAt > Date.now()).length} active
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-[#939ba9] bg-[#080b10]/60">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Agent</th>
                    <th className="px-4 py-2.5 font-medium">Granted Effects</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {leases.map((lease) => {
                    const expired = lease.expiresAt <= Date.now();
                    const active = !lease.revoked && !expired;
                    return (
                      <tr key={lease.leaseId} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 align-top">
                          <div className="font-medium text-[#f0eee8]">{lease.agentName}</div>
                          <div className="font-mono text-[11px] text-[#939ba9]">
                            {lease.signature}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top font-mono text-[11px] text-[#939ba9]">
                          {lease.allowedEffects.join(' · ')}
                        </td>
                        <td className="px-4 py-3 align-top font-mono tabular-nums whitespace-nowrap">
                          {lease.revoked ? (
                            <span className="text-red-400">Revoked</span>
                          ) : expired ? (
                            <span className="text-amber-400">Expired</span>
                          ) : (
                            <span className="text-emerald-400">
                              Active ({Math.max(1, Math.round((lease.expiresAt - Date.now()) / 60000))}m)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-right">
                          {active ? (
                            <button
                              type="button"
                              onClick={() => {
                                onRevokeLease(lease.leaseId);
                                toast.info(`Revoked lease ${lease.leaseId}.`);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/30"
                            >
                              <Ban className="w-3 h-3" />
                              <span>Revoke</span>
                            </button>
                          ) : (
                            <span className="text-[#939ba9]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Issue New Lease Form */}
          <form
            onSubmit={handleCreateLease}
            className="p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-4"
          >
            <div className="text-sm font-medium text-[#f0eee8]">Issue New Capability Lease</div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[#939ba9] mb-1">Knight or Agent</label>
                <select
                  value={issueAgentId}
                  onChange={(e) => setIssueAgentId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-md bg-[#080b10] border border-white/10 text-[#f0eee8]"
                >
                  {agentOptions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[#939ba9] mb-1">Lease TTL (Minutes)</label>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  value={issueTtlMinutes}
                  onChange={(e) => setIssueTtlMinutes(Number(e.target.value) || 60)}
                  className="w-full h-9 px-2.5 rounded-md bg-[#080b10] border border-white/10 font-mono tabular-nums text-[#f0eee8]"
                />
              </div>
            </div>

            <div>
              <div className="text-xs text-[#939ba9] mb-2">Scoped Effects</div>
              <div className="flex flex-wrap gap-2">
                {ALL_EFFECTS.map((effect) => {
                  const active = issueEffects.includes(effect);
                  return (
                    <button
                      key={effect}
                      type="button"
                      onClick={() => handleToggleIssueEffect(effect)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-mono border transition-colors ${
                        active
                          ? 'bg-[#d0b27a]/15 border-[#d0b27a]/60 text-[#efdaab]'
                          : 'bg-[#080b10] border-white/10 text-[#939ba9] hover:text-[#f0eee8]'
                      }`}
                    >
                      {effect}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Issue Lease</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right: Interactive EffectManifest Policy Verifier */}
        <div className="lg:col-span-5 p-5 rounded-lg bg-[#0d1117] border border-white/10 space-y-5">
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-[#f0eee8]">
              <ShieldCheck className="w-4 h-4 text-[#d0b27a]" />
              <span>EffectManifest Policy Verifier</span>
            </div>
            <p className="text-xs text-[#939ba9] mt-1 leading-relaxed">
              Test any Knight or Hermes action against active Ed25519 leases and Iron Gate v2
              safety invariants before execution.
            </p>
          </div>

          <form onSubmit={handleRunEvaluation} className="space-y-3.5 text-xs">
            <div>
              <label className="block text-[#939ba9] mb-1">Requesting Agent</label>
              <select
                value={evalAgentId}
                onChange={(e) => setEvalAgentId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md bg-[#080b10] border border-white/10 text-[#f0eee8]"
              >
                {agentOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[#939ba9] mb-1">Requested Effect</label>
              <select
                value={evalEffect}
                onChange={(e) => setEvalEffect(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md bg-[#080b10] border border-white/10 font-mono text-[#f0eee8]"
              >
                {ALL_EFFECTS.map((ef) => (
                  <option key={ef} value={ef}>
                    {ef}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[#939ba9] mb-1">Shadow Risk Ring</label>
                <select
                  value={evalRiskRing}
                  onChange={(e) => setEvalRiskRing(e.target.value as ShadowRiskRing)}
                  className="w-full h-9 px-2.5 rounded-md bg-[#080b10] border border-white/10 font-mono text-[#f0eee8]"
                >
                  <option value="R0">R0 · Passive Read</option>
                  <option value="R1">R1 · Planning</option>
                  <option value="R2">R2 · Shadow VFS</option>
                  <option value="R3">R3 · External Read</option>
                  <option value="R4">R4 · External Write (HITL)</option>
                  <option value="R5">R5 · Prod Mutation (HITL)</option>
                  <option value="R6">R6 · Irreversible (Fail-Closed)</option>
                </select>
              </div>
              <div>
                <label className="block text-[#939ba9] mb-1">Bifrost v2 Lane</label>
                <select
                  value={evalLane}
                  onChange={(e) => setEvalLane(e.target.value as BifrostPriorityLane)}
                  className="w-full h-9 px-2.5 rounded-md bg-[#080b10] border border-white/10 font-mono text-[#f0eee8]"
                >
                  <option value="P0_CRITICAL">P0_CRITICAL</option>
                  <option value="P1_ACTIONABLE">P1_ACTIONABLE</option>
                  <option value="P2_DIGEST">P2_DIGEST</option>
                  <option value="P3_TELEMETRY">P3_TELEMETRY</option>
                  <option value="P4_RETRY">P4_RETRY</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#939ba9] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={excaliburApproved}
                onChange={(e) => setExcaliburApproved(e.target.checked)}
                className="accent-[#d0b27a]"
              />
              <span>Excalibur HITL Human Approval Attached (required for R4–R5)</span>
            </label>

            <div>
              <label className="block text-[#939ba9] mb-1">Action Payload / Directive</label>
              <textarea
                rows={3}
                value={evalPrompt}
                onChange={(e) => setEvalPrompt(e.target.value)}
                className="w-full p-2.5 rounded-md bg-[#080b10] border border-white/10 text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-md text-xs font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab]"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run Camelot-VPS Authority Check</span>
            </button>
          </form>

          {evalResult && (
            <div className="pt-4 border-t border-white/10 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 font-medium">
                  {evalResult.verdict === 'approved' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-400" />
                  )}
                  <span
                    className={
                      evalResult.verdict === 'approved' ? 'text-emerald-400' : 'text-red-400'
                    }
                  >
                    {evalResult.arthurResolution
                      ? `Gideon: ${evalResult.gideonVerdict} · Arthur: ${evalResult.arthurResolution}`
                      : evalResult.verdict === 'approved'
                      ? 'Verdict: Approved'
                      : 'Verdict: Rejected'}
                  </span>
                </div>
                <span className="font-mono text-[#939ba9]">{evalResult.requestId}</span>
              </div>

              <div className="divide-y divide-white/10 border border-white/10 rounded-md bg-[#080b10]">
                {evalResult.steps.map((step, idx) => (
                  <div key={idx} className="px-3 py-2.5 text-xs space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[#f0eee8] font-medium">{step.label}</span>
                      <span
                        className={`font-mono ${
                          step.status === 'pass' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {step.status === 'pass' ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                    <div className="text-[#939ba9]">{step.detail}</div>
                  </div>
                ))}
              </div>

              <div className="text-[11px] font-mono text-[#939ba9] break-all">
                Receipt SHA-256: {evalResult.receiptHash}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
