import { encodeWav } from './synthesizer';
import { SAMPLE_RATE } from './types';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!sharedAudioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

export async function playSamples(samples: Float32Array, sampleRate: number = SAMPLE_RATE): Promise<void> {
  if (typeof window === 'undefined' || samples.length === 0) return;
  const ctx = getAudioContext();
  const buffer = ctx.createBuffer(1, samples.length, sampleRate);
  buffer.getChannelData(0).set(samples);

  return new Promise((resolve) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.onended = () => resolve();
    source.start();
  });
}

export function downloadWavFile(samples: Float32Array, filename: string, sampleRate: number = SAMPLE_RATE): void {
  const wavBytes = encodeWav(samples, sampleRate);
  const blob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Decodes an uploaded audio file (.wav, .mp3, .ogg, etc.) and resamples to 22050 Hz mono Float32Array.
 */
export async function decodeAudioFile(file: File, targetRate: number = SAMPLE_RATE): Promise<Float32Array> {
  const arrayBuffer = await file.arrayBuffer();
  const ctx = getAudioContext();
  const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));

  const mono = new Float32Array(decoded.length);
  const chCount = decoded.numberOfChannels;
  for (let c = 0; c < chCount; c++) {
    const chData = decoded.getChannelData(c);
    for (let i = 0; i < decoded.length; i++) {
      mono[i] += chData[i] / chCount;
    }
  }

  if (decoded.sampleRate === targetRate) {
    return mono;
  }

  // Linear interpolation resampler to targetRate
  const ratio = decoded.sampleRate / targetRate;
  const outLen = Math.max(1, Math.floor(mono.length / ratio));
  const resampled = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(mono.length - 1, i0 + 1);
    const frac = srcIdx - i0;
    resampled[i] = mono[i0] * (1 - frac) + mono[i1] * frac;
  }
  return resampled;
}

export interface MicCaptureController {
  stop: () => void;
}

/**
 * Captures microphone audio with automatic VAD silence detection (mirrors Mic.listen() in Python):
 * stops automatically after 0.8s of silence (once >0.4s elapsed) or after maxDurationSec (5s).
 */
export async function recordMicrophoneWithVad(options: {
  onLevel: (rms: number) => void;
  onComplete: (samples: Float32Array) => void;
  onError: (errMessage: string) => void;
  maxDurationSec?: number;
}): Promise<MicCaptureController> {
  const { onLevel, onComplete, onError, maxDurationSec = 4.5 } = options;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    onError('Tarayıcı mikrofon API erişimini desteklemiyor.');
    return { stop: () => {} };
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    onError('Mikrofon izni reddedildi veya aygıt bulunamadı. Aşağıdaki sentetik uyaranları kullanabilirsiniz.');
    return { stop: () => {} };
  }

  const ctx = getAudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(2048, 1, 1);

  const chunks: Float32Array[] = [];
  const startTime = performance.now();
  let lastSpeechTime = startTime;
  let finished = false;

  const finalize = () => {
    if (finished) return;
    finished = true;
    processor.disconnect();
    source.disconnect();
    stream.getTracks().forEach((t) => t.stop());

    let total = 0;
    for (const c of chunks) total += c.length;
    const raw = new Float32Array(total);
    let offset = 0;
    for (const c of chunks) {
      raw.set(c, offset);
      offset += c.length;
    }

    // Resample from ctx.sampleRate to SAMPLE_RATE (22050)
    if (ctx.sampleRate === SAMPLE_RATE) {
      onComplete(raw);
      return;
    }
    const ratio = ctx.sampleRate / SAMPLE_RATE;
    const outLen = Math.max(1, Math.floor(raw.length / ratio));
    const resampled = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const idx = i * ratio;
      const i0 = Math.floor(idx);
      const i1 = Math.min(raw.length - 1, i0 + 1);
      const frac = idx - i0;
      resampled[i] = raw[i0] * (1 - frac) + raw[i1] * frac;
    }
    onComplete(resampled);
  };

  processor.onaudioprocess = (ev) => {
    if (finished) return;
    const data = ev.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(data));

    let sq = 0;
    for (let i = 0; i < data.length; i++) sq += data[i] * data[i];
    const rms = Math.sqrt(sq / data.length);
    onLevel(rms);

    const now = performance.now();
    if (rms > 0.015) lastSpeechTime = now;

    const elapsedSec = (now - startTime) / 1000;
    const silenceSec = (now - lastSpeechTime) / 1000;
    if (elapsedSec >= maxDurationSec || (elapsedSec > 0.55 && silenceSec > 0.85)) {
      finalize();
    }
  };

  source.connect(processor);
  processor.connect(ctx.destination);

  return { stop: finalize };
}
