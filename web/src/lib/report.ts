/* 断曰导出：纯文本（复制到剪贴板） */
import { MBTI_PROFILES } from "../core/data/mbti";
import type { MbtiCode, Reading } from "../core/types";
import { AI_MODEL_DEFAULT } from "./ai";

export interface ReportInput {
  data: Reading;
  question: string;
  mbti: MbtiCode;
  engine: string;
  aiText: string;
  fallbackReason: string;
  modelLabel: string;
}

export function buildReportText(r: ReportInput): string {
  const d = r.data;
  const mb = MBTI_PROFILES[r.mbti] || MBTI_PROFILES.ENTP;
  const L: string[] = [];
  L.push(`【上善若水断曰】${r.question}`);
  L.push(
    `分类:${d.meta.category} · 人格:${r.mbti}(${mb.title}) · 判词:${d.verdict.word} · 势:${d.tide.val} 机:${d.moment.val} 己:${d.self.val}`,
  );
  L.push(`${d.guidance?.sub ?? d.verdict.sub}——${d.guidance?.line ?? d.verdict.line}`);
  if (d.guidance) L.push(`宜 · ${d.guidance.favor}　忌 · ${d.guidance.avoid}`);
  L.push("");
  L.push(`[三卦] ${d.guas.map((g) => `${g.pos}·${g.label}:${g.gua.name}`).join(" | ")}`);
  L.push("");
  L.push(
    `[易经] 本卦${d.ben.name}「${d.ben.guaci}」${d.ben.jian} 互卦${d.hu.name}：${d.hu.jian}${
      d.hasMove ? ` 动爻${d.cast.moving.map((i) => i + 1).join("、")} → 之卦${d.bian.name}` : " 六爻安静"
    }`,
  );
  L.push("");
  L.push("[推理链]");
  for (const s of d.chain) L.push(`${s.tag}:${s.text}`);
  L.push("");
  L.push("[行动清单]");
  for (let i = 0; i < d.acts.length; i++) L.push(`${i + 1}. ${d.acts[i]}`);
  L.push("");
  if (r.engine === "ai" && r.aiText) {
    L.push(`[AI断语 · ${r.modelLabel || AI_MODEL_DEFAULT}]`);
    for (const p of r.aiText.split(/\n+/).filter(Boolean)) L.push(p);
    L.push("");
  } else if (r.engine === "local-fallback") {
    L.push(`[AI断语] 未生成（${r.fallbackReason}），已回落本地引擎`);
    L.push("");
  }
  L.push("—— 民俗演算，仅供娱乐与自省 ——");
  return L.join("\n");
}
