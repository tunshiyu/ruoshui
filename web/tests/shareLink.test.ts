import { describe, expect, it } from "vitest";
import {
  decodeSharePayload,
  encodeSharePayload,
  parseShareHash,
  type SharePayload,
} from "../src/lib/shareLink";

const payload: SharePayload = {
  v: 1,
  q: "三个月内我该不该接受那个新项目的机会？",
  c: "事业",
  m: "coin",
  vd: ["宜改", "易辙另图", "原路已显滞塞，换方向比加倍用力更有效。"],
  tr: ["逆中有转", "已动", "得力"],
  g: [
    { l: "本卦", p: "现状", n: "水山蹇", b: [1, 0, 1, 0, 0, 1], mv: [2] },
    { l: "互卦", p: "过程 · 隐情", n: "火水未济", b: [1, 1, 0, 0, 1, 0], mv: [] },
    { l: "之卦", p: "走向", n: "水火既济", b: [1, 0, 0, 1, 0, 1], mv: [] },
  ],
  a: ["先谈条件", "给自己留退路", "设一个止损点"],
  d: 1796550000000,
};

describe("shareLink", () => {
  it("编码后可无损解码", () => {
    expect(decodeSharePayload(encodeSharePayload(payload))).toEqual(payload);
  });

  it("能从 #r= 深链中解析", () => {
    const hash = `#r=${encodeSharePayload(payload)}`;
    expect(parseShareHash(hash)).toEqual(payload);
  });

  it("普通 hash 与损坏数据返回 null", () => {
    expect(parseShareHash("#3d,demo")).toBeNull();
    expect(parseShareHash("#r=not-base64")).toBeNull();
  });
});
