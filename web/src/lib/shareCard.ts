/* 卦签图：Canvas 绘制的 9:16 分享竖图
 * 只画可以给人看的东西：卦象、所问、判词、三才、断语、站点二维码。
 * 命盘（生辰/城市）与人格明细不上图——这张图是给人转发的。
 */
import type { Reading, Stance, Triad } from "../core/types";

export const SHARE_W = 1080;
export const SHARE_H = 1920;
const SHARE_M = 88;
/** 二维码与图上印的都是正式站点 */
export const SHARE_SITE = "https://ruoshui.surge.sh/";
const SHARE_MUTED = "#6b5e47";
const HEX_H = 272;

export interface ShareData {
  question: string;
  category: string;
  method: string;
  date: Date;
  benBits: boolean[];
  moving: number[];
  bianBits: boolean[];
  hasMove: boolean;
  ben: string;
  benGuaci: string;
  hu: string;
  bian: string;
  verdict: Stance;
  tide: Triad;
  moment: Triad;
  self: Triad;
  /** 深链：二维码与图上印的地址 */
  url?: string;
}

export function buildShareData(d: Reading, question: string, url?: string): ShareData {
  return {
    question,
    category: d.meta.category,
    method: d.meta.method === "coin" ? "铜钱摇卦" : "梅花时间卦",
    date: d.meta.time,
    benBits: d.cast.lines.map((v) => v === 7 || v === 9),
    moving: [...d.cast.moving],
    bianBits: d.guas[2].bits.map(Boolean),
    hasMove: d.hasMove,
    ben: d.ben.name,
    benGuaci: d.ben.guaci,
    hu: d.hu.name,
    bian: d.bian.name,
    verdict: d.verdict,
    tide: d.tide,
    moment: d.moment,
    self: d.self,
    url,
  };
}

interface Palette {
  paper: string;
  paper2: string;
  ink: string;
  inkSoft: string;
  cinnabar: string;
  cinnabarDeep: string;
  tan: string;
  font: string;
}

function palette(): Palette {
  const v = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  return {
    paper: v("--paper") || "#efe5cd",
    paper2: v("--paper2") || "#e6d9b8",
    ink: v("--ink") || "#2b2620",
    inkSoft: v("--ink-soft") || "#4a4234",
    cinnabar: v("--cinnabar") || "#b8392a",
    cinnabarDeep: v("--cinnabar-deep") || "#8f2b20",
    tan: v("--tan") || "#8a6f3c",
    font: v("--serif") || "serif",
  };
}

/** 固定种子的伪随机：纸屑每次画出来都一样 */
function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fillRound(
  x: CanvasRenderingContext2D,
  px: number,
  py: number,
  w: number,
  h: number,
  r: number,
): void {
  const k = Math.min(r, w / 2, h / 2);
  x.beginPath();
  x.moveTo(px + k, py);
  x.arcTo(px + w, py, px + w, py + h, k);
  x.arcTo(px + w, py + h, px, py + h, k);
  x.arcTo(px, py + h, px, py, k);
  x.arcTo(px, py, px + w, py, k);
  x.closePath();
  x.fill();
}

const setFont = (x: CanvasRenderingContext2D, size: number, font: string): void => {
  x.font = `${size}px ${font}`;
};

function spacedWidth(x: CanvasRenderingContext2D, s: string, gap: number): number {
  let w = 0;
  for (const ch of s) w += x.measureText(ch).width + gap;
  return Math.max(0, w - gap);
}

function drawSpaced(x: CanvasRenderingContext2D, s: string, cx: number, y: number, gap: number): void {
  let cur = cx - spacedWidth(x, s, gap) / 2;
  const align = x.textAlign;
  x.textAlign = "left";
  for (const ch of s) {
    x.fillText(ch, cur, y);
    cur += x.measureText(ch).width + gap;
  }
  x.textAlign = align;
}

function drawSpacedLeft(x: CanvasRenderingContext2D, s: string, px: number, y: number, gap: number): void {
  const align = x.textAlign;
  x.textAlign = "left";
  let cur = px;
  for (const ch of s) {
    x.fillText(ch, cur, y);
    cur += x.measureText(ch).width + gap;
  }
  x.textAlign = align;
}

