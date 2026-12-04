const path = require('path');
const fs = require('fs');
const m = require('C:/Users/pelin/.claude/plugins/cache/ls-extensions/ls-clad/1.1.0/skills/build-music/tools');

const PROJECT_ASSETS_SFX = 'D:/Documents/Claude_Documents/Chisel/Assets/GeneratedSFX';
fs.mkdirSync(PROJECT_ASSETS_SFX, { recursive: true });

const bpm = 120;            // user asked ~120 BPM
const DURATION = 3.5;       // 7 beats
const n = (s) => m.music_theory.noteToMidi(s);

// I-IV-V-I in C major — rising 16th-note arpeggios, one beat per chord, then a held I chord.
const arps = [
    ['C4', 'E4', 'G4', 'C5'],   // I
    ['F4', 'A4', 'C5', 'F5'],   // IV
    ['G4', 'B4', 'D5', 'G5'],   // V
];
const marimbaEv = [];
const glockEv = [];
arps.forEach((notes, ci) => {
    notes.forEach((nm, i) => {
        const t = ci + i * 0.25;
        marimbaEv.push({ time: t, beats: 0.25, value: n(nm), velocity: 82 + i * 6 + ci * 4 });
        // glock doubles an octave up on the 2nd and 4th 16th for sparkle
        if (i % 2 === 1) glockEv.push({ time: t, beats: 0.5, value: n(nm) + 12, velocity: 70 + ci * 6 });
    });
});
// Final I chord at beat 3: marimba roll (decaying 32nds) + glockenspiel sustained chord
const finalChord = ['C4', 'E4', 'G4', 'C5', 'E5'];
finalChord.forEach((nm, i) => marimbaEv.push({ time: 3 + i * 0.04, beats: 1, value: n(nm), velocity: 108 }));
for (let k = 1; k < 10; k++) {
    const t = 3 + k * 0.25;
    ['C5', 'E5', 'G5'].forEach((nm, i) => marimbaEv.push({ time: t + i * 0.03, beats: 0.25, value: n(nm), velocity: Math.max(30, 90 - k * 7) }));
}
['C6', 'E6', 'G6', 'C7'].forEach((nm, i) => glockEv.push({ time: 3 + i * 0.06, beats: 3.5, value: n(nm), velocity: 95 - i * 6 }));

// Light shaker 8ths throughout the arp, one last accent on the landing
const shakerMidi = m.DRUM_MAP.shaker.midi;
const shakerEv = [];
for (let t = 0; t <= 3; t += 0.5) shakerEv.push({ time: t, beats: 0.25, value: shakerMidi, velocity: t === 3 ? 70 : 45 });

const tracks = [
    m.track('marimba', 'marimba', marimbaEv, { fx: { hpf: 150, lpf: 7000, reverb: 'mediumRoom', gain: 0.55, pan: -0.1 } }),
    m.track('glock', 'bell', glockEv, { fx: { hpf: 800, lpf: 11000, reverb: 'largeHall', gain: 0.32, pan: 0.15 } }),
    m.track('shaker', 'shaker', shakerEv, { fx: { hpf: 4000, gain: 0.18, pan: 0.3 } }),
];

const out = m.render(tracks, { bpm, duration: DURATION, master: { normalize: 'peak', glue: true, width: 1.15 } });
// Gentle fade over final 0.35 s so the sustained chord doesn't cut abruptly
const fadeN = Math.floor(0.35 * 44100);
const L = out.left.length;
for (let i = 0; i < fadeN; i++) {
    const g = Math.pow(1 - i / fadeN, 2);
    out.left[L - fadeN + i] *= g; out.right[L - fadeN + i] *= g;
}
console.log('meta', JSON.stringify({ bpm, key: 'C4', progression: 'I-IV-V-I', voices: ['marimba', 'bell(glock)', 'shaker'] }));
m.WavBuilder.write(out, path.join(PROJECT_ASSETS_SFX, 'SolveFanfare.wav'));
