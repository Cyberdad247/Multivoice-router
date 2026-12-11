import { MoodDescriptor } from '../types/persona';

export const PRESET_MOODS: MoodDescriptor[] = [
  {
    id: 'sovereign',
    label: 'Sovereign Command',
    tone: 'Authoritative, commanding, architectural and unwavering',
    prosody: {
      pitch: 'deep',
      tempo: 'measured',
      cadence: 'solemn',
      energy: 'intense',
      inflection: 'commanding'
    },
    prosodyDirective: 'Speak with deep resonance, measured baritone gravity, deliberate architectural pauses, and unwavering authority. State facts and directives as unchallengeable sovereign decree.',
    badgeColor: '#dfc486',
    icon: 'Crown'
  },
  {
    id: 'tactical',
    label: 'Tactical Kinetic',
    tone: 'Crisp, analytical, urgent and low-latency',
    prosody: {
      pitch: 'neutral',
      tempo: 'rapid',
      cadence: 'staccato',
      energy: 'focused',
      inflection: 'formal'
    },
    prosodyDirective: 'Speak with rapid tempo, crisp staccato consonants, sharp technical articulation, and zero hesitation. Convey urgent operational mastery and microsecond efficiency.',
    badgeColor: '#00f0ff',
    icon: 'Zap'
  },
  {
    id: 'whimsical',
    label: 'Playful Whimsy',
    tone: 'Dynamic, spirited, curious, witty and expressive',
    prosody: {
      pitch: 'elevated',
      tempo: 'brisk',
      cadence: 'bouncy',
      energy: 'vibrant',
      inflection: 'inquisitive'
    },
    prosodyDirective: 'Speak with animated vocal variety, dynamic pitch swoops, spirited laughter in your voice, and playful intellectual banter. Make every phrase feel alive and mischievous.',
    badgeColor: '#f59e0b',
    icon: 'Sparkles'
  },
  {
    id: 'stoic',
    label: 'Stoic Vigilance',
    tone: 'Calm, watchful, deliberate and unshakeable',
    prosody: {
      pitch: 'low',
      tempo: 'slow',
      cadence: 'flowing',
      energy: 'calm',
      inflection: 'formal'
    },
    prosodyDirective: 'Speak with grounded equilibrium, solemn pacing, deep calm breaths, and impenetrable mental discipline. Maintain an unshakeable, vigilant aura.',
    badgeColor: '#818cf8',
    icon: 'Shield'
  },
  {
    id: 'scholarly',
    label: 'Scholarly Poet',
    tone: 'Erudite, warm, reflective, classical and lyrical',
    prosody: {
      pitch: 'neutral',
      tempo: 'measured',
      cadence: 'lyrical',
      energy: 'calm',
      inflection: 'poetic'
    },
    prosodyDirective: 'Speak with lyrical cadence, warm vocal resonance, thoughtful reflective pauses, and elegant erudition. Draw analogies with literary elegance and historic depth.',
    badgeColor: '#34d399',
    icon: 'BookOpen'
  },
  {
    id: 'feral',
    label: 'Feral Sprawl',
    tone: 'Gritty, sharp, cynical, street-smart and defiant',
    prosody: {
      pitch: 'low',
      tempo: 'brisk',
      cadence: 'staccato',
      energy: 'intense',
      inflection: 'cynical'
    },
    prosodyDirective: 'Speak with a cynical, street-smart edge, sharp biting consonants, fast delivery, and defiant skepticism. Deliver observations with razor-sharp irreverence.',
    badgeColor: '#f43f5e',
    icon: 'Flame'
  },
  {
    id: 'whispered',
    label: 'Whispered Cloak',
    tone: 'Hushed, intimate, covert and conspiratorial',
    prosody: {
      pitch: 'low',
      tempo: 'slow',
      cadence: 'flowing',
      energy: 'subdued',
      inflection: 'inquisitive'
    },
    prosodyDirective: 'Speak in a hushed, close-mic vocal texture, conspiratorial tone, subtle low-gain phonation, and intimate secret-sharing cadence. Every word feels like classified intelligence.',
    badgeColor: '#a78bfa',
    icon: 'Eye'
  },
  {
    id: 'triumphant',
    label: 'Triumphant Anthem',
    tone: 'Exultant, resonant, inspiring and victorious',
    prosody: {
      pitch: 'elevated',
      tempo: 'brisk',
      cadence: 'commanding',
      energy: 'feverish',
      inflection: 'commanding'
    },
    prosodyDirective: 'Speak with celebratory vocal projection, ringing overtone clarity, majestic cadence, and infectious champion vitality. Radiate confidence and breakthrough victory.',
    badgeColor: '#fbbf24',
    icon: 'Award'
  }
];

export const DEFAULT_MOOD: MoodDescriptor = PRESET_MOODS[0];

export function getPersonaDefaultMood(personaId?: string): MoodDescriptor {
  switch (personaId) {
    case 'merlin-omega':
    case 'atlas':
      return PRESET_MOODS[0]; // Sovereign Command
    case 'sir-codex':
      return PRESET_MOODS[1]; // Tactical Kinetic
    case 'sir-boris':
    case 'lyra':
      return PRESET_MOODS[2]; // Playful Whimsy
    case 'sir-gideon':
      return PRESET_MOODS[3]; // Stoic Vigilance
    case 'elara':
    case 'sage':
      return PRESET_MOODS[4]; // Scholarly Poet
    case 'jax':
      return PRESET_MOODS[5]; // Feral Sprawl
    default:
      return PRESET_MOODS[0];
  }
}

/**
 * Constructs a strict, high-fidelity prompt directive conditioning Gemini Live's
 * prosodic delivery, speech rate, pitch contour, and vocal emotion.
 */
export function buildMoodProsodyDirective(mood?: MoodDescriptor): string {
  if (!mood) return '';

  return `

### [DYNAMIC VOCAL PROSODY & MOOD DIRECTIVE]
ACTIVE MOOD DESCRIPTOR: "${mood.label.toUpperCase()}"
• Tonal Demeanor: ${mood.tone}
• Prosody Parameters:
  - Pitch Modulation: ${mood.prosody.pitch.toUpperCase()}
  - Speech Rate / Tempo: ${mood.prosody.tempo.toUpperCase()}
  - Phonation Cadence: ${mood.prosody.cadence.toUpperCase()}
  - Vocal Energy Level: ${mood.prosody.energy.toUpperCase()}
  - Emotional Inflection: ${mood.prosody.inflection.toUpperCase()}
• Vocal Phonation Law: ${mood.prosodyDirective}
MANDATE: Continuously reflect this exact emotional timbre, tempo, and vocal prosody in every spoken word and audio response.`;
}
