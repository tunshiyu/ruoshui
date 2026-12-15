/* 全部贴图都在运行时用 Canvas 画出来：没有任何外部图片资源 */
import * as THREE from "three";
import type { GuaCard } from "../core/types";
import type { Canvas2D } from "./util";
import { canvas2d, FONT, rng, TAU, texFrom } from "./util";

/** 竖排文字：返回结束时的 y */
function vtext(
  g: Canvas2D["g"],
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  gap = 1.08,
): number {
  g.font = `${size}px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = color;
  let cy = y;
  for (const ch of text) {
    if (ch === " ") {
      cy += size * 0.5;
      continue;
    }
    g.fillText(ch, x, cy + size / 2);
    cy += size * gap;
  }
  return cy;
}

/* ---------------- 光晕 / 月轮 ---------------- */

export function glowTexture(): ReturnType<typeof texFrom> {
  const { c, g } = canvas2d(256, 256);
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.22, "rgba(255,255,255,0.6)");
  grd.addColorStop(0.55, "rgba(255,255,255,0.14)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  return texFrom(c);
}

export function moonTexture(S = 512): ReturnType<typeof texFrom> {
  const scale = S / 512;
  const { c, g } = canvas2d(S, S);
  const r = rng(20261124);
  const base = g.createRadialGradient(S * 0.42, S * 0.4, S * 0.05, S / 2, S / 2, S / 2);
  base.addColorStop(0, "#fff6e2");
  base.addColorStop(0.55, "#f7e3b9");
  base.addColorStop(1, "#d5b87e");
  g.fillStyle = base;
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - 2 * scale, 0, TAU);
  g.fill();
  /* 月海：几团淡墨 */
  g.globalCompositeOperation = "source-atop";
  for (let i = 0; i < 16; i++) {
    const x = S * (0.2 + r() * 0.6);
    const y = S * (0.2 + r() * 0.6);
    const rad = (18 + r() * 70) * scale;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, `rgba(96,74,40,${0.1 + r() * 0.16})`);
    grd.addColorStop(1, "rgba(120,96,56,0)");
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // 多尺度月海纹理，沿明暗交界加细小环形山
  const image = g.getImageData(0, 0, S, S);
  const layers = [4, 9, 20, 46, 110].map((n, i) => periodicNoise(n, 817 + i));
  for (let i = 0; i < S * S; i++) {
    let n = 0;
    for (let j = 0; j < layers.length; j++)
      n += (layers[j]((i % S) / S, Math.floor(i / S) / S) * 0.5) / (j + 1);
    const shade = 1 - 0.56 * Math.max(0, n + 0.25);
    for (let k = 0; k < 3; k++) image.data[i * 4 + k] *= shade;
  }
  g.putImageData(image, 0, 0);
  for (let i = 0; i < 900; i++) {
    g.beginPath();
    g.arc(r() * S, r() * S, (0.5 + 5 * r() ** 3) * scale, 0, TAU);
    g.strokeStyle = "rgba(111,87,58,.12)";
    g.stroke();
  }
  g.globalCompositeOperation = "source-over";
  return texFrom(c);
}

/* ---------------- 水墨云 ---------------- */

export function inkCloudTexture(seed: number): ReturnType<typeof texFrom> {
  const W = 512;
  const H = 256;
  const { c, g } = canvas2d(W, H);
  const r = rng(seed);
  for (let i = 0; i < 26; i++) {
    const x = W * (0.12 + r() * 0.76);
    const y = H * (0.3 + r() * 0.4);
    const rad = 40 + r() * 90;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    const a = 0.05 + r() * 0.1;
    grd.addColorStop(0, `rgba(214,206,190,${a})`);
    grd.addColorStop(0.6, `rgba(180,176,170,${a * 0.5})`);
    grd.addColorStop(1, "rgba(160,160,160,0)");
    g.fillStyle = grd;
    g.save();
    g.translate(x, y);
    g.scale(1.9, 0.62);
    g.translate(-x, -y);
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    g.restore();
  }
  // 羽化云片边界，避免横向接缝
  g.globalCompositeOperation = "destination-in";
  const fade = g.createRadialGradient(W / 2, H / 2, 25, W / 2, H / 2, H / 2);
  fade.addColorStop(0, "white");
  fade.addColorStop(1, "transparent");
  g.fillStyle = fade;
  g.fillRect(0, 0, W, H);
  return texFrom(c);
}

/* ---------------- 宣纸 ---------------- */

export function paperCanvas(w = 512, h = 1024, base = "#efe5cd"): Canvas2D {
  const { c, g } = canvas2d(w, h);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  const r = rng(7);
  for (let i = 0; i < 1100; i++) {
    const x = r() * w;
    const y = r() * h;
    const len = 8 + r() * 46;
    const a = r() * TAU;
    g.strokeStyle = `rgba(${r() < 0.5 ? "120,96,58" : "255,250,235"},${0.03 + r() * 0.05})`;
    g.lineWidth = 0.6 + r() * 1.2;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(
      x + Math.cos(a) * len * 0.5 + (r() - 0.5) * 10,
      y + Math.sin(a) * len * 0.5 + (r() - 0.5) * 10,
      x + Math.cos(a) * len,
      y + Math.sin(a) * len,
    );
    g.stroke();
  }
  for (let i = 0; i < 36; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = 20 + r() * 90;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, `rgba(138,111,60,${0.03 + r() * 0.05})`);
    grd.addColorStop(1, "rgba(138,111,60,0)");
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.78);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(60,40,20,0.3)");
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  return { c, g };
}

/* ---------------- 水面法线 / 流动贴图 ---------------- */

/** 可平铺的平滑值噪声：lattice 在边界循环，天然无缝 */
function periodicNoise(grid: number, seed: number): (u: number, v: number) => number {
  const r = rng(seed);
  const lattice = new Float32Array(grid * grid);
  for (let i = 0; i < lattice.length; i++) lattice[i] = r() * 2 - 1;
  const at = (ix: number, iy: number): number => {
    const x = ((ix % grid) + grid) % grid;
    const y = ((iy % grid) + grid) % grid;
    return lattice[y * grid + x];
  };
  const sm = (t: number): number => t * t * (3 - 2 * t);
  return (u: number, v: number): number => {
    const gx = u * grid;
    const gy = v * grid;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = sm(gx - ix);
    const fy = sm(gy - iy);
    const a = at(ix, iy);
    const b = at(ix + 1, iy);
    const c = at(ix, iy + 1);
    const d = at(ix + 1, iy + 1);
    const top = a + (b - a) * fx;
    const bot = c + (d - c) * fx;
    return top + (bot - top) * fy;
  };
}

/** 多倍频值噪声生成的高度场 → 法线贴图 */
export function waterNormalTexture(size = 256): ReturnType<typeof texFrom> {
  const { c, g } = canvas2d(size, size);
  const img = g.createImageData(size, size);
  const octaves = [
    { amp: 1.0, noise: periodicNoise(3, 11) },
    { amp: 0.55, noise: periodicNoise(6, 23) },
    { amp: 0.28, noise: periodicNoise(12, 37) },
    { amp: 0.14, noise: periodicNoise(24, 53) },
  ];
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let h = 0;
      for (const o of octaves) h += o.amp * o.noise(u, v);
      height[y * size + x] = h;
    }
  }
  const strength = 3.0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size;
      const xr = (x + 1) % size;
      const yu = (y - 1 + size) % size;
      const yd = (y + 1) % size;
      const dhx = height[y * size + xr] - height[y * size + xl];
      const dhy = height[yd * size + x] - height[yu * size + x];
      let nx = -dhx * strength;
      let ny = -dhy * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * size + x) * 4;
      img.data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = texFrom(c, { srgb: false });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** 流动贴图：RG 为方向场，B 为碎浪强度；用于扰动第二层法线与生成星芒 */
export function waterFlowTexture(size = 128): ReturnType<typeof texFrom> {
  const { c, g } = canvas2d(size, size);
  const img = g.createImageData(size, size);
  const fxN = periodicNoise(3, 71);
  const fyN = periodicNoise(4, 89);
  const foamN = periodicNoise(16, 101);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const fx = Math.tanh(fxN(u, v) * 1.8);
      const fy = Math.tanh(fyN(u, v) * 1.8);
      const foam = 0.5 + 0.5 * foamN(u, v);
      const i = (y * size + x) * 4;
      img.data[i] = Math.round((fx * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((fy * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round(Math.min(1, Math.max(0, foam)) * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = texFrom(c, { srgb: false });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

/* ---------------- 祭台台面 ---------------- */

function drawTrigram(
  g: Canvas2D["g"],
  cx: number,
  cy: number,
  angle: number,
  bits: number[],
  size: number,
  color: string,
): void {
  g.save();
  g.translate(cx, cy);
  g.rotate(angle);
  g.fillStyle = color;
  const w = size;
  const h = size * 0.14;
  const gap = size * 0.28;
  for (let i = 0; i < 3; i++) {
    const y = (i - 1) * gap;
    if (bits[i]) {
      g.fillRect(-w / 2, y - h / 2, w, h);
    } else {
      const seg = w * 0.42;
      g.fillRect(-w / 2, y - h / 2, seg, h);
      g.fillRect(w / 2 - seg, y - h / 2, seg, h);
    }
  }
  g.restore();
}

const TRIGRAM_BITS: number[][] = [
  [1, 1, 1],
  [1, 1, 0],
  [1, 0, 1],
  [1, 0, 0],
  [0, 1, 1],
  [0, 1, 0],
  [0, 0, 1],
  [0, 0, 0],
];

export function altarTextures(): { map: ReturnType<typeof texFrom>; bump: ReturnType<typeof texFrom> } {
  const S = 1024;
  const half = S / 2;
  const { c, g } = canvas2d(S, S);
  const { c: cb, g: gb } = canvas2d(S, S);

  const base = g.createRadialGradient(half, half, 60, half, half, half * 1.35);
  base.addColorStop(0, "#213746");
  base.addColorStop(0.6, "#152730");
  base.addColorStop(1, "#08111a");
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);

  gb.fillStyle = "#000";
  gb.fillRect(0, 0, S, S);

  const line = (rad: number, w: number, a: number) => {
    g.strokeStyle = `rgba(201,162,39,${a})`;
    g.lineWidth = w;
    g.beginPath();
    g.arc(half, half, rad, 0, TAU);
    g.stroke();
    gb.strokeStyle = "#fff";
    gb.lineWidth = w;
    gb.beginPath();
    gb.arc(half, half, rad, 0, TAU);
    gb.stroke();
  };
  line(398, 5, 0.85);
  line(416, 1.5, 0.5);
  line(452, 2, 0.55);
  line(498, 3, 0.75);

  /* 六十四卦刻度 */
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * TAU;
    const long = i % 8 === 0;
    const r0 = 420;
    const r1 = long ? 448 : 434;
    g.strokeStyle = `rgba(227,201,107,${long ? 0.8 : 0.42})`;
    g.lineWidth = long ? 3 : 1.5;
    g.beginPath();
    g.moveTo(half + Math.cos(a) * r0, half + Math.sin(a) * r0);
    g.lineTo(half + Math.cos(a) * r1, half + Math.sin(a) * r1);
    g.stroke();
    gb.strokeStyle = "#bbb";
    gb.lineWidth = long ? 3 : 1.5;
    gb.beginPath();
    gb.moveTo(half + Math.cos(a) * r0, half + Math.sin(a) * r0);
    gb.lineTo(half + Math.cos(a) * r1, half + Math.sin(a) * r1);
    gb.stroke();
  }

  /* 八卦 */
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + TAU / 16;
    const x = half + Math.cos(a) * 474;
    const y = half + Math.sin(a) * 474;
    drawTrigram(g, x, y, a + Math.PI / 2, TRIGRAM_BITS[i], 44, "rgba(227,201,107,0.9)");
    drawTrigram(gb, x, y, a + Math.PI / 2, TRIGRAM_BITS[i], 44, "#fff");
  }

  /* 四角回纹 */
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const cx = half + sx * 452;
      const cy = half + sy * 452;
      g.strokeStyle = "rgba(201,162,39,0.6)";
      g.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        const s = 16 + k * 9;
        g.strokeRect(cx - s, cy - s, s * 2, s * 2);
        gb.strokeStyle = "#ccc";
        gb.lineWidth = 2;
        gb.strokeRect(cx - s, cy - s, s * 2, s * 2);
      }
    }
  }

  /* 石面颗粒 */
  const r = rng(99);
  for (let i = 0; i < 5200; i++) {
    const x = r() * S;
    const y = r() * S;
    const v = r();
    g.fillStyle = `rgba(${v < 0.5 ? "0,0,0" : "255,235,190"},${0.02 + r() * 0.05})`;
    g.fillRect(x, y, 1 + r() * 2.4, 1 + r() * 2.4);
    gb.fillStyle = `rgba(255,255,255,${0.04 + r() * 0.12})`;
    gb.fillRect(x, y, 1 + r() * 3, 1 + r() * 3);
  }

  return { map: texFrom(c), bump: texFrom(cb, { srgb: false }) };
}

/* ---------------- 铜钱 ---------------- */

export function coinFaceTexture(kind: "zi" | "hua"): ReturnType<typeof texFrom> {
  const S = 256;
  const { c, g } = canvas2d(S, S);
  const half = S / 2;
  const base = g.createRadialGradient(half * 0.8, half * 0.75, 10, half, half, half);
  base.addColorStop(0, "#efd090");
  base.addColorStop(0.55, "#bd8b50");
  base.addColorStop(1, "#82633d");
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);

  const verdigris = periodicNoise(13, 69);
  const corrosion = periodicNoise(52, 18);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const amount = verdigris(x / S, y / S) * 0.65 + corrosion(x / S, y / S) * 0.35;
      if (amount > 0.28) {
        g.fillStyle = `rgba(24,86,76,${(amount - 0.28) * 1.45})`;
        g.fillRect(x, y, 1, 1);
      }
    }
  /* 外缘 */
  g.strokeStyle = "rgba(40,26,8,0.75)";
  g.lineWidth = 12;
  g.beginPath();
  g.arc(half, half, half - 8, 0, TAU);
  g.stroke();
  g.strokeStyle = "rgba(255,232,170,0.5)";
  g.lineWidth = 2;
  g.beginPath();
  g.arc(half, half, half - 16, 0, TAU);
  g.stroke();
  g.strokeStyle = "rgba(40,26,8,0.55)";
  g.lineWidth = 3;
  g.beginPath();
  g.arc(half, half, half - 34, 0, TAU);
  g.stroke();

  // 外圈连珠与方孔边框在落钱特写时形成细小的明暗起伏。
  for (let i = 0; i < 64; i++) {
    const a = (i * TAU) / 64;
    const x = half + Math.sin(a) * 103;
    const y = half + Math.cos(a) * 103;
    for (const offset of [1.2, 0]) {
      g.beginPath();
      g.arc(x + offset, y + offset, 1.65, 0, TAU);
      g.fillStyle = offset ? "#f6da94aa" : "#4b301bd9";
      g.fill();
    }
  }
  /* 方孔 */
  const hs = 32;
  g.strokeStyle = "#492e16";
  g.lineWidth = 3;
  g.strokeRect(half - hs, half - hs, hs * 2, hs * 2);
  g.strokeStyle = "rgba(255,228,160,0.7)";
  g.lineWidth = 3;
  g.strokeRect(half - hs - 2, half - hs - 2, hs * 2 + 4, hs * 2 + 4);

  const ink = "rgba(34,22,8,0.9)";
  if (kind === "zi") {
    /* 四字：上善若水（上下右左） */
    const chars = ["上", "善", "若", "水"];
    const pos: Array<[number, number]> = [
      [half, half - 66],
      [half, half + 66],
      [half + 66, half],
      [half - 66, half],
    ];
    g.font = `bold 44px ${FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    chars.forEach((ch, i) => {
      g.fillStyle = "rgba(255,236,180,0.5)";
      g.fillText(ch, pos[i][0] + 1.5, pos[i][1] + 1.5);
      g.fillStyle = ink;
      g.fillText(ch, pos[i][0], pos[i][1]);
    });
  } else {
    /* 背面以方孔为心，八瓣莲纹交错，内侧保留铜色。 */
    for (const offset of [1.4, 0]) {
      g.save();
      g.translate(half + offset, half + offset);
      g.strokeStyle = offset ? "#ffe3a2ce" : ink;
      g.lineJoin = "round";
      g.lineCap = "round";
      for (let i = 0; i < 8; i++) {
        const root = i % 2 ? 54 : 42;
        g.lineWidth = 3.4;
        g.beginPath();
        for (const side of [-1, 1]) {
          g.moveTo(0, -root);
          g.bezierCurveTo(side * 27, -root - 9, side * 13, -74, 0, -88);
        }
        g.stroke();
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(0, -root - 6);
        g.quadraticCurveTo(-9, -66, 0, -76);
        g.quadraticCurveTo(9, -66, 0, -root - 6);
        g.stroke();
        g.rotate(TAU / 8);
      }
      g.restore();
    }
  }

  /* 磨损 */
  const r = rng(kind === "zi" ? 11 : 23);
  for (let i = 0; i < 900; i++) {
    const x = r() * S;
    const y = r() * S;
    g.fillStyle = `rgba(${r() < 0.5 ? "20,12,4" : "255,240,200"},${0.04 + r() * 0.08})`;
    g.fillRect(x, y, 1 + r() * 2, 1 + r() * 2);
  }
  return texFrom(c);
}

