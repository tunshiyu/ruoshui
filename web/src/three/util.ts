import * as THREE from "three";
import { clamp, smooth } from "./math";

export * from "./math";

/** 与全站一致的楷体优先字体栈 */
export const FONT = '"Kaiti SC","STKaiti","KaiTi","Songti SC","STSong","SimSun","Noto Serif SC",serif';

export interface Canvas2D {
  c: HTMLCanvasElement | OffscreenCanvas;
  g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
}

export function canvas2d(w: number, h: number): Canvas2D {
  const c = typeof document === "undefined" ? new OffscreenCanvas(w, h) : document.createElement("canvas");
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("2D canvas unavailable");
  return { c, g };
}

export function texFrom(
  c: Canvas2D["c"],
  opts: { srgb?: boolean; repeat?: boolean } = {},
): THREE.CanvasTexture<Canvas2D["c"]> {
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
