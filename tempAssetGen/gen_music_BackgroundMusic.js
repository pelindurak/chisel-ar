const path = require('path');
const fs = require('fs');
const m = require('C:/Users/pelin/.claude/plugins/cache/ls-extensions/ls-clad/1.1.0/skills/build-music/tools');

const PROJECT_ASSETS_SFX = 'D:/Documents/Claude_Documents/Chisel/Assets/GeneratedSFX';
fs.mkdirSync(PROJECT_ASSETS_SFX, { recursive: true });

// Seamless 32 s loop needs an integer bar count: 10 bars of 4/4 at 75 BPM = 32.0 s (closest to ~72).
const bpm = 75;
const BARS = 10;
const LOOP_SEC = BARS * 4 * 60 / bpm;   // 32.0

// I-vi-IV-V in F major; final two bars IV-V so the V resolves into bar 1 (I) on loop.
const progression = ['I', 'vi', 'IV', 'V', 'I', 'vi', 'IV', 'V', 'IV', 'V'];
const { chords, meta } = m.composeChords({ genre: 'lofi', key: 'F3', scale: 'major', progression, voice: 'piano', extension: 'add9' });
console.log('harmony', JSON.stringify(meta), 'bpm', bpm);

const pianoEv = m.chordEvents(chords, { voice: 'piano', bars: BARS, velocity: 58, stagger: 0.18 });
const padEv = m.chordEvents(chords, { voice: 'pad', bars: BARS, velocity: 45 });

// Sparse marimba accents: chord-tone melody, very breathy
const melodyEv = m.composeMelody({
    chords, bars: BARS, notesPerBar: 4, octaveShift: 1, contour: 'arch',
    scale: 'major', scaleRoot: 'F4', restProbability: 0.6,
});
// Thin further: drop accents in bars 0-1 (intro feel) and keep velocity soft
const marimbaEv = melodyEv.filter(e => e.time >= 8).map(e => ({ ...e, velocity: Math.min(e.velocity, 62) }));

// Soft root bass, one note per bar
const bassEv = [];
for (let bar = 0; bar < BARS; bar++) {
    const ch = chords[bar % chords.length];
    let r = ch.root; while (r > 48) r -= 12; while (r < 36) r += 12;
    bassEv.push({ time: bar * 4, beats: 3.5, value: r, velocity: 60 });
}

// Very light brushed shaker on offbeats in the second half only
const shakerMidi = m.DRUM_MAP.shaker.midi;
const shakerEv = [];
for (let bar = 4; bar < BARS; bar++) for (let b = 0; b < 4; b++) shakerEv.push({ time: bar * 4 + b + 0.5, beats: 0.25, value: shakerMidi, velocity: 28 + (b % 2) * 8 });

const tracks = [
    m.track('piano', 'piano', pianoEv, { fx: { hpf: 180, lpf: 3800, reverb: 'largeHall', gain: 0.42 } }),
    m.track('pad', 'pad', padEv, { fx: { hpf: 200, lpf: 2200, chorus: { voices: 3, mix: 0.3 }, reverb: 'largeHall', gain: 0.2, width: 1.3 } }),
    m.track('marimba', 'marimba', marimbaEv, { fx: { hpf: 450, lpf: 5000, reverb: 'largeHall', gain: 0.26, pan: 0.2 } }),
    m.track('bass', 'subBass', bassEv, { fx: { lpf: 220, gain: 0.35 } }),
    m.track('shaker', 'shaker', shakerEv, { fx: { hpf: 5000, gain: 0.08, pan: -0.25 } }),
];

// Render with tail, then fold the tail beyond LOOP_SEC back onto the start for a seamless loop.
const full = m.render(tracks, { bpm, duration: LOOP_SEC + 6, master: { normalize: 'peak', glue: true, width: 1.1 } });
const N = Math.round(LOOP_SEC * 44100);
const L = new Float32Array(N), R = new Float32Array(N);
for (let i = 0; i < full.left.length; i++) { L[i % N] += full.left[i]; R[i % N] += full.right[i]; }
let peak = 0;
for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const g = 0.89 / peak;   // ~-1 dBFS peak; level vs SFX set via AudioComponent volume
for (let i = 0; i < N; i++) { L[i] *= g; R[i] *= g; }
console.log('loop samples', N, 'pre-norm peak', peak.toFixed(3));
m.WavBuilder.write({ left: L, right: R }, path.join(PROJECT_ASSETS_SFX, 'BackgroundMusic.wav'));