/* ---------------- 印章 ---------------- */

export function sealTexture(text: string): ReturnType<typeof texFrom> {
  const S = 256;
  const { c, g } = canvas2d(S, S);
  const pad = 16;
  g.fillStyle = "#b8392a";
  g.beginPath();
  g.roundRect(pad, pad, S - pad * 2, S - pad * 2, 14);
  g.fill();
  g.strokeStyle = "rgba(239,229,205,0.85)";
  g.lineWidth = 5;
  g.beginPath();
  g.roundRect(pad + 12, pad + 12, S - (pad + 12) * 2, S - (pad + 12) * 2, 8);
  g.stroke();

  const chars = [...text];
  g.fillStyle = "#efe5cd";
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (chars.length <= 2) {
    const size = chars.length === 1 ? 150 : 92;
    g.font = `${size}px ${FONT}`;
    chars.forEach((ch, i) => {
      const y = S / 2 + (i - (chars.length - 1) / 2) * size * 1.02;
      g.fillText(ch, S / 2, y);
    });
  } else {
    const size = 86;
    g.font = `${size}px ${FONT}`;
    /* 右列先读 */
    const cols = [chars.slice(0, 2), chars.slice(2, 4)];
    cols.forEach((col, ci) => {
      const x = ci === 0 ? S / 2 + 46 : S / 2 - 46;
      col.forEach((ch, ri) => {
        g.fillText(ch, x, S / 2 + (ri - 0.5) * size * 1.04);
      });
    });
  }

  /* 残破：边缘吃掉一点 */
  g.globalCompositeOperation = "destination-out";
  const r = rng(text.length * 31 + 5);
  for (let i = 0; i < 260; i++) {
    const edge = r() < 0.7;
    const x = edge ? (r() < 0.5 ? pad + r() * 10 : S - pad - r() * 10) : r() * S;
    const y = edge ? r() * S : r() < 0.5 ? pad + r() * 10 : S - pad - r() * 10;
    g.beginPath();
    g.arc(x, y, 1 + r() * 3.5, 0, TAU);
    g.fill();
  }
  g.globalCompositeOperation = "source-over";
  return texFrom(c);
}

