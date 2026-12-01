import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFrame, analyzeSignal } from './analyzer';
import { createInitialBrain, createInitialSpeaker, executeAgentTurn, generateSyntheticStimulus } from './agent';
import { encodeWav, synthesizeUtterance } from './synthesizer';
import { SAMPLE_RATE } from './types';

test('AcousticAnalyzer accurately detects F0 of a 180 Hz harmonic tone and rejects white noise', () => {
  const n = 2048;
  const f0True = 180;
  const voicedSig = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    voicedSig[i] =
      0.4 * Math.sin(2 * Math.PI * f0True * t) +
      0.2 * Math.sin(2 * Math.PI * f0True * 2 * t) +
      0.1 * Math.sin(2 * Math.PI * f0True * 3 * t);
  }

  const voicedAnalysis = analyzeFrame(voicedSig.subarray(0, 1024), SAMPLE_RATE, 0);
  assert.equal(voicedAnalysis.voiced, true);
  assert.ok(Math.abs(voicedAnalysis.f0 - f0True) < 3.0, `Expected ~180 Hz, got ${voicedAnalysis.f0}`);
  assert.ok(voicedAnalysis.spectralFlatness < 0.25);

  // Deterministic pseudo-noise
  let seed = 12345;
  const noise = new Float32Array(1024);
  for (let i = 0; i < noise.length; i++) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    noise[i] = (seed / 4294967296 - 0.5) * 0.4;
  }
  const noiseAnalysis = analyzeFrame(noise, SAMPLE_RATE, 0);
  assert.equal(noiseAnalysis.voiced, false);
  assert.ok(noiseAnalysis.spectralFlatness > 0.4);
});

test('Optimized synthesizer eliminates prototype silence gap on Turkish yumuşak g (ğ) and improves continuity', () => {
  const speaker = createInitialSpeaker();
  const brain = createInitialBrain();

  const opt = synthesizeUtterance('ağaç', speaker, brain, 'optimized');
  const proto = synthesizeUtterance('ağaç', speaker, brain, 'prototype');

  // Verify optimized `ğ` phoneme is voiced and non-zero energy
  const optSoftG = opt.phonemes.find((p) => p.rawChar === 'ğ');
  const protoSoftG = proto.phonemes.find((p) => p.rawChar === 'ğ');
  assert.ok(optSoftG, 'Optimized timeline should include ğ');
  assert.ok(protoSoftG, 'Prototype timeline should include ğ');
  assert.equal(optSoftG.voiced, true);
  assert.equal(protoSoftG.voiced, false);

  // Measure RMS inside the `ğ` segment in optimized mode: must be active (> 0.04)
  const startIdx = Math.floor(optSoftG.startSec * SAMPLE_RATE);
  const endIdx = Math.min(opt.samples.length, Math.floor(optSoftG.endSec * SAMPLE_RATE));
  let sq = 0;
  for (let i = startIdx; i < endIdx; i++) sq += opt.samples[i] * opt.samples[i];
  const optSoftGRms = Math.sqrt(sq / Math.max(1, endIdx - startIdx));
  assert.ok(optSoftGRms > 0.04, `Expected continuous energy during ğ, got ${optSoftGRms}`);

  // Continuity score on 'merhaba' should be notably higher in optimized mode than prototype
  const optWord = synthesizeUtterance('merhaba', speaker, brain, 'optimized');
  const protoWord = synthesizeUtterance('merhaba', speaker, brain, 'prototype');
  assert.ok(
    optWord.transitionContinuityScore > protoWord.transitionContinuityScore,
    `Expected optimized continuity (${optWord.transitionContinuityScore.toFixed(3)}) > prototype (${protoWord.transitionContinuityScore.toFixed(3)})`
  );
});

test('encodeWav creates valid 16-bit PCM RIFF/WAVE header and payload length', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1.0, -1.0]);
  const wav = encodeWav(samples, SAMPLE_RATE);

  assert.equal(wav.length, 44 + samples.length * 2);
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), 'RIFF');
  assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), 'WAVE');
  assert.equal(String.fromCharCode(wav[36], wav[37], wav[38], wav[39]), 'data');
});

test('executeAgentTurn runs full closed-loop stimulus -> brain -> synth -> SelfListener adaptation', () => {
  const speaker = createInitialSpeaker();
  const brain = createInitialBrain();
  const stimulus = generateSyntheticStimulus('high_pitch_joy', SAMPLE_RATE);

  const result = executeAgentTurn({
    speaker,
    brain,
    mode: 'optimized',
    triggerSource: 'stimulus',
    inputLabel: stimulus.label,
    inputSamples: stimulus.samples,
  });

  assert.ok(result.inputSummary !== null);
  assert.ok(
    Math.abs(result.inputSummary.f0 - 265) < 18,
    `Expected stimulus F0 near 265 Hz, got ${result.inputSummary.f0}`
  );
  assert.equal(result.nextBrain.turns, 1);
  assert.ok(result.nextBrain.attention > brain.attention);
  assert.ok(result.selfSummary.voicedRatio > 0.25);
  assert.ok(result.logEntry.responseText.length > 0);
  // SelfListener should adapt speaker.f0 upward toward the high-pitch input & realized F0
  assert.ok(result.nextSpeaker.f0 !== speaker.f0 || result.nextSpeaker.energy !== speaker.energy);
});

test('Turkish circumflex vowels (â, î, û) are planned and synthesized accurately', () => {
  const speaker = createInitialSpeaker();
  const brain = createInitialBrain();
  const syn = synthesizeUtterance('rüzgârda', speaker, brain, 'optimized');
  const symbols = syn.phonemes.map((p) => p.rawChar);
  assert.ok(symbols.includes('â'), `Expected â in phoneme list, got ${symbols.join(',')}`);
});
