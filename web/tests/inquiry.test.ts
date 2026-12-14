import { describe, expect, it } from "vitest";
import { buildChart } from "../src/core/bazi";
import { detectCategory, localFuse } from "../src/core/engine";
import { analyzeQuestion, categories, domains, needsTopic, withInquiry } from "../src/core/inquiry";
import { briefOfReading } from "../src/lib/advice";
import { buildBrief } from "../src/lib/ai";
import { parseShareHash, shareLinkFor } from "../src/lib/shareLink";
import { archiveOf } from "../src/lib/storage";

const analyze = (q: string) => analyzeQuestion(q, detectCategory(q));
describe("明心定问", () => {
  it("有时间和具体行动时直达，字数并非判断标准", () => {
    expect(analyze("明天表白？").steps).toEqual([]);
    expect(analyze("未来三个月，我该接受新的工作机会吗？").steps).toEqual([]);
    expect(analyze("我该辞职还是转岗？").steps).toEqual([]);
    expect(analyze("因为要照顾父母，担心加班，我该辞职吗？").steps).toEqual([]);
    expect(analyze("辞职？").steps).toEqual(["situation", "priority", "review"]);
    expect(analyze("我最近加班很多，该辞职吗？").steps).toEqual(["priority", "review"]);
  });
  it("无明确主题时聚焦一事", () => {
    for (const q of [
      "感情",
      "最近运势怎么样？",
      "我的未来三个月运势如何？",
      "我该怎么办？",
      "？？？",
      "123",
      "我的".repeat(40),
    ]) {
      expect(analyze(q).steps[0]).toBe("topic");
    }
    expect(needsTopic("复合？")).toBe(false);
    expect(needsTopic(`${"我的".repeat(38)}工作好吗`)).toBe(true);
  });
  it("混合议题先选择，保留存在直接因果关系的选项", () => {
    expect(analyze("事业和感情怎么样？").issues).toEqual(["事业", "感情怎么样"]);
    expect(analyze("我能考上吗？他还爱我吗？").issues).toEqual(["我能考上吗", "他还爱我吗"]);
    expect(analyze("换工作会影响感情吗？").issues).toEqual([]);
    expect(analyze("怎么平衡事业和感情？").issues).toEqual([]);
  });
  it("感情追问用户目标，结果式问题追问实际处境", () => {
    for (const q of [
      "他还爱我吗？",
      "我们还有可能吗？",
      "分手三个月了，我该主动联系他吗？",
      "我能考上吗？",
      "我能发财吗？",
    ]) {
      expect(analyze(q).steps).toEqual(["situation", "review"]);
    }
    expect(detectCategory("我要不要辞职？")).toBe("事业");
    expect(detectCategory("我能考上吗？")).toBe("学业");
    expect(detectCategory("我能发财吗？")).toBe("财富");
  });
  it("五组示例及备选话题都有可执行的下一步", () => {
    for (const category of categories) {
      const domain = domains[category];
      expect(detectCategory(domain.example)).toBe(category);
      for (const topic of domain.topics) expect(needsTopic(topic)).toBe(false);
    }
  });
  it("80 字以上保留背景和主问，不能提取时保留全部原文并要求手动定问", () => {
    const prefix = "每周有三天都加班。".repeat(10);
    const question = "下个月该换工作吗？";
    const long = analyze(prefix + question);
    expect(long.core).toBe(question);
    expect(long.background).toBe(prefix);
    expect(long.steps.at(-1)).toBe("review");
    const full = "想换工作".repeat(50);
    expect(analyze(full)).toMatchObject({ core: "", background: full, steps: ["topic", "review"] });
  });
});

describe("定问结果", () => {
  const chart = buildChart({ y: 1994, m: 3, d: 16, hour: 12, minute: 0, hourKnown: false, city: "杭州" });
  const person = { chart, mbti: "INFJ" as const, key: "本地档案编号" };
  const q = "我要不要辞职？";
  const data = localFuse(person, q, "事业", "coin", 1, new Date(2026, 1, 2));
  const context = {
    situation: "工作压力太大",
    priorities: ["生活平衡", "工作强度"],
    background: "希望周末可以照顾家人",
  };
  const guided = withInquiry(data, context);
  it("根据处境和取舍改变建议，保留卦象与判词", () => {
    expect(withInquiry(data, {})).toBe(data);
    expect(guided.cast).toEqual(data.cast);
    expect(guided.verdict).toEqual(data.verdict);
    expect(guided.acts).toHaveLength(3);
    expect(briefOfReading(guided).ji).toContain("工作强度");
    expect(guided.acts[0]).toContain("分工");
    expect(guided.acts[1]).toContain("一周日程");
    expect(guided.acts[2]).toContain("工时");
    expect(briefOfReading(guided).line).toContain("生活平衡");
    expect(withInquiry(data, { situation: "已有新的工作机会" }).acts[0]).toContain("试用条件");
    expect(withInquiry(data, { situation: "自写内容" }).acts[0]).toContain("事实");
  });
  it("本地卦档和 AI 使用已确认的内容，旧卦不产生虚构背景", () => {
    expect(
      archiveOf({ data: guided, engine: "local", aiText: "", fallbackReason: "" }, q, person.mbti).context,
    ).toEqual(context);
    expect(buildBrief(data, person, "不愿透露", q, "事业")).not.toHaveProperty("问事背景");
    const brief = buildBrief(guided, person, "不愿透露", q, "事业");
    expect(brief).toMatchObject({
      所问: q,
      问事背景: { 处境或心愿: context.situation, 在意的事: context.priorities, 补充说明: context.background },
    });
    expect(JSON.stringify(brief)).not.toContain(person.key);
    const max = withInquiry(data, { ...context, background: "甲".repeat(200), situation: "乙".repeat(100) });
    const longest = buildBrief(max, person, "不愿透露", "问".repeat(80), "事业");
    expect(JSON.stringify(longest, null, 1).length).toBeLessThan(4096);
  });
  it("同一卦的公开行动使用基础建议，不泄漏追问与个性化行动", () => {
    const link = shareLinkFor(guided, "心中一事");
    const payload = parseShareHash(new URL(link).hash);
    expect(payload?.a).toEqual(data.acts);
    expect(JSON.stringify(payload)).not.toMatch(/照顾家人|生活平衡|工作压力太大|一周日程|辞职/);
    expect(shareLinkFor(guided, q)).toBe(shareLinkFor(data, q));
  });
});
