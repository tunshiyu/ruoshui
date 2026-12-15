import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiInterpret, askFollowUp, defaultAiConfig, type FollowGrant } from "../src/lib/ai";
import { followPrompts, isDue, localDate, reviewLabel, validDate } from "../src/lib/reflection";
import {
  type ArchivedReading,
  deleteHistoryEntry,
  patchArchive,
  readHistory,
  saveHistoryEntry,
  writeHistory,
} from "../src/lib/storage";

const old: ArchivedReading = { id: 12, time: "前日", hex: "乾", category: "事业", question: "是否换工作？" };
const review = { due: "2027-01-01" };
const reflection = { date: "2027-01-02", choice: "已和主管谈过", outcome: "", helpful: "", insight: "" };
const grant: FollowGrant = { id: "test", signature: "test", basis: { 所问: old.question } };
const followAnswer = { question: "先谈什么？", answer: "先核实工时。" };

describe("回观日历", () => {
  it("本地午夜前后、跨月与闰年", () => {
    expect(localDate(new Date(2026, 11, 25, 23, 59), 7)).toBe("2027-01-01");
    expect(localDate(new Date(2028, 0, 30), 30)).toBe("2028-02-29");
    expect(validDate("2028-02-29")).toBe(true);
    expect(validDate("2027-02-29")).toBe(false);
    expect(validDate("")).toBe(false);
    expect(validDate("2026-01-01X")).toBe(false);
  });
  it("只提醒到期且未完成的约定", () => {
    expect(isDue(undefined, "2027-01-02")).toBe(false);
    expect(isDue(review, "2026-12-31")).toBe(false);
    expect(isDue(review, review.due)).toBe(true);
    expect(isDue(review, "2027-01-02")).toBe(true);
    expect(isDue({ ...review, reflection }, "2027-01-02")).toBe(false);
    expect(reviewLabel(review, "2026-12-31")).toBe("2027年1月1日 回观");
    expect(reviewLabel(review, "2027-01-01")).toBe("今日回观");
    expect(reviewLabel({ ...review, reflection }, "2027-01-02")).toContain("已回观");
  });
  it("追问选项结合原问题取舍", () => {
    expect(followPrompts({ ...old, context: { priorities: ["生活平衡"] } })[0]).toContain("生活平衡");
    expect(followPrompts({ ...old, category: "感情" })[0]).toContain("边界");
  });
});

describe("卦档兼容与隐私", () => {
  const local = new Map<string, string>();
  beforeEach(() => {
    local.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => local.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it("旧卦可约定、改期、取消并写下手记", () => {
    saveHistoryEntry(old);
    expect(patchArchive(12, { review })).toBe(true);
    patchArchive(12, { review: { due: "2027-02-10" } });
    expect(readHistory()[0].review?.due).toBe("2027-02-10");
    patchArchive(12, { review: undefined });
    expect(readHistory()).toEqual([old]);
    patchArchive(12, { review: { ...review, reflection } });
    expect(readHistory()[0].review?.reflection).toEqual(reflection);
  });
  it("保留已约定和已回观条目，不占 30 条普通卦档", () => {
    const newer = Array.from({ length: 40 }, (_, i) => ({ ...old, id: 100 + i }));
    writeHistory([...newer, { ...old, review }, { ...old, id: 13, review: { ...review, reflection } }]);
    expect(readHistory()).toHaveLength(32);
    expect(readHistory().at(-1)?.review?.reflection).toEqual(reflection);
    expect(readHistory().at(-2)?.review).toEqual(review);
  });
  it("写入追问保留手记，杜绝二次覆盖和删除后复活", () => {
    saveHistoryEntry({ ...old, review: { ...review, reflection }, followGrant: grant });
    expect(patchArchive(12, { followGrant: undefined, followAnswer })).toBe(true);
    expect(patchArchive(12, { followAnswer })).toBe(false);
    const saved = readHistory()[0];
    expect(saved.followGrant).toBeUndefined();
    expect(saved.review?.reflection).toEqual(reflection);
    expect(saved.followAnswer).toEqual(followAnswer);
    deleteHistoryEntry(12);
    expect(patchArchive(12, { review })).toBe(false);
    expect(readHistory()).toEqual([]);
  });
  it("写满时报告失败并保留原手记", () => {
    saveHistoryEntry({ ...old, review: { ...review, reflection } });
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => local.get(k),
      setItem: () => {
        throw Error("写满");
      },
    });
    expect(patchArchive(12, { review })).toBe(false);
    expect(readHistory()[0].review?.reflection).toEqual(reflection);
  });
  it("新代理只收到签发的材料和追问，不带手记及当前命盘", async () => {
    const fetch = vi.fn(
      async (_url: string, _opts: RequestInit) =>
        new Response(JSON.stringify({ text: "答", remaining: 1, limit: 3 })),
    );
    vi.stubGlobal("fetch", fetch);
    const cfg = defaultAiConfig();
    const saved = { ...grant, review: { ...review, reflection } };
    await expect(askFollowUp(cfg, saved, " ")).rejects.toThrow("80");
    await expect(askFollowUp(cfg, saved, "问".repeat(81))).rejects.toThrow("80");
    expect(fetch).not.toHaveBeenCalled();
    const out = await askFollowUp(cfg, saved, "  再问一句  ");
    expect(out.quota.remaining).toBe(1);
    expect(JSON.parse(String(fetch.mock.calls[0][1].body))).toEqual({
      followUp: { ...grant, question: "再问一句" },
    });
  });
  it("旧代理未签发追问时保留正常 AI 结果", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ text: "旧断语", remaining: 2 })));
    const data = await aiInterpret(defaultAiConfig(), { 所问: "旧问题" });
    expect(data.text).toBe("旧断语");
    expect(data.followUp).toBeUndefined();
  });
});
