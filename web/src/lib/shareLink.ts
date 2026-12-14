/* 分享深链：把一卦压缩进 URL hash，扫码后能直接回到同一卦。
 * 只带展示所需字段，不带生辰、城市等隐私数据。 */
import type { Category, Method, Reading } from "../core/types";
import { SHARE_SITE } from "./shareCard";

export interface SharePayload {
  v: 1;
  q: string;
  c: Category;
  m: Method;
  /** 判词 / 副题 / 一句话 */
  vd: [string, string, string];
  /** 势 / 机 / 己 */
  tr: [string, string, string];
  /** 三卦：标签、位置、卦名、六爻、动爻 */
  g: Array<{ l: string; p: string; n: string; b: number[]; mv: number[] }>;
  /** 行动清单 */
  a: string[];
  /** 起卦时间，仅用于展示 */
  d: number;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function encodeSharePayload(p: SharePayload): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(p)));
}

export function decodeSharePayload(token: string): SharePayload | null {
  try {
    const obj = JSON.parse(new TextDecoder().decode(fromBase64Url(token))) as Partial<SharePayload>;
    if (
      obj.v !== 1 ||
      typeof obj.q !== "string" ||
      typeof obj.c !== "string" ||
      (obj.m !== "coin" && obj.m !== "time") ||
      !Array.isArray(obj.vd) ||
      !Array.isArray(obj.g) ||
      !Array.isArray(obj.a)
    ) {
      return null;
    }
    return obj as SharePayload;
  } catch {
    return null;
  }
}

export function shareLinkFor(d: Reading, question: string): string {
  const payload: SharePayload = {
    v: 1,
    q: question,
    c: d.meta.category,
    m: d.meta.method,
    vd: [d.verdict.word, d.verdict.sub, d.verdict.line] as [string, string, string],
    tr: [d.tide.val, d.moment.val, d.self.val] as [string, string, string],
    g: d.guas.map((g) => ({
      l: g.label,
      p: g.pos,
      n: g.gua.name,
      b: g.bits.slice(),
      mv: [...g.moving],
    })),
    // 公开链接不携带追问答案，也不使用由这些答案生成的行动建议。
    a: (d.guidance?.publicActs ?? d.acts).slice(0, 3),
    d: d.meta.time.getTime(),
  };
  return `${SHARE_SITE}#r=${encodeSharePayload(payload)}`;
}

export function parseShareHash(hash: string): SharePayload | null {
  const h = hash.replace(/^#/, "");
  const m = /(?:^|&)r=([^&]+)/.exec(h);
  if (!m) return null;
  return decodeSharePayload(m[1]);
}
