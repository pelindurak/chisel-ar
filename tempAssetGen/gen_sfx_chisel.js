const path = require('path'); const fs = require('fs');
const audio = require('C:/Users/pelin/.claude/plugins/cache/ls-extensions/ls-clad/1.1.0/skills/build-sfx/tools');
const PROJECT_ASSETS_SFX = 'D:/Documents/Claude_Documents/Chisel/Assets/GeneratedSFX';
fs.mkdirSync(PROJECT_ASSETS_SFX, { recursive: true });
const SR = audio.SAMPLE_RATE, p = audio.sfx_presets, fx = audio.mix_bus.applyFx;
const S = (t) => Math.floor(t * SR);
const isSt = (b) => !!(b && b.left);
const toSt = (b) => isSt(b) ? b : { left: Float32Array.from(b), right: Float32Array.from(b) };
function fit(b, dur, fade = 0.012) {
  const n = S(dur);
  const cut = (a) => { const o = new Float32Array(n); o.set(a.subarray(0, Math.min(n, a.length))); audio.fadeOut(o, fade); return o; };
  return isSt(b) ? { left: cut(b.left), right: cut(b.right) } : cut(b);
}
function fadeIn(b, sec) {
  const n = S(sec);
  const one = (a) => { for (let i = 0; i < Math.min(n, a.length); i++) a[i] *= i / n; return a; };
  if (isSt(b)) { one(b.left); one(b.right); } else one(b);
  return b;
}
// Level after peak mastering (1 = full scale), for sounds that should sit quieter.
const GAIN = { PuzzleSummon: 0.25 };
function layer(dur, parts) { // parts: [buf, offsetSec, gain]
  const st = parts.some(([b]) => isSt(b)); const n = S(dur);
  const out = st ? { left: new Float32Array(n), right: new Float32Array(n) } : new Float32Array(n);
  for (const [b0, off, g] of parts) {
    if (st) { const b = toSt(b0); audio.addInto(out.left, b.left.subarray(0, Math.max(0, n - S(off))), S(off), g); audio.addInto(out.right, b.right.subarray(0, Math.max(0, n - S(off))), S(off), g); }
    else audio.addInto(out, b0.subarray(0, Math.max(0, n - S(off))), S(off), g);
  }
  return out;
}
const R = {
  ChiselPop: () => {
    const body = p.impact({ material: 'wood', size: 0.6 });
    const pop = p.uiPop({ pitch: -5 });
    const crumb = audio.granular.grainCloud({ source: 'pink', duration: 0.12, grainSizeMs: 6, density: 120, panSpread: 0.3, filter: { type: 'hp', freq: 2800, Q: 0.7 } });
    return fit(fx(layer(0.25, [[body, 0, 0.75], [pop, 0, 0.35], [crumb, 0.03, 0.18]]), { hpf: 90, lpf: 7000 }), 0.25);
  },
  MarkTick: () => {
    const tick = p.uiClick({ character: 'soft', pitch: 5 });
    const air = audio.whiteNoise(0.04, 0.5); audio.adsrExp(air, 0.001, 0.01, 0, 0.03, 4);
    return fit(fx(layer(0.12, [[tick, 0, 0.9], [fx(air, { bpf: { center: 4500, Q: 1.2 } }), 0, 0.15]]), { hpf: 200, lpf: 9000 }), 0.12, 0.02);
  },
  // v2: under 250 ms (was 300 ms).
  RestoreWhoosh: () => {
    const w = p.whoosh({ duration: 0.17, size: 0.6, direction: 'up' });
    const click = p.uiClick({ character: 'soft' });
    return fit(fx(layer(0.22, [[w, 0, 0.7], [click, 0.15, 0.6]]), { hpf: 150 }), 0.22, 0.01);
  },
  ModeClick: () => fit(fx(p.uiClick({ character: 'soft' }), { hpf: 120 }), 0.08, 0.008),
  // v2: two soft wooden knocks (lighter, higher, the second one quieter).
  CheckWrong: () => {
    const k1 = p.impact({ material: 'wood', size: 0.8 });
    const k2 = p.impact({ material: 'wood', size: 0.9 });
    return fit(fx(layer(0.32, [[k1, 0, 0.7], [k2, 0.12, 0.5]]), { hpf: 120, lpf: 3200 }), 0.32, 0.03);
  },
  // v2: about 700 ms (was 600 ms). Softened (user: too loud and sharp): darker filter,
  // much quieter sparkle, 80 ms fade-in, and -12 dB after mastering (see GAIN).
  PuzzleSummon: () => {
    const w = p.whoosh({ duration: 0.66, size: 1.0, direction: 'up' });
    const sp = p.sparkle({ duration: 0.7 });
    return fadeIn(fit(fx(layer(0.7, [[w, 0, 0.75], [sp, 0.1, 0.06]]), { hpf: 150, lpf: 3500 }), 0.7, 0.06), 0.08);
  },
  BlockLand: () => {
    const t = p.impact({ material: 'wood', size: 1.6 });
    const s = p.impact({ material: 'soft', size: 1.2 });
    return fit(fx(layer(0.25, [[t, 0, 0.6], [s, 0, 0.5]]), { hpf: 60, lpf: 1800 }), 0.25, 0.03);
  },
};
// Read a 16-bit PCM WAV (as written by WavBuilder) into Float32 channels.
function readWav(file) {
  const b = fs.readFileSync(file);
  let off = 12, ch = 1, data = null;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === 'fmt ') ch = b.readUInt16LE(off + 10);
    if (id === 'data') data = b.subarray(off + 8, off + 8 + size);
    off += 8 + size + (size & 1);
  }
  const n = Math.floor(data.length / (2 * ch));
  const chans = Array.from({ length: ch }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) chans[c][i] = data.readInt16LE((i * ch + c) * 2) / 32767;
  return ch === 2 ? { left: chans[0], right: chans[1] } : chans[0];
}
// Pitch-shift by resampling (also changes length, like a tape speed change).
function repitch(b, semis) {
  const k = Math.pow(2, semis / 12);
  const one = (a) => {
    const n = Math.floor((a.length - 1) / k), o = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i * k, j = Math.floor(x), f = x - j; o[i] = a[j] * (1 - f) + a[j + 1] * f; }
    audio.fadeOut(o, 0.008); return o;
  };
  return isSt(b) ? { left: one(b.left), right: one(b.right) } : one(b);
}
// v2: ChiselPop pitch variants. They repitch the existing ChiselPop.wav (left unchanged),
// so all five pops are the same sound; the Lens plays one at random.
const POP_VARIANTS = { ChiselPop_m3: -3, ChiselPop_m15: -1.5, ChiselPop_p15: 1.5, ChiselPop_p3: 3 };
const V = {
  ChiselPopVariants: () => {
    const base = readWav(path.join(PROJECT_ASSETS_SFX, 'ChiselPop.wav'));
    return Object.entries(POP_VARIANTS).map(([name, s]) => [name, repitch(base, s)]);
  },
};

