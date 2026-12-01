import { AcousticSummary, FormantTriple, FrameAnalysis, FRAME_SIZE, HOP_SIZE, SAMPLE_RATE } from './types';

/**
 * Pure TypeScript radix-2 Cooley-Tukey FFT magnitude spectrum for real signals.
 * Input length is zero-padded/truncated to next power of two (typically 1024).
 */
export function computeMagnitudeSpectrum(frame: Float32Array): Float32Array {
  const N = 1024;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const len = Math.min(frame.length, N);

  // Hann window
  for (let i = 0; i < len; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / Math.max(1, len - 1)));
    re[i] = frame[i] * w;
  }

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < N; i++) {
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
    }
    let m = N >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  // Butterfly stages
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < N; start += size) {
      for (let k = 0; k < half; k++) {
        const angle = step * k;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;
        const tr = wr * re[oddIdx] - wi * im[oddIdx];
        const ti = wr * im[oddIdx] + wi * re[oddIdx];
        re[oddIdx] = re[evenIdx] - tr;
        im[oddIdx] = im[evenIdx] - ti;
        re[evenIdx] += tr;
        im[evenIdx] += ti;
      }
    }
  }

  const bins = N >> 1;
  const mag = new Float32Array(bins);
  for (let k = 0; k < bins; k++) {
    mag[k] = Math.hypot(re[k], im[k]) + 1e-12;
  }
  return mag;
}

/**
 * Estimates fundamental frequency F0 (Hz) using normalized autocorrelation with parabolic interpolation.
 * Returns { f0, clarity } where clarity is normalized correlation peak in [0, 1].
 */
export function estimateF0(frame: Float32Array, fs: number = SAMPLE_RATE): { f0: number; clarity: number } {
  const n = frame.length;
  if (n < 64) return { f0: 0, clarity: 0 };

  let mean = 0;
  for (let i = 0; i < n; i++) mean += frame[i];
  mean /= n;

  const centered = new Float64Array(n);
  let energy = 0;
  for (let i = 0; i < n; i++) {
    const v = frame[i] - mean;
    centered[i] = v;
    energy += v * v;
  }
  const rms = Math.sqrt(energy / n);
  if (rms < 0.005 || energy < 1e-10) {
    return { f0: 0, clarity: 0 };
  }

  const minLag = Math.max(2, Math.floor(fs / 450));
  const maxLag = Math.min(n - 2, Math.floor(fs / 60));
  if (maxLag <= minLag) return { f0: 0, clarity: 0 };

  let globalMax = -1;
  const corr = new Float64Array(maxLag + 2);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let num = 0;
    let e1 = 0;
    let e2 = 0;
    const limit = n - lag;
    for (let i = 0; i < limit; i++) {
      const a = centered[i];
      const b = centered[i + lag];
      num += a * b;
      e1 += a * a;
      e2 += b * b;
    }
    const denom = Math.sqrt(e1 * e2) + 1e-12;
    const val = num / denom;
    corr[lag] = val;
    if (val > globalMax) {
      globalMax = val;
    }
  }

  if (globalMax < 0.36) {
    return { f0: 0, clarity: Math.max(0, globalMax) };
  }

  // Pick the shortest lag (fundamental period) that reaches >= 92% of global correlation maximum
  // to prevent octave-halving errors (e.g. choosing 2*T0 instead of T0).
  const threshold = globalMax * 0.92;
  let bestLag = -1;
  let bestNorm = -1;
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (corr[lag] >= threshold && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
      bestLag = lag;
      bestNorm = corr[lag];
      break;
    }
  }

  if (bestLag === -1) {
    // Fallback to global maximum lag
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (corr[lag] > bestNorm) {
        bestNorm = corr[lag];
        bestLag = lag;
      }
    }
  }

  if (bestLag <= minLag || bestLag >= maxLag || bestNorm < 0.36) {
    return { f0: 0, clarity: Math.max(0, bestNorm) };
  }

  // Parabolic interpolation around bestLag for sub-sample pitch precision
  const y0 = corr[bestLag - 1];
  const y1 = corr[bestLag];
  const y2 = corr[bestLag + 1];
  const denom = 2 * (2 * y1 - y0 - y2);
  const delta = Math.abs(denom) > 1e-9 ? (y2 - y0) / denom : 0;
  const refinedLag = bestLag + Math.max(-0.5, Math.min(0.5, delta));

  const f0 = fs / refinedLag;
  if (f0 < 60 || f0 > 450) {
    return { f0: 0, clarity: bestNorm };
  }
  return { f0, clarity: bestNorm };
}

