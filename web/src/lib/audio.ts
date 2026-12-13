/* 合成音效：不依赖任何音频文件，全部用 Web Audio 现场合成。
 * 浏览器要求首次用户手势后才能出声，所以 AudioContext 只在 play/toggle 时创建。 */

export type SoundName = "bell" | "coin" | "water" | "paper" | "seal";

const KEY = "xh_sound";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private listeners = new Set<() => void>();
  enabled = true;

  constructor() {
    try {
      this.enabled = localStorage.getItem(KEY) !== "0";
    } catch {
      this.enabled = true;
    }
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getSnapshot = (): boolean => this.enabled;

  toggle = (): void => {
    this.setEnabled(!this.enabled);
  };

  setEnabled(v: boolean): void {
    this.enabled = v;
    try {
      localStorage.setItem(KEY, v ? "1" : "0");
    } catch {
      /* 隐私模式忽略 */
    }
    if (v) this.ensure();
    for (const fn of this.listeners) fn();
  }

  play(name: SoundName): void {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    switch (name) {
      case "bell":
        this.tone(196, "sine", 2.8, 0.07);
        this.tone(523.25, "sine", 2.2, 0.032);
        this.tone(1046.5, "sine", 1.4, 0.016);
        this.tone(98, "sine", 2.2, 0.04);
        break;
      case "coin":
        this.tone(2100, "triangle", 0.14, 0.04);
        this.tone(2870, "triangle", 0.11, 0.028);
        this.noiseBurst(0.06, 0.035, "highpass", 2400);
        break;
      case "water":
        this.noiseBurst(0.42, 0.11, "lowpass", 1100, 240);
        this.tone(520, "sine", 0.28, 0.035, 150);
        break;
      case "paper":
        this.noiseBurst(0.32, 0.055, "highpass", 950);
        break;
      case "seal":
        this.tone(68, "sine", 0.32, 0.2, 42);
        this.noiseBurst(0.16, 0.08, "lowpass", 260);
        break;
    }
  }

  private ensure(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.55;
        this.master.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  private tone(freq: number, type: OscillatorType, dur: number, gain: number, slideTo?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private noiseBurst(
    dur: number,
    gain: number,
    filterType: BiquadFilterType,
    freq: number,
    toFreq?: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (!this.noise) {
      const len = Math.floor(ctx.sampleRate * 1);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noise = buf;
    }
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t0);
    if (toFreq) filter.frequency.exponentialRampToValueAtTime(Math.max(40, toFreq), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }
}

export const sound = new SoundEngine();
