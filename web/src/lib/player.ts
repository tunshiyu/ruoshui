/* 播放器：同一张专辑的曲目，只在「起卦」「出结果」两个节点换曲。
 * A 常驻（首页 / 提问 / 分享）· B 起卦 · C 断语
 * 规则：最近 5 首不重播；交叉淡化 5s；音效时 -3dB 压低 0.3s 再 0.8s 抬回；
 * AI 加载再压 2dB；preload="none" 懒加载，移动端只走极简子集。 */

export type Scene = "idle" | "casting" | "result" | "share";
export type PoolId = "a" | "b" | "c";

export interface Track {
  id: string;
  pool: PoolId;
  title: string;
  artist: string;
  license: string;
  src: string;
  /** 极简版（移动端）收录 */
  minimal?: boolean;
}

const BASE = import.meta.env.BASE_URL || "/";

export const POOL_NAME: Record<PoolId, string> = {
  a: "常驻",
  b: "起卦",
  c: "断语",
};

export const TRACKS: Track[] = [
  {
    id: "tea",
    pool: "a",
    title: "A Cup of Tea",
    artist: "Snabisch",
    license: "CC0",
    src: `${BASE}music/a/cup-of-tea.mp3`,
    minimal: true,
  },
  {
    id: "cat",
    pool: "b",
    title: "Cat Caffé",
    artist: "Snabisch",
    license: "CC0",
    src: `${BASE}music/b/cat-caffe.mp3`,
    minimal: true,
  },
  {
    id: "bartender",
    pool: "b",
    title: "Bartender",
    artist: "Snabisch",
    license: "CC0",
    src: `${BASE}music/b/bartender.mp3`,
  },
  {
    id: "rainy",
    pool: "c",
    title: "Rainy Forest",
    artist: "Snabisch",
    license: "CC0",
    src: `${BASE}music/c/rainy-forest.mp3`,
    minimal: true,
  },
  {
    id: "morning",
    pool: "c",
    title: "Morning Rain",
    artist: "Snabisch",
    license: "CC0",
    src: `${BASE}music/c/morning-rain.mp3`,
    minimal: true,
  },
];

export const COVER = `${BASE}cover.jpg`;
export const CREDIT = "曲库：Snabisch《lofi Compilation》· OpenGameArt · CC0";

const KEY_ENABLED = "xh_bgm";
const KEY_VOLUME = "xh_bgm_vol";

export interface PlayerState {
  playing: boolean;
  enabled: boolean;
  started: boolean;
  scene: Scene;
  trackId: string;
  progress: number;
  duration: number;
  volume: number;
}

function read(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 隐私模式忽略 */
  }
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const FADE_MS = 5000;
const TICK_MS = 50;

interface Slot {
  el: HTMLAudioElement;
  track: Track;
  fade: number;
  target: number;
}

class Player {
  private slots: Slot[] = [];
  private prefetch: { track: Track; el: HTMLAudioElement } | null = null;
  private timer: number | null = null;
  private history: string[] = [];
  private base: Scene = "idle";
  private override: Scene | null = null;
  private loadMul = 1;
  private pulseAt = -1e9;
  private listeners = new Set<() => void>();
  private snap: PlayerState;
  private readonly minimal: boolean;

  constructor() {
    const vol = Number(read(KEY_VOLUME, "0.6"));
    this.minimal =
      typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false);
    this.snap = {
      playing: false,
      enabled: read(KEY_ENABLED, "1") !== "0",
      started: false,
      scene: "idle",
      trackId: TRACKS[0].id,
      progress: 0,
      duration: 0,
      volume: Number.isFinite(vol) ? clamp01(vol) : 0.6,
    };
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getSnapshot = (): PlayerState => this.snap;

  private emit(patch: Partial<PlayerState>): void {
    this.snap = { ...this.snap, ...patch };
    for (const fn of this.listeners) fn();
  }

  private get scene(): Scene {
    return this.override ?? this.base;
  }

  private poolOf(scene: Scene): PoolId {
    return scene === "casting" ? "b" : scene === "result" ? "c" : "a";
  }

  /* ---------------- 选曲 ---------------- */

  private pick(pool: PoolId): Track {
    const all = TRACKS.filter((t) => t.pool === pool && (!this.minimal || t.minimal));
    const fresh = all.filter((t) => !this.history.includes(t.id));
    const pool0 = fresh.length ? fresh : all.length ? all : TRACKS;
    const track = pool0[Math.floor(Math.random() * pool0.length)];
    this.history = [track.id, ...this.history].slice(0, 5);
    return track;
  }

  private current(): Track {
    return TRACKS.find((t) => t.id === this.snap.trackId) ?? TRACKS[0];
  }

  /* ---------------- 播放 ---------------- */

  private makeEl(track: Track, preload: "none" | "auto"): HTMLAudioElement {
    const el = new Audio();
    el.preload = preload;
    el.volume = 0;
    el.src = track.src;
    return el;
  }

  private wire(slot: Slot): void {
    const { el } = slot;
    el.addEventListener("timeupdate", () => {
      if (this.slots[0] !== slot) return;
      this.emit({
        progress: el.duration ? el.currentTime / el.duration : 0,
        duration: Number.isFinite(el.duration) ? el.duration : 0,
      });
      if (el.duration && el.duration - el.currentTime < 25) this.prefetchNext(slot.track.pool);
    });
    el.addEventListener("ended", () => {
      if (this.slots[0] === slot) this.next(true);
    });
  }

