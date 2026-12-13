import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ArchivedReading,
  deleteHistoryEntry,
  loadStoredProfile,
  nextAttempt,
  readHistory,
  type StoredProfile,
  saveHistoryEntry,
  saveStoredProfile,
} from "../src/lib/storage";

afterEach(() => vi.unstubAllGlobals());

describe("起卦次数与卦档", () => {
  it("删除最后一条后，重开卦档仍为空", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    const item: ArchivedReading = {
      id: 42,
      time: "今日",
      question: "是否换工作",
      category: "事业",
      hex: "乾",
    };
    saveHistoryEntry(item);
    expect(readHistory()).toEqual([item]);
    deleteHistoryEntry(item.id);
    expect(readHistory()).toEqual([]);
  });

  it("存储空间耗尽仍能起卦和重掷，恢复后接续累计", () => {
    let saved = '{"case":4}';
    const write = vi.fn(() => {
      throw new Error("存储已满");
    });
    const storage = { getItem: () => saved, setItem: write };
    vi.stubGlobal("localStorage", storage);
    expect(nextAttempt("case")).toBe(5);
    expect(nextAttempt("case")).toBe(6);
    vi.stubGlobal("localStorage", {
      ...storage,
      setItem: (_key: string, value: string) => {
        saved = value;
      },
    });
    expect(nextAttempt("case")).toBe(7);
    expect(JSON.parse(saved).case).toBe(7);
  });
});

describe("个人命盘与历史卦档相互独立", () => {
  const person: StoredProfile = {
    birth: { y: 1992, m: 2, d: 29, hour: 12, minute: 0, hourKnown: false, city: "杭州" },
    city: "杭州",
    gender: "不愿透露",
    mbti: "INFJ",
  };
  it("只有卦档或起卦次数时不自动生成命盘", () => {
    const saved = new Map([
      ["xh_history", '[{"id":42,"mbti":"ENTP"}]'],
      ["xh_attempts", '{"a":1}'],
    ]);
    vi.stubGlobal("localStorage", { getItem: (key: string) => saved.get(key) ?? null });
    expect(loadStoredProfile()).toBeNull();
    expect(readHistory()).toHaveLength(1);
  });
  it("拒绝残缺的档案，不能静默套用默认人格或生辰", () => {
    for (const invalid of [
      {},
      { ...person, mbti: "" },
      { ...person, mbti: "????" },
      { ...person, city: "  " },
      { ...person, birth: { ...person.birth, y: 1993 } },
      { ...person, birth: { ...person.birth, minute: 61 } },
    ]) {
      vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(invalid) });
      expect(loadStoredProfile()).toBeNull();
    }
  });
  it("本人确认时辰未知的既有命盘仍可恢复", () => {
    const saved = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    });
    saveStoredProfile(person);
    expect(loadStoredProfile()).toEqual(person);
  });
});
