/* 结果首屏的轻量结论：只做「宜 / 忌」提示，不改推演结果 */
import type { Category, Reading } from "../core/types";

const AVOID: Record<Category, string> = {
  事业: "在条件没谈拢前仓促点头",
  感情: "用试探和猜测代替把话说开",
  财富: "在情绪最高点追涨或抄底",
  学业: "同时开太多线，平均用力",
  决策: "把选择拖到窗口关闭",
};

const FAVOR: Record<Category, string> = {
  事业: "先谈清条件，再决定投入",
  感情: "把真实需求直接说开",
  财富: "先守住现金流，再谈机会",
  学业: "聚焦一条主线，做深做透",
  决策: "缩小选项，先做小步验证",
};

export function avoidText(category: Category): string {
  return AVOID[category] || AVOID.决策;
}

export function favorText(category: Category): string {
  return FAVOR[category] || FAVOR.决策;
}

export interface ResultBrief {
  word: string;
  sub: string;
  line: string;
  yi: string;
  ji: string;
  acts: string[];
}

export function briefOfReading(d: Reading): ResultBrief {
  return {
    word: d.verdict.word,
    sub: d.guidance?.sub ?? d.verdict.sub,
    line: d.guidance?.line ?? d.verdict.line,
    yi: d.guidance?.favor ?? favorText(d.meta.category),
    ji: d.guidance?.avoid ?? avoidText(d.meta.category),
    acts: d.acts.slice(0, 3),
  };
}
