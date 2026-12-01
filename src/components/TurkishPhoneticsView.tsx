import React from 'react';
import { Volume2 } from 'lucide-react';
import { CONSONANT_MAP, DEFAULT_TURKISH_FORMANTS, VOWEL_DESCRIPTIONS } from '../dsp/phonetics';
import { FormantTriple, SpeakerModel, VowelKey } from '../dsp/types';

interface TurkishPhoneticsViewProps {
  speaker: SpeakerModel;
  onUpdateVowelFormant: (vowel: VowelKey, idx: 0 | 1 | 2, value: number) => void;
  onResetFormants: () => void;
  onAuditionText: (sampleText: string) => void;
}

export const TurkishPhoneticsView: React.FC<TurkishPhoneticsViewProps> = ({
  speaker,
  onUpdateVowelFormant,
  onResetFormants,
  onAuditionText,
}) => {
  const vowels = Object.keys(DEFAULT_TURKISH_FORMANTS) as VowelKey[];
  const consonants = Object.entries(CONSONANT_MAP);

  return (
    <div className="max-w-[1200px] mx-auto flex flex-col gap-6">
      {/* Vowel Formant Calibration Table */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-900">
              Türkçe Ünlü Formantları ve Fonetik Kurallar
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              8 Türkçe ünlünün F1, F2, F3 rezonans hedeflerini doğrudan ayarlayın veya tek tıkla seslendirin.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetFormants}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Varsayılan Formantlara Dön
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">Ünlü</th>
                <th className="py-2 px-3 font-medium">Sınıflandırma</th>
                <th className="py-2 px-3 font-medium">F1 (Hz)</th>
                <th className="py-2 px-3 font-medium">F2 (Hz)</th>
                <th className="py-2 px-3 font-medium">F3 (Hz)</th>
                <th className="py-2 pl-3 font-medium text-right">Dinle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vowels.map((v) => {
                const desc = VOWEL_DESCRIPTIONS[v];
                const vals: FormantTriple = speaker.formants[v];
                return (
                  <tr key={v}>
                    <td className="py-2.5 pr-3 font-display text-base font-bold text-slate-900">
                      /{v}/
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">
                      {desc.backness} · {desc.rounding} · {desc.height}
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        aria-label={`${v} ünlüsü F1 frekansı`}
                        type="number"
                        min={200}
                        max={1000}
                        step={10}
                        value={vals[0]}
                        onChange={(e) => onUpdateVowelFormant(v, 0, Number(e.target.value) || 250)}
                        className="w-20 px-2 py-1 font-mono tabular-nums text-xs border border-slate-300 rounded bg-slate-50 focus:bg-white focus:border-blue-600 focus:outline-none"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        aria-label={`${v} ünlüsü F2 frekansı`}
                        type="number"
                        min={600}
                        max={2600}
                        step={10}
                        value={vals[1]}
                        onChange={(e) => onUpdateVowelFormant(v, 1, Number(e.target.value) || 800)}
                        className="w-20 px-2 py-1 font-mono tabular-nums text-xs border border-slate-300 rounded bg-slate-50 focus:bg-white focus:border-blue-600 focus:outline-none"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        aria-label={`${v} ünlüsü F3 frekansı`}
                        type="number"
                        min={1800}
                        max={3400}
                        step={10}
                        value={vals[2]}
                        onChange={(e) => onUpdateVowelFormant(v, 2, Number(e.target.value) || 2200)}
                        className="w-20 px-2 py-1 font-mono tabular-nums text-xs border border-slate-300 rounded bg-slate-50 focus:bg-white focus:border-blue-600 focus:outline-none"
                      />
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => onAuditionText(desc.example)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded border border-blue-200 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{desc.example}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Yumuşak G (ğ) & Consonant Locus Profiles */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Ünsüz Odak (Locus) Profili ve Yumuşak G (ğ) Kuralı
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Türkçede “ğ” sessiz bir ünsüz değil, önceki ünlüyü uzatan ve sonraki ünlüye formant köprüsü kuran bir geçiş birimidir. Ön ünlüler (e, i, ö, ü) yanındaki k/g/l sesleri damaksıllaştırılarak F2 odakları yükseltilir.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAuditionText('ağaç yağmur göğüs')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>“ağaç yağmur göğüs” Dinle</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {consonants.map(([char, spec]) => (
            <div
              key={char}
              className="border border-slate-200 rounded p-3 flex flex-col gap-1 bg-slate-50/60"
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-bold text-slate-900">/{char}/</span>
                <span className="text-[11px] font-mono text-slate-500">
                  {spec.voiced ? 'Ötümlü' : 'Ötümsüz'} · {Math.round(spec.durationSec * 1000)} ms
                </span>
              </div>
              <div className="text-xs text-slate-600">{spec.note}</div>
              <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-0.5">
                Odak F2: {spec.locus[1]} Hz
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
