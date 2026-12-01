import React from 'react';
import { SpeakerModel, SynthesisResult } from '../dsp/types';

interface MathModelViewProps {
  speaker: SpeakerModel;
  optimizedSample: SynthesisResult;
  prototypeSample: SynthesisResult;
  onComparePlay: (mode: 'optimized' | 'prototype') => void;
}

export const MathModelView: React.FC<MathModelViewProps> = ({
  speaker,
  optimizedSample,
  prototypeSample,
  onComparePlay,
}) => {
  const modules = [
    {
      index: '01',
      title: 'GlottalSource — Sürekli Fazlı Harmonik Kaynak',
      equation: 'φ[n+1] = φ[n] + 2π · F0[n] / Fs   |   x(t) = Σ Aₖ sin(kφ(t)) + aspirasyon(t)',
      explanation:
        'İlk prototipte her ünlü bloğunda faz sıfırlanıyor ve hece birleşimlerinde tıklama/kesinti oluşuyordu. Optimize motorda faz tüm cümle boyunca kesintisiz ilerler; Ornstein-Uhlenbeck kaymasıyla doğal mikro-jitter/shimmer ve açık faz senkronlu nefes gürültüsü eklenir.',
      liveValues: `F0 = ${speaker.f0.toFixed(1)} Hz · Jitter = ${speaker.jitter.toFixed(
        3
      )} · Shimmer = ${speaker.shimmer.toFixed(3)} · Nefeslilik = ${speaker.breathiness.toFixed(3)}`,
    },
    {
      index: '02',
      title: 'Koartikülasyon — Kosinüs Formant İnterpolasyonu',
      equation: 'Fₘ(t) = Fₘ,önceki · (1 - α(t)) + Fₘ,sonraki · α(t),   α(t) = 3t² - 2t³',
      explanation:
        'Fonemler arasında ani zıplamalar yerine, kosinüs yumuşatmalı geçiş penceresi içinde F1, F2 ve F3 hedefleri örnekten örneğe sürekli harmanlanır. Ünsüz odak frekansları (locus) komşu ünlüye göre uyarlanır.',
      liveValues: `Koartikülasyon Penceresi = ${speaker.coarticulationMs} ms · Geçiş Sürekliliği = %${Math.round(
        optimizedSample.transitionContinuityScore * 100
      )}`,
    },
    {
      index: '03',
      title: 'VocalTract — Birim DC Kazançlı 4-Formant Kaskad Filtre',
      equation: 'Hₖ(z) = (1 - 2rₖcosθₖ + rₖ²) / (1 - 2rₖcosθₖz⁻¹ + rₖ²z⁻²)',
      explanation:
        'Her örnekte güncellenen 4 ardışık rezonatör (F1–F4), temel perde enerjisini korurken ünlü tınısını şekillendirir. Sürtünmeli ve patlamalı ünsüzler için paralel dinamik bant-geçiş yolu eklenmiştir.',
      liveValues: `Örnek (a): F1=${speaker.formants.a[0]} Hz, F2=${speaker.formants.a[1]} Hz, F3=${speaker.formants.a[2]} Hz · F4=3450 Hz`,
    },
    {
      index: '04',
      title: 'Prosody — Cümle Boyu Perde ve Vurgu Eğrisi',
      equation: 'F0(u) = F0_taban + ΔF0 · [yay(u) + düşüş/soru(u) + vurgu(u)]',
      explanation:
        'Sabit veya fonem başına tekrarlayan perde yerine, cümle başında hafif yükseliş, sözcük sonu vurgulu ünlülerde tepe ve soru cümlelerinde (?) son yükselme uygulanır.',
      liveValues: `Prosodi Aralığı = ±${speaker.f0Range} Hz · Enerji = ${speaker.energy.toFixed(2)}`,
    },
    {
      index: '05',
      title: 'SelfListener — Öz-Dinleme ve EMA Parametre Güncelleme',
      equation: 'F0_yeni = (1 - η)·F0_eski + η·F0_ölçülen',
      explanation:
        'Ajan kendi ürettiği WAV tamponunu AcousticAnalyzer üzerinden tekrar analiz eder; gerçekleşen F0 ve RMS enerjiyi hedef modeliyle kıyaslayarak parametrelerini yavaşça kalibre eder.',
      liveValues: `Öğrenme Hızı (η) = ${speaker.learningRate.toFixed(3)}`,
    },
  ];

  return (
    <div className="max-w-[1200px] mx-auto flex flex-col gap-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-900">
              Prototip vs. Optimize Matematiksel Model Karşılaştırması
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Aynı ifade (“{optimizedSample.text}”) üzerinde eski parçalı yöntem ile yeni sürekli koartikülasyon motorunun nicel farkları.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onComparePlay('prototype')}
              className="px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              Prototip Sesini Dinle
            </button>
            <button
              type="button"
              onClick={() => onComparePlay('optimized')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Optimize Sesi Dinle
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Boyut</th>
                <th className="py-2.5 px-4 font-medium text-amber-700">İlk Prototip (Parçalı)</th>
                <th className="py-2.5 pl-4 font-medium text-blue-700">Optimize Akıcı Motor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-3 pr-4 font-medium text-slate-800">Hece Geçiş Sürekliliği</td>
                <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                  %{Math.round(prototypeSample.transitionContinuityScore * 100)} (fonem sınırında sıfıra düşüş)
                </td>
                <td className="py-3 pl-4 font-mono tabular-nums text-slate-900 font-semibold">
                  %{Math.round(optimizedSample.transitionContinuityScore * 100)} (sürekli zarf ve koartikülasyon)
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-slate-800">Glottal Faz Yönetimi</td>
                <td className="py-3 px-4 text-slate-600">Her ünlüde faz = 0 sıfırlanır</td>
                <td className="py-3 pl-4 text-slate-900">Cümle boyunca kesintisiz faz integrasyonu</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-slate-800">Yumuşak G (ğ) Yaklaşımı</td>
                <td className="py-3 px-4 text-slate-600">35 ms tam sessizlik boşluğu</td>
                <td className="py-3 pl-4 text-slate-900">Önceki ünlüde 1.5× uzatma + komşu ünlüye formant kayması</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-slate-800">Ünsüz Modellemesi</td>
                <td className="py-3 px-4 text-slate-600">Sabit bant beyaz gürültü blokları</td>
                <td className="py-3 pl-4 text-slate-900">
                  Ötümlü ses bandı, durma-patlama (VOT), genizsil sönümleme ve odak geçişi
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 5 Mathematical Modules */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {modules.map((m) => (
          <article key={m.index} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold text-blue-600">{m.index}.</span>
              <h2 className="font-display text-sm font-semibold text-slate-900">{m.title}</h2>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded px-3 py-2 font-mono text-xs text-slate-800 overflow-x-auto">
              {m.equation}
            </div>
            <p className="text-xs leading-relaxed text-slate-600">{m.explanation}</p>
            <div className="pt-2 border-t border-slate-100 font-mono tabular-nums text-[11px] text-slate-500">
              {m.liveValues}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
