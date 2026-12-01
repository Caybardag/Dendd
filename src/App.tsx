import { useMemo, useRef, useState } from 'react';
import { AcousticViewport } from './components/AcousticViewport';
import { ControlSidebar } from './components/ControlSidebar';
import { MathModelView } from './components/MathModelView';
import { PipelineStrip } from './components/PipelineStrip';
import { SelfListeningLogView } from './components/SelfListeningLogView';
import { TelemetryTray } from './components/TelemetryTray';
import { ActiveTab, TopBar } from './components/TopBar';
import { TurkishPhoneticsView } from './components/TurkishPhoneticsView';
import {
  calibrateSpeakerFromReference,
  createInitialBrain,
  createInitialSpeaker,
  executeAgentTurn,
  generateSyntheticStimulus,
  StimulusPresetId,
} from './dsp/agent';
import { analyzeSignal } from './dsp/analyzer';
import {
  decodeAudioFile,
  downloadWavFile,
  MicCaptureController,
  playSamples,
  recordMicrophoneWithVad,
} from './dsp/audioIo';
import { DEFAULT_TURKISH_FORMANTS } from './dsp/phonetics';
import { synthesizeUtterance } from './dsp/synthesizer';
import {
  AcousticSummary,
  AdaptationLogEntry,
  InteractionState,
  SAMPLE_RATE,
  SpeakerModel,
  SynthesisResult,
  SynthMode,
  TriggerSource,
  VowelKey,
} from './dsp/types';

function createInitialSnapshot() {
  const speaker = createInitialSpeaker();
  const brain = createInitialBrain();
  const initialText = 'Merhaba, ağaçlar rüzgârda sallanıyor.';
  const synthesis = synthesizeUtterance(initialText, speaker, brain, 'optimized', SAMPLE_RATE);
  const selfSummary = analyzeSignal(synthesis.samples, SAMPLE_RATE);
  return { speaker, brain, initialText, synthesis, selfSummary };
}

