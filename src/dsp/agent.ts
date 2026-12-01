import { analyzeSignal } from './analyzer';
import { DEFAULT_TURKISH_FORMANTS } from './phonetics';
import { synthesizeUtterance } from './synthesizer';
import {
  AcousticSummary,
  AdaptationLogEntry,
  DevelopmentalStage,
  InteractionState,
  SAMPLE_RATE,
  SpeakerModel,
  SynthesisResult,
  SynthMode,
  TriggerSource,
} from './types';

export function createInitialSpeaker(): SpeakerModel {
  return {
    f0: 185,
    f0Range: 34,
    energy: 0.62,
    breathiness: 0.06,
    jitter: 0.005,
    shimmer: 0.03,
    harmonicTilt: 0.08,
    coarticulationMs: 36,
    learningRate: 0.045,
    formants: {
      a: [...DEFAULT_TURKISH_FORMANTS.a],
      e: [...DEFAULT_TURKISH_FORMANTS.e],
      ı: [...DEFAULT_TURKISH_FORMANTS.ı],
      i: [...DEFAULT_TURKISH_FORMANTS.i],
      o: [...DEFAULT_TURKISH_FORMANTS.o],
      ö: [...DEFAULT_TURKISH_FORMANTS.ö],
      u: [...DEFAULT_TURKISH_FORMANTS.u],
      ü: [...DEFAULT_TURKISH_FORMANTS.ü],
    },
  };
}

