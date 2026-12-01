import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Volume2 } from 'lucide-react';
import { DEFAULT_TURKISH_FORMANTS } from '../dsp/phonetics';
import { SpeakerModel, SynthesisResult, VowelKey } from '../dsp/types';

interface AcousticViewportProps {
  synthesis: SynthesisResult;
  speaker: SpeakerModel;
  onReplay: () => void;
  onDownloadWav: () => void;
}

type PrimaryChartLayer = 'waveform_f0' | 'formants';

export const AcousticViewport: React.FC<AcousticViewportProps> = ({
  synthesis,
  speaker,
  onReplay,
  onDownloadWav,
}) => {
  const [layer, setLayer] = useState<PrimaryChartLayer>('waveform_f0');
  const [probeRatio, setProbeRatio] = useState<number | null>(null);

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const vowelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const harmonicCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const probeInfo = useMemo(() => {
    if (probeRatio === null || synthesis.samples.length === 0) return null;
    const idx = Math.max(
      0,
      Math.min(synthesis.samples.length - 1, Math.floor(probeRatio * (synthesis.samples.length - 1)))
    );
    const timeSec = idx / synthesis.sampleRate;
    const activePhoneme =
      synthesis.phonemes.find((p) => timeSec >= p.startSec && timeSec <= p.endSec) ??
      synthesis.phonemes[synthesis.phonemes.length - 1];
    return {
      timeMs: Math.round(timeSec * 1000),
      f0: synthesis.f0Contour[idx] ?? 0,
      f1: synthesis.formantTrajectory.f1[idx] ?? 0,
      f2: synthesis.formantTrajectory.f2[idx] ?? 0,
      f3: synthesis.formantTrajectory.f3[idx] ?? 0,
      amp: synthesis.samples[idx] ?? 0,
      phoneme: activePhoneme,
    };
  }, [probeRatio, synthesis]);

  // Draw Primary Oscilloscope / F0 / Formant Trajectory Canvas
  useEffect(() => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(320, Math.floor(rect.width));
    const height = 272;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    // Clear background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    const padLeft = 46;
    const padRight = 14;
    const padTop = 28;
    const padBottom = 38;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    // Subtle coordinate grid
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padTop + (plotH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
    }

    // Phoneme boundary background bands & labels at bottom
    const totalDur = Math.max(0.01, synthesis.durationSec);
    ctx.font = '500 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';

    synthesis.phonemes.forEach((ph, idx) => {
      const x1 = padLeft + (ph.startSec / totalDur) * plotW;
      const x2 = padLeft + (ph.endSec / totalDur) * plotW;
      const segW = Math.max(1, x2 - x1);

      if (ph.category === 'soft_g') {
        ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
        ctx.fillRect(x1, padTop, segW, plotH);
      } else if (idx % 2 === 0 && ph.category !== 'pause') {
        ctx.fillStyle = 'rgba(241, 245, 249, 0.65)';
        ctx.fillRect(x1, padTop, segW, plotH);
      }

      // Phoneme divider line
      ctx.strokeStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(x1, padTop);
      ctx.lineTo(x1, padTop + plotH + 6);
      ctx.stroke();

      // Phoneme symbol below axis if wide enough
      if (segW >= 12) {
        ctx.fillStyle = ph.category === 'soft_g' ? '#1D4ED8' : ph.category === 'pause' ? '#94A3B8' : '#334155';
        ctx.fillText(ph.symbol, x1 + segW * 0.5, padTop + plotH + 20);
      }
    });

    const samples = synthesis.samples;
    if (samples.length > 0) {
      if (layer === 'waveform_f0') {
        // Y-axis labels for F0
        ctx.fillStyle = '#64748B';
        ctx.font = '400 10px "IBM Plex Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText('350 Hz', padLeft - 6, padTop + 8);
        ctx.fillText('200 Hz', padLeft - 6, padTop + plotH * 0.5 + 3);
        ctx.fillText('60 Hz', padLeft - 6, padTop + plotH);

        // Draw min/max waveform envelope in slate-blue
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1;
        const midY = padTop + plotH * 0.55;
        const ampScale = plotH * 0.36;

        ctx.beginPath();
        for (let px = 0; px < plotW; px++) {
          const sStart = Math.floor((px / plotW) * samples.length);
          const sEnd = Math.min(samples.length, Math.max(sStart + 1, Math.floor(((px + 1) / plotW) * samples.length)));
          let mn = 1;
          let mx = -1;
          for (let s = sStart; s < sEnd; s++) {
            const v = samples[s];
            if (v < mn) mn = v;
            if (v > mx) mx = v;
          }
          const x = padLeft + px;
          ctx.moveTo(x, midY - mx * ampScale);
          ctx.lineTo(x, midY - mn * ampScale);
        }
        ctx.stroke();

        // Draw continuous F0 trajectory in calibrated cobalt (or amber for prototype)
        ctx.strokeStyle = synthesis.mode === 'optimized' ? '#2563EB' : '#D97706';
        ctx.lineWidth = 2;
        ctx.beginPath();
        let started = false;
        for (let px = 0; px < plotW; px++) {
          const idx = Math.min(samples.length - 1, Math.floor((px / plotW) * samples.length));
          const f0 = synthesis.f0Contour[idx];
          const env = synthesis.energyContour[idx];
          const x = padLeft + px;
          const normF0 = Math.max(0, Math.min(1, (f0 - 60) / (350 - 60)));
          const y = padTop + plotH * (1 - normF0);
          if (env > 0.01) {
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          } else {
            started = false;
          }
        }
        ctx.stroke();
      } else {
        // Formant Trajectory Layer (F1, F2, F3)
        ctx.fillStyle = '#64748B';
        ctx.font = '400 10px "IBM Plex Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText('3200 Hz', padLeft - 6, padTop + 8);
        ctx.fillText('1600 Hz', padLeft - 6, padTop + plotH * 0.5 + 3);
        ctx.fillText('200 Hz', padLeft - 6, padTop + plotH);

        const drawFormantCurve = (arr: Float32Array, color: string) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let px = 0; px < plotW; px++) {
            const idx = Math.min(arr.length - 1, Math.floor((px / plotW) * arr.length));
            const val = arr[idx];
            const norm = Math.max(0, Math.min(1, (val - 200) / 3000));
            const x = padLeft + px;
            const y = padTop + plotH * (1 - norm);
            if (px === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        };

        drawFormantCurve(synthesis.formantTrajectory.f1, '#2563EB');
        drawFormantCurve(synthesis.formantTrajectory.f2, '#0D9488');
        drawFormantCurve(synthesis.formantTrajectory.f3, '#D97706');
      }
    }

    // Legend top-left inside plot
    ctx.font = '500 11px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'left';
    if (layer === 'waveform_f0') {
      ctx.fillStyle = '#64748B';
      ctx.fillText('Dalga Formu', padLeft + 4, 16);
      ctx.fillStyle = synthesis.mode === 'optimized' ? '#2563EB' : '#D97706';
      ctx.fillText('— F0 Perde Eğrisi (Hz)', padLeft + 84, 16);
    } else {
      ctx.fillStyle = '#2563EB';
      ctx.fillText('— F1', padLeft + 4, 16);
      ctx.fillStyle = '#0D9488';
      ctx.fillText('— F2', padLeft + 44, 16);
      ctx.fillStyle = '#D97706';
      ctx.fillText('— F3 (Koartikülasyon Geçişi)', padLeft + 84, 16);
    }

    // Probe hairline
    if (probeRatio !== null) {
      const px = padLeft + probeRatio * plotW;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(px, padTop);
      ctx.lineTo(px, padTop + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [synthesis, layer, probeRatio]);

  // Draw Turkish Vowel Space (F1 vs F2 inverted clinical acoustic chart)
  useEffect(() => {
    const canvas = vowelCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(240, Math.floor(rect.width));
    const height = 210;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    const padL = 50;
    const padR = 16;
    const padT = 18;
    const padB = 26;
    const w = width - padL - padR;
    const h = height - padT - padB;

    // Standard vowel space: F2 on X (2550 -> 680), F1 on Y (200 -> 860)
    const mapX = (f2: number) => padL + ((2550 - Math.max(680, Math.min(2550, f2))) / 1870) * w;
    const mapY = (f1: number) => padT + ((Math.max(200, Math.min(860, f1)) - 200) / 660) * h;

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, w, h);

    // Axes ticks cleanly outside plot box
    ctx.fillStyle = '#64748B';
    ctx.font = '400 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('200 Hz', padL - 6, padT + 8);
    ctx.fillText('850 Hz', padL - 6, padT + h);
    ctx.textAlign = 'left';
    ctx.fillText('F2: 2550 Hz', padL, height - 8);
    ctx.textAlign = 'right';
    ctx.fillText('680 Hz', padL + w, height - 8);

    // Draw utterance formant trajectory path across vowel space
    const f1Arr = synthesis.formantTrajectory.f1;
    const f2Arr = synthesis.formantTrajectory.f2;
    if (f1Arr.length > 0) {
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.38)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const step = Math.max(1, Math.floor(f1Arr.length / 260));
      let started = false;
      for (let i = 0; i < f1Arr.length; i += step) {
        if (synthesis.energyContour[i] <= 0.02) {
          started = false;
          continue;
        }
        const x = mapX(f2Arr[i]);
        const y = mapY(f1Arr[i]);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    // Plot the 8 Turkish vowels
    (Object.keys(DEFAULT_TURKISH_FORMANTS) as VowelKey[]).forEach((v) => {
      const [f1, f2] = speaker.formants[v];
      const x = mapX(f2);
      const y = mapY(f1);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = '600 11px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(v, x, y + 0.5);
    });
  }, [speaker.formants, synthesis]);

  // Draw Glottal Harmonic Roll-Off Spectrum
  useEffect(() => {
    const canvas = harmonicCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(240, Math.floor(rect.width));
    const height = 210;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    const padL = 36;
    const padR = 14;
    const padT = 22;
    const padB = 26;
    const w = width - padL - padR;
    const h = height - padT - padB;

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, w, h);

    const spec = synthesis.harmonicSpectrum.slice(0, 24);
    const barCount = Math.max(1, spec.length);
    const step = w / barCount;
    const barW = Math.max(2, step * 0.58);

    spec.forEach((amp, i) => {
      const x = padL + i * step + (step - barW) * 0.5;
      const barH = Math.max(2, amp * h);
      const y = padT + h - barH;
      ctx.fillStyle = i === 0 ? '#2563EB' : '#64748B';
      ctx.fillRect(x, y, barW, barH);
    });

    ctx.fillStyle = '#64748B';
    ctx.font = '400 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`k=1 (${speaker.f0.toFixed(0)} Hz)`, padL, height - 8);
    ctx.textAlign = 'right';
    ctx.fillText(`k=${barCount} (${Math.round(speaker.f0 * barCount)} Hz)`, padL + w, height - 8);
  }, [synthesis.harmonicSpectrum, speaker.f0]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const padLeft = 46;
    const padRight = 14;
    const plotW = rect.width - padLeft - padRight;
    const relX = e.clientX - rect.left - padLeft;
    if (relX < 0 || relX > plotW) {
      setProbeRatio(null);
      return;
    }
    setProbeRatio(relX / plotW);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Primary Acoustic Canvas Card */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Üretilen İfade</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{synthesis.durationSec.toFixed(2)} sn</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Geçiş Sürekliliği %{Math.round(synthesis.transitionContinuityScore * 100)}
              </span>
            </div>
            <h1 className="font-display text-lg font-semibold text-slate-900">
              “{synthesis.text}”
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Layer Switch */}
            <div className="flex items-center p-0.5 bg-slate-100 rounded border border-slate-200">
              <button
                type="button"
                onClick={() => setLayer('waveform_f0')}
                className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  layer === 'waveform_f0'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dalga + F0
              </button>
              <button
                type="button"
                onClick={() => setLayer('formants')}
                className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  layer === 'formants'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Formant Yörüngesi
              </button>
            </div>

            <button
              type="button"
              onClick={onReplay}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
              <span>Tekrar Dinle</span>
            </button>

            <button
              type="button"
              onClick={onDownloadWav}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>WAV İndir</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <canvas
            ref={mainCanvasRef}
            data-testid="acoustic-main-canvas"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setProbeRatio(null)}
            className="w-full h-[272px] block rounded border border-slate-200 cursor-crosshair"
          />

          {/* Interactive Crosshair Readout */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-600 min-h-[20px]">
            {probeInfo ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-slate-900 font-medium">t = {probeInfo.timeMs} ms</span>
                <span>Fonem: [{probeInfo.phoneme?.symbol ?? '—'}]</span>
                <span>F0: {probeInfo.f0.toFixed(1)} Hz</span>
                <span>
                  F1/F2/F3: {Math.round(probeInfo.f1)} / {Math.round(probeInfo.f2)} /{' '}
                  {Math.round(probeInfo.f3)} Hz
                </span>
              </div>
            ) : (
              <span className="font-sans text-slate-500">
                Anlık frekans, F1-F3 formant ve fonem sınırlarını ölçmek için grafiğin üzerinde gezinin.
              </span>
            )}
            <span className="text-slate-500">Fs = {synthesis.sampleRate} Hz · 16-bit PCM</span>
          </div>
        </div>
      </section>

      {/* Secondary Scientific Charts: F1-F2 Vowel Space + Glottal Harmonic Spectrum */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Türkçe Ünlü Uzayı (F1 × F2) ve Geçiş İzi
            </h2>
            <span className="text-[11px] font-mono text-slate-500">8 Ünlü</span>
          </div>
          <canvas
            ref={vowelCanvasRef}
            data-testid="vowel-space-canvas"
            className="w-full h-[210px] block rounded border border-slate-200"
          />
          <p className="text-[11px] text-slate-500">
            Mavi eğri, cümle boyunca ses yolunun ünlüler ve ünsüz odakları arasındaki sürekli hareketini gösterir.
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Glottal Harmonik Spektrum (Aₖ Eğimi)
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              k = 1..24
            </span>
          </div>
          <canvas
            ref={harmonicCanvasRef}
            data-testid="harmonic-spectrum-canvas"
            className="w-full h-[210px] block rounded border border-slate-200"
          />
          <p className="text-[11px] text-slate-500">
            x(t) = Σ Aₖ sin(φₖ(t)) kaynağının harmonik genlik dağılımı ve yüksek frekans sönümlenmesi.
          </p>
        </section>
      </div>
    </div>
  );
};
