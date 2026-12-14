import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AIReading } from "../src/components/AIReading";
import { buildChart } from "../src/core/bazi";
import { localFuse } from "../src/core/engine";
import { buildBrief, defaultAiConfig, defaultQuota } from "../src/lib/ai";

describe("AI 深度解读", () => {
  const props = {
    cfg: defaultAiConfig(),
    quota: { ...defaultQuota(), remaining: 2 },
    pending: false,
    text: "",
    error: "",
    onGenerate: vi.fn(),
    onSettings: vi.fn(),
  };
  const render = (overrides: Partial<typeof props> = {}) =>
    renderToStaticMarkup(createElement(AIReading, { ...props, ...overrides }));

  it("本地判词就绪后展示入口与额度，渲染不会发起解读", () => {
    const html = render();
    expect(html).toContain("AI 深度解读");
    expect(html).toContain("体验额度 2/3");
    expect(props.onGenerate).not.toHaveBeenCalled();
  });

  it("推演时禁用按钮，失败可重试，生成后展开原文且移除生成入口", () => {
    expect(render({ pending: true })).toMatch(/<button[^>]+disabled/);
    expect(render({ error: "连接超时" })).toContain("重试 AI 解读");
    const done = render({ text: "断语正文" });
    expect(done).toContain("<details open");
    expect(done).toContain("断语正文");
    expect(done).not.toContain("ai-trigger");
  });

  it("关闭引擎、未设置地址及额度用完各有明确提示", () => {
    expect(render({ cfg: { ...props.cfg, enabled: false } })).toContain("去开启");
    expect(render({ cfg: { ...props.cfg, endpoint: "" } })).toContain("去配置");
    expect(render({ quota: { ...props.quota, remaining: 0 } })).toContain("额度已用完");
  });

  it("发给模型的摘要包含问题和推算字段，不附原始出生日期、分秒及本地档案标识", () => {
    const chart = buildChart({ y: 1994, m: 3, d: 16, hour: 12, minute: 0, hourKnown: false, city: "杭州" });
    const person = { chart, mbti: "INFJ" as const, key: "仅本地使用的档案标识" };
    const q = "是否考虑换工作？";
    const d = localFuse(person, q, "事业", "coin", 1, new Date(2026, 1, 2));
    const brief = buildBrief(d, person, "不愿透露", q, "事业");
    expect(brief).toMatchObject({
      所问: q,
      提问者: { 所在地: "杭州", 校正时辰: expect.stringContaining("未知") },
    });
    expect(brief.人格类型).toContain("INFJ");
    expect(JSON.stringify(brief)).not.toMatch(/1994|出生日期|分钟|仅本地使用的档案标识/);
  });
});