export function createInitialBrain(): InteractionState {
  return {
    attention: 0.52,
    energy: 0.56,
    arousal: 0.48,
    trust: 0.45,
    turns: 0,
    developmentalStage: 'Yeni Doğan (Keşif)',
    lastResponseReason: 'İlk uyanış merhabası için hazır.',
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function deriveStage(turns: number, trust: number): DevelopmentalStage {
  if (turns >= 8 && trust >= 0.72) return 'Erken Konuşma (Öz-Düzeltme)';
  if (turns >= 4 && trust >= 0.58) return 'Heceleme (Koartikülasyon)';
  if (turns >= 2) return 'Agulama (Vokal Uyum)';
  return 'Yeni Doğan (Keşif)';
}

/**
 * Selects a Turkish baby-agent response based on acoustic input analysis & InteractionBrain state.
 */
export function selectBabyAgentResponse(
  inputSummary: AcousticSummary | null,
  brain: InteractionState
): { text: string; reason: string } {
  if (!inputSummary || inputSummary.rms < 0.006) {
    return {
      text: 'Hmm... sessizlik var.',
      reason: 'Düşük RMS enerjisi: sessizlik algılandı.',
    };
  }

  const voiced = inputSummary.voicedRatio > 0.25 && inputSummary.f0 > 0;
  const highPitch = inputSummary.f0 >= 215;
  const highEnergy = inputSummary.rms >= 0.09;

  if (brain.turns <= 1) {
    return {
      text: 'Merhaba, sesini duydum.',
      reason: 'İlk etkileşim turu: temel tanıma yanıtı.',
    };
  }

  if (!voiced && inputSummary.spectralFlatness > 0.25) {
    return {
      text: 'Şşş, fısıltı gibi geliyor.',
      reason: `Yüksek spektral düzlük (${inputSummary.spectralFlatness.toFixed(2)}): ötümsüz/nefesli uyaran.`,
    };
  }

  if (highPitch && highEnergy) {
    return {
      text: 'Aaa! Ne kadar neşeli bir ses!',
      reason: `Yüksek F0 (${inputSummary.f0.toFixed(0)} Hz) ve yüksek enerji: uyarılma arttı.`,
    };
  }

  if (brain.trust >= 0.72) {
    const phrases = [
      'Ağaçlar rüzgârda güzel sallanıyor.',
      'Seni dikkatle dinliyorum, devam et.',
      'Kelimeleri birbirine bağlamayı öğreniyorum.',
    ];
    return {
      text: phrases[brain.turns % phrases.length],
      reason: `Yüksek güven (${Math.round(brain.trust * 100)}%): akıcı cümle denemesi.`,
    };
  }

  if (highPitch) {
    return {
      text: 'İii, ince bir perde duydum.',
      reason: `Yüksek perde uyarımı (${inputSummary.f0.toFixed(0)} Hz): ince ünlü uyumu.`,
    };
  }

  const midPhrases = [
    'Ba-ba, ma-ma... seni dinliyorum.',
    'Oyun oynayalım mı?',
    'Bu ses çok sıcak geliyor.',
  ];
  return {
    text: midPhrases[brain.turns % midPhrases.length],
    reason: `Dengeli akustik girdi (${inputSummary.f0.toFixed(0)} Hz): heceleme yanıtı.`,
  };
}

/**
 * Updates InteractionBrain internal states after hearing an external acoustic signal.
 */
export function updateBrainFromInput(
  prev: InteractionState,
  input: AcousticSummary
): InteractionState {
  const voiced = input.voicedRatio > 0.2 && input.f0 >= 65 && input.f0 <= 440;
  const nextTurns = prev.turns + 1;
  const normEnergy = clamp01(input.rms * 5.2);

  const attention = clamp01(voiced ? prev.attention + 0.11 : prev.attention * 0.94 + 0.03);
  const energy = clamp01(0.78 * prev.energy + 0.22 * normEnergy);
  const arousal = clamp01(
    0.82 * prev.arousal + 0.18 * (voiced ? Math.min(1, input.f0 / 300) : 0.35)
  );
  const trust = clamp01(voiced ? prev.trust + 0.065 : prev.trust + 0.015);

  return {
    attention,
    energy,
    arousal,
    trust,
    turns: nextTurns,
    developmentalStage: deriveStage(nextTurns, trust),
    lastResponseReason: prev.lastResponseReason,
  };
}

/**
 * SelfListener step: measures the agent's own synthesized WAV signal and gently updates
 * SpeakerModel F0 and energy toward the realized acoustic output (EMA adaptation).
 */
export function applySelfListeningAdaptation(
  speaker: SpeakerModel,
  selfSummary: AcousticSummary,
  inputSummary: AcousticSummary | null
): SpeakerModel {
  const alpha = Math.max(0.01, Math.min(0.25, speaker.learningRate));
  let nextF0 = speaker.f0;

  if (selfSummary.voicedRatio > 0.15 && selfSummary.f0 >= 65 && selfSummary.f0 <= 440) {
    // Self-consistency EMA + slight social pitch entrainment if external speaker was voiced
    const selfTarget = selfSummary.f0;
    nextF0 = (1 - alpha) * speaker.f0 + alpha * selfTarget;

    if (inputSummary && inputSummary.voicedRatio > 0.25 && inputSummary.f0 >= 75 && inputSummary.f0 <= 380) {
      const socialPull = alpha * 0.35;
      nextF0 = (1 - socialPull) * nextF0 + socialPull * inputSummary.f0;
    }
  }

  const measuredNormEnergy = Math.max(0.25, Math.min(0.95, selfSummary.rms * 2.2));
  const nextEnergy = (1 - alpha) * speaker.energy + alpha * measuredNormEnergy;

  return {
    ...speaker,
    f0: Math.round(nextF0 * 10) / 10,
    energy: Math.round(nextEnergy * 1000) / 1000,
  };
}

/**
 * Runs a complete closed-loop cycle:
 * (Optional Input Analysis -> Brain Update -> Response Selection) -> Synthesis -> SelfListener -> Speaker Update.
 */
export function executeAgentTurn(params: {
  speaker: SpeakerModel;
  brain: InteractionState;
  mode: SynthMode;
  triggerSource: TriggerSource;
  inputLabel: string;
  inputSamples?: Float32Array | null;
  explicitText?: string;
}): {
  nextSpeaker: SpeakerModel;
  nextBrain: InteractionState;
  synthesis: SynthesisResult;
  inputSummary: AcousticSummary | null;
  selfSummary: AcousticSummary;
  logEntry: AdaptationLogEntry;
} {
  const { speaker, brain, mode, triggerSource, inputLabel, inputSamples, explicitText } = params;

  const inputSummary = inputSamples && inputSamples.length > 0 ? analyzeSignal(inputSamples, SAMPLE_RATE) : null;

  let updatedBrain: InteractionState = inputSummary
    ? updateBrainFromInput(brain, inputSummary)
    : {
        ...brain,
        turns: brain.turns + 1,
        trust: clamp01(brain.trust + 0.03),
        developmentalStage: deriveStage(brain.turns + 1, clamp01(brain.trust + 0.03)),
      };

  let responseText = explicitText?.trim() ?? '';
  let reason = 'Doğrudan kullanıcı metni sentezlendi.';
  if (!responseText) {
    const selected = selectBabyAgentResponse(inputSummary, updatedBrain);
    responseText = selected.text;
    reason = selected.reason;
  }

  updatedBrain = {
    ...updatedBrain,
    lastResponseReason: reason,
  };

  const synthesis = synthesizeUtterance(responseText, speaker, updatedBrain, mode, SAMPLE_RATE);
  const selfSummary = analyzeSignal(synthesis.samples, SAMPLE_RATE);
  const nextSpeaker = applySelfListeningAdaptation(speaker, selfSummary, inputSummary);

  const now = new Date();
  const timestamp = now.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const logEntry: AdaptationLogEntry = {
    id: `turn-${updatedBrain.turns}-${now.getTime()}`,
    turn: updatedBrain.turns,
    timestamp,
    triggerSource,
    inputLabel,
    responseText,
    mode,
    inputSummary,
    selfSummary,
    prevF0: speaker.f0,
    newF0: nextSpeaker.f0,
    prevEnergy: speaker.energy,
    newEnergy: nextSpeaker.energy,
    brainSnapshot: updatedBrain,
    samples: synthesis.samples,
  };

  return {
    nextSpeaker,
    nextBrain: updatedBrain,
    synthesis,
    inputSummary,
    selfSummary,
    logEntry,
  };
}

/**
 * Calibrates SpeakerModel from an external reference audio buffer (mirrors Python Analyzer.reference()).
 */
export function calibrateSpeakerFromReference(
  speaker: SpeakerModel,
  samples: Float32Array,
  fs: number = SAMPLE_RATE
): { calibratedSpeaker: SpeakerModel; summary: AcousticSummary } {
  const summary = analyzeSignal(samples, fs);
  const calibratedF0 = summary.f0 >= 65 && summary.f0 <= 420 ? Math.round(summary.f0 * 10) / 10 : speaker.f0;
  const calibratedEnergy = Math.max(0.3, Math.min(0.95, Math.round(summary.rms * 2.4 * 1000) / 1000));

  return {
    calibratedSpeaker: {
      ...speaker,
      f0: calibratedF0,
      energy: calibratedEnergy,
      breathiness: Math.max(0.02, Math.min(0.22, Math.round(summary.spectralFlatness * 0.45 * 1000) / 1000)),
    },
    summary,
  };
}

/**
 * Generates deterministic synthetic acoustic stimuli so the closed-loop agent can be tested
 * reliably without a hardware microphone.
 */
export type StimulusPresetId = 'adult_calm' | 'high_pitch_joy' | 'whisper_breath';

export function generateSyntheticStimulus(
  preset: StimulusPresetId,
  fs: number = SAMPLE_RATE
): { label: string; samples: Float32Array } {
  const dur = 0.65;
  const n = Math.round(dur * fs);
  const out = new Float32Array(n);

  let seed = preset === 'adult_calm' ? 11 : preset === 'high_pitch_joy' ? 23 : 37;
  const rand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };

  if (preset === 'whisper_breath') {
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const env = Math.sin((Math.PI * i) / (n - 1));
      const raw = rand() * 2;
      lp = 0.65 * lp + 0.35 * raw;
      out[i] = (raw - lp * 0.6) * 0.14 * env;
    }
    return { label: 'Sentetik Uyaran: Fısıltılı Nefes (Ötümsüz)', samples: out };
  }

  const baseF0 = preset === 'adult_calm' ? 128 : 265;
  const amp = preset === 'adult_calm' ? 0.28 : 0.42;
  const label =
    preset === 'adult_calm'
      ? 'Sentetik Uyaran: Sakin Yetişkin (128 Hz)'
      : 'Sentetik Uyaran: Neşeli Yüksek Perde (265 Hz)';

  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / Math.max(1, n - 1);
    const f0 = baseF0 * (1 + 0.06 * Math.sin(Math.PI * t));
    phase += (2 * Math.PI * f0) / fs;
    const env = Math.pow(Math.sin(Math.PI * t), 0.35);
    let sig = 0;
    for (let k = 1; k <= 8; k++) {
      sig += (1 / (k * k)) * Math.sin(k * phase);
    }
    out[i] = sig * amp * env;
  }

  return { label, samples: out };
}
