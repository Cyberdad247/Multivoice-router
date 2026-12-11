import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Swords,
  Shield,
  Sparkles,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Trophy,
  Skull,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { CrusadeGameScore } from '../../types/ecosystem';
import { Persona } from '../../types/persona';
import { gameScoreService } from '../../lib/firestore';

type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';
type Difficulty = 'Squire' | 'Templar' | 'Sovereign';
type UnitClass = 'Paladin' | 'Vanguard' | 'Arcanist' | 'Shadow';

interface GridUnit {
  id: string;
  team: 'knight' | 'enemy';
  unitClass: UnitClass;
  name: string;
  row: number;
  col: number;
  hp: number;
  maxHp: number;
  atk: number;
  moveRange: number;
  attackRange: number;
  acted: boolean;
}

interface CrusadeTacticsGameProps {
  selectedPersona: Persona;
  isAuthenticated: boolean;
}

const GRID_SIZE = 7;
const OBSTACLES = new Set(['2,3', '4,3', '3,1', '3,5']);

function createAudioFx(muted: boolean) {
  return (kind: 'move' | 'hit' | 'victory' | 'defeat') => {
    if (muted || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;

      if (kind === 'move') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(340, now);
        osc.frequency.exponentialRampToValueAtTime(520, now + 0.06);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.08);
      } else if (kind === 'hit') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.14);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.16);
      } else if (kind === 'victory') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(554, now + 0.1);
        osc.frequency.setValueAtTime(659, now + 0.2);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.46);
      } else {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(90, now + 0.35);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.4);
      }
      setTimeout(() => ctx.close().catch(() => {}), 550);
    } catch {
      // audio optional
    }
  };
}

function buildInitialUnits(difficulty: Difficulty): GridUnit[] {
  const enemyHpBonus = difficulty === 'Sovereign' ? 8 : difficulty === 'Templar' ? 4 : 0;
  const enemyAtkBonus = difficulty === 'Sovereign' ? 2 : difficulty === 'Templar' ? 1 : 0;

  const knights: GridUnit[] = [
    {
      id: 'k-paladin',
      team: 'knight',
      unitClass: 'Paladin',
      name: 'Sir Gideon',
      row: 6,
      col: 2,
      hp: 26,
      maxHp: 26,
      atk: 8,
      moveRange: 2,
      attackRange: 1,
      acted: false,
    },
    {
      id: 'k-vanguard',
      team: 'knight',
      unitClass: 'Vanguard',
      name: 'Sir Boris',
      row: 6,
      col: 3,
      hp: 22,
      maxHp: 22,
      atk: 9,
      moveRange: 3,
      attackRange: 1,
      acted: false,
    },
    {
      id: 'k-arcanist',
      team: 'knight',
      unitClass: 'Arcanist',
      name: 'MERLIN_Ω',
      row: 6,
      col: 4,
      hp: 18,
      maxHp: 18,
      atk: 7,
      moveRange: 2,
      attackRange: 3,
      acted: false,
    },
  ];

  const enemies: GridUnit[] = [
    {
      id: 'e-1',
      team: 'enemy',
      unitClass: 'Shadow',
      name: 'Wraith Alpha',
      row: 0,
      col: 1,
      hp: 14 + enemyHpBonus,
      maxHp: 14 + enemyHpBonus,
      atk: 5 + enemyAtkBonus,
      moveRange: 2,
      attackRange: 1,
      acted: false,
    },
    {
      id: 'e-2',
      team: 'enemy',
      unitClass: 'Shadow',
      name: 'Dread Stalker',
      row: 0,
      col: 3,
      hp: 18 + enemyHpBonus,
      maxHp: 18 + enemyHpBonus,
      atk: 6 + enemyAtkBonus,
      moveRange: 2,
      attackRange: 1,
      acted: false,
    },
    {
      id: 'e-3',
      team: 'enemy',
      unitClass: 'Shadow',
      name: 'Wraith Beta',
      row: 0,
      col: 5,
      hp: 14 + enemyHpBonus,
      maxHp: 14 + enemyHpBonus,
      atk: 5 + enemyAtkBonus,
      moveRange: 2,
      attackRange: 1,
      acted: false,
    },
  ];

  if (difficulty !== 'Squire') {
    enemies.push({
      id: 'e-4',
      team: 'enemy',
      unitClass: 'Shadow',
      name: 'Null Sentinel',
      row: 1,
      col: 3,
      hp: 16 + enemyHpBonus,
      maxHp: 16 + enemyHpBonus,
      atk: 6 + enemyAtkBonus,
      moveRange: 2,
      attackRange: 2,
      acted: false,
    });
  }

  return [...knights, ...enemies];
}