export default function App() {
  const initial = useMemo(() => createInitialSnapshot(), []);

  const [activeTab, setActiveTab] = useState<ActiveTab>('console');
  const [text, setText] = useState<string>(initial.initialText);
  const [mode, setMode] = useState<SynthMode>('optimized');
  const [speaker, setSpeaker] = useState<SpeakerModel>(initial.speaker);
  const [brain, setBrain] = useState<InteractionState>(initial.brain);
  const [synthesis, setSynthesis] = useState<SynthesisResult>(initial.synthesis);
  const [inputSummary, setInputSummary] = useState<AcousticSummary | null>(null);
  const [selfSummary, setSelfSummary] = useState<AcousticSummary>(initial.selfSummary);
  const [triggerSource, setTriggerSource] = useState<TriggerSource>('manual');
  const [lastDeltaF0, setLastDeltaF0] = useState<number>(0);
  const [logs, setLogs] = useState<AdaptationLogEntry[]>([]);
  const [isBusy, setIsBusy] = useState<boolean>(false);

  const [isListeningMic, setIsListeningMic] = useState<boolean>(false);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const micControllerRef = useRef<MicCaptureController | null>(null);

  const runClosedLoop = async (params: {
    source: TriggerSource;
    inputLabel: string;
    inputSamples?: Float32Array | null;
    explicitText?: string;
    overrideMode?: SynthMode;
    shouldPlay?: boolean;
  }) => {
    setIsBusy(true);
    try {
      const usedMode = params.overrideMode ?? mode;
      const result = executeAgentTurn({
        speaker,
        brain,
        mode: usedMode,
        triggerSource: params.source,
        inputLabel: params.inputLabel,
        inputSamples: params.inputSamples,
        explicitText: params.explicitText,
      });

      setSpeaker(result.nextSpeaker);
      setBrain(result.nextBrain);
      setSynthesis(result.synthesis);
      setInputSummary(result.inputSummary);
      setSelfSummary(result.selfSummary);
      setTriggerSource(params.source);
      setLastDeltaF0(result.nextSpeaker.f0 - speaker.f0);
      setLogs((prev) => [result.logEntry, ...prev].slice(0, 40));

      if (params.shouldPlay !== false) {
        await playSamples(result.synthesis.samples, result.synthesis.sampleRate);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleSynthesizeText = () => {
    const clean = text.trim() || 'Merhaba.';
    if (!text.trim()) setText(clean);
    void runClosedLoop({
      source: 'manual',
      inputLabel: `Metin: “${clean}”`,
      explicitText: clean,
    });
  };

  const handleModeChange = (nextMode: SynthMode) => {
    setMode(nextMode);
    const activeText = text.trim() || synthesis.text;
    const preview = synthesizeUtterance(activeText, speaker, brain, nextMode, SAMPLE_RATE);
    setSynthesis(preview);
    setSelfSummary(analyzeSignal(preview.samples, SAMPLE_RATE));
  };

  const handleRunStimulus = (preset: StimulusPresetId) => {
    setMicNotice(null);
    const stim = generateSyntheticStimulus(preset, SAMPLE_RATE);
    void runClosedLoop({
      source: 'stimulus',
      inputLabel: stim.label,
      inputSamples: stim.samples,
    });
  };

  const handleToggleMic = async () => {
    if (isListeningMic) {
      micControllerRef.current?.stop();
      setIsListeningMic(false);
      setMicLevel(0);
      return;
    }

    setMicNotice(null);
    setIsListeningMic(true);
    const controller = await recordMicrophoneWithVad({
      onLevel: (rms) => setMicLevel(rms),
      onComplete: (samples) => {
        setIsListeningMic(false);
        setMicLevel(0);
        void runClosedLoop({
          source: 'mic',
          inputLabel: `Mikrofon Kaydı (${(samples.length / SAMPLE_RATE).toFixed(2)} sn)`,
          inputSamples: samples,
        });
      },
      onError: (msg) => {
        setIsListeningMic(false);
        setMicLevel(0);
        setMicNotice(msg);
      },
    });
    micControllerRef.current = controller;
  };

  const handleUploadReference = async (file: File) => {
    setMicNotice(null);
    try {
      const samples = await decodeAudioFile(file, SAMPLE_RATE);
      const { calibratedSpeaker, summary } = calibrateSpeakerFromReference(
        speaker,
        samples,
        SAMPLE_RATE
      );
      setSpeaker(calibratedSpeaker);
      setInputSummary(summary);
      setTriggerSource('reference');
      setMicNotice(
        `Referans ses (${file.name}) analiz edildi: F0 ${calibratedSpeaker.f0.toFixed(1)} Hz olarak kalibre edildi.`
      );
      const refText = text.trim() || 'Merhaba, sesini öğrendim.';
      const syn = synthesizeUtterance(refText, calibratedSpeaker, brain, mode, SAMPLE_RATE);
      setSynthesis(syn);
      setSelfSummary(analyzeSignal(syn.samples, SAMPLE_RATE));
    } catch {
      setMicNotice('Ses dosyası çözümlenemedi. Geçerli bir WAV veya MP3 dosyası seçin.');
    }
  };

  const handleResetAll = () => {
    const freshSpeaker = createInitialSpeaker();
    const freshBrain = createInitialBrain();
    const defaultText = 'Merhaba, ağaçlar rüzgârda sallanıyor.';
    const syn = synthesizeUtterance(defaultText, freshSpeaker, freshBrain, mode, SAMPLE_RATE);
    setSpeaker(freshSpeaker);
    setBrain(freshBrain);
    setText(defaultText);
    setSynthesis(syn);
    setInputSummary(null);
    setSelfSummary(analyzeSignal(syn.samples, SAMPLE_RATE));
    setTriggerSource('manual');
    setLastDeltaF0(0);
    setMicNotice(null);
  };

  const comparisonSamples = useMemo(() => {
    const targetText = text.trim() || synthesis.text;
    return {
      optimized: synthesizeUtterance(targetText, speaker, brain, 'optimized', SAMPLE_RATE),
      prototype: synthesizeUtterance(targetText, speaker, brain, 'prototype', SAMPLE_RATE),
    };
  }, [text, synthesis.text, speaker, brain]);

  const handleUpdateVowelFormant = (vowel: VowelKey, idx: 0 | 1 | 2, value: number) => {
    setSpeaker((prev) => {
      const nextTriple = [...prev.formants[vowel]] as [number, number, number];
      nextTriple[idx] = value;
      return {
        ...prev,
        formants: {
          ...prev.formants,
          [vowel]: nextTriple,
        },
      };
    });
  };

  const handleResetFormants = () => {
    setSpeaker((prev) => ({
      ...prev,
      formants: {
        a: [...DEFAULT_TURKISH_FORMANTS.a],
        e: [...DEFAULT_TURKISH_FORMANTS.e],
        ı: [...DEFAULT_TURKISH_FORMANTS.ı],
        i: [...DEFAULT_TURKISH_FORMANTS.i],
        o: [...DEFAULT_TURKISH_FORMANTS.o],
        ö: [...DEFAULT_TURKISH_FORMANTS.ö],
        u: [...DEFAULT_TURKISH_FORMANTS.u],
        ü: [...DEFAULT_TURKISH_FORMANTS.ü],
      },
    }));
  };

  const handleAuditionText = (sampleText: string) => {
    setText(sampleText);
    void runClosedLoop({
      source: 'manual',
      inputLabel: `Fonetik Test: “${sampleText}”`,
      explicitText: sampleText,
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onSynthesizePrimary={handleSynthesizeText}
        isBusy={isBusy}
      />

      <PipelineStrip
        triggerSource={triggerSource}
        inputSummary={inputSummary}
        brain={brain}
        synthesis={synthesis}
        selfSummary={selfSummary}
        speaker={speaker}
        lastDeltaF0={lastDeltaF0}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5">
        {activeTab === 'console' && (
          <div className="flex flex-col lg:flex-row items-start gap-5">
            <ControlSidebar
              text={text}
              onChangeText={setText}
              mode={mode}
              onChangeMode={handleModeChange}
              speaker={speaker}
              onChangeSpeaker={setSpeaker}
              onResetAll={handleResetAll}
              onSynthesizeText={handleSynthesizeText}
              onRunStimulus={handleRunStimulus}
              onToggleMic={handleToggleMic}
              isListeningMic={isListeningMic}
              micLevel={micLevel}
              micNotice={micNotice}
              onUploadReference={handleUploadReference}
            />

            <div className="flex-1 min-w-0 w-full flex flex-col gap-4">
              <AcousticViewport
                synthesis={synthesis}
                speaker={speaker}
                onReplay={() => void playSamples(synthesis.samples, synthesis.sampleRate)}
                onDownloadWav={() =>
                  downloadWavFile(
                    synthesis.samples,
                    `yankilab_${synthesis.mode}_tur_${brain.turns}.wav`,
                    synthesis.sampleRate
                  )
                }
              />

              <TelemetryTray
                brain={brain}
                speaker={speaker}
                inputSummary={inputSummary}
                selfSummary={selfSummary}
              />
            </div>
          </div>
        )}

        {activeTab === 'model' && (
          <MathModelView
            speaker={speaker}
            optimizedSample={comparisonSamples.optimized}
            prototypeSample={comparisonSamples.prototype}
            onComparePlay={(compareMode) => {
              const target =
                compareMode === 'optimized'
                  ? comparisonSamples.optimized
                  : comparisonSamples.prototype;
              setMode(compareMode);
              setSynthesis(target);
              setSelfSummary(analyzeSignal(target.samples, SAMPLE_RATE));
              void playSamples(target.samples, target.sampleRate);
            }}
          />
        )}

        {activeTab === 'phonetics' && (
          <TurkishPhoneticsView
            speaker={speaker}
            onUpdateVowelFormant={handleUpdateVowelFormant}
            onResetFormants={handleResetFormants}
            onAuditionText={handleAuditionText}
          />
        )}

        {activeTab === 'history' && (
          <SelfListeningLogView
            logs={logs}
            onPlayEntry={(entry) => void playSamples(entry.samples, SAMPLE_RATE)}
            onDownloadEntry={(entry) =>
              downloadWavFile(entry.samples, `yankilab_tur_${entry.turn}.wav`, SAMPLE_RATE)
            }
            onClearLogs={() => setLogs([])}
          />
        )}
      </main>
    </div>
  );
}
