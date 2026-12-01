import {
  DEFAULT_TURKISH_FORMANTS,
  normalizeTurkishText,
  planTurkishPhonemes,
  PlannedUnit,
  resolveBaseVowel,
} from './phonetics';
import {
  InteractionState,
  MAX_HARMONICS,
  PhonemeEvent,
  SAMPLE_RATE,
  SpeakerModel,
  SynthesisResult,
  SynthMode,
} from './types';

function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function boxMuller(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Computes transition continuity score [0..1] across interior phoneme boundaries
 * (excluding pauses and voiceless stops where brief closure is phonetically natural).
 */
export function computeTransitionContinuity(samples: Float32Array, events: PhonemeEvent[], fs: number): number {
  if (events.length < 2) return 1;
  let checkedBoundaries = 0;
  let smoothScoreSum = 0;
  const win = Math.max(16, Math.floor(0.008 * fs)); // 8ms boundary window

  for (let i = 1; i < events.length; i++) {
    const prev = events[i - 1];
    const curr = events[i];
    if (prev.category === 'pause' || curr.category === 'pause') continue;
    if (curr.category === 'voiceless_stop' && curr.rawChar !== 'r') continue;

    checkedBoundaries++;
    const boundarySample = Math.floor(curr.startSec * fs);
    const lo = Math.max(0, boundarySample - win);
    const hi = Math.min(samples.length, boundarySample + win);
    if (hi <= lo) continue;

    let boundarySq = 0;
    for (let s = lo; s < hi; s++) {
      boundarySq += samples[s] * samples[s];
    }
    const boundaryRms = Math.sqrt(boundarySq / (hi - lo));

    const prevMid = Math.floor(((prev.startSec + prev.endSec) * 0.5) * fs);
    const pLo = Math.max(0, prevMid - win);
    const pHi = Math.min(samples.length, prevMid + win);
    let prevSq = 0;
    for (let s = pLo; s < pHi; s++) prevSq += samples[s] * samples[s];
    const prevRms = Math.sqrt(prevSq / Math.max(1, pHi - pLo));

    const currMid = Math.floor(((curr.startSec + curr.endSec) * 0.5) * fs);
    const cLo = Math.max(0, currMid - win);
    const cHi = Math.min(samples.length, currMid + win);
    let currSq = 0;
    for (let s = cLo; s < cHi; s++) currSq += samples[s] * samples[s];
    const currRms = Math.sqrt(currSq / Math.max(1, cHi - cLo));

    const refRms = Math.max(prevRms, currRms);
    if (refRms > 1e-5) {
      const ratio = Math.min(1, boundaryRms / (refRms * 0.65));
      smoothScoreSum += ratio;
    }
  }

  return checkedBoundaries > 0 ? Math.min(1, smoothScoreSum / checkedBoundaries) : 1;
}

/**
 * Optimized Coarticulated Mathematical Speech Synthesizer:
 * - Continuous global glottal phase across the entire utterance (zero phase resets)
 * - Cosine-eased sample-by-sample F1/F2/F3 formant coarticulation trajectories
 * - LF-inspired glottal harmonic roll-off + cycle-synchronous aspiration noise
 * - Ornstein-Uhlenbeck natural jitter & shimmer drift
 * - Utterance-level Turkish prosody (phrase arc, final stress, ? rising / . falling tail)
 */
export function synthesizeOptimized(
  text: string,
  speaker: SpeakerModel,
  brain: InteractionState,
  fs: number = SAMPLE_RATE
): SynthesisResult {
  const units = planTurkishPhonemes(text, speaker);
  if (units.length === 0) {
    const empty = new Float32Array(Math.floor(0.12 * fs));
    return {
      samples: empty,
      sampleRate: fs,
      mode: 'optimized',
      text,
      phonemes: [],
      f0Contour: new Float32Array(empty.length),
      formantTrajectory: {
        f1: new Float32Array(empty.length),
        f2: new Float32Array(empty.length),
        f3: new Float32Array(empty.length),
      },
      energyContour: new Float32Array(empty.length),
      harmonicSpectrum: [],
      durationSec: empty.length / fs,
      transitionContinuityScore: 1,
    };
  }

  // Slight tempo modulation by arousal
  const tempoScale = 1 - 0.14 * (brain.arousal - 0.5);
  const scaledUnits: PlannedUnit[] = units.map((u) => ({
    ...u,
    durationSec: Math.max(0.024, u.durationSec * (u.category === 'pause' ? 1 : tempoScale)),
  }));

  const unitStarts: number[] = [];
  const unitLengths: number[] = [];
  let totalSamples = 0;
  for (const u of scaledUnits) {
    const n = Math.max(1, Math.round(u.durationSec * fs));
    unitStarts.push(totalSamples);
    unitLengths.push(n);
    totalSamples += n;
  }

  const trimmed = text.trim();
  const isQuestion = trimmed.endsWith('?');
  const isExclamation = trimmed.endsWith('!');

  // Allocate sample-rate control trajectories
  const f0Contour = new Float32Array(totalSamples);
  const f1Traj = new Float32Array(totalSamples);
  const f2Traj = new Float32Array(totalSamples);
  const f3Traj = new Float32Array(totalSamples);
  const voiceGainTraj = new Float32Array(totalSamples);
  const noiseGainTraj = new Float32Array(totalSamples);
  const noiseFreqTraj = new Float32Array(totalSamples);
  const nasalDampTraj = new Float32Array(totalSamples);
  const energyContour = new Float32Array(totalSamples);

  const coartSamples = Math.max(16, Math.round((speaker.coarticulationMs / 1000) * fs));

  // Step 1: Fill base unit targets
  for (let uIdx = 0; uIdx < scaledUnits.length; uIdx++) {
    const u = scaledUnits[uIdx];
    const start = unitStarts[uIdx];
    const len = unitLengths[uIdx];

    for (let i = 0; i < len; i++) {
      const idx = start + i;
      const localProgress = i / Math.max(1, len - 1);

      f1Traj[idx] = u.formants[0];
      f2Traj[idx] = u.formants[1];
      f3Traj[idx] = u.formants[2];
      nasalDampTraj[idx] = u.nasalDamp;
      noiseFreqTraj[idx] = u.noiseFreq;

      if (u.category === 'pause') {
        voiceGainTraj[idx] = 0;
        noiseGainTraj[idx] = 0;
      } else if (u.closureRatio > 0) {
        // Stop consonants: closure period -> burst release -> short aspiration/transition
        if (localProgress < u.closureRatio) {
          voiceGainTraj[idx] = u.voiced ? u.voiceGain * 0.45 : 0;
          noiseGainTraj[idx] = 0;
        } else {
          const burstPhase = (localProgress - u.closureRatio) / Math.max(0.01, 1 - u.closureRatio);
          const burstEnv = Math.exp(-4.5 * burstPhase) * Math.sin(Math.min(1, burstPhase * 3.5) * Math.PI * 0.5);
          voiceGainTraj[idx] = u.voiced ? u.voiceGain * (0.45 + 0.55 * burstPhase) : 0;
          noiseGainTraj[idx] = u.noiseGain * burstEnv;
        }
      } else {
        voiceGainTraj[idx] = u.voiceGain;
        noiseGainTraj[idx] = u.noiseGain;
      }

      // Smooth utterance edge fade
      let edgeEnv = 1;
      if (uIdx === 0 && i < 160) edgeEnv = smoothstep(i / 160);
      if (uIdx === scaledUnits.length - 1 && len - i < 220) edgeEnv = smoothstep((len - i) / 220);

      energyContour[idx] = speaker.energy * u.stress * edgeEnv;
    }
  }

  // Step 2: Apply cosine-eased coarticulation across every phoneme boundary
  for (let uIdx = 1; uIdx < scaledUnits.length; uIdx++) {
    const prev = scaledUnits[uIdx - 1];
    const curr = scaledUnits[uIdx];
    const boundary = unitStarts[uIdx];

    if (prev.category === 'pause' && curr.category === 'pause') continue;

    // Wider transition for glides/liquids/soft_g, tighter for stops
    const factor =
      prev.category === 'soft_g' || curr.category === 'soft_g' || prev.category === 'glide' || curr.category === 'glide'
        ? 1.45
        : prev.category.includes('stop') || curr.category.includes('stop')
        ? 0.72
        : 1.0;

    const halfWin = Math.min(
      Math.floor(unitLengths[uIdx - 1] * 0.48),
      Math.floor(unitLengths[uIdx] * 0.48),
      Math.round(coartSamples * 0.5 * factor)
    );
    if (halfWin < 8) continue;

    const f1A = prev.formants[0];
    const f2A = prev.formants[1];
    const f3A = prev.formants[2];
    const f1B = curr.formants[0];
    const f2B = curr.formants[1];
    const f3B = curr.formants[2];

    const vA = prev.voiceGain;
    const vB = curr.voiceGain;

    for (let offset = -halfWin; offset <= halfWin; offset++) {
      const idx = boundary + offset;
      if (idx < 0 || idx >= totalSamples) continue;
      const alpha = smoothstep((offset + halfWin) / (2 * halfWin));

      // Blend formants smoothly across CV/VC boundary
      f1Traj[idx] = f1A * (1 - alpha) + f1B * alpha;
      f2Traj[idx] = f2A * (1 - alpha) + f2B * alpha;
      f3Traj[idx] = f3A * (1 - alpha) + f3B * alpha;

      // Cross-blend voicing smoothly when not an unvoiced stop closure
      if (curr.closureRatio === 0 && prev.category !== 'pause' && curr.category !== 'pause') {
        voiceGainTraj[idx] = vA * (1 - alpha) + vB * alpha;
      }
    }
  }

  // Step 3: Build utterance-level prosodic F0 curve + Ornstein-Uhlenbeck micro-perturbations
  const rng = createRng(42 + Math.round(speaker.f0 * 10) + brain.turns);
  let ouJitter = 0;
  let ouShimmer = 0;

  const baseF0 = speaker.f0 * (1 + 0.14 * (brain.arousal - 0.5) + 0.05 * (brain.attention - 0.5));
  const f0Span = speaker.f0Range;

  // Map each sample to its unit stress
  const stressPerSample = new Float32Array(totalSamples);
  for (let uIdx = 0; uIdx < scaledUnits.length; uIdx++) {
    const start = unitStarts[uIdx];
    const len = unitLengths[uIdx];
    const st = scaledUnits[uIdx].stress;
    for (let i = 0; i < len; i++) {
      stressPerSample[start + i] = st;
    }
  }

  // Smooth stress curve with simple moving average (~45ms) so pitch peaks are organic arcs
  const stressWin = Math.round(0.045 * fs);
  const smoothedStress = new Float32Array(totalSamples);
  let runSum = 0;
  for (let i = 0; i < totalSamples; i++) {
    runSum += stressPerSample[i];
    if (i >= stressWin) runSum -= stressPerSample[i - stressWin];
    smoothedStress[i] = runSum / Math.min(i + 1, stressWin);
  }

  for (let n = 0; n < totalSamples; n++) {
    const uProgress = n / Math.max(1, totalSamples - 1);
    // Natural phrase intonation: initial rise, gentle declination, question rise or statement fall
    const phraseArc = 0.06 * Math.sin(Math.PI * Math.pow(uProgress, 0.85));
    const declination = isQuestion
      ? -0.02 * uProgress + (uProgress > 0.72 ? 0.24 * smoothstep((uProgress - 0.72) / 0.28) : 0)
      : isExclamation
      ? 0.08 * Math.sin(Math.PI * uProgress) - 0.05 * uProgress
      : -0.09 * Math.pow(uProgress, 1.3);

    const stressBoost = (smoothedStress[n] - 0.96) * 0.25;
    const vibrato = 0.006 * Math.sin(2 * Math.PI * 5.2 * (n / fs));

    // Slow Ornstein-Uhlenbeck drift for organic jitter
    ouJitter = 0.985 * ouJitter + 0.17 * boxMuller(rng);
    const jitterMod = 1 + speaker.jitter * ouJitter;

    const targetF0 = baseF0 + f0Span * (phraseArc + declination + stressBoost);
    f0Contour[n] = Math.max(65, Math.min(440, targetF0 * (1 + vibrato) * jitterMod));
  }

  // Step 4: Continuous-phase LF-inspired Glottal Source + Frication Noise
  const glottalBuf = new Float64Array(totalSamples);
  const noiseBuf = new Float64Array(totalSamples);
  let phase = 0;

  // Precompute LF-like harmonic weights for visualization & synthesis
  const nyquistLimit = Math.min(MAX_HARMONICS, Math.floor(fs / (2 * Math.max(70, baseF0))));
  const harmonicSpectrum: number[] = [];
  for (let k = 1; k <= nyquistLimit; k++) {
    // Glottal roll-off (-12 dB/oct base + tilt) with gentle spectral smoothing at high harmonics
    const tiltExp = 1.08 + speaker.harmonicTilt;
    const rolloff = 1 / (Math.pow(k, tiltExp) * (1 + 0.022 * k));
    harmonicSpectrum.push(rolloff);
  }

  for (let n = 0; n < totalSamples; n++) {
    const instF0 = f0Contour[n];
    phase += (2 * Math.PI * instF0) / fs;
    if (phase > 2 * Math.PI * 1000) phase -= 2 * Math.PI * 1000;

    ouShimmer = 0.982 * ouShimmer + 0.18 * boxMuller(rng);
    const ampMod = Math.max(0.5, 1 + speaker.shimmer * ouShimmer);

    const vGain = voiceGainTraj[n];
    let glottal = 0;
    if (vGain > 0.001) {
      const maxK = Math.min(harmonicSpectrum.length, Math.floor(fs / (2.15 * instF0)));
      for (let k = 1; k <= maxK; k++) {
        // Cosine/sine LF phase relationship adds subtle glottal asymmetry
        glottal += harmonicSpectrum[k - 1] * Math.sin(k * phase + 0.15 * Math.min(k, 4));
      }
      // Cycle-synchronous aspiration: breath noise peaks during open glottal phase
      const openPhaseGate = 0.5 + 0.5 * Math.max(0, Math.sin(phase));
      const aspiration = boxMuller(rng) * speaker.breathiness * openPhaseGate * 0.45;
      glottal = (glottal * 0.35 * ampMod + aspiration) * vGain;
    }

    glottalBuf[n] = glottal;
    noiseBuf[n] = boxMuller(rng);
  }

  // Step 5: Sample-by-Sample Time-Varying 4-Formant Cascade Vocal Tract + Dynamic Frication Filter
  const out = new Float32Array(totalSamples);

  // Formant biquad states (y[n] = g*x[n] - a1*y[n-1] - a2*y[n-2])
  let f1y1 = 0, f1y2 = 0;
  let f2y1 = 0, f2y2 = 0;
  let f3y1 = 0, f3y2 = 0;
  let f4y1 = 0, f4y2 = 0;

  // Dynamic bandpass state for consonant frication/burst
  let bpX1 = 0, bpX2 = 0, bpY1 = 0, bpY2 = 0;
  // Lip radiation & DC blocker state
  let prevRadIn = 0;
  let dcX1 = 0, dcY1 = 0;

  const f4 = 3450;
  const bw4 = 240;
  const r4 = Math.exp((-Math.PI * bw4) / fs);
  const th4 = (2 * Math.PI * f4) / fs;
  const c4 = Math.cos(th4);
  const a1_4 = -2 * r4 * c4;
  const a2_4 = r4 * r4;
  const g4 = 1 + a1_4 + a2_4;

  for (let n = 0; n < totalSamples; n++) {
    const f1 = f1Traj[n];
    const f2 = f2Traj[n];
    const f3 = f3Traj[n];

    // Resonator 1 (unit DC gain: g = 1 - 2*r*cos(th) + r^2)
    const bw1 = 58 + 0.05 * f1 + nasalDampTraj[n] * 95;
    const r1 = Math.exp((-Math.PI * bw1) / fs);
    const th1 = (2 * Math.PI * f1) / fs;
    const twoRCos1 = 2 * r1 * Math.cos(th1);
    const r1Sq = r1 * r1;
    const g1 = 1 - twoRCos1 + r1Sq;
    const y1 = g1 * glottalBuf[n] + twoRCos1 * f1y1 - r1Sq * f1y2;
    f1y2 = f1y1;
    f1y1 = y1;

    // Resonator 2 (mildly damped during nasals to emulate nasal anti-resonance)
    const bw2 = 76 + 0.05 * f2 + nasalDampTraj[n] * 140;
    const r2 = Math.exp((-Math.PI * bw2) / fs);
    const th2 = (2 * Math.PI * f2) / fs;
    const twoRCos2 = 2 * r2 * Math.cos(th2);
    const r2Sq = r2 * r2;
    const g2 = 1 - twoRCos2 + r2Sq;
    const nasalAtten = 1 - nasalDampTraj[n] * 0.42;
    const y2 = g2 * y1 * nasalAtten + twoRCos2 * f2y1 - r2Sq * f2y2;
    f2y2 = f2y1;
    f2y1 = y2;

    // Resonator 3
    const bw3 = 110 + 0.055 * f3;
    const r3 = Math.exp((-Math.PI * bw3) / fs);
    const th3 = (2 * Math.PI * f3) / fs;
    const twoRCos3 = 2 * r3 * Math.cos(th3);
    const r3Sq = r3 * r3;
    const g3 = 1 - twoRCos3 + r3Sq;
    const y3 = g3 * y2 + twoRCos3 * f3y1 - r3Sq * f3y2;
    f3y2 = f3y1;
    f3y1 = y3;

    // Resonator 4
    const y4 = g4 * y3 - a1_4 * f4y1 - a2_4 * f4y2;
    f4y2 = f4y1;
    f4y1 = y4;

    // Parallel dynamic bandpass filter for consonant frication & stop bursts
    let fric = 0;
    const nGain = noiseGainTraj[n];
    if (nGain > 0.001) {
      const cf = Math.max(400, Math.min(fs * 0.44, noiseFreqTraj[n]));
      const q = 2.2;
      const w0 = (2 * Math.PI * cf) / fs;
      const alpha = Math.sin(w0) / (2 * q);
      const b0 = alpha;
      const b2 = -alpha;
      const a0 = 1 + alpha;
      const a1 = -2 * Math.cos(w0);
      const a2 = 1 - alpha;
      const xn = noiseBuf[n];
      const yn = (b0 * xn + b2 * bpX2 - a1 * bpY1 - a2 * bpY2) / a0;
      bpX2 = bpX1;
      bpX1 = xn;
      bpY2 = bpY1;
      bpY1 = yn;
      fric = yn * nGain * 0.24;
    }

    // Gentle lip radiation (+3 to +6 dB/oct) + vocal tract mix
    const vocalMixed = y4 + fric;
    const radiated = vocalMixed - 0.55 * prevRadIn;
    prevRadIn = vocalMixed;

    // Apply prosodic energy envelope & DC blocker
    const envScaled = radiated * energyContour[n];
    const dcOut = envScaled - dcX1 + 0.995 * dcY1;
    dcX1 = envScaled;
    dcY1 = dcOut;

    out[n] = dcOut;
  }

  // Peak-normalize safely + soft saturation
  let maxAbs = 0;
  for (let n = 0; n < totalSamples; n++) {
    const a = Math.abs(out[n]);
    if (a > maxAbs) maxAbs = a;
  }
  const normGain = maxAbs > 1e-6 ? 0.85 / maxAbs : 1;
  for (let n = 0; n < totalSamples; n++) {
    out[n] = Math.tanh(1.15 * out[n] * normGain);
  }

  // Build PhonemeEvent timeline
  const phonemes: PhonemeEvent[] = scaledUnits.map((u, idx) => {
    const s = unitStarts[idx];
    const l = unitLengths[idx];
    return {
      symbol: u.symbol,
      rawChar: u.rawChar,
      category: u.category,
      startSec: s / fs,
      endSec: (s + l) / fs,
      durationSec: l / fs,
      f1: Math.round(u.formants[0]),
      f2: Math.round(u.formants[1]),
      f3: Math.round(u.formants[2]),
      f0Start: Math.round(f0Contour[s] * 10) / 10,
      f0End: Math.round(f0Contour[Math.min(totalSamples - 1, s + l - 1)] * 10) / 10,
      voiced: u.voiced,
      note: u.note,
    };
  });

  const transitionContinuityScore = computeTransitionContinuity(out, phonemes, fs);

  return {
    samples: out,
    sampleRate: fs,
    mode: 'optimized',
    text,
    phonemes,
    f0Contour,
    formantTrajectory: { f1: f1Traj, f2: f2Traj, f3: f3Traj },
    energyContour,
    harmonicSpectrum,
    durationSec: totalSamples / fs,
    transitionContinuityScore,
  };
}

/**
 * Faithful TypeScript port of the user's original Python prototype (`baby_voice_agent_ff62bebf.py`),
 * preserved for live A/B mathematical and auditory comparison against the optimized coarticulation engine.
 */
export function synthesizePrototype(
  text: string,
  speaker: SpeakerModel,
  brain: InteractionState,
  fs: number = SAMPLE_RATE
): SynthesisResult {
  const norm = normalizeTurkishText(text);
  const chars = Array.from(norm);
  const rng = createRng(7);

  const chunks: Float32Array[] = [];
  const phonemes: PhonemeEvent[] = [];
  const f0All: number[] = [];
  const f1All: number[] = [];
  const f2All: number[] = [];
  const f3All: number[] = [];
  const envAll: number[] = [];
  let cursor = 0;

  for (const ch of chars) {
    const baseVowel = resolveBaseVowel(ch);
    if (baseVowel) {
      const dur = 0.115;
      const n = Math.max(1, Math.round(dur * fs));
      const buf = new Float32Array(n);
      let phase = 0;
      const f0Arr = new Float32Array(n);
      let f0Mean = 0;

      for (let i = 0; i < n; i++) {
        const t = i / fs;
        const f0 =
          speaker.f0 *
          (1 + 0.05 * Math.sin((Math.PI * t) / dur) - (0.04 * t) / dur) *
          (1 + 0.1 * (brain.arousal - 0.5));
        f0Arr[i] = f0;
        f0Mean += f0;
      }
      f0Mean /= n;

      const maxH = Math.min(80, Math.floor(fs / (2 * Math.max(60, f0Mean))));
      for (let i = 0; i < n; i++) {
        phase += (2 * Math.PI * f0Arr[i]) / fs;
        let s = 0;
        for (let k = 1; k <= maxH; k++) {
          s += (1 / (Math.pow(k, 0.92) * (1 + 0.035 * k))) * Math.sin(k * phase);
        }
        buf[i] = s;
      }

      let mx = 0;
      for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(buf[i]));
      for (let i = 0; i < n; i++) buf[i] /= mx + 1e-12;

      const formants = speaker.formants[baseVowel] ?? DEFAULT_TURKISH_FORMANTS.a;
      for (const F of formants) {
        const bw = Math.max(55, F * 0.08);
        const r = Math.exp((-Math.PI * bw) / fs);
        const th = (2 * Math.PI * F) / fs;
        let y1 = 0;
        let y2 = 0;
        for (let i = 0; i < n; i++) {
          const y = buf[i] + 2 * r * Math.cos(th) * y1 - r * r * y2;
          y2 = y1;
          y1 = y;
          buf[i] = y;
        }
      }

      mx = 0;
      for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(buf[i]));
      for (let i = 0; i < n; i++) {
        const env = Math.pow(Math.sin((Math.PI * i) / Math.max(1, n - 1)), 0.45);
        buf[i] = 0.42 * speaker.energy * (buf[i] / (mx + 1e-12)) * env;
        f0All.push(f0Arr[i]);
        f1All.push(formants[0]);
        f2All.push(formants[1]);
        f3All.push(formants[2]);
        envAll.push(0.42 * speaker.energy * env);
      }

      chunks.push(buf);
      phonemes.push({
        symbol: ch,
        rawChar: ch,
        category: 'vowel',
        startSec: cursor / fs,
        endSec: (cursor + n) / fs,
        durationSec: n / fs,
        f1: formants[0],
        f2: formants[1],
        f3: formants[2],
        f0Start: Math.round(f0Arr[0] * 10) / 10,
        f0End: Math.round(f0Arr[n - 1] * 10) / 10,
        voiced: true,
        note: 'Prototip: izole ünlü bloğu (faz sıfırlamalı)',
      });
      cursor += n;
    } else if (ch === 'ğ') {
      const n = Math.round(0.035 * fs);
      chunks.push(new Float32Array(n));
      for (let i = 0; i < n; i++) {
        f0All.push(speaker.f0);
        f1All.push(500);
        f2All.push(1400);
        f3All.push(2400);
        envAll.push(0);
      }
      phonemes.push({
        symbol: 'ğ',
        rawChar: 'ğ',
        category: 'soft_g',
        startSec: cursor / fs,
        endSec: (cursor + n) / fs,
        durationSec: n / fs,
        f1: 500,
        f2: 1400,
        f3: 2400,
        f0Start: speaker.f0,
        f0End: speaker.f0,
        voiced: false,
        note: 'Prototip hatası: ğ için 35 ms sessizlik boşluğu',
      });
      cursor += n;
    } else if (ch === ' ' || ch === ',' || ch === '.' || ch === '!' || ch === '?') {
      const n = Math.round(0.065 * fs);
      chunks.push(new Float32Array(n));
      for (let i = 0; i < n; i++) {
        f0All.push(speaker.f0);
        f1All.push(500);
        f2All.push(1400);
        f3All.push(2400);
        envAll.push(0);
      }
      phonemes.push({
        symbol: ch === ' ' ? '·' : ch,
        rawChar: ch,
        category: 'pause',
        startSec: cursor / fs,
        endSec: (cursor + n) / fs,
        durationSec: n / fs,
        f1: 500,
        f2: 1400,
        f3: 2400,
        f0Start: speaker.f0,
        f0End: speaker.f0,
        voiced: false,
        note: 'Prototip: durak',
      });
      cursor += n;
    } else if (/[a-zçğıöşü]/i.test(ch)) {
      const n = Math.round(0.065 * fs);
      const buf = new Float32Array(n);
      const isFric = 'fsşhz'.includes(ch);
      const isNasal = 'mn'.includes(ch);
      let lp = 0;
      let hpPrev = 0;
      let hpOut = 0;

      for (let i = 0; i < n; i++) {
        const noise = boxMuller(rng);
        let filtered = noise;
        if (isNasal) {
          lp = 0.72 * lp + 0.28 * noise;
          filtered = lp;
        } else {
          // Simple highpass approximation matching prototype noise character
          hpOut = 0.78 * (hpOut + noise - hpPrev);
          hpPrev = noise;
          filtered = hpOut * (isFric ? 1 : Math.exp((-8 * i) / n));
        }
        const env = Math.pow(Math.sin((Math.PI * i) / Math.max(1, n - 1)), 0.7);
        buf[i] = 0.16 * speaker.energy * filtered * env;
        f0All.push(speaker.f0);
        f1All.push(350);
        f2All.push(1500);
        f3All.push(2500);
        envAll.push(0.16 * speaker.energy * env);
      }

      chunks.push(buf);
      phonemes.push({
        symbol: ch,
        rawChar: ch,
        category: isFric ? 'voiceless_fricative' : isNasal ? 'nasal' : 'voiceless_stop',
        startSec: cursor / fs,
        endSec: (cursor + n) / fs,
        durationSec: n / fs,
        f1: 350,
        f2: 1500,
        f3: 2500,
        f0Start: speaker.f0,
        f0End: speaker.f0,
        voiced: false,
        note: 'Prototip: koartikülasyonsuz gürültü bloğu',
      });
      cursor += n;
    }
  }

  if (cursor === 0) {
    const empty = new Float32Array(Math.round(0.1 * fs));
    return {
      samples: empty,
      sampleRate: fs,
      mode: 'prototype',
      text,
      phonemes: [],
      f0Contour: new Float32Array(empty.length),
      formantTrajectory: {
        f1: new Float32Array(empty.length),
        f2: new Float32Array(empty.length),
        f3: new Float32Array(empty.length),
      },
      energyContour: new Float32Array(empty.length),
      harmonicSpectrum: [],
      durationSec: empty.length / fs,
      transitionContinuityScore: 1,
    };
  }

  const out = new Float32Array(cursor);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }

  // Prototype post-filter: lfilter([1, -1], [1, -0.995]) + tanh(1.2*y) + normalize
  let x1 = 0;
  let y1 = 0;
  let mx = 0;
  for (let i = 0; i < out.length; i++) {
    const y = out[i] - x1 + 0.995 * y1;
    x1 = out[i];
    y1 = y;
    out[i] = Math.tanh(1.2 * y);
    mx = Math.max(mx, Math.abs(out[i]));
  }
  for (let i = 0; i < out.length; i++) out[i] /= mx + 1e-12;

  const harmonicSpectrum: number[] = [];
  const maxH = Math.min(80, Math.floor(fs / (2 * Math.max(60, speaker.f0))));
  for (let k = 1; k <= maxH; k++) {
    harmonicSpectrum.push(1 / (Math.pow(k, 0.92) * (1 + 0.035 * k)));
  }

  const transitionContinuityScore = computeTransitionContinuity(out, phonemes, fs);

  return {
    samples: out,
    sampleRate: fs,
    mode: 'prototype',
    text,
    phonemes,
    f0Contour: Float32Array.from(f0All),
    formantTrajectory: {
      f1: Float32Array.from(f1All),
      f2: Float32Array.from(f2All),
      f3: Float32Array.from(f3All),
    },
    energyContour: Float32Array.from(envAll),
    harmonicSpectrum,
    durationSec: out.length / fs,
    transitionContinuityScore,
  };
}

export function synthesizeUtterance(
  text: string,
  speaker: SpeakerModel,
  brain: InteractionState,
  mode: SynthMode = 'optimized',
  fs: number = SAMPLE_RATE
): SynthesisResult {
  return mode === 'prototype'
    ? synthesizePrototype(text, speaker, brain, fs)
    : synthesizeOptimized(text, speaker, brain, fs);
}

/**
 * Encodes a mono Float32Array [-1, 1] into a standard 16-bit PCM RIFF/WAVE binary buffer.
 */
export function encodeWav(samples: Float32Array, sampleRate: number = SAMPLE_RATE): Uint8Array {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}