function manhattan(r1: number, c1: number, r2: number, c2: number): number {
  return Math.abs(r1 - r2) + Math.abs(c1 - c2);
}

export function CrusadeTacticsGame({ selectedPersona, isAuthenticated }: CrusadeTacticsGameProps) {
  const [phase, setPhase] = useState<GamePhase>('title');
  const [difficulty, setDifficulty] = useState<Difficulty>('Templar');
  const [units, setUnits] = useState<GridUnit[]>(() => buildInitialUnits('Templar'));
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [turn, setTurn] = useState(1);
  const [score, setScore] = useState(0);
  const [muted, setMuted] = useState(false);
  const [combatLog, setCombatLog] = useState<string>('Select a Knight to advance or strike.');
  const [leaderboard, setLeaderboard] = useState<CrusadeGameScore[]>([]);

  const playFxRef = useRef(createAudioFx(false));
  useEffect(() => {
    playFxRef.current = createAudioFx(muted);
  }, [muted]);

  const loadLeaderboard = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const scores = await gameScoreService.listLeaderboard();
      setLeaderboard(scores);
    } catch {
      // optional when signed out
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  const persistScore = useCallback(
    async (
      finalScore: number,
      turnsSurvived: number,
      outcome: 'victory' | 'defeat',
      unitsSurvived = 0
    ) => {
      const mappedDiff: CrusadeGameScore['difficulty'] =
        difficulty === 'Squire' ? 'squire' : difficulty === 'Templar' ? 'knight' : 'paladin';
      const entry: CrusadeGameScore = {
        id: `score_${Date.now().toString(36)}`,
        playerName: selectedPersona.name,
        difficulty: mappedDiff,
        score: finalScore,
        turns: turnsSurvived,
        outcome,
        unitsSurvived,
        createdAt: new Date().toISOString(),
      };
      setLeaderboard((prev) => [entry, ...prev].sort((a, b) => b.score - a.score).slice(0, 10));
      if (isAuthenticated) {
        await gameScoreService.saveScore(entry).catch(() => {});
      }
    },
    [selectedPersona.name, difficulty, isAuthenticated]
  );

  const startNewCampaign = useCallback(
    (diff: Difficulty = difficulty) => {
      setDifficulty(diff);
      const fresh = buildInitialUnits(diff);
      setUnits(fresh);
      setSelectedUnitId('k-vanguard');
      setTurn(1);
      setScore(0);
      setCombatLog('Turn 1 — Select any Knight to move or engage the Shadow Swarm.');
      setPhase('playing');
    },
    [difficulty]
  );

  const runEnemyTurn = useCallback(
    (currentUnits: GridUnit[], currentScore: number, currentTurn: number) => {
      let nextUnits = currentUnits.map((u) => ({ ...u }));
      let logLine = 'Shadow Swarm advances.';

      const enemyIds = nextUnits.filter((u) => u.team === 'enemy' && u.hp > 0).map((u) => u.id);

      for (const eid of enemyIds) {
        const enemy = nextUnits.find((u) => u.id === eid);
        if (!enemy || enemy.hp <= 0) continue;

        const aliveKnights = nextUnits.filter((u) => u.team === 'knight' && u.hp > 0);
        if (aliveKnights.length === 0) break;

        // Pick closest Knight
        aliveKnights.sort(
          (a, b) => manhattan(enemy.row, enemy.col, a.row, a.col) - manhattan(enemy.row, enemy.col, b.row, b.col)
        );
        const target = aliveKnights[0];
        const dist = manhattan(enemy.row, enemy.col, target.row, target.col);

        if (dist <= enemy.attackRange) {
          target.hp = Math.max(0, target.hp - enemy.atk);
          logLine = `${enemy.name} struck ${target.name} for ${enemy.atk} dmg.`;
          playFxRef.current('hit');
        } else {
          // Step closer along open tiles
          let bestPos = { row: enemy.row, col: enemy.col };
          let bestDist = dist;
          for (let r = 0; r < GRID_SIZE; r++) {
            for (let c = 0; c < GRID_SIZE; c++) {
              if (OBSTACLES.has(`${r},${c}`)) continue;
              if (manhattan(enemy.row, enemy.col, r, c) > enemy.moveRange) continue;
              const occupied = nextUnits.some((u) => u.hp > 0 && u.row === r && u.col === c);
              if (occupied) continue;
              const dToTarget = manhattan(r, c, target.row, target.col);
              if (dToTarget < bestDist) {
                bestDist = dToTarget;
                bestPos = { row: r, col: c };
              }
            }
          }
          enemy.row = bestPos.row;
          enemy.col = bestPos.col;

          if (manhattan(enemy.row, enemy.col, target.row, target.col) <= enemy.attackRange) {
            target.hp = Math.max(0, target.hp - enemy.atk);
            logLine = `${enemy.name} charged and struck ${target.name} for ${enemy.atk} dmg.`;
            playFxRef.current('hit');
          }
        }
      }

      nextUnits = nextUnits
        .filter((u) => u.hp > 0)
        .map((u) => (u.team === 'knight' ? { ...u, acted: false } : u));

      const knightsAlive = nextUnits.filter((u) => u.team === 'knight').length;
      setUnits(nextUnits);
      setCombatLog(logLine);

      if (knightsAlive === 0) {
        playFxRef.current('defeat');
        setPhase('defeat');
        persistScore(currentScore, currentTurn, 'defeat');
      } else {
        setTurn((t) => t + 1);
      }
    },
    [persistScore]
  );

  const handleEndTurn = useCallback(() => {
    if (phase !== 'playing') return;
    runEnemyTurn(units, score, turn);
  }, [phase, runEnemyTurn, units, score, turn]);

  // Keyboard shortcuts: Esc = Pause, Space = End Turn
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPhase((p) => (p === 'playing' ? 'paused' : p === 'paused' ? 'playing' : p));
      } else if (e.key === ' ' && phase === 'playing') {
        e.preventDefault();
        handleEndTurn();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, handleEndTurn]);

  const selectedUnit = units.find((u) => u.id === selectedUnitId && u.hp > 0) || null;

  const handleTileClick = (row: number, col: number) => {
    if (phase !== 'playing') return;
    if (OBSTACLES.has(`${row},${col}`)) return;

    const occupant = units.find((u) => u.row === row && u.col === col && u.hp > 0);

    // Selecting own Knight
    if (occupant && occupant.team === 'knight') {
      setSelectedUnitId(occupant.id);
      setCombatLog(`${occupant.name} (${occupant.unitClass}) selected — Move ${occupant.moveRange}, Range ${occupant.attackRange}.`);
      return;
    }

    if (!selectedUnit || selectedUnit.team !== 'knight' || selectedUnit.acted) {
      return;
    }

    const dist = manhattan(selectedUnit.row, selectedUnit.col, row, col);

    // Attacking enemy in range
    if (occupant && occupant.team === 'enemy' && dist <= selectedUnit.attackRange) {
      let nextScore = score + 45;
      const killed = occupant.hp - selectedUnit.atk <= 0;
      if (killed) nextScore += 120;

      const updated = units
        .map((u) => {
          if (u.id === occupant.id) return { ...u, hp: Math.max(0, u.hp - selectedUnit.atk) };
          if (u.id === selectedUnit.id) return { ...u, acted: true };
          return u;
        })
        .filter((u) => u.hp > 0);

      playFxRef.current('hit');
      setUnits(updated);
      setScore(nextScore);
      setCombatLog(
        killed
          ? `${selectedUnit.name} vanquished ${occupant.name}! (+165 pts)`
          : `${selectedUnit.name} hit ${occupant.name} for ${selectedUnit.atk} dmg.`
      );

      const enemiesLeft = updated.filter((u) => u.team === 'enemy').length;
      if (enemiesLeft === 0) {
        const bonus = Math.max(100, 450 - turn * 35);
        const total = nextScore + bonus;
        setScore(total);
        playFxRef.current('victory');
        setPhase('victory');
        toast.success(`Crusade Victory! Final Score: ${total}`);
        const knightsLeft = updated.filter((u) => u.team === 'knight').length;
        persistScore(total, turn, 'victory', knightsLeft);
        return;
      }

      const anyKnightReady = updated.some((u) => u.team === 'knight' && !u.acted);
      if (!anyKnightReady) {
        setTimeout(() => runEnemyTurn(updated, nextScore, turn), 320);
      }
      return;
    }

    // Moving to empty tile within moveRange
    if (!occupant && dist <= selectedUnit.moveRange) {
      const updated = units.map((u) =>
        u.id === selectedUnit.id ? { ...u, row, col, acted: true } : u
      );
      playFxRef.current('move');
      setUnits(updated);
      setScore((s) => s + 10);
      setCombatLog(`${selectedUnit.name} repositioned to (${row + 1}, ${col + 1}).`);

      const anyKnightReady = updated.some((u) => u.team === 'knight' && !u.acted);
      if (!anyKnightReady) {
        setTimeout(() => runEnemyTurn(updated, score + 10, turn), 320);
      }
    }
  };

  const renderUnitIcon = (unitClass: UnitClass) => {
    if (unitClass === 'Paladin') return <Shield className="w-4 h-4" />;
    if (unitClass === 'Vanguard') return <Swords className="w-4 h-4" />;
    if (unitClass === 'Arcanist') return <Sparkles className="w-4 h-4" />;
    return <Skull className="w-4 h-4" />;
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Main Arena Column */}
      <div className="xl:col-span-8 bg-[#0d1117] border border-white/15 rounded-lg p-5 relative overflow-hidden">
        {/* Top HUD Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div className="flex items-center gap-4 text-xs font-mono">
            <span className="text-[#efdaab]">TURN {turn}</span>
            <span className="text-[#939ba9]">SCORE {score}</span>
            <span className="text-[#d0b27a]">{difficulty.toUpperCase()}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              title={muted ? 'Unmute Sound FX' : 'Mute Sound FX'}
              className="p-1.5 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8]"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            {phase === 'playing' && (
              <>
                <button
                  type="button"
                  onClick={handleEndTurn}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#d0b27a] text-[#080b10] text-xs font-medium hover:bg-[#efdaab]"
                >
                  <span>End Turn</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPhase('paused')}
                  className="p-1.5 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8]"
                >
                  <Pause className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* 7x7 Tactical Board (each tile >= 48px) */}
        <div className="py-5 flex flex-col items-center justify-center relative">
          <div className="grid grid-cols-7 gap-1.5 p-2.5 rounded-lg bg-[#080b10] border border-white/10">
            {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, idx) => {
              const row = Math.floor(idx / GRID_SIZE);
              const col = idx % GRID_SIZE;
              const isObstacle = OBSTACLES.has(`${row},${col}`);
              const unit = units.find((u) => u.row === row && u.col === col && u.hp > 0);
              const isSelected = unit && unit.id === selectedUnitId;

              let canMove = false;
              let canAttack = false;
              if (
                phase === 'playing' &&
                selectedUnit &&
                selectedUnit.team === 'knight' &&
                !selectedUnit.acted &&
                !isObstacle
              ) {
                const d = manhattan(selectedUnit.row, selectedUnit.col, row, col);
                if (!unit && d > 0 && d <= selectedUnit.moveRange) canMove = true;
                if (unit && unit.team === 'enemy' && d <= selectedUnit.attackRange) canAttack = true;
              }

              return (
                <button
                  key={`${row}-${col}`}
                  type="button"
                  disabled={phase !== 'playing' || isObstacle}
                  onClick={() => handleTileClick(row, col)}
                  className={`relative min-w-[48px] min-h-[48px] sm:w-14 sm:h-14 rounded border flex flex-col items-center justify-center transition-colors ${
                    isObstacle
                      ? 'bg-[#171c26] border-white/5 cursor-not-allowed'
                      : isSelected
                        ? 'bg-[#d0b27a]/25 border-[#efdaab]'
                        : canAttack
                          ? 'bg-rose-500/20 border-rose-400/70 hover:bg-rose-500/30'
                          : canMove
                            ? 'bg-[#d0b27a]/10 border-[#d0b27a]/40 hover:bg-[#d0b27a]/20'
                            : 'bg-[#0e131b] border-white/10 hover:border-white/25'
                  }`}
                >
                  {isObstacle ? (
                    <div className="w-4 h-4 rotate-45 border border-white/15 bg-white/5" />
                  ) : unit ? (
                    <div
                      className={`flex flex-col items-center gap-0.5 ${
                        unit.team === 'knight'
                          ? unit.acted
                            ? 'text-[#939ba9]'
                            : 'text-[#efdaab]'
                          : 'text-rose-400'
                      }`}
                    >
                      {renderUnitIcon(unit.unitClass)}
                      <span className="text-[9px] font-mono leading-none">
                        {unit.hp}/{unit.maxHp}
                      </span>
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-[#939ba9] mt-4 font-mono text-center">{combatLog}</p>

          {/* Game Shell Overlay: Title / Paused / Victory / Defeat */}
          {phase !== 'playing' && (
            <div className="absolute inset-0 bg-[#080b10]/92 flex flex-col items-center justify-center p-6 text-center rounded-md">
              {phase === 'title' && (
                <div className="max-w-sm space-y-4">
                  <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#d0b27a]">
                    Tactical Grid Arena
                  </p>
                  <h3 className="font-serif text-3xl text-[#f0eee8]">Crusade Tactics</h3>
                  <p className="text-xs text-[#939ba9] leading-relaxed">
                    Command Sir Gideon (Paladin), Sir Boris (Vanguard), and MERLIN_Ω (Arcanist) across a 7×7 citadel grid against the Shadow Swarm.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {(['Squire', 'Templar', 'Sovereign'] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDifficulty(d)}
                        className={`px-3 py-1.5 rounded text-xs border ${
                          difficulty === d
                            ? 'border-[#d0b27a] bg-[#d0b27a]/15 text-[#efdaab]'
                            : 'border-white/10 text-[#939ba9]'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => startNewCampaign(difficulty)}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-md bg-[#d0b27a] text-[#080b10] font-medium text-xs hover:bg-[#efdaab]"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Launch Campaign</span>
                  </button>
                </div>
              )}

              {phase === 'paused' && (
                <div className="space-y-4">
                  <h3 className="font-serif text-2xl text-[#f0eee8]">Campaign Paused</h3>
                  <div className="flex items-center gap-2.5 justify-center">
                    <button
                      type="button"
                      onClick={() => setPhase('playing')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#d0b27a] text-[#080b10] text-xs font-medium"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startNewCampaign(difficulty)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-white/15 text-xs text-[#f0eee8]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restart</span>
                    </button>
                  </div>
                </div>
              )}

              {(phase === 'victory' || phase === 'defeat') && (
                <div className="space-y-4 max-w-sm">
                  {phase === 'victory' ? (
                    <Trophy className="w-10 h-10 text-[#efdaab] mx-auto" />
                  ) : (
                    <Skull className="w-10 h-10 text-rose-400 mx-auto" />
                  )}
                  <h3 className="font-serif text-3xl text-[#f0eee8]">
                    {phase === 'victory' ? 'Citadel Secured' : 'Bastion Fallen'}
                  </h3>
                  <p className="text-xs font-mono text-[#d0b27a]">
                    FINAL SCORE: {score} · TURNS: {turn} · {difficulty.toUpperCase()}
                  </p>
                  <button
                    type="button"
                    onClick={() => startNewCampaign(difficulty)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#d0b27a] text-[#080b10] text-xs font-medium hover:bg-[#efdaab]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Play Again</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right Roster & Leaderboard Column */}
      <div className="xl:col-span-4 space-y-4">
        <div className="bg-[#0d1117] border border-white/10 rounded-lg p-4 space-y-3">
          <h4 className="text-xs font-medium text-[#f0eee8]">Active Knight Squad</h4>
          <div className="space-y-2">
            {units
              .filter((u) => u.team === 'knight')
              .map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setSelectedUnitId(k.id)}
                  className={`w-full p-2.5 rounded-md border text-left flex items-center justify-between transition-colors ${
                    selectedUnitId === k.id
                      ? 'border-[#d0b27a] bg-[#d0b27a]/10'
                      : 'border-white/10 bg-[#080b10]'
                  }`}
                >
                  <div>
                    <div className="text-xs font-medium text-[#f0eee8]">
                      {k.name}{' '}
                      <span className="text-[10px] font-mono text-[#d0b27a]">({k.unitClass})</span>
                    </div>
                    <div className="text-[11px] font-mono text-[#939ba9]">
                      ATK {k.atk} · MOV {k.moveRange} · RNG {k.attackRange}
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs">
                    <div className="text-[#efdaab]">
                      {k.hp}/{k.maxHp} HP
                    </div>
                    <div className="text-[10px] text-[#939ba9]">{k.acted ? 'Acted' : 'Ready'}</div>
                  </div>
                </button>
              ))}
          </div>
        </div>

        <div className="bg-[#0d1117] border border-white/10 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-medium text-[#f0eee8] inline-flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-[#d0b27a]" />
              <span>Crusade Leaderboard</span>
            </h4>
            <span className="text-[10px] font-mono text-[#939ba9]">Top Runs</span>
          </div>
          {leaderboard.length === 0 ? (
            <p className="text-xs text-[#939ba9] py-4 text-center">
              Complete a campaign to record your tactical score.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {leaderboard.map((row, idx) => (
                <div
                  key={row.id}
                  className="px-2.5 py-2 rounded border border-white/10 bg-[#080b10] flex items-center justify-between text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[#d0b27a] mr-2">#{idx + 1}</span>
                    <span className="text-[#f0eee8]">{row.playerName}</span>
                    <span className="text-[10px] font-mono text-[#939ba9] ml-2">
                      {row.difficulty} · {row.outcome}
                    </span>
                  </div>
                  <span className="font-mono text-[#efdaab] font-medium">{row.score}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
