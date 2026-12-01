import React from 'react';
import { Download, Trash2, Volume2 } from 'lucide-react';
import { AdaptationLogEntry } from '../dsp/types';

interface SelfListeningLogViewProps {
  logs: AdaptationLogEntry[];
  onPlayEntry: (entry: AdaptationLogEntry) => void;
  onDownloadEntry: (entry: AdaptationLogEntry) => void;
  onClearLogs: () => void;
}

export const SelfListeningLogView: React.FC<SelfListeningLogViewProps> = ({
  logs,
  onPlayEntry,
  onDownloadEntry,
  onClearLogs,
}) => {
  // Ordered chronologically for trajectory chart
  const chronological = [...logs].reverse();

  const renderDriftChart = () => {
    if (chronological.length < 2) {
      return (
        <div className="h-36 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded bg-slate-50">
          F0 adaptasyon eğrisini görmek için en az 2 konuşma turu çalıştırın.
        </div>
      );
    }

    const w = 680;
    const h = 140;
    const padL = 44;
    const padR = 16;
    const padT = 16;
    const padB = 22;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const allF0 = chronological.flatMap((e) => [
      e.newF0,
      e.selfSummary.f0 > 0 ? e.selfSummary.f0 : e.newF0,
    ]);
    const minF0 = Math.max(60, Math.floor(Math.min(...allF0) - 12));
    const maxF0 = Math.min(400, Math.ceil(Math.max(...allF0) + 12));
    const span = Math.max(20, maxF0 - minF0);

    const mapX = (i: number) => padL + (i / Math.max(1, chronological.length - 1)) * plotW;
    const mapY = (f0: number) => padT + (1 - (f0 - minF0) / span) * plotH;

    const modelPath = chronological
      .map((e, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapY(e.newF0).toFixed(1)}`)
      .join(' ');

    const selfPath = chronological
      .map((e, i) => {
        const val = e.selfSummary.f0 > 0 ? e.selfSummary.f0 : e.newF0;
        return `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapY(val).toFixed(1)}`;
      })
      .join(' ');

    return (
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-36 border border-slate-200 rounded bg-white"
        role="img"
        aria-label="Öz-dinleme F0 adaptasyon grafiği"
      >
        <line x1={padL} y1={padT} x2={padL + plotW} y2={padT} stroke="#E2E8F0" />
        <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#E2E8F0" />
        <text x={padL - 6} y={padT + 8} textAnchor="end" fontSize="10" fill="#64748B" fontFamily="IBM Plex Mono">
          {maxF0}
        </text>
        <text x={padL - 6} y={padT + plotH} textAnchor="end" fontSize="10" fill="#64748B" fontFamily="IBM Plex Mono">
          {minF0}
        </text>

        <path d={selfPath} fill="none" stroke="#D97706" strokeWidth="1.5" strokeDasharray="4 3" />
        <path d={modelPath} fill="none" stroke="#2563EB" strokeWidth="2" />

        {chronological.map((e, i) => (
          <circle key={e.id} cx={mapX(i)} cy={mapY(e.newF0)} r="3" fill="#2563EB" />
        ))}
      </svg>
    );
  };

  return (
    <div className="max-w-[1200px] mx-auto flex flex-col gap-6">
      <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-900">
              Öz-Dinleme (SelfListener) Adaptasyon Geçmişi
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Her konuşma turunda ajanın kendi ürettiği sesi dinleyip F0 ve enerji modelini nasıl güncellediğini izleyin.
            </p>
          </div>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 bg-white border border-slate-300 rounded-md transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Geçmişi Temizle</span>
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-blue-600 inline-block" />
              <span>Güncellenmiş Model F0 (Hz)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-t border-dashed border-amber-600 inline-block" />
              <span>Öz-Dinlemede Ölçülen F0 (Hz)</span>
            </span>
          </div>
          {renderDriftChart()}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">Tur</th>
                <th className="py-2 px-3 font-medium">Tetikleyici</th>
                <th className="py-2 px-3 font-medium">Üretilen İfade</th>
                <th className="py-2 px-3 font-medium">Mod</th>
                <th className="py-2 px-3 font-medium">Ölçülen Öz-F0</th>
                <th className="py-2 px-3 font-medium">Model F0 Güncellemesi</th>
                <th className="py-2 px-3 font-medium">Güven</th>
                <th className="py-2 pl-3 font-medium text-right">WAV</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((entry) => {
                const delta = entry.newF0 - entry.prevF0;
                return (
                  <tr key={entry.id}>
                    <td className="py-2.5 pr-3 font-mono tabular-nums font-semibold text-slate-900">
                      #{entry.turn}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 max-w-[180px] truncate">
                      {entry.inputLabel}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      “{entry.responseText}”
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {entry.mode === 'optimized' ? 'Akıcı' : 'Prototip'}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700">
                      {entry.selfSummary.f0 > 0 ? `${entry.selfSummary.f0.toFixed(1)} Hz` : '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-900">
                      {entry.prevF0.toFixed(1)} → {entry.newF0.toFixed(1)} Hz{' '}
                      <span className={delta >= 0 ? 'text-blue-600' : 'text-amber-700'}>
                        ({delta >= 0 ? '+' : ''}
                        {delta.toFixed(2)})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700">
                      {Math.round(entry.brainSnapshot.trust * 100)}%
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPlayEntry(entry)}
                          aria-label={`Tur ${entry.turn} sesini dinle`}
                          className="p-1.5 text-blue-600 hover:bg-blue-50 rounded border border-slate-200 cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadEntry(entry)}
                          aria-label={`Tur ${entry.turn} WAV indir`}
                          className="p-1.5 text-slate-600 hover:bg-slate-100 rounded border border-slate-200 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-500">
                    Henüz kayıtlı tur bulunmuyor.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