// Usage: node gen_sfx_chisel.js [Name ...]   (no names = every sound in R)
const wanted = process.argv.slice(2);
const jobs = wanted.length ? wanted : Object.keys(R);
const results = [];
function save(name, buf, master) {
  if (master) { const m = audio.mix_bus.masterChain(buf, { normalize: 'peak' }); if (m) buf = m; }
  const g = GAIN[name];
  if (g !== undefined) for (const c of (isSt(buf) ? [buf.left, buf.right] : [buf])) for (let i = 0; i < c.length; i++) c[i] *= g;
  const file = path.join(PROJECT_ASSETS_SFX, name + '.wav');
  audio.WavBuilder.write(buf, file);
  const chans = isSt(buf) ? [buf.left, buf.right] : [buf]; let pk = 0;
  for (const c of chans) for (let i = 0; i < c.length; i++) pk = Math.max(pk, Math.abs(c[i]));
  results.push({ name, path: file, duration_s: +(chans[0].length / SR).toFixed(3), peak_db: +(20 * Math.log10(pk)).toFixed(2), bytes: fs.statSync(file).size });
}
for (const name of jobs) {
  try {
    if (R[name]) save(name, R[name](), true);
    else if (V[name]) for (const [n, b] of V[name]()) save(n, b, false);
    else results.push({ name, error: 'unknown sound; use one of ' + Object.keys(R).concat(Object.keys(V)).join(', ') });
  } catch (e) { results.push({ name, error: String(e && e.stack || e) }); }
}
console.log(JSON.stringify(results, null, 1));
