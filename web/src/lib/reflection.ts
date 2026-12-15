import { respectDistance } from "../core/contextual";
import type { ArchivedReading, Review } from "./storage";

// 回观约定按设备本地日历计算。跨夏令时也保持同一个日历日期。
export function localDate(now = new Date(), days = 0) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function validDate(day: string) {
  return /^\d{4}-\d\d-\d\d$/.test(day) && localDate(new Date(`${day}T12:00:00`)) === day;
}
export function isDue(review: Review | undefined, today: string) {
  return !!review && !review.reflection && validDate(review.due) && review.due <= today;
}
export function dateText(date: string, today: string) {
  const [y, m, d] = date.split("-");
  return `${(y === today.slice(0, 4) ? "" : `${y}年`) + Number(m)}月${Number(d)}日`;
}
export function reviewLabel(review: Review | undefined, today: string) {
  if (!review) return "留待回观";
  if (review.reflection) return `${dateText(review.reflection.date, today)} · 已回观`;
  if (isDue(review, today))
    return review.due === today ? "今日回观" : `待回观 · ${dateText(review.due, today)}`;
  return `${dateText(review.due, today)} 回观`;
}

const prompts: Record<string, string[]> = {
  事业: ["先留下来调整，有哪些条件值得谈？", "决定前，我该向谁核实什么？", "出现什么信号就该重新考虑？"],
  感情: ["怎样开口，才能尊重彼此的边界？", "有哪些事我可能想当然了？", "什么时候适合先停一停？"],
  财富: ["我可能漏算了哪些成本？", "最坏的情况该怎么预留余地？", "做决定前还要核实什么？"],
  学业: ["未来一周，我可以怎样验证进步？", "如果时间有限，先放下什么？", "怎样判断是否该换学习方法？"],
  决策: ["如果暂缓决定，会付出什么代价？", "我可能忽略了什么？", "怎样先做一次可以撤回的尝试？"],
};
export function followPrompts(item: ArchivedReading) {
  if (respectDistance([item.question, item.context?.situation, item.context?.background].join("，")))
    return ["想发消息时，怎样让自己缓一缓？", "我能怎样照顾好自己的情绪？", "怎样把注意力放回自己的生活？"];
  const options = prompts[item.category] ?? prompts.决策;
  const focus = item.context?.priorities?.[0];
  return focus ? [`如果优先考虑「${focus}」，第一步怎么做？`, ...options.slice(1)] : options;
}