/* ---------------- 卷轴（判词） ---------------- */

export function scrollTexture(word: string, sub: string, question: string): ReturnType<typeof texFrom> {
  const W = 512;
  const H = 1536;
  const { c, g } = paperCanvas(W, H);

  g.strokeStyle = "rgba(138,111,60,0.9)";
  g.lineWidth = 3;
  g.strokeRect(22, 22, W - 44, H - 44);
  g.strokeStyle = "rgba(43,38,32,0.55)";
  g.lineWidth = 1.2;
  g.strokeRect(32, 32, W - 64, H - 64);

  const n = [...word].length;
  const size = Math.min(230, Math.floor((H * 0.5) / n));
  const afterWord = vtext(g, word, W / 2, 120, size, "#2b2620", 1.04);
  vtext(g, sub, W / 2, afterWord + 46, 50, "#8a6f3c", 1.12);
  vtext(g, question.slice(0, 18), W - 78, 110, 30, "rgba(74,66,52,0.8)", 1.1);
  vtext(g, "上善若水 · 象数推理台", 74, H - 560, 26, "rgba(135,122,97,0.85)", 1.12);
  return texFrom(c);
}

/* ---------------- 三卦牌匾 ---------------- */

const GRADE_TEXT: Record<string, string> = {
  "2": "卦气 · 大吉",
  "1": "卦气 · 偏吉",
  "0": "卦气 · 持平",
  "-1": "卦气 · 偏滞",
  "-2": "卦气 · 受阻",
};

