/* 场景和表单共用的纯数学函数，首页无需为此加载 WebGL。 */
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
