/* 3D 舞台的公共工具：数学、缓动、噪声、画布与补间管理 */
import * as THREE from "three";

export const TAU = Math.PI * 2;

export const clamp = (x: number, lo = 0, hi = 1): number => Math.min(Math.max(x, lo), hi);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => {
  const k = clamp(t);
  return k * k * (3 - 2 * k);
};
export const easeOutCubic = (t: number): number => 1 - (1 - clamp(t)) ** 3;
export const easeInCubic = (t: number): number => clamp(t) ** 3;
export const easeOutExpo = (t: number): number => {
  const k = clamp(t);
  return k >= 1 ? 1 : 1 - 2 ** (-10 * k);
};
export const easeInOutCubic = (t: number): number => {
  const k = clamp(t);
  return k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
};
export const easeOutBack = (t: number): number => {
  const k = clamp(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2;
};
/** 帧率无关的指数趋近 */
export const damp = (cur: number, target: number, lambda: number, dt: number): number =>
  lerp(cur, target, 1 - Math.exp(-lambda * dt));

/** mulberry32：可复现的伪随机 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(n: number): number {
  const s = Math.sin(n * 127.1) * 43758.5453123;
  return s - Math.floor(s);
}
export function noise1(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash(i), hash(i + 1), u);
}
export function fbm1(x: number, oct = 4): number {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * noise1(x);
    norm += amp;
    x *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

/** 与全站一致的楷体优先字体栈 */
export const FONT = '"Kaiti SC","STKaiti","KaiTi","Songti SC","STSong","SimSun","Noto Serif SC",serif';

export interface Canvas2D {
  c: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
}

export function canvas2d(w: number, h: number): Canvas2D {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) throw new Error("2D canvas unavailable");
  return { c, g };
}

export function texFrom(
  c: HTMLCanvasElement,
  opts: { srgb?: boolean; repeat?: boolean } = {},
): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = 4;
  return t;
}

/* ---------------- 补间 ---------------- */
export type Ease = (t: number) => number;

export interface TweenSpec {
  dur: number;
  delay?: number;
  ease?: Ease;
  update: (k: number) => void;
  done?: () => void;
}

interface TweenRec extends TweenSpec {
  t: number;
  alive: boolean;
}

/** 极简补间管理器：所有编排都走这里，卸载时一次清空 */
export class Tweens {
  private recs: TweenRec[] = [];

  add(spec: TweenSpec): this {
    this.recs.push({ ...spec, t: -(spec.delay ?? 0), alive: true });
    return this;
  }

  wait(sec: number): Promise<void> {
    return new Promise((res) => {
      this.add({ dur: 0, delay: sec, update: () => {}, done: res });
    });
  }

  update(dt: number): void {
    for (const r of this.recs) {
      if (!r.alive) continue;
      r.t += dt;
      if (r.t < 0) continue;
      const k = r.dur <= 0 ? 1 : clamp(r.t / r.dur);
      r.update((r.ease ?? smooth)(k));
      if (k >= 1) {
        r.alive = false;
        r.done?.();
      }
    }
    if (this.recs.length > 96) this.recs = this.recs.filter((r) => r.alive);
  }

  clear(): void {
    this.recs.length = 0;
  }
}

/** 递归释放几何体 / 材质 / 贴图 */
export function disposeTree(root: THREE.Object3D): void {
  const resources = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) resources.add(mesh.geometry);
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const m of mats) {
      for (const v of Object.values(m as unknown as Record<string, unknown>)) {
        if (v && (v as THREE.Texture).isTexture) resources.add(v as THREE.Texture);
      }
      resources.add(m);
    }
  });
  for (const resource of resources) resource.dispose();
}
