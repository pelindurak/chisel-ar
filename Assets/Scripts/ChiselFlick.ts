// ChiselFlick.ts — tells a quick pinch-and-flick from a slow pinch-and-move. Pure helper, not a @component.
// Owns: FlickTrack (one pinch in empty space: start, peak speed, travel) and FlickRule (the thresholds).
// A flick is short, travels far enough and is fast at some point; a slow drag or a plain pinch is not.
// Must NOT: touch the scene. ChiselMain samples the positions and decides what a flick does.

export interface FlickRule {
  /** Longest pinch that still counts as a flick (s). */
  maxSec: number;
  /** Shortest distance from pinch start to release (cm). */
  minCm: number;
  /** Peak speed the pinch must reach, measured over about 0.1 s (cm/s). */
  minSpeed: number;
}

export interface FlickResult {
  isFlick: boolean;
  sec: number;
  travelCm: number;
  peakSpeed: number;
}

/** Window the peak speed is measured over (s). Long enough to smooth hand jitter, short enough for a flick. */
const SPEED_WINDOW_SEC = 0.1;

export class FlickTrack {
  private t0: number;
  private p0: vec3;
  private last: vec3;
  private samples: { t: number; p: vec3 }[] = [];
  private peak = 0;

  constructor(t: number, p: vec3) {
    this.t0 = t;
    this.p0 = p;
    this.last = p;
    this.samples.push({ t: t, p: p });
  }

  /** One position per frame while the pinch is held. */
  sample(t: number, p: vec3): void {
    this.last = p;
    this.samples.push({ t: t, p: p });
    // Keep one sample at least a window old as the anchor; drop the older ones.
    while (this.samples.length >= 2 && t - this.samples[1].t >= SPEED_WINDOW_SEC) {
      this.samples.shift();
    }
    const a = this.samples[0];
    const dt = t - a.t;
    if (dt >= 0.03) {
      this.peak = Math.max(this.peak, p.distance(a.p) / dt);
    }
  }

  /** Judge the pinch at release. */
  finish(t: number, rule: FlickRule): FlickResult {
    const sec = t - this.t0;
    const travelCm = this.last.distance(this.p0);
    const isFlick = sec <= rule.maxSec && travelCm >= rule.minCm && this.peak >= rule.minSpeed;
    return { isFlick: isFlick, sec: sec, travelCm: travelCm, peakSpeed: this.peak };
  }
}