/* 中文断行：标点不落行首、开引号不留行尾 */
const NO_LINE_START = "，。、；：？！）」』】…—·";
const NO_LINE_END = "（「『【";
function wrapText(x: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const ch of text) {
    if (!line) {
      line = ch;
      continue;
    }
    if (x.measureText(line + ch).width <= maxW || NO_LINE_START.indexOf(ch) !== -1) {
      line += ch;
    } else if (NO_LINE_END.indexOf(line[line.length - 1]) !== -1) {
      lines.push(line.slice(0, -1));
      line = line.slice(-1) + ch;
    } else {
      lines.push(line);
      line = ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/* 六爻：i=0 为初爻，画在最下；动爻用朱色 */
function drawHex(
  x: CanvasRenderingContext2D,
  cx: number,
  top: number,
  bits: boolean[],
  moving: number[],
  P: Palette,
): void {
  const lw = 284;
  const lh = 22;
  const gap = 28;
  const split = 36;
  for (let i = 0; i < 6; i++) {
    const y = top + (5 - i) * (lh + gap);
    x.fillStyle = moving.indexOf(i) !== -1 ? P.cinnabar : P.ink;
    if (bits[i]) {
      fillRound(x, cx - lw / 2, y, lw, lh, 3);
    } else {
      fillRound(x, cx - lw / 2, y, (lw - split) / 2, lh, 3);
      fillRound(x, cx + split / 2, y, (lw - split) / 2, lh, 3);
    }
  }
}

type QrFactory = (
  typeNumber: number,
  level: string,
) => {
  addData: (data: string, mode: string) => void;
  make: () => void;
  getModuleCount: () => number;
  isDark: (r: number, c: number) => boolean;
};

function drawQR(x: CanvasRenderingContext2D, url: string, px: number, py: number, size: number): void {
  const factory = (window as unknown as { qrcode?: QrFactory }).qrcode;
  if (typeof factory !== "function") return;
  const qr = factory(0, "L");
  qr.addData(url, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const cell = size / (n + quiet * 2);
  x.fillStyle = "#f8f3e7";
  x.fillRect(px, py, size, size);
  x.fillStyle = "#2b2620";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) {
        x.fillRect(px + (c + quiet) * cell, py + (r + quiet) * cell, cell + 0.5, cell + 0.5);
      }
    }
  }
}

/* 单独渲染一枚按 CSS 像素给尺寸的二维码：
 * 卦签图上的码在弹层里会被缩到 50px 左右，手机对着屏幕扫不出来；
 * 这里按设备像素比直接画，屏幕上有多少像素就用多少像素。 */
