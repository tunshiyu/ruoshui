import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ArchivedReading,
  deleteHistoryEntry,
  nextAttempt,
  readHistory,
  saveHistoryEntry,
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
