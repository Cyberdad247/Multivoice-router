import React, { useState } from 'react';
import { Box, Swords } from 'lucide-react';
import { Persona } from '../../types/persona';
import { ThreeKnightArmory } from './ThreeKnightArmory';
import { CrusadeTacticsGame } from './CrusadeTacticsGame';

interface ArmoryAndGameViewProps {
  selectedPersona: Persona;
  isAuthenticated: boolean;
}

export function ArmoryAndGameView({
  selectedPersona,
  isAuthenticated,
}: ArmoryAndGameViewProps) {
  const [mode, setMode] = useState<'armory' | 'game'>('armory');

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#d0b27a]">
            Camelot AI Suite · Spatial & Interactive Forge
          </p>
          <h2 className="font-serif text-2xl font-medium text-[#f0eee8] mt-1">
            3D Knight Armory & Crusade Tactics
          </h2>
          <p className="text-xs text-[#939ba9] mt-1">
            Inspect forged metallic relics in real-time Three.js WebGL or command your Knights in the 2D tactical grid arena.
          </p>
        </div>

        <div className="flex items-center gap-1 border border-white/10 rounded-md p-1 bg-[#0d1117]">
          <button
            type="button"
            onClick={() => setMode('armory')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
              mode === 'armory'
                ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                : 'text-[#939ba9] hover:text-[#f0eee8]'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>3D Knight Armory</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('game')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
              mode === 'game'
                ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                : 'text-[#939ba9] hover:text-[#f0eee8]'
            }`}
          >
            <Swords className="w-3.5 h-3.5" />
            <span>Crusade Tactics 2D</span>
          </button>
        </div>
      </div>

      {mode === 'armory' ? (
        <ThreeKnightArmory />
      ) : (
        <CrusadeTacticsGame
          selectedPersona={selectedPersona}
          isAuthenticated={isAuthenticated}
        />
      )}
    </div>
  );
}
