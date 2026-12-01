import React from 'react';
import { AcousticSummary, InteractionState, SpeakerModel } from '../dsp/types';

interface TelemetryTrayProps {
  brain: InteractionState;
  speaker: SpeakerModel;
  inputSummary: AcousticSummary | null;
  selfSummary: AcousticSummary;
}

export const TelemetryTray: React.FC<TelemetryTrayProps> = ({
  brain,
  speaker,
  inputSummary,
  selfSummary,
}) => {
  const brainMetrics = [
    { label: 'Dikkat', value: brain.attention, color: 'bg-blue-600' },
    { label: 'Enerji', value: brain.energy, color: 'bg-slate-800' },
    { label: 'Uyarılma', value: brain.arousal, color: 'bg-amber-600' },
    { label: 'Güven', value: brain.trust, color: 'bg-emerald-600' },
  ];

  const rows = [
    {
      name: 'Temel Perde (F0)',
      input: inputSummary ? (inputSummary.f0 > 0 ? `${inputSummary.f0.toFixed(1)} Hz` : 'Ötümsüz') : '—',
      self: selfSummary.f0 > 0 ? `${selfSummary.f0.toFixed(1)} Hz` : 'Ötümsüz',
    },
    {
      name: 'RMS Enerji',
      input: inputSummary ? inputSummary.rms.toFixed(4) : '—',
      self: selfSummary.rms.toFixed(4),
    },
    {
      name: 'Spektral Merkez',
      input: inputSummary ? `${Math.round(inputSummary.spectralCentroid)} Hz` : '—',
      self: `${Math.round(selfSummary.spectralCentroid)} Hz`,
    },
    {
      name: 'Spektral Düzlük',
      input: inputSummary ? inputSummary.spectralFlatness.toFixed(3) : '—',
      self: selfSummary.spectralFlatness.toFixed(3),
    },
    {
      name: 'Sıfır Geçiş (ZCR)',
      input: inputSummary ? inputSummary.zcr.toFixed(3) : '—',
      self: selfSummary.zcr.toFixed(3),
    },
    {
      name: 'Sesli Oranı (V/UV)',
      input: inputSummary ? `${Math.round(inputSummary.voicedRatio * 100)}%` : '—',
      self: `${Math.round(selfSummary.voicedRatio * 100)}%`,
    },
    {
      name: 'Ölçülen Jitter / Shimmer',
      input: inputSummary
        ? `${(inputSummary.jitter * 100).toFixed(2)}% / ${(inputSummary.shimmer * 100).toFixed(1)}%`
        : '—',
      self: `${(selfSummary.jitter * 100).toFixed(2)}% / ${(selfSummary.shimmer * 100).toFixed(1)}%`,
    },
    {
      name: 'Tahmini Formantlar (F1/F2/F3)',
      input: inputSummary ? inputSummary.estimatedFormants.join(' / ') + ' Hz' : '—',
      self: selfSummary.estimatedFormants.join(' / ') + ' Hz',
    },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* InteractionBrain Internal States */}
      <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              İç Durum (InteractionBrain)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{brain.developmentalStage}</p>
          </div>
          <div className="text-right font-mono tabular-nums">
            <div className="text-[11px] text-slate-500">Konuşma Turu</div>
            <div className="text-lg font-semibold text-slate-900">#{brain.turns}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {brainMetrics.map((m) => (
            <div key={m.label} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">{m.label}</span>
                <span className="font-mono tabular-nums text-slate-900 font-semibold">
                  {Math.round(m.value * 100)}%
                </span>
              </div>
              <div className="h-1.5 bg-slate-100 rounded overflow-hidden">
                <div
                  className={`h-full ${m.color} transition-transform duration-200 origin-left`}
                  style={{ transform: `scaleX(${Math.max(0.02, m.value)})` }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2 border-t border-slate-100 flex flex-col gap-1 text-xs">
          <span className="font-medium text-slate-500">Cevap Seçim Gerekçesi</span>
          <p className="text-slate-800">{brain.lastResponseReason}</p>
          <div className="mt-1 flex items-center gap-3 font-mono tabular-nums text-[11px] text-slate-500">
            <span>Hedef F0: {speaker.f0.toFixed(1)} Hz</span>
            <span aria-hidden="true">·</span>
            <span>Hedef Enerji: {speaker.energy.toFixed(3)}</span>
          </div>
        </div>
      </section>

      {/* AcousticAnalyzer Comparison Table */}
      <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Akustik Analiz ve Öz-Dinleme Karşılaştırması
          </h2>
          <span className="text-xs text-slate-500">Dış Girdi vs. Öz-Dinleme Çıktısı</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">Akustik Özellik</th>
                <th className="py-2 px-3 font-medium">Dış Girdi (Dinlenen)</th>
                <th className="py-2 pl-3 font-medium text-blue-700">Öz-Dinleme (Üretilen)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.name}>
                  <td className="py-2 pr-3 text-slate-700 font-medium">{row.name}</td>
                  <td className="py-2 px-3 font-mono tabular-nums text-slate-600">{row.input}</td>
                  <td className="py-2 pl-3 font-mono tabular-nums text-slate-900 font-medium">
                    {row.self}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