/**
 * Estimates F1, F2, F3 formant peaks from a smoothed spectral envelope.
 */
function estimateFormantsFromSpectrum(mag: Float32Array, fs: number): FormantTriple {
  const bins = mag.length;
  const binHz = fs / (bins * 2);
  const logEnv = new Float64Array(bins);
  const smoothWin = 4;

  for (let k = 0; k < bins; k++) {
    let sum = 0;
    let count = 0;
    for (let w = -smoothWin; w <= smoothWin; w++) {
      const idx = k + w;
      if (idx >= 0 && idx < bins) {
        sum += Math.log(mag[idx] + 1e-9);
        count++;
      }
    }
    logEnv[k] = sum / count;
  }

  const findPeakInBand = (lowHz: number, highHz: number, fallbackHz: number): number => {
    const lo = Math.max(2, Math.floor(lowHz / binHz));
    const hi = Math.min(bins - 2, Math.ceil(highHz / binHz));
    let bestK = -1;
    let bestVal = -Infinity;
    for (let k = lo; k <= hi; k++) {
      if (logEnv[k] >= logEnv[k - 1] && logEnv[k] >= logEnv[k + 1] && logEnv[k] > bestVal) {
        bestVal = logEnv[k];
        bestK = k;
      }
    }
    return bestK > 0 ? bestK * binHz : fallbackHz;
  };

  const f1 = findPeakInBand(220, 920, 500);
  const f2 = findPeakInBand(Math.max(760, f1 + 220), 2550, 1450);
  const f3 = findPeakInBand(Math.max(2000, f2 + 250), 3400, 2480);
  return [Math.round(f1), Math.round(f2), Math.round(f3)];
}

export function analyzeFrame(
  frame: Float32Array,
  fs: number = SAMPLE_RATE,
  timeSec: number = 0
): FrameAnalysis {
  const n = frame.length;
  if (n === 0) {
    return {
      timeSec,
      f0: 0,
      rms: 0,
      spectralCentroid: 0,
      spectralFlatness: 0,
      zcr: 0,
      voiced: false,
      f1: 0,
      f2: 0,
      f3: 0,
    };
  }

  let mean = 0;
  for (let i = 0; i < n; i++) mean += frame[i];
  mean /= n;

  let sqSum = 0;
  let zeroCrossings = 0;
  let prev = frame[0] - mean;
  for (let i = 0; i < n; i++) {
    const val = frame[i] - mean;
    sqSum += val * val;
    if (i > 0) {
      if ((prev >= 0 && val < 0) || (prev < 0 && val >= 0)) {
        zeroCrossings++;
      }
      prev = val;
    }
  }

  const rms = Math.sqrt(sqSum / n);
  const zcr = zeroCrossings / Math.max(1, n - 1);

  const mag = computeMagnitudeSpectrum(frame);
  const bins = mag.length;
  const binHz = fs / (bins * 2);

  let weightedFreqSum = 0;
  let magSum = 0;
  let logSum = 0;
  let arithSum = 0;
  // Use bins 1..bins-1 (skip DC)
  for (let k = 1; k < bins; k++) {
    const m = mag[k];
    const freq = k * binHz;
    weightedFreqSum += freq * m;
    magSum += m;
    logSum += Math.log(m + 1e-12);
    arithSum += m;
  }

  const spectralCentroid = magSum > 1e-10 ? weightedFreqSum / magSum : 0;
  const geomMean = Math.exp(logSum / Math.max(1, bins - 1));
  const arithMean = arithSum / Math.max(1, bins - 1);
  const spectralFlatness = arithMean > 1e-12 ? Math.min(1, geomMean / arithMean) : 0;

  const { f0, clarity } = estimateF0(frame, fs);
  const voiced = rms > 0.006 && f0 >= 60 && f0 <= 450 && clarity >= 0.42 && zcr < 0.35;
  const [f1, f2, f3] = voiced ? estimateFormantsFromSpectrum(mag, fs) : [0, 0, 0];

  return {
    timeSec,
    f0,
    rms,
    spectralCentroid,
    spectralFlatness,
    zcr,
    voiced,
    f1,
    f2,
    f3,
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) * 0.5 : sorted[mid];
}

