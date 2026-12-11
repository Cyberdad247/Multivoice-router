import React, { useState } from 'react';
import { 
  MoodDescriptor, 
  MoodPitch, 
  MoodTempo, 
  MoodCadence, 
  MoodEnergy, 
  MoodInflection, 
  Persona 
} from '../types/persona';
import { PRESET_MOODS, DEFAULT_MOOD } from '../constants/moods';
import { 
  Sparkles, 
  Zap, 
  Crown, 
  Shield, 
  BookOpen, 
  Flame, 
  Eye, 
  Award, 
  SlidersHorizontal, 
  Activity, 
  Volume2, 
  ChevronRight, 
  Check, 
  RefreshCw,
  Waves
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { cn } from '../lib/utils';
import { voicePreviewService } from '../services/voice-preview-service';
import { toast } from 'sonner';

interface MoodSelectorProps {
  currentMood?: MoodDescriptor;
  persona: Persona;
  onMoodChange: (newMood: MoodDescriptor) => void;
  variant?: 'pill' | 'button' | 'compact' | 'card';
  disabled?: boolean;
  className?: string;
  isLiveSession?: boolean;
}

const MOOD_ICONS: Record<string, React.ElementType> = {
  Crown,
  Zap,
  Sparkles,
  Shield,
  BookOpen,
  Flame,
  Eye,
  Award
};

const PITCH_OPTIONS: { value: MoodPitch; label: string; desc: string }[] = [
  { value: 'deep', label: 'Deep (-2)', desc: 'Heavy baritone/bass resonance' },
  { value: 'low', label: 'Low (-1)', desc: 'Grounded, solemn lower register' },
  { value: 'neutral', label: 'Neutral (0)', desc: 'Natural balanced pitch' },
  { value: 'elevated', label: 'Elevated (+1)', desc: 'High energy, bright tone' },
  { value: 'high', label: 'High (+2)', desc: 'Piercing, playful upper register' }
];

const TEMPO_OPTIONS: { value: MoodTempo; label: string; desc: string }[] = [
  { value: 'very slow', label: 'Very Slow (0.75x)', desc: 'Monumental weight, vast pauses' },
  { value: 'slow', label: 'Slow (0.85x)', desc: 'Deliberate, meditative cadence' },
  { value: 'measured', label: 'Measured (1.0x)', desc: 'Commanding, clear rhythm' },
  { value: 'normal', label: 'Normal (1.1x)', desc: 'Conversational baseline' },
  { value: 'brisk', label: 'Brisk (1.25x)', desc: 'Kinetic, fast-paced delivery' },
  { value: 'rapid', label: 'Rapid (1.4x)', desc: 'Staccato, urgent stream' }
];

const CADENCE_OPTIONS: { value: MoodCadence; label: string }[] = [
  { value: 'solemn', label: 'Solemn' },
  { value: 'architectural', label: 'Architectural' },
  { value: 'staccato', label: 'Staccato' },
  { value: 'lyrical', label: 'Lyrical' },
  { value: 'flowing', label: 'Flowing' },
  { value: 'bouncy', label: 'Bouncy' },
  { value: 'commanding', label: 'Commanding' }
];

const ENERGY_OPTIONS: { value: MoodEnergy; label: string }[] = [
  { value: 'subdued', label: 'Subdued' },
  { value: 'calm', label: 'Calm' },
  { value: 'focused', label: 'Focused' },
  { value: 'vibrant', label: 'Vibrant' },
  { value: 'intense', label: 'Intense' },
  { value: 'feverish', label: 'Feverish' }
];

const INFLECTION_OPTIONS: { value: MoodInflection; label: string }[] = [
  { value: 'formal', label: 'Formal' },
  { value: 'inquisitive', label: 'Inquisitive' },
  { value: 'commanding', label: 'Commanding' },
  { value: 'cynical', label: 'Cynical' },
  { value: 'poetic', label: 'Poetic' },
  { value: 'warm', label: 'Warm' }
];

export function MoodSelector({
  currentMood,
  persona,
  onMoodChange,
  variant = 'pill',
  disabled = false,
  className,
  isLiveSession = false
}: MoodSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'presets' | 'custom'>('presets');
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);

  const effectiveMood = currentMood || persona.mood || persona.attributes?.mood || DEFAULT_MOOD;
  const [customMoodDraft, setCustomMoodDraft] = useState<MoodDescriptor>({
    ...effectiveMood,
    id: `custom-${Date.now()}`
  });

  const IconComponent = effectiveMood.icon && MOOD_ICONS[effectiveMood.icon] 
    ? MOOD_ICONS[effectiveMood.icon] 
    : Sparkles;

  const handleSelectPreset = (preset: MoodDescriptor) => {
    onMoodChange(preset);
    setCustomMoodDraft({ ...preset });
    setIsOpen(false);
  };

  const handleApplyCustomMood = () => {
    onMoodChange(customMoodDraft);
    setIsOpen(false);
    toast.success(`Custom prosody applied: "${customMoodDraft.label}"`);
  };

  const handleAuditionSample = async (moodToAudition: MoodDescriptor) => {
    try {
      setIsPreviewPlaying(true);
      const testPersona: Persona = {
        ...persona,
        mood: moodToAudition
      };
      await voicePreviewService.playPreview(
        testPersona, 
        `This is ${persona.name} speaking in ${moodToAudition.label} mode. Listen to my tone, pitch, and prosody.`
      );
    } catch (e: any) {
      toast.error('Preview failed: ' + (e?.message || 'Check Gemini API Key'));
    } finally {
      setIsPreviewPlaying(false);
    }
  };

  return (
    <>
      {/* Trigger Variants */}
      {variant === 'pill' && (
        <button
          type="button"
          onClick={() => !disabled && setIsOpen(true)}
          disabled={disabled}
          title="Click to adjust tone and vocal prosody"
          className={cn(
            "group inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-mono transition-all border",
            "bg-[#080d14]/90 hover:bg-[#0c131d] border-zinc-700/60 hover:border-[#dfc486]/50 shadow-sm",
            isLiveSession && "ring-1 ring-emerald-500/30",
            disabled && "opacity-50 cursor-not-allowed",
            className
          )}
        >
          <span 
            className="w-2 h-2 rounded-full animate-pulse shrink-0" 
            style={{ backgroundColor: effectiveMood.badgeColor || '#dfc486' }} 
          />
          <span className="text-zinc-400 font-sans text-[11px] group-hover:text-zinc-200 flex items-center gap-1">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Mood:</span>
            <strong className="text-zinc-200 font-medium">{effectiveMood.label}</strong>
          </span>
          <span className="text-[10px] text-zinc-500 border-l border-zinc-800 pl-1.5 hidden sm:inline">
            {effectiveMood.prosody.pitch}/{effectiveMood.prosody.tempo}
          </span>
          <SlidersHorizontal className="w-3 h-3 text-zinc-400 group-hover:text-[#dfc486] transition-colors ml-0.5" />
        </button>
      )}

      {variant === 'button' && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => !disabled && setIsOpen(true)}
          disabled={disabled}
          className={cn(
            "h-8 gap-1.5 font-mono text-xs border-zinc-700 hover:border-[#dfc486]/50 bg-black/40",
            className
          )}
        >
          <IconComponent className="w-3.5 h-3.5" style={{ color: effectiveMood.badgeColor || '#dfc486' }} />
          <span>{effectiveMood.label}</span>
          <SlidersHorizontal className="w-3 h-3 text-zinc-400 ml-1" />
        </Button>
      )}

      {variant === 'compact' && (
        <button
          type="button"
          onClick={() => !disabled && setIsOpen(true)}
          disabled={disabled}
          className={cn(
            "flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono border transition-all",
            "bg-black/40 hover:bg-black/60 border-zinc-800 hover:border-zinc-700 text-zinc-300",
            className
          )}
        >
          <span 
            className="w-1.5 h-1.5 rounded-full" 
            style={{ backgroundColor: effectiveMood.badgeColor || '#dfc486' }} 
          />
          <span className="truncate max-w-[100px]">{effectiveMood.label}</span>
        </button>
      )}

      {variant === 'card' && (
        <div 
          onClick={() => !disabled && setIsOpen(true)}
          className={cn(
            "p-3 rounded-lg border border-zinc-800/80 bg-black/40 hover:border-[#dfc486]/40 transition-all cursor-pointer group",
            className
          )}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-1.5">
              <IconComponent className="w-3.5 h-3.5" style={{ color: effectiveMood.badgeColor || '#dfc486' }} />
              <span className="text-xs font-semibold text-zinc-200">{effectiveMood.label}</span>
            </div>
            <Badge variant="outline" className="text-[9px] px-1.5 py-0 font-mono border-zinc-700">
              {effectiveMood.prosody.pitch} • {effectiveMood.prosody.tempo}
            </Badge>
          </div>
          <p className="text-[11px] text-zinc-400 line-clamp-1">{effectiveMood.tone}</p>
        </div>
      )}

      {/* Full Modal Tuner */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-xl bg-[#090d14] border border-[#dfc486]/30 text-zinc-100 shadow-2xl p-6 overflow-hidden">
          <DialogHeader className="pb-3 border-b border-zinc-800">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div 
                  className="w-8 h-8 rounded-lg flex items-center justify-center border shadow-xs"
                  style={{ 
                    backgroundColor: `${effectiveMood.badgeColor || '#dfc486'}15`,
                    borderColor: `${effectiveMood.badgeColor || '#dfc486'}40`
                  }}
                >
                  <IconComponent className="w-4 h-4" style={{ color: effectiveMood.badgeColor || '#dfc486' }} />
                </div>
                <div>
                  <DialogTitle className="text-base font-semibold text-zinc-100 flex items-center gap-2">
                    <span>Mood & Prosody Matrix</span>
                    {isLiveSession && (
                      <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/40 text-[10px] font-mono animate-pulse">
                        LIVE LINKED
                      </Badge>
                    )}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-zinc-400 font-mono">
                    Adjusts {persona.name}'s emotional tone, pitch, cadence, and vocal prosody in real time.
                  </DialogDescription>
                </div>
              </div>

              {/* Tab Toggle */}
              <div className="flex items-center rounded-lg bg-zinc-900/90 p-0.5 border border-zinc-800 text-xs font-mono">
                <button
                  type="button"
                  onClick={() => setActiveTab('presets')}
                  className={cn(
                    "px-2.5 py-1 rounded transition-colors",
                    activeTab === 'presets' ? "bg-[#dfc486] text-black font-semibold shadow-xs" : "text-zinc-400 hover:text-zinc-200"
                  )}
                >
                  Presets ({PRESET_MOODS.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('custom')}
                  className={cn(
                    "px-2.5 py-1 rounded transition-colors",
                    activeTab === 'custom' ? "bg-[#dfc486] text-black font-semibold shadow-xs" : "text-zinc-400 hover:text-zinc-200"
                  )}
                >
                  Custom Phonation
                </button>
              </div>
            </div>
          </DialogHeader>

          {/* Active Status Ribbon */}
          <div className="my-2 p-2.5 rounded-lg bg-black/50 border border-zinc-800/80 flex items-center justify-between text-xs font-mono">
            <div className="flex items-center gap-2">
              <Waves className="w-3.5 h-3.5 text-[#dfc486]" />
              <span className="text-zinc-400">Current Vocal Demeanor:</span>
              <strong className="text-zinc-100">{effectiveMood.label}</strong>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-zinc-400">
                P: {effectiveMood.prosody.pitch} • T: {effectiveMood.prosody.tempo} • C: {effectiveMood.prosody.cadence}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleAuditionSample(effectiveMood)}
                disabled={isPreviewPlaying}
                className="h-6 text-[10px] px-2 text-[#dfc486] hover:bg-[#dfc486]/10"
              >
                <Volume2 className="w-3 h-3 mr-1" />
                Audition
              </Button>
            </div>
          </div>

          {activeTab === 'presets' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1 py-1">
              {PRESET_MOODS.map((preset) => {
                const isSelected = effectiveMood.id === preset.id;
                const PresetIcon = preset.icon && MOOD_ICONS[preset.icon] ? MOOD_ICONS[preset.icon] : Sparkles;

                return (
                  <div
                    key={preset.id}
                    onClick={() => handleSelectPreset(preset)}
                    className={cn(
                      "p-3 rounded-lg border text-left cursor-pointer transition-all relative flex flex-col justify-between group",
                      isSelected
                        ? "bg-[#111926] border-[#dfc486] shadow-md ring-1 ring-[#dfc486]/50"
                        : "bg-zinc-950/60 hover:bg-zinc-900 border-zinc-800/90 hover:border-zinc-700"
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1.5">
                        <div className="flex items-center gap-2">
                          <PresetIcon className="w-4 h-4 shrink-0" style={{ color: preset.badgeColor || '#dfc486' }} />
                          <span className="font-semibold text-xs text-zinc-100 group-hover:text-[#dfc486] transition-colors">
                            {preset.label}
                          </span>
                        </div>
                        {isSelected && (
                          <span className="flex items-center gap-1 text-[10px] font-mono text-[#dfc486]">
                            <Check className="w-3 h-3" />
                            Active
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed mb-2 font-sans">
                        {preset.tone}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-zinc-800/60 flex items-center justify-between text-[10px] font-mono text-zinc-400">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1 py-0.5 rounded bg-zinc-900 border border-zinc-800">
                          {preset.prosody.pitch}
                        </span>
                        <span className="px-1 py-0.5 rounded bg-zinc-900 border border-zinc-800">
                          {preset.prosody.tempo}
                        </span>
                      </div>
                      <span className="text-zinc-400 group-hover:text-zinc-200">
                        {preset.prosody.cadence}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Custom Phonation Tuner */
            <div className="space-y-4 max-h-[400px] overflow-y-auto pr-1 py-1 font-sans">
              <div className="space-y-1.5">
                <Label className="text-xs font-mono text-zinc-300">Mood Descriptor Label</Label>
                <input
                  type="text"
                  value={customMoodDraft.label}
                  onChange={(e) => setCustomMoodDraft({ ...customMoodDraft, label: e.target.value })}
                  placeholder="e.g. Sovereign Resonant Command"
                  className="w-full px-3 py-1.5 text-xs rounded-md bg-zinc-900 border border-zinc-700 text-zinc-100 focus:outline-none focus:border-[#dfc486]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-mono text-zinc-300">Tonal Demeanor & Persona Tone</Label>
                <input
                  type="text"
                  value={customMoodDraft.tone}
                  onChange={(e) => setCustomMoodDraft({ ...customMoodDraft, tone: e.target.value })}
                  placeholder="e.g. Authoritative, commanding, deep resonance"
                  className="w-full px-3 py-1.5 text-xs rounded-md bg-zinc-900 border border-zinc-700 text-zinc-100 focus:outline-none focus:border-[#dfc486]"
                />
              </div>

              {/* 5 Prosody Parameters Grid */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                {/* Pitch */}
                <div className="space-y-1">
                  <Label className="text-[11px] font-mono text-zinc-400">Pitch Modulation</Label>
                  <select
                    value={customMoodDraft.prosody.pitch}
                    onChange={(e) => setCustomMoodDraft({
                      ...customMoodDraft,
                      prosody: { ...customMoodDraft.prosody, pitch: e.target.value as MoodPitch }
                    })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-md bg-zinc-900 border border-zinc-700 text-zinc-200"
                  >
                    {PITCH_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* Tempo */}
                <div className="space-y-1">
                  <Label className="text-[11px] font-mono text-zinc-400">Speech Rate / Tempo</Label>
                  <select
                    value={customMoodDraft.prosody.tempo}
                    onChange={(e) => setCustomMoodDraft({
                      ...customMoodDraft,
                      prosody: { ...customMoodDraft.prosody, tempo: e.target.value as MoodTempo }
                    })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-md bg-zinc-900 border border-zinc-700 text-zinc-200"
                  >
                    {TEMPO_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* Cadence */}
                <div className="space-y-1">
                  <Label className="text-[11px] font-mono text-zinc-400">Phonation Cadence</Label>
                  <select
                    value={customMoodDraft.prosody.cadence}
                    onChange={(e) => setCustomMoodDraft({
                      ...customMoodDraft,
                      prosody: { ...customMoodDraft.prosody, cadence: e.target.value as MoodCadence }
                    })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-md bg-zinc-900 border border-zinc-700 text-zinc-200"
                  >
                    {CADENCE_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* Energy */}
                <div className="space-y-1">
                  <Label className="text-[11px] font-mono text-zinc-400">Vocal Energy</Label>
                  <select
                    value={customMoodDraft.prosody.energy}
                    onChange={(e) => setCustomMoodDraft({
                      ...customMoodDraft,
                      prosody: { ...customMoodDraft.prosody, energy: e.target.value as MoodEnergy }
                    })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-md bg-zinc-900 border border-zinc-700 text-zinc-200"
                  >
                    {ENERGY_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Inflection */}
              <div className="space-y-1">
                <Label className="text-[11px] font-mono text-zinc-400">Emotional Inflection</Label>
                <div className="flex flex-wrap gap-1.5">
                  {INFLECTION_OPTIONS.map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setCustomMoodDraft({
                        ...customMoodDraft,
                        prosody: { ...customMoodDraft.prosody, inflection: opt.value }
                      })}
                      className={cn(
                        "px-2.5 py-1 rounded text-xs font-mono border transition-all",
                        customMoodDraft.prosody.inflection === opt.value
                          ? "bg-[#dfc486] text-black border-[#dfc486] font-semibold"
                          : "bg-zinc-900 text-zinc-400 border-zinc-700 hover:text-zinc-200"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Prosody Prompt Directive */}
              <div className="space-y-1.5">
                <Label className="text-xs font-mono text-zinc-300">Vocal Prosody Directive (Gemini Live System Prompt)</Label>
                <Textarea
                  value={customMoodDraft.prosodyDirective}
                  onChange={(e) => setCustomMoodDraft({ ...customMoodDraft, prosodyDirective: e.target.value })}
                  rows={3}
                  placeholder="Explicit instruction describing how the persona modulates phonation, pauses, breath, and cadence..."
                  className="text-xs font-mono bg-zinc-900 border-zinc-700 text-zinc-200 leading-relaxed"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleAuditionSample(customMoodDraft)}
                  disabled={isPreviewPlaying}
                  className="font-mono text-xs border-zinc-700 text-[#dfc486]"
                >
                  <Volume2 className="w-3.5 h-3.5 mr-1.5" />
                  Audition Custom Prosody
                </Button>

                <Button
                  type="button"
                  size="sm"
                  onClick={handleApplyCustomMood}
                  className="bg-[#dfc486] text-[#080d14] font-semibold text-xs hover:bg-[#ebd296]"
                >
                  Apply Custom Prosody
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
