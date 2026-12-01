import React from 'react';
import { AcousticSummary, InteractionState, SpeakerModel, SynthesisResult, TriggerSource } from '../dsp/types';

interface PipelineStripProps {
  triggerSource: TriggerSource;
  inputSummary: AcousticSummary | null;
  brain: InteractionState;
  synthesis: SynthesisResult;
  selfSummary: AcousticSummary;
  speaker: SpeakerModel;
  lastDeltaF0: number;
}

export const PipelineStrip: React.FC<PipelineStripProps> = ({
  triggerSource,
  inputSummary,
  brain,
  synthesis,
  selfSummary,
  speaker,
  lastDeltaF0,
}) => {
  const sourceLabel =
    triggerSource === 'mic'
      ? 'Canlı Mikrofon'
      : triggerSource === 'stimulus'
      ? 'Sentetik Uyaran'
      : triggerSource === 'reference'
      ? 'Referans Ses'
      : 'Metin Girişi';

  const steps = [
    {
      num: '01',
      title: 'Mikrofon / Giriş',
      metric: sourceLabel,
    },
    {
      num: '02',
      title: 'Ses Analizi',
      metric: inputSummary
        ? `${inputSummary.f0 > 0 ? `${inputSummary.f0.toFixed(0)} Hz` : 'Ötümsüz'} · RMS ${inputSummary.rms.toFixed(3)}`
        : 'Doğrudan Sentez',
    },
    {
      num: '03',
      title: 'İç Durum',
      metric: `Dikkat ${Math.round(brain.attention * 100)}% · Uyar. ${Math.round(brain.arousal * 100)}%`,
    },
    {
      num: '04',
      title: 'Cevap Seçimi',
      metric: `${synthesis.phonemes.length} ses birimi`,
    },
    {
      num: '05',
      title: 'Matematiksel Sentez',
      metric: `${synthesis.mode === 'optimized' ? 'Akıcı' : 'Prototip'} · Süreklilik ${Math.round(
        synthesis.transitionContinuityScore * 100
      )}%`,
    },
    {
      num: '06',
      title: 'Öz-Dinleme',
      metric: `${selfSummary.f0 > 0 ? `${selfSummary.f0.toFixed(1)} Hz` : '—'} · Sesli ${Math.round(
        selfSummary.voicedRatio * 100
      )}%`,
    },
    {
      num: '07',
      title: 'Model Güncelleme',
      metric: `F0 ${speaker.f0.toFixed(1)} Hz (${lastDeltaF0 >= 0 ? '+' : ''}${lastDeltaF0.toFixed(2)})`,
    },
  ];

  return (
    <section
      aria-label="Kapalı döngü ses işleme hattı"
      className="bg-white border-b border-slate-200"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 overflow-x-auto">
        <ol className="grid grid-cols-7 min-w-[960px] divide-x divide-slate-200">
          {steps.map((step) => (
            <li key={step.num} className="px-3 first:pl-0 last:pr-0 flex flex-col gap-0.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <span className="font-mono tabular-nums text-blue-600 font-semibold">{step.num}</span>
                <span className="truncate">{step.title}</span>
              </div>
              <div className="font-mono tabular-nums text-xs font-medium text-slate-900 truncate">
                {step.metric}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
};
