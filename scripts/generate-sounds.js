#!/usr/bin/env node
'use strict';

// Generates the WAV files in sounds/. Run it again after changing the notes.

const fs = require('fs');
const path = require('path');

const RATE = 22050;
const SECONDS = 1.8;

// [start in seconds, frequency in Hz]
const SOUNDS = {
  'work-done.wav': [[0, 523.25], [0.18, 659.25], [0.36, 783.99], [0.54, 1046.5]],
  'break-over.wav': [[0, 783.99], [0.25, 523.25]],
  'timer-done.wav': [[0, 880], [0.2, 880], [0.4, 880]],
};

// A bell: a few overtones, the higher ones fading faster.
const bell = (time, frequency) => [[1, 1], [2, 0.4], [3, 0.15]].reduce((sum, [multiple, level]) => (
  sum + level * Math.sin(2 * Math.PI * frequency * multiple * time) * Math.exp(-4 * multiple * time)
), 0) * Math.min(1, time / 0.005);

const render = (notes) => {
  const samples = Array.from({ length: RATE * SECONDS }, (_, i) => {
    const time = i / RATE;
    const fadeOut = Math.min(1, (SECONDS - time) / 0.1);
    return fadeOut * notes.reduce((sum, [start, frequency]) => (
      time < start ? sum : sum + bell(time - start, frequency)
    ), 0);
  });
  const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);

  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((sample, i) => wav.writeInt16LE(Math.round(sample / peak * 0.6 * 32767), 44 + i * 2));
  return wav;
};

Object.entries(SOUNDS).forEach(([name, notes]) => {
  fs.writeFileSync(path.join(__dirname, '../sounds', name), render(notes));
});
