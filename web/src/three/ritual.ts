import { clamp, lerp, smooth, TAU } from "./math";
import type { Phase } from "./stage";

const YAO_POS = ["初", "二", "三", "四", "五", "上"];

export function lineName(value: number, index: number): string {
  const num = value === 7 || value === 9 ? "九" : "六";
  if (index === 0) return `初${num}`;
  if (index === 5) return `上${num}`;
  return `${num}${YAO_POS[index]}`;
}

export function lineKind(value: number): string {
  return value === 9 ? "老阳 · 动" : value === 7 ? "少阳" : value === 6 ? "老阴 · 动" : "少阴";
}

export type Sheet = "peek" | "half" | "full";
export interface StageLayout {
  width: number;
  height: number;
  panelWidth: number;
  panelHeight: number;
  stacked: boolean;
}

// 以未被浮层覆盖的区域为取景框，改变投影，不裁切画布与鼠标坐标。
export function composition(
  { width: w, height: h, panelWidth, panelHeight, stacked }: StageLayout,
  phase: Phase,
) {
  const side = !stacked && (phase === "idle" || phase === "result");
  const left = side && phase === "idle" ? panelWidth : 0;
  const right = side && phase === "result" ? panelWidth : 0;
  const top = stacked ? 48 : 66;
  const bottom = side ? 0 : Math.min(h * 0.68, panelHeight);
  const height = Math.max(160, h - top - bottom);
  const width = w - left - right;
  const reveal = phase === "result" || phase === "revealing";
  const scale = Math.min(height, width / (phase === "casting" ? 0.87 : 1.05));
  // 镜头到特写铜钱约 10.5 个单位，三枚并排约 4.6 个单位宽。
  const closeupScale = Math.min(2.05, (10.5 * 0.7 * width * 0.88) / (scale * 4.6));
  return {
    closeupScale,
    x: (left - right) / 2,
    y: (top - bottom) / 2 + (phase === "idle" ? height * 0.025 : 0),
    fov: (2 * Math.atan((h * (reveal ? 0.389 : phase === "casting" ? 0.35 : 0.39)) / scale) * 360) / TAU,
    radius: reveal ? 15 : phase === "casting" ? 13 : 15.8,
    polar: reveal ? 1.36 : phase === "casting" ? 1.338 : 1.407,
    aim: reveal ? 4.05 : phase === "casting" ? 2.25 : 2.72,
  };
}

export function coinFaces(value: number, random: () => number) {
  const faces = [0, 1, 2].map((i) => i < value - 6);
  for (let i = 2; i > 0; i--) {
    const o = Math.floor(random() * (i + 1));
    [faces[i], faces[o]] = [faces[o], faces[i]];
  }
  return faces;
}

export function flight(k: number, index: number, face: boolean, turns: number) {
  const u = clamp(k / 0.78);
  const bounce = clamp((k - 0.78) / 0.22);
  const arc = 4 * u * (1 - u);
  return {
    x: (index - 1) * (1.82 - 0.28 * u) + Math.sin(index * 4 + 1) * arc * 0.3,
    y: 0.14 + 1.04 * (1 - u) + (2.76 + (index === 1 ? 0.74 : 0)) * arc + 0.23 * Math.sin(bounce * Math.PI),
    z: 3.65 - 1.64 * u + (index === 1 ? 0.66 : 0),
    spin: (face ? 0 : Math.PI) + (1 - u) * turns * TAU + Math.sin(bounce * Math.PI) * 0.23,
    tilt: arc * (index - 1) * 0.63 + 0.24 * Math.sin(u * TAU) * arc,
  };
}

// 落水、回弹全结束后才亮面。末爻留出更长的停顿，再收拢成卦。
export const tossTiming = { flight: 0.72, stagger: 0.04, show: 0.64, finale: 0.98 };
export function closeup(index: number, face: boolean, seconds: number, duration: number, size: number) {
  const rise = smooth(seconds / 0.23);
  const fade = smooth((seconds - duration + 0.17) / 0.17);
  const focus = rise * (1 - fade);
  const landing = flight(1, index, face, 0);
  return {
    focus,
    scale: lerp(1, size, rise) * (1 - fade),
    x: lerp(landing.x, (index - 1) * 1.58 * size, rise) * (1 - fade),
    y: lerp(landing.y, 2.48 - 0.13 * Math.abs(index - 1), focus),
    z: lerp(landing.z, index === 1 ? 2.68 : 2.28, focus),
    spin: landing.spin + 1.25 * focus,
    tilt: (index - 1) * 0.08 * focus,
  };
}

export function sheetAfterDrag(current: Sheet, dy: number): Sheet {
  const steps: Sheet[] = ["peek", "half", "full"];
  if (Math.abs(dy) < 24) return current === "full" ? "half" : current === "half" ? "peek" : "half";
  return steps[clamp(steps.indexOf(current) + (dy < 0 ? 1 : -1), 0, 2)];
}

export function acceptSpace(e: KeyboardEvent, blocked: boolean) {
  return (
    !blocked &&
    e.code === "Space" &&
    !e.repeat &&
    !e.defaultPrevented &&
    !e.isComposing &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !(
      typeof Element !== "undefined" &&
      e.target instanceof Element &&
      e.target.closest("button,input,select,textarea,a,summary,[contenteditable],[role=dialog]")
    )
  );
}
export const delays = { coin: 115, time: 255 };
// 每次仅允许一个触发源推进一爻，最后一爻持锁到落印结束。
export class TossGate {
  private active = false;
  get busy() {
    return this.active;
  }
  async run(action: () => Promise<void>) {
    if (this.active) return;
    this.active = true;
    try {
      await action();
    } finally {
      this.active = false;
    }
  }
}