export function renderQrCanvas(url: string, cssSize: number): HTMLCanvasElement | null {
  const factory = (window as unknown as { qrcode?: QrFactory }).qrcode;
  if (typeof factory !== "function") return null;
  const qr = factory(0, "L");
  qr.addData(url, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const c = document.createElement("canvas");
  c.width = Math.round(cssSize * dpr);
  c.height = Math.round(cssSize * dpr);
  c.style.width = `${cssSize}px`;
  c.style.height = `${cssSize}px`;
  const x = c.getContext("2d");
  if (!x) return null;
  const cell = c.width / (n + quiet * 2);
  x.fillStyle = "#f8f3e7";
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "#2b2620";
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      if (qr.isDark(r, col)) {
        x.fillRect((col + quiet) * cell, (r + quiet) * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
  return c;
}

export function drawShareCard(sd: ShareData): HTMLCanvasElement {
  const P = palette();
  const W = SHARE_W;
  const H = SHARE_H;
  const M = SHARE_M;
  const IW = W - M * 2;
  const cx = W / 2;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d");
  if (!x) return c;
  x.textBaseline = "alphabetic";

  /* ---- 底：宣纸渐变 + 纸屑 + 暗角 + 双线框 ---- */
  const bg = x.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, P.paper);
  bg.addColorStop(1, P.paper2);
  x.fillStyle = bg;
  x.fillRect(0, 0, W, H);
  const rnd = mulberry32(20261124);
  x.fillStyle = P.tan;
  for (let i = 0; i < 2600; i++) {
    x.globalAlpha = 0.03 + rnd() * 0.07;
    const s = rnd() < 0.85 ? 1.5 : 3;
    x.fillRect(rnd() * W, rnd() * H, s, s);
  }
  x.globalAlpha = 1;
  const vg = x.createRadialGradient(cx, H / 2, H * 0.28, cx, H / 2, H * 0.72);
  vg.addColorStop(0, "rgba(90,70,40,0)");
  vg.addColorStop(1, "rgba(90,70,40,.13)");
  x.fillStyle = vg;
  x.fillRect(0, 0, W, H);
  x.strokeStyle = "rgba(138,111,60,.7)";
  x.lineWidth = 3;
  x.strokeRect(34.5, 34.5, W - 69, H - 69);
  x.strokeStyle = "rgba(138,111,60,.35)";
  x.lineWidth = 1;
  x.strokeRect(46.5, 46.5, W - 93, H - 93);

  /* ---- 量高：问题有长有短，字号按需收缩，整体在版心里垂直居中 ---- */
  const qText = `「${sd.question}」`;
  const gcText = sd.benGuaci ? `「${sd.benGuaci}」` : "";
  const HEAD = 84;
  const FOOT = 240;
  const GAP = 50;
  const avail = H - M * 2;

  interface Metrics {
    q: string[];
    gc: string[];
    v: string[];
    hex: number;
    que: number;
    ver: number;
    tri: number;
    line: number;
    total: number;
    k?: number;
  }

  const measure = (k: number): Metrics => {
    setFont(x, 46 * k, P.font);
    const q = wrapText(x, qText, IW);
    setFont(x, 28, P.font);
    const gc = gcText ? wrapText(x, gcText, IW - 60) : [];
    setFont(x, 32 * k, P.font);
    const v = wrapText(x, sd.verdict.line, IW - 20);
    const hex = HEX_H + 40 + 52 + (gc.length ? 44 + 42 * (gc.length - 1) : 0) + 42 + 12;
    const que = 36 + 16 + q.length * 66 * k;
    const ver = 66 + 240 * k;
    const tri = 24 + 18 + 52 * k + 12;
    const line = v.length * 54 * k + 8;
    return {
      q,
      gc,
      v,
      hex,
      que,
      ver,
      tri,
      line,
      total: HEAD + hex + que + ver + tri + line + FOOT + GAP * 6,
    };
  };

  let m: Metrics | null = null;
  for (const k of [1, 0.96, 0.92, 0.88, 0.84, 0.8, 0.76, 0.72, 0.68]) {
    const t = measure(k);
    if (t.total <= avail) {
      m = t;
      m.k = k;
      break;
    }
  }
  if (!m) {
    m = measure(0.68);
    m.k = 0.68;
  }
  const k = m.k ?? 1;
  let gap = GAP;
  if (m.total > avail) gap = Math.max(16, (avail - (m.total - GAP * 6)) / 6);

  let y = M + Math.max(0, (avail - m.total) / 2);

  /* ---- 头部：印章 + 站名；右侧：类别 · 起卦方式 · 日期 ---- */
  x.save();
  x.translate(M + 42, y + 42);
  x.rotate(-0.05);
  x.fillStyle = P.cinnabar;
  fillRound(x, -42, -42, 84, 84, 8);
  x.strokeStyle = "rgba(239,229,205,.55)";
  x.lineWidth = 2;
  x.strokeRect(-34, -34, 68, 68);
  setFont(x, 34, P.font);
  x.fillStyle = P.paper;
  x.textAlign = "center";
  x.fillText("若", 0, -6);
  x.fillText("水", 0, 32);
  x.restore();
  x.textAlign = "left";
  setFont(x, 44, P.font);
  x.fillStyle = P.ink;
  x.fillText("上善若水", M + 84 + 24, y + 46);
  setFont(x, 22, P.font);
  x.fillStyle = SHARE_MUTED;
  drawSpacedLeft(x, "象数推理台", M + 84 + 24, y + 78, 5);
  x.textAlign = "right";
  setFont(x, 24, P.font);
  x.fillStyle = SHARE_MUTED;
  x.fillText(`${sd.category} · ${sd.method}`, W - M, y + 34);
  const t = sd.date;
  x.fillText(
    `${t.getFullYear()}.${String(t.getMonth() + 1).padStart(2, "0")}.${String(t.getDate()).padStart(2, "0")}`,
    W - M,
    y + 70,
  );
  y += HEAD + gap;

  /* ---- 卦象：本卦 → 之卦（六爻安静时只画本卦） ---- */
  const hy = y;
  const ly = hy + HEX_H + 40;
  const ny = ly + 52;
  if (sd.hasMove) {
    drawHex(x, cx - 200, hy, sd.benBits, sd.moving, P);
    drawHex(x, cx + 200, hy, sd.bianBits, [], P);
    const ay = hy + HEX_H / 2;
    x.strokeStyle = P.tan;
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(cx - 42, ay);
    x.lineTo(cx + 30, ay);
    x.stroke();
    x.fillStyle = P.tan;
    x.beginPath();
    x.moveTo(cx + 42, ay);
    x.lineTo(cx + 30, ay - 8);
    x.lineTo(cx + 30, ay + 8);
    x.closePath();
    x.fill();
    drawSpaced(x, "本卦", cx - 200, ly, 5);
    drawSpaced(x, "之卦", cx + 200, ly, 5);
    setFont(x, 46, P.font);
    x.fillStyle = P.ink;
    drawSpaced(x, sd.ben, cx - 200, ny, 4);
    drawSpaced(x, sd.bian, cx + 200, ny, 4);
  } else {
    drawHex(x, cx, hy, sd.benBits, [], P);
    drawSpaced(x, "本卦 · 六爻安静", cx, ly, 5);
    setFont(x, 46, P.font);
    x.fillStyle = P.ink;
    drawSpaced(x, sd.ben, cx, ny, 4);
  }
  let gy = ny;
  setFont(x, 28, P.font);
  x.fillStyle = P.inkSoft;
  x.textAlign = "center";
  for (const ln of m.gc) {
    gy += 44;
    x.fillText(ln, cx, gy);
  }
  setFont(x, 24, P.font);
  x.fillStyle = SHARE_MUTED;
  x.fillText(`互卦「${sd.hu}」`, cx, gy + 42);
  y += m.hex + gap;

  /* ---- 所问 ---- */
  setFont(x, 24, P.font);
  x.fillStyle = SHARE_MUTED;
  drawSpaced(x, "所 问", cx, y + 24, 6);
  setFont(x, 46 * k, P.font);
  x.fillStyle = P.ink;
  const qlh = 66 * k;
  m.q.forEach((ln, i) => {
    x.fillText(ln, cx, y + 52 + 46 * k * 0.86 + i * qlh);
  });
  y += m.que + gap;

  /* ---- 判词 ---- */
  setFont(x, 26, P.font);
  x.fillStyle = SHARE_MUTED;
  drawSpaced(x, "判 词", cx, y + 28, 8);
  setFont(x, 200 * k, P.font);
  x.fillStyle = P.cinnabarDeep;
  drawSpaced(x, sd.verdict.word, cx, y + 40 + 176 * k, 26 * k);
  setFont(x, 44 * k, P.font);
  x.fillStyle = P.tan;
  drawSpaced(x, sd.verdict.sub, cx, y + 40 + 200 * k + 14 + 44 * k * 0.86, 16 * k);
  y += m.ver + gap;

  /* ---- 三才：势 · 机 · 己 ---- */
  [sd.tide, sd.moment, sd.self].forEach((it, i) => {
    const sx = cx + (i - 1) * 300;
    setFont(x, 22, P.font);
    x.fillStyle = SHARE_MUTED;
    drawSpaced(x, it.key, sx, y + 24, 4);
    setFont(x, 44 * k, P.font);
    x.fillStyle = P.ink;
    drawSpaced(x, it.val, sx, y + 42 + 52 * k * 0.86, 3);
  });
  x.strokeStyle = "rgba(107,94,71,.35)";
  x.lineWidth = 1;
  for (const dx of [-150, 150]) {
    x.beginPath();
    x.moveTo(cx + dx + 0.5, y + 6);
    x.lineTo(cx + dx + 0.5, y + 50 + 45 * k);
    x.stroke();
  }
  y += m.tri + gap;

  /* ---- 断语 ---- */
  setFont(x, 32 * k, P.font);
  x.fillStyle = P.inkSoft;
  const vlh = 54 * k;
  m.v.forEach((ln, i) => {
    x.fillText(ln, cx, y + 4 + 32 * k * 0.86 + i * vlh);
  });
  if (m.v.length === 1) {
    const half = x.measureText(m.v[0]).width / 2;
    const ry = Math.round(y + 4 + 32 * k * 0.36) + 0.5;
    x.strokeStyle = "rgba(138,111,60,.55)";
    x.lineWidth = 1;
    for (const r of [
      [cx - half - 108, cx - half - 28],
      [cx + half + 28, cx + half + 108],
    ]) {
      x.beginPath();
      x.moveTo(r[0], ry);
      x.lineTo(r[1], ry);
      x.stroke();
    }
  }

  /* ---- 页脚：二维码 + 站点 ---- */
  const site = sd.url || SHARE_SITE;
  const siteText = site
    .replace(/^https?:\/\//, "")
    .replace(/#.*$/, "")
    .replace(/\/$/, "");
  const fy = H - M - FOOT;
  drawQR(x, site, M, fy, FOOT);
  const tx = M + FOOT + 30;
  x.textAlign = "left";
  setFont(x, 30, P.font);
  x.fillStyle = P.ink;
  x.fillText("上善若水 · 象数推理台", tx, fy + 84);
  setFont(x, 26, P.font);
  x.fillStyle = SHARE_MUTED;
  x.fillText(siteText, tx, fy + 126);
  x.fillStyle = P.cinnabar;
  x.fillText(sd.url ? "扫码回看此卦" : "扫码起一卦", tx, fy + 168);
  x.textAlign = "right";
  setFont(x, 22, P.font);
  x.fillStyle = SHARE_MUTED;
  x.fillText("民俗演算 · 仅供娱乐与自省", W - M, fy + 168);
  return c;
}
