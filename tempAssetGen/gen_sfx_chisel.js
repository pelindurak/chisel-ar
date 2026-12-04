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
  RestoreWhoosh: () => {
    const w = p.whoosh({ duration: 0.28, size: 0.6, direction: 'up' });
    const click = p.uiClick({ character: 'soft' });
    return fit(fx(layer(0.3, [[w, 0, 0.7], [click, 0.24, 0.6]]), { hpf: 150 }), 0.3, 0.01);
  },
  ModeClick: () => fit(fx(p.uiClick({ character: 'soft' }), { hpf: 120 }), 0.08, 0.008),
  CheckWrong: () => {
    const k1 = p.impact({ material: 'wood', size: 1.3 });
    const k2 = p.impact({ material: 'wood', size: 1.4 });
    return fit(fx(layer(0.35, [[k1, 0, 0.8], [k2, 0.13, 0.7]]), { hpf: 80, lpf: 2200 }), 0.35, 0.03);
  },
  PuzzleSummon: () => {
    const w = p.whoosh({ duration: 0.6, size: 0.8, direction: 'up' });
    const sp = p.sparkle({ duration: 0.6 });
    return fit(fx(layer(0.6, [[w, 0, 0.75], [sp, 0.05, 0.2]]), { hpf: 150, lpf: 9000 }), 0.6, 0.04);
  },
  BlockLand: () => {
    const t = p.impact({ material: 'wood', size: 1.6 });
    const s = p.impact({ material: 'soft', size: 1.2 });
    return fit(fx(layer(0.25, [[t, 0, 0.6], [s, 0, 0.5]]), { hpf: 60, lpf: 1800 }), 0.25, 0.03);
  },
};
const results = [];
for (const name of Object.keys(R)) {
  try {
    let buf = R[name]();
    const m = audio.mix_bus.masterChain(buf, { normalize: 'peak' }); if (m) buf = m;
    const file = path.join(PROJECT_ASSETS_SFX, name + '.wav');
    audio.WavBuilder.write(buf, file);
    const chans = isSt(buf) ? [buf.left, buf.right] : [buf]; let pk = 0;
    for (const c of chans) for (let i = 0; i < c.length; i++) pk = Math.max(pk, Math.abs(c[i]));
    results.push({ name, path: file, duration_s: +(chans[0].length / SR).toFixed(3), peak_db: +(20 * Math.log10(pk)).toFixed(2), bytes: fs.statSync(file).size });
  } catch (e) { results.push({ name, error: String(e && e.stack || e) }); }
}
console.log(JSON.stringify(results, null, 1));
