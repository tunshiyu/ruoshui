/* 贰 · 设问：一事一问，问题越具体推理越清晰 */
import { useState } from "react";
import { categories as CATEGORIES } from "../../core/inquiry";
import type { Category, Inquiry, Method } from "../../core/types";
import { IdeasButton, InquiryPanel, useInquiry } from "../InquiryPanel";

interface Props {
  active: boolean;
  blocked: boolean;
  brief: string;
  onEditProfile: () => void;
  onCast: (q: Inquiry & { method: Method }) => void;
  toast: (msg: string) => void;
}

export function AskScreen({ active, blocked, brief, onEditProfile, onCast, toast }: Props) {
  const inquiry = useInquiry();
  const { question, chosen, setChosen, category } = inquiry;
  const hint = chosen
    ? "已手动选择，清空问题后恢复自动识别"
    : question.trim()
      ? `按问题内容自动识别为「${category}」，可手动修改`
      : "输入问题时自动识别领域";
  const [method, setMethod] = useState<Method>("coin");

  function confirm(q: Inquiry) {
    onCast({ ...q, method });
    inquiry.setMode(null);
    inquiry.update("");
  }
  function submit() {
    if (blocked) return;
    if (!question.trim()) return toast("先写下心中所问，或点「看看灵感」");
    inquiry.begin(confirm);
  }

  if (active && inquiry.mode)
    return (
      <section className="screen active" id="screen-ask">
        <InquiryPanel blocked={blocked} model={inquiry} onConfirm={confirm} />
      </section>
    );

  return (
    <section className={`screen${active ? " active" : ""}`} id="screen-ask">
      <div className="screen-title">
        <h2>问一事</h2>
        <p>一事一问，问题越具体，推理越清晰</p>
      </div>
      <div className="ask-profile">
        {brief}
        <button type="button" id="btn-edit-profile" onClick={onEditProfile}>
          修改档案
        </button>
      </div>
      <div className="ask-wrap">
        <div className="paper-card ask-paper">
          <textarea
            id="question-input"
            maxLength={200}
            placeholder="例如：三个月内我该不该接受那个新项目的机会？"
            value={question}
            onChange={(e) => inquiry.update(e.target.value)}
          />
          <div className="inq-tools">
            <IdeasButton model={inquiry} />
            <span>{question.length} / 200</span>
          </div>
          <div className="ask-row">
            <div className="field">
              <label htmlFor="category-select">问题所属</label>
              <select
                id="category-select"
                value={category}
                onChange={(e) => setChosen(e.target.value as Category)}
              >
                {CATEGORIES.map((c) => (
                  <option value={c} key={c}>
                    {c}
                  </option>
                ))}
              </select>
              <div id="category-hint">{hint}</div>
            </div>
            <div className="field" style={{ flex: 2 }}>
              <label htmlFor="cast-method-coin">起卦方式</label>
              <div className="method-group">
                <label className={`method-opt${method === "coin" ? " on" : ""}`}>
                  <input
                    type="radio"
                    id="cast-method-coin"
                    name="cast-method"
                    value="coin"
                    checked={method === "coin"}
                    onChange={() => setMethod("coin")}
                  />
                  <b>铜钱摇卦</b>
                  <span>亲掷三钱六次，带仪式感</span>
                </label>
                <label className={`method-opt${method === "time" ? " on" : ""}`}>
                  <input
                    type="radio"
                    name="cast-method"
                    value="time"
                    checked={method === "time"}
                    onChange={() => setMethod("time")}
                  />
                  <b>梅花时间卦</b>
                  <span>以当下时刻自动推演</span>
                </label>
              </div>
            </div>
          </div>
          <div className="ask-foot">
            <button className="btn-primary" id="btn-cast" type="button" onClick={submit}>
              {inquiry.guide ? "明心定问" : "焚香起课"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
