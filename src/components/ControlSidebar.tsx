import React, { useRef } from 'react';
import { Mic, RotateCcw, Square, Upload, Volume2 } from 'lucide-react';
import { StimulusPresetId } from '../dsp/agent';
import { SpeakerModel, SynthMode } from '../dsp/types';

interface ControlSidebarProps {
  text: string;
  onChangeText: (val: string) => void;
  mode: SynthMode;
  onChangeMode: (mode: SynthMode) => void;
  speaker: SpeakerModel;
  onChangeSpeaker: (updater: (prev: SpeakerModel) => SpeakerModel) => void;
  onResetAll: () => void;
  onSynthesizeText: () => void;
  onRunStimulus: (preset: StimulusPresetId) => void;
  onToggleMic: () => void;
  isListeningMic: boolean;
  micLevel: number;
  micNotice: string | null;
  onUploadReference: (file: File) => void;
}

const SAMPLE_PHRASES = [
  'Merhaba.',
  'Ağaçlar rüzgârda güzel sallanıyor.',
  'Seni dikkatle dinliyorum.',
  'Yağmur yağarken doğa uyanır.',
  'Bugün nasılsın?',
];

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  text,
  onChangeText,
  mode,
  onChangeMode,
  speaker,
  onChangeSpeaker,
  onResetAll,
  onSynthesizeText,
  onRunStimulus,
  onToggleMic,
  isListeningMic,
  micLevel,
  micNotice,
  onUploadReference,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const updateField = <K extends keyof SpeakerModel>(key: K, value: SpeakerModel[K]) => {
    onChangeSpeaker((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <aside className="w-full lg:w-[356px] shrink-0 bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-6">
      {/* Section 1: Utterance & Synthesis Mode */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            01. Metin ve Sentez Motoru
          </h2>
          <button
            type="button"
            onClick={onResetAll}
            title="Modeli sıfırla"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sıfırla</span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="utterance-input" className="text-xs font-medium text-slate-600">
            Sentezlenecek Türkçe İfade
          </label>
          <textarea
            id="utterance-input"
            rows={2}
            value={text}
            onChange={(e) => onChangeText(e.target.value)}
            placeholder="Örn: Merhaba, ağaçlar çok güzel."
            className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_PHRASES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => onChangeText(phrase)}
              className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer ${
                text === phrase
                  ? 'bg-blue-50 border-blue-300 text-blue-700 font-medium'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {phrase}
            </button>
          ))}
        </div>

        {/* Segmented Control for Engine Comparison */}
        <div className="flex flex-col gap-1.5 pt-1">
          <span className="text-xs font-medium text-slate-600">Matematiksel Sentez Modu</span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md border border-slate-200">
            <button
              type="button"
              onClick={() => onChangeMode('optimized')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'optimized'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Optimize Akıcı
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('prototype')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'prototype'
                  ? 'bg-white text-amber-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              İlk Prototip (Parçalı)
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">
            {mode === 'optimized'
              ? 'Sürekli glottal faz, kosinüs koartikülasyon geçişi ve uzatmalı ğ kayması aktif.'
              : 'Orijinal Python prototipi: her fonem bağımsız sinüs penceresiyle birleştirilir, ğ boşluk bırakır.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onSynthesizeText}
          className="w-full py-2 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md transition-colors cursor-pointer"
        >
          Metni Sentezle ve Öz-Dinle
        </button>
      </div>

      <hr className="border-slate-200" />

      {/* Section 2: Microphone & External Acoustic Stimulus */}
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-sm font-semibold text-slate-900">
          02. Dinleme ve Uyaran Girişi
        </h2>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleMic}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
              isListeningMic
                ? 'bg-rose-600 border-rose-700 text-white hover:bg-rose-700'
                : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
            }`}
          >
            {isListeningMic ? (
              <>
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Dinlemeyi Bitir</span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                <span>Mikrofonla Dinle</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>Referans Yükle</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadReference(f);
              e.target.value = '';
            }}
          />
        </div>

        {isListeningMic && (
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-600">
              <span>VAD Mikrofon Seviyesi</span>
              <span>{(micLevel * 100).toFixed(1)}%</span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-transform duration-75 origin-left"
                style={{ transform: `scaleX(${Math.min(1, micLevel * 6)})` }}
              />
            </div>
          </div>
        )}

        {micNotice && (
          <p role="status" className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-2">
            {micNotice}
          </p>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-slate-500">
            Mikrofonsuz Test İçin Sentetik Ses Uyaranları
          </span>
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => onRunStimulus('adult_calm')}
              className="flex items-center justify-between px-3 py-1.5 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>Sakin Yetişkin Sesi</span>
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">128 Hz</span>
            </button>
            <button
              type="button"
              onClick={() => onRunStimulus('high_pitch_joy')}
              className="flex items-center justify-between px-3 py-1.5 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                <span>Yüksek Perde (Neşeli)</span>
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">265 Hz</span>
            </button>
            <button
              type="button"
              onClick={() => onRunStimulus('whisper_breath')}
              className="flex items-center justify-between px-3 py-1.5 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                <span>Fısıltılı Nefes (Ötümsüz)</span>
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">Gürültü</span>
            </button>
          </div>
        </div>
      </div>

      <hr className="border-slate-200" />

      {/* Section 3: SpeakerModel Mathematical Parameters */}
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-sm font-semibold text-slate-900">
          03. Konuşmacı Modeli Parametreleri
        </h2>

        <SliderControl
          id="param-f0"
          label="Temel Perde (F0)"
          value={speaker.f0}
          min={85}
          max={330}
          step={1}
          unit="Hz"
          decimals={1}
          onChange={(v) => updateField('f0', v)}
        />
        <SliderControl
          id="param-f0range"
          label="Prosodi Perde Aralığı"
          value={speaker.f0Range}
          min={5}
          max={70}
          step={1}
          unit="Hz"
          decimals={0}
          onChange={(v) => updateField('f0Range', v)}
        />
        <SliderControl
          id="param-coart"
          label="Koartikülasyon Penceresi"
          value={speaker.coarticulationMs}
          min={10}
          max={65}
          step={1}
          unit="ms"
          decimals={0}
          onChange={(v) => updateField('coarticulationMs', v)}
        />
        <SliderControl
          id="param-energy"
          label="Ses Enerjisi"
          value={speaker.energy}
          min={0.25}
          max={0.95}
          step={0.01}
          unit=""
          decimals={2}
          onChange={(v) => updateField('energy', v)}
        />
        <SliderControl
          id="param-breath"
          label="Nefeslilik (Aspirasyon)"
          value={speaker.breathiness}
          min={0}
          max={0.24}
          step={0.005}
          unit=""
          decimals={3}
          onChange={(v) => updateField('breathiness', v)}
        />
        <SliderControl
          id="param-jitter"
          label="Mikro-Perde (Jitter)"
          value={speaker.jitter}
          min={0}
          max={0.025}
          step={0.001}
          unit=""
          decimals={3}
          onChange={(v) => updateField('jitter', v)}
        />
        <SliderControl
          id="param-shimmer"
          label="Genlik Titreşimi (Shimmer)"
          value={speaker.shimmer}
          min={0}
          max={0.12}
          step={0.005}
          unit=""
          decimals={3}
          onChange={(v) => updateField('shimmer', v)}
        />
        <SliderControl
          id="param-lr"
          label="Öz-Dinleme Öğrenme Hızı"
          value={speaker.learningRate}
          min={0.01}
          max={0.2}
          step={0.005}
          unit=""
          decimals={3}
          onChange={(v) => updateField('learningRate', v)}
        />
      </div>
    </aside>
  );
};

interface SliderControlProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  decimals: number;
  onChange: (val: number) => void;
}

const SliderControl: React.FC<SliderControlProps> = ({
  id,
  label,
  value,
  min,
  max,
  step,
  unit,
  decimals,
  onChange,
}) => {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={id} className="text-slate-600 font-medium">
          {label}
        </label>
        <span className="font-mono tabular-nums text-slate-900 font-medium">
          {value.toFixed(decimals)}
          {unit ? ` ${unit}` : ''}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="lab-slider"
      />
    </div>
  );
};
