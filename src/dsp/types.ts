export const SAMPLE_RATE = 22050;
export const FRAME_SIZE = 1024;
export const HOP_SIZE = 256;
export const MAX_HARMONICS = 72;

export type VowelKey = 'a' | 'e' | 'ı' | 'i' | 'o' | 'ö' | 'u' | 'ü';

export type FormantTriple = [number, number, number];

export type SynthMode = 'optimized' | 'prototype';

export type PhonemeCategory =
  | 'vowel'
  | 'voiced_stop'
  | 'voiceless_stop'
  | 'voiced_fricative'
  | 'voiceless_fricative'
  | 'nasal'
  | 'liquid'
  | 'glide'
  | 'soft_g'
  | 'pause';

export interface SpeakerModel {
  f0: number;
  f0Range: number;
  energy: number;
  breathiness: number;
  jitter: number;
  shimmer: number;
  harmonicTilt: number;
  coarticulationMs: number;
  learningRate: number;
  formants: Record<VowelKey, FormantTriple>;
}

export type DevelopmentalStage =
  | 'Yeni Doğan (Keşif)'
  | 'Agulama (Vokal Uyum)'
  | 'Heceleme (Koartikülasyon)'
  | 'Erken Konuşma (Öz-Düzeltme)';

export interface InteractionState {
  attention: number;
  energy: number;
  arousal: number;
  trust: number;
  turns: number;
  developmentalStage: DevelopmentalStage;
  lastResponseReason: string;
}

export interface PhonemeEvent {
  symbol: string;
  rawChar: string;
  category: PhonemeCategory;
  startSec: number;
  endSec: number;
  durationSec: number;
  f1: number;
  f2: number;
  f3: number;
  f0Start: number;
  f0End: number;
  voiced: boolean;
  note: string;
}

export interface FrameAnalysis {
  timeSec: number;
  f0: number;
  rms: number;
  spectralCentroid: number;
  spectralFlatness: number;
  zcr: number;
  voiced: boolean;
  f1: number;
  f2: number;
  f3: number;
}

export interface AcousticSummary {
  f0: number;
  f0Min: number;
  f0Max: number;
  rms: number;
  spectralCentroid: number;
  spectralFlatness: number;
  zcr: number;
  voicedRatio: number;
  jitter: number;
  shimmer: number;
  estimatedFormants: FormantTriple;
  durationSec: number;
  frameCount: number;
  frames: FrameAnalysis[];
}

export interface SynthesisResult {
  samples: Float32Array;
  sampleRate: number;
  mode: SynthMode;
  text: string;
  phonemes: PhonemeEvent[];
  f0Contour: Float32Array;
  formantTrajectory: {
    f1: Float32Array;
    f2: Float32Array;
    f3: Float32Array;
  };
  energyContour: Float32Array;
  harmonicSpectrum: number[];
  durationSec: number;
  /** Ratio [0..1] measuring absence of abrupt zero-amplitude inter-phoneme drops inside voiced words */
  transitionContinuityScore: number;
}

export type TriggerSource = 'manual' | 'mic' | 'stimulus' | 'reference';

export interface AdaptationLogEntry {
  id: string;
  turn: number;
  timestamp: string;
  triggerSource: TriggerSource;
  inputLabel: string;
  responseText: string;
  mode: SynthMode;
  inputSummary: AcousticSummary | null;
  selfSummary: AcousticSummary;
  prevF0: number;
  newF0: number;
  prevEnergy: number;
  newEnergy: number;
  brainSnapshot: InteractionState;
  samples: Float32Array;
}