export function plaqueTexture(card: GuaCard): ReturnType<typeof texFrom> {
  const W = 512;
  const H = 640;
  const { c, g } = canvas2d(W, H);
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, "#503424");
  base.addColorStop(1, "#1e110c");
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);

  const wood = rng(53);
  for (let i = 0; i < 460; i++) {
    const x = wood() * W;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x - 12, 175, x + 20, 425, x + 4, H);
    g.strokeStyle = wood() > 0.5 ? "rgba(240,186,113,.09)" : "rgba(18,8,4,.15)";
    g.lineWidth = wood() * 2;
    g.stroke();
  }
  g.strokeStyle = "#d8b878";
  g.lineWidth = 4;
  g.strokeRect(14, 14, W - 28, H - 28);
  g.strokeStyle = "rgba(201,162,39,0.35)";
  g.lineWidth = 1.5;
  g.strokeRect(26, 26, W - 52, H - 52);

  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `36px ${FONT}`;
  g.fillStyle = "#e3c96b";
  g.fillText(`${card.label} · ${card.still ? "六爻安静" : card.pos}`, W / 2, 72);

  const name = [...card.gua.name];
  const size = name.length >= 4 ? 104 : 128;
  g.font = `${size}px ${FONT}`;
  g.shadowColor = "rgba(227,201,107,0.55)";
  g.shadowBlur = 26;
  g.fillStyle = "#f0d27a";
  g.fillText(card.gua.name, W / 2, 186, W - 72);
  g.shadowBlur = 0;

  /* 六爻：自下而上 */
  const barW = 300;
  const barH = 28;
  const pitch = 48;
  const top = 272;
  for (let i = 0; i < 6; i++) {
    const y = top + (5 - i) * pitch;
    const moving = card.moving.indexOf(i) !== -1;
    g.fillStyle = moving ? "#d2493a" : "#efe5cd";
    if (card.bits[i]) {
      g.fillRect(W / 2 - barW / 2, y, barW, barH);
    } else {
      const seg = (barW - 64) / 2;
      g.fillRect(W / 2 - barW / 2, y, seg, barH);
      g.fillRect(W / 2 + 32, y, seg, barH);
    }
  }

  g.font = `30px ${FONT}`;
  g.fillStyle = "rgba(227,201,107,0.8)";
  g.fillText(GRADE_TEXT[String(card.gua.grade)] ?? "", W / 2, H - 62);
  return texFrom(c);
}

/* ---------------- 悬浮题字 ---------------- */

export function titleTexture(title: string, sub: string): ReturnType<typeof texFrom> {
  const W = 1024;
  const H = 320;
  const { c, g } = canvas2d(W, H);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "rgba(227,201,107,0.7)";
  g.shadowBlur = 30;
  g.shadowColor = "rgba(3,9,16,.95)";
  g.shadowBlur = 16;
  g.font = `150px ${FONT}`;
  g.fillStyle = "#f6dfa0";
  g.lineWidth = 10;
  g.strokeStyle = "#0b1621";
  g.strokeText(title, W / 2, 128);
  g.fillText(title, W / 2, 128);
  g.shadowBlur = 0;
  g.font = `44px ${FONT}`;
  g.fillStyle = "rgba(239,229,205,0.85)";
  g.strokeText(sub, W / 2, 258);
  g.fillText(sub, W / 2, 258);
  return texFrom(c);
}
