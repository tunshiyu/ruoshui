/* 贰 · 设问：一事一问，问题越具体推理越清晰 */
import { useState } from "react";
import { detectCategory } from "../../core/engine";
import type { Category, Method } from "../../core/types";

interface Props {
  active: boolean;
  brief: string;
  onEditProfile: () => void;
  onCast: (q: { question: string; category: Category; method: Method }) => void;
  toast: (msg: string) => void;
}

const CATEGORIES: Category[] = ["事业", "感情", "财富", "学业", "决策"];

export function AskScreen({ active, brief, onEditProfile, onCast, toast }: Props) {
  const [question, setQuestion] = useState("");
  const [chosen, setChosen] = useState<Category | null>(null);
  const category = chosen ?? detectCategory(question);
  const hint = chosen
    ? "已手动选择，清空问题后恢复自动识别"
    : question.trim()
      ? `按问题内容自动识别为「${category}」，可手动修改`
      : "输入问题时自动识别领域";
  const [method, setMethod] = useState<Method>("coin");

  function onQuestionChange(v: string) {
    setQuestion(v);
    if (!v.trim()) setChosen(null);
  }

  function submit() {
    const q = question.trim();
    if (q.length < 4) {
      toast("问题太短了，具体一点，命运才好作答");
      return;
    }
    if (q.length > 60) {
      toast("问题请控制在60字以内");
      return;
    }
    onCast({ question: q, category, method });
    setChosen(null);
  }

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
            maxLength={60}
            placeholder="例如：三个月内我该不该接受那个新项目的机会？"
            value={question}
            onChange={(e) => onQuestionChange(e.target.value)}
          />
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
              焚香起课
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