  /** 当前曲快结束时才预载下一首，避免一次性拉全部音频 */
  private prefetchNext(pool: PoolId): void {
    if (this.prefetch) return;
    const track = this.pick(pool);
    this.prefetch = { track, el: this.makeEl(track, "auto") };
  }

  private startTrack(track: Track, crossfade: boolean): void {
    const old = this.slots[0];
    const slot: Slot =
      this.prefetch?.track.id === track.id
        ? { el: this.prefetch.el, track, fade: 0, target: 1 }
        : { el: this.makeEl(track, "auto"), track, fade: 0, target: 1 };
    this.prefetch = null;
    this.wire(slot);
    if (old && crossfade) {
      old.target = 0;
      this.slots = [slot, old];
    } else {
      if (old) {
        old.el.pause();
        old.el.src = "";
      }
      this.slots = [slot];
    }
    this.emit({ trackId: track.id, progress: 0, duration: 0 });
    void slot.el.play().then(
      () => this.emit({ playing: true, started: true, enabled: true }),
      () => {
        /* 被策略拦下：等下一次手势 */
      },
    );
    this.ensureTick();
  }

  /** 必须在用户手势里调用 */
  async play(): Promise<void> {
    if (this.snap.playing) return;
    if (!this.slots.length) {
      this.startTrack(this.pick(this.poolOf(this.scene)), false);
      return;
    }
    try {
      await this.slots[0].el.play();
      this.emit({ playing: true, started: true, enabled: true });
      write(KEY_ENABLED, "1");
    } catch {
      /* 等待下一次手势 */
    }
  }

  toggle(): void {
    if (this.snap.playing) {
      for (const s of this.slots) s.el.pause();
      this.emit({ playing: false, enabled: false });
      write(KEY_ENABLED, "0");
      return;
    }
    this.emit({ enabled: true });
    write(KEY_ENABLED, "1");
    void this.play();
  }

  next(auto = false): void {
    const pool = this.current().pool;
    this.startTrack(this.pick(auto ? pool : this.poolOf(this.scene)), true);
  }

  prev(): void {
    this.startTrack(this.pick(this.poolOf(this.scene)), true);
  }

  setIndex(id: string): void {
    const track = TRACKS.find((t) => t.id === id);
    if (track) this.startTrack(track, true);
  }

  seek(p: number): void {
    const el = this.slots[0]?.el;
    if (el?.duration) el.currentTime = el.duration * clamp01(p);
  }

  setVolume(v: number): void {
    this.emit({ volume: clamp01(v) });
    write(KEY_VOLUME, String(this.snap.volume));
    this.applyVolumes();
  }

  /* ---------------- 状态与让位 ---------------- */

  /** 只在「起卦」与「出结果」两个节点换曲；回到首页、打开分享都不打断当前曲 */
  setScene(scene: Scene): void {
    if (this.base === scene) return;
    this.base = scene;
    this.emit({ scene: this.scene });
    if (!this.snap.playing) return;
    if (scene !== "casting" && scene !== "result") return;
    if (this.current().pool === this.poolOf(scene)) return;
    this.startTrack(this.pick(this.poolOf(scene)), true);
  }

  /** 分享卡只改状态显示，不换曲 */
  flashScene(scene: Scene | null): void {
    this.override = scene;
    this.emit({ scene: this.scene });
  }

  /** 音效响起：-3dB 压 0.3s，再用 0.8s 抬回 */
  duckPulse(): void {
    this.pulseAt = performance.now();
    this.ensureTick();
  }

  /** AI 断语加载中再压 2dB */
  setLoadDuck(on: boolean): void {
    this.loadMul = on ? 0.79 : 1;
    this.applyVolumes();
  }

  private pulseMul(now: number): number {
    const dt = now - this.pulseAt;
    if (dt < 0 || dt > 1160) return 1;
    if (dt < 60) return 1 - 0.3 * (dt / 60);
    if (dt < 360) return 0.7;
    return 0.7 + 0.3 * ((dt - 360) / 800);
  }

  private applyVolumes(): void {
    const mul = this.snap.volume * this.loadMul * this.pulseMul(performance.now());
    for (const s of this.slots) s.el.volume = clamp01(mul * s.fade);
  }

  private ensureTick(): void {
    if (this.timer !== null) return;
    this.timer = window.setInterval(this.tick, TICK_MS);
  }

  private tick = (): void => {
    let active = false;
    for (const s of this.slots) {
      if (s.fade !== s.target) {
        const step = TICK_MS / FADE_MS;
        s.fade = s.target > s.fade ? Math.min(s.target, s.fade + step) : Math.max(s.target, s.fade - step);
        active = true;
      }
    }
    if (performance.now() - this.pulseAt < 1200) active = true;
    this.applyVolumes();
    /* 淡出的旧曲到 0 就停掉，释放连接 */
    if (this.slots.length > 1 && this.slots[1].fade <= 0) {
      const gone = this.slots.pop();
      gone?.el.pause();
      if (gone) gone.el.src = "";
    }
    if (!active && this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  };
}

export const player = new Player();

/** 首次用户手势后自动起播（播放器自身的点击除外） */
export function installPlayerAutostart(): () => void {
  const events = ["pointerdown", "keydown", "touchstart"] as const;
  const onGesture = (e: Event) => {
    const el = e.target as HTMLElement | null;
    if (el?.closest?.("[data-player]")) return;
    if (!player.getSnapshot().enabled) return;
    void player.play();
    if (player.getSnapshot().started) {
      for (const name of events) window.removeEventListener(name, onGesture, true);
    }
  };
  for (const name of events) window.addEventListener(name, onGesture, true);
  return () => {
    for (const name of events) window.removeEventListener(name, onGesture, true);
  };
}