export function analyzeSignal(samples: Float32Array, fs: number = SAMPLE_RATE): AcousticSummary {
  const frames: FrameAnalysis[] = [];
  const step = HOP_SIZE;
  const win = FRAME_SIZE;

  if (samples.length < win) {
    const padded = new Float32Array(win);
    padded.set(samples);
    frames.push(analyzeFrame(padded, fs, 0));
  } else {
    for (let i = 0; i + win <= samples.length; i += step) {
      const slice = samples.subarray(i, i + win);
      frames.push(analyzeFrame(slice, fs, (i + win * 0.5) / fs));
    }
  }

  const voicedFrames = frames.filter((fr) => fr.voiced);
  const f0List = voicedFrames.map((fr) => fr.f0);
  const rmsList = frames.map((fr) => fr.rms);
  const activeFrames = frames.filter((fr) => fr.rms > 0.005);
  const centroidList = (activeFrames.length > 0 ? activeFrames : frames).map((fr) => fr.spectralCentroid);
  const flatnessList = (activeFrames.length > 0 ? activeFrames : frames).map((fr) => fr.spectralFlatness);
  const zcrList = (activeFrames.length > 0 ? activeFrames : frames).map((fr) => fr.zcr);

  // Estimate Jitter (relative period perturbation across consecutive voiced frames) & Shimmer
  let jitterSum = 0;
  let jitterCount = 0;
  let shimmerSum = 0;
  let shimmerCount = 0;
  for (let i = 1; i < voicedFrames.length; i++) {
    const prev = voicedFrames[i - 1];
    const curr = voicedFrames[i];
    if (Math.abs(curr.timeSec - prev.timeSec) < 0.04) {
      const tPrev = 1 / prev.f0;
      const tCurr = 1 / curr.f0;
      jitterSum += Math.abs(tCurr - tPrev) / ((tCurr + tPrev) * 0.5);
      jitterCount++;

      shimmerSum += Math.abs(curr.rms - prev.rms) / ((curr.rms + prev.rms) * 0.5 + 1e-9);
      shimmerCount++;
    }
  }

  const f1Med = voicedFrames.length > 0 ? median(voicedFrames.map((f) => f.f1)) : 520;
  const f2Med = voicedFrames.length > 0 ? median(voicedFrames.map((f) => f.f2)) : 1480;
  const f3Med = voicedFrames.length > 0 ? median(voicedFrames.map((f) => f.f3)) : 2480;

  return {
    f0: median(f0List),
    f0Min: f0List.length > 0 ? Math.min(...f0List) : 0,
    f0Max: f0List.length > 0 ? Math.max(...f0List) : 0,
    rms: activeFrames.length > 0
      ? activeFrames.reduce((acc, f) => acc + f.rms, 0) / activeFrames.length
      : rmsList.reduce((a, b) => a + b, 0) / Math.max(1, rmsList.length),
    spectralCentroid: centroidList.reduce((a, b) => a + b, 0) / Math.max(1, centroidList.length),
    spectralFlatness: flatnessList.reduce((a, b) => a + b, 0) / Math.max(1, flatnessList.length),
    zcr: zcrList.reduce((a, b) => a + b, 0) / Math.max(1, zcrList.length),
    voicedRatio: frames.length > 0 ? voicedFrames.length / frames.length : 0,
    jitter: jitterCount > 0 ? jitterSum / jitterCount : 0,
    shimmer: shimmerCount > 0 ? shimmerSum / shimmerCount : 0,
    estimatedFormants: [Math.round(f1Med), Math.round(f2Med), Math.round(f3Med)],
    durationSec: samples.length / fs,
    frameCount: frames.length,
    frames,
  };
}
