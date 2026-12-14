import type { StageLayout } from "./ritual";
import type { Phase } from "./stage";

// 手机用物理像素预算控制显存。先降低倒影更新频率，持续掉帧才降低主画面分辨率。
const tiers = [
  { ratio: 2, reflection: 384, hz: 12 },
  { ratio: 2, reflection: 256, hz: 8 },
  { ratio: 1.65, reflection: 224, hz: 5 },
  { ratio: 1.35, reflection: 192, hz: 5 },
];
export function mobileRatio(level: number, width: number, height: number, dpr: number) {
  return Math.max(1, Math.min(dpr, tiers[level].ratio, Math.sqrt(1_700_000 / (width * height))));
}

// 只裁掉被不透明面板完全遮住的部分。布局高度含 12px 余量，另为顶部圆角和过渡留白。
export function coveredHeight(layout: StageLayout, phase: Phase) {
  if (!layout.stacked || (phase !== "idle" && phase !== "result")) return 0;
  return Math.max(0, Math.floor(Math.min(layout.height, layout.panelHeight) - 44));
}

export class MobileBudget {
  level = 0;
  private samples = 0;
  private elapsed = 0;
  private stable = 0;

  resetWindow() {
    this.samples = this.elapsed = this.stable = 0;
  }

  // 限制单次长任务的权重。持续不足 20 帧时提前降档，恢复则需要连续三个稳定窗口。
  sample(dt: number) {
    if (dt <= 0) return false;
    this.elapsed += Math.min(dt, 0.1);
    this.samples++;
    const fps = this.samples / this.elapsed;
    if (this.elapsed < 1 || (this.elapsed < 2 && fps >= 20)) return false;
    this.elapsed = this.samples = 0;
    this.stable = fps > 44 ? this.stable + 1 : 0;
    if (fps < (this.level === 0 ? 42 : 32) && this.level < tiers.length - 1) {
      this.level = fps < 20 ? tiers.length - 1 : this.level + 1;
      return true;
    }
    if (this.level > 0 && this.stable >= 3) {
      this.level--;
      this.stable = 0;
      return true;
    }
    return false;
  }

  get reflectionSize() {
    return tiers[this.level].reflection;
  }

  reflectionInterval(active: boolean) {
    if (active) return 1 / (this.level ? 20 : 30);
    return 1 / tiers[this.level].hz;
  }
}
