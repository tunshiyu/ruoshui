/* 壹 · 档案：生辰与人格构成推理底色，保存在浏览器本地 */
import { useState } from "react";
import { BRANCHES, buildChart, CITY_DB, findCity } from "../../core/bazi";
import { MBTI_ORDER, MBTI_PROFILES } from "../../core/data/mbti";
import { fnv1a } from "../../core/engine";
import type { BirthInput, Chart, MbtiCode } from "../../core/types";
import type { StoredProfile } from "../../lib/storage";
import { pad2 } from "../../lib/util";
import { StageIcon } from "../StageIcon";

export interface UiProfile {
  birth: BirthInput;
  gender: string;
  city: string;
  mbti: MbtiCode;
  chart: Chart;
  key: string;
}

interface Props {
  active: boolean;
  initial: StoredProfile | null;
  brief: string;
  onConfirm: (p: UiProfile) => void;
  toast: (msg: string) => void;
  confirmLabel?: string;
}

const HOURS = Array.from({ length: 24 }, (_, i) => ({
  value: String(i),
  label: `${String(i).padStart(2, "0")}点 · ${BRANCHES[Math.floor(((i + 1) % 24) / 2)]}时`,
}));

export function ProfileScreen({ active, initial, brief, onConfirm, toast, confirmLabel }: Props) {
  const b = initial?.birth;
  const [date, setDate] = useState(b ? `${b.y}-${pad2(b.m)}-${pad2(b.d)}` : "");
  const [hour, setHour] = useState(b ? (b.hourKnown ? String(b.hour) : "unknown") : "unknown");
  const [minute, setMinute] = useState(String(b?.minute ?? 0));
  const [gender, setGender] = useState(initial?.gender || "不愿透露");
  const [mbti, setMbti] = useState<MbtiCode | "">(initial?.mbti ?? "");
  const [city, setCity] = useState(initial?.city || "");

  const note = mbti ? MBTI_PROFILES[mbti] : null;

  function submit() {
    if (!date) {
      toast("请先填写出生日期");
      return;
    }
    const [y, m, d] = date.split("-").map(Number);
    if (!y || !m || !d || y < 1900 || y > 2100) {
      toast("出生日期无效");
      return;
    }
    const hourKnown = hour !== "unknown";
    const hh = hourKnown ? Number(hour) : 12;
    const mm = hourKnown ? Number(minute || 0) : 0;
    if (!Number.isInteger(mm) || mm < 0 || mm > 59) {
      toast("出生分钟请填写 0 到 59 的整数");
      return;
    }
    if (!mbti) {
      toast("请选择你的人格类型");
      return;
    }
    const cityName = city.trim();
    if (!cityName) {
      toast("请填写当前所在城市");
      return;
    }
    if (!findCity(cityName)) toast("城市未收录，真太阳时按东经120度参考点校正");
    const birth: BirthInput = { y, m, d, hour: hh, minute: mm, hourKnown, city: cityName };
    onConfirm({
      birth,
      gender,
      city: cityName,
      mbti,
      chart: buildChart(birth),
      key: fnv1a(`${date}|${hourKnown ? hh : "?"}|${gender}|${cityName.toLowerCase()}|${mbti}`).toString(36),
    });
  }

  return (
    <section className={`screen${active ? " active" : ""}`} id="screen-profile">
      <div className="screen-title">
        <h2>立命盘</h2>
        <p>{initial ? "修改后，新卦将按更新的命盘推演。" : "请填写出生信息与人格类型，用于排盘和解读。"}</p>
      </div>
      <div className="paper-card">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="birth-date">出生日期</label>
            <input
              type="date"
              id="birth-date"
              min="1900-01-01"
              max="2100-12-31"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="hour-known">出生时辰（24小时制）</label>
            <select id="hour-known" value={hour} onChange={(e) => setHour(e.target.value)}>
              <option value="unknown">不知道具体时辰</option>
              {HOURS.map((h) => (
                <option value={h.value} key={h.value}>
                  {h.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field field-short">
            <label htmlFor="birth-minute">分钟</label>
            <input
              type="number"
              id="birth-minute"
              min="0"
              max="59"
              step="1"
              placeholder={hour === "unknown" ? "时辰未知" : "0 至 59"}
              disabled={hour === "unknown"}
              value={hour === "unknown" ? "" : minute}
              onChange={(e) => setMinute(e.target.value)}
            />
          </div>
          <div className="field field-short">
            <label htmlFor="gender">性别</label>
            <select id="gender" value={gender} onChange={(e) => setGender(e.target.value)}>
              <option value="男">男</option>
              <option value="女">女</option>
              <option value="不愿透露">不愿透露</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="mbti-select">人格类型</label>
            <select id="mbti-select" value={mbti} onChange={(e) => setMbti(e.target.value as MbtiCode)}>
              <option value="" disabled>
                请选择人格类型
              </option>
              {MBTI_ORDER.map((c) => (
                <option value={c} key={c}>
                  {c} · {MBTI_PROFILES[c].title}
                </option>
              ))}
            </select>
            <div className="field-note" id="mbti-note">
              {note ? (
                <>
                  <b>{note.title}</b> —— {note.slogan}
                </>
              ) : (
                "用于结合你的性格解读卦象"
              )}
            </div>
          </div>
          <div className="field">
            <label htmlFor="city-input">现在所在城市</label>
            <input
              type="text"
              id="city-input"
              list="city-list"
              placeholder="如：杭州"
              autoComplete="off"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
            <datalist id="city-list">
              {CITY_DB.map((c) => (
                <option value={c[0]} key={c[0]} />
              ))}
            </datalist>
            <div className="field-note">用于真太阳时校正与随机种子</div>
          </div>
        </div>
        <div className="profile-privacy" id="profile-privacy">
          <StageIcon name="lock" />
          <p>
            <strong>命盘保存在本机浏览器。</strong>使用 AI
            解读时，问题、补充信息、卦象和命盘摘要（含性别、城市、四柱及 MBTI）会经代理发给智谱。
          </p>
        </div>
        <div className="form-foot">
          <button
            className="btn-primary"
            id="btn-confirm-profile"
            aria-describedby="profile-privacy"
            type="button"
            onClick={submit}
          >
            {confirmLabel || "确认档案 · 进入设问"}
          </button>
        </div>
        {brief && <div id="profile-brief">{brief}</div>}
      </div>
    </section>
  );
}
