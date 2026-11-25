/* 界面编排 · 四步流程(档案→设问→起课→断曰) + 历史 + 引擎设置 */
"use strict";

/* ================= 工具 ================= */
const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const sleep = ms => new Promise(r => setTimeout(r, ms));
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function toast(msg, ms = 2600) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._h);
  toast._h = setTimeout(() => t.classList.remove("show"), ms);
}
function pad2(n) { return String(n).padStart(2, "0"); }
function fmtDate(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }

/* ================= 状态 ================= */
const state = {
  profile: null,      /* {birth:{y,m,d,hour,minute,hourKnown}, gender, city, mbti, chart, key} */
  question: "",
  category: "决策",
  method: "coin",
  attempt: 1,
  result: null
};

/* ================= 档案 ================= */
function loadProfile() {
  try { return JSON.parse(localStorage.getItem("xh_profile") || "null"); } catch (e) { return null; }
}
function saveProfile(p) { localStorage.setItem("xh_profile", JSON.stringify(p)); }

function initCityDatalist() {
  const dl = $("#city-list");
  dl.innerHTML = CITY_DB.map(c => `<option value="${esc(c[0])}">`).join("");
}

/* 十六型人格选择器: 填充下拉并联动说明行 */
function initMbtiSelect(saved) {
  const sel = $("#mbti-select");
  sel.innerHTML = MBTI_ORDER.map(c => `<option value="${c}">${c} · ${MBTI_PROFILES[c].title}</option>`).join("");
  sel.value = MBTI_ORDER.includes(saved) ? saved : "ENTP";
  sel.addEventListener("change", updateMbtiNote);
  updateMbtiNote();
}
function updateMbtiNote() {
  const m = MBTI_PROFILES[$("#mbti-select").value];
  $("#mbti-note").innerHTML = `<b>${m.title}</b> —— ${esc(m.slogan)}`;
}

function readProfileForm() {
  const bstr = $("#birth-date").value;
  if (!bstr) { toast("请先填写出生日期"); return null; }
  const [y, m, d] = bstr.split("-").map(Number);
  if (!y || !m || !d || y < 1900 || y > 2100) { toast("出生日期无效"); return null; }
  const hourKnown = $("#hour-known").value !== "unknown";
  const hour = hourKnown ? Number($("#hour-known").value) : 12;
  const minute = hourKnown ? Number($("#birth-minute").value || 0) : 0;
  const gender = $("#gender").value;
  const mbti = $("#mbti-select").value;
  const city = $("#city-input").value.trim();
  if (!city) { toast("请填写当前所在城市"); return null; }
  const known = findCity(city);
  if (!known) toast("城市未收录，真太阳时按东经120度参考点校正");
  const birth = { y, m, d, hour, minute, hourKnown, city };
  const chart = buildChart(birth);
  return {
    birth, gender, city, mbti, chart,
    key: fnv1a(`${bstr}|${hourKnown ? hour : "?"}|${gender}|${city.toLowerCase()}|${mbti}`).toString(36)
  };
}

function confirmProfile() {
  const p = readProfileForm();
  if (!p) return;
  state.profile = p;
  saveProfile({ birth: p.birth, gender: p.gender, city: p.city, mbti: p.mbti });
  const c = p.chart;
  const m = MBTI_PROFILES[p.mbti];
  const brief = `${c.starSign}座 · 生肖${c.zodiac} · 日主「${c.dayMaster}」${c.strengthLabel} · ${p.mbti}${m.title} · ${c.city.name}${c.hourBranchName}`;
  $("#profile-brief").textContent = brief;
  /* 设问页常驻档案条: 当前命盘随时可见, 一键回改 */
  $("#ask-profile").innerHTML = `${esc(brief)}<button type="button" id="btn-edit-profile">修改档案</button>`;
  $("#btn-edit-profile").addEventListener("click", () => goScreen("profile"));
  goScreen("ask");
}

/* ================= 屏幕切换 ================= */
function goScreen(name) {
  $$(".screen").forEach(s => s.classList.remove("active"));
  $("#screen-" + name).classList.add("active");
  $$(".step").forEach(st => st.classList.remove("on"));
  const idx = { profile: 0, ask: 1, ritual: 2, result: 3 }[name];
  const steps = $$(".step");
  for (let i = 0; i <= idx; i++) steps[i] && steps[i].classList.add("on");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ================= 设问 ================= */
function autoCategory() {
  const q = $("#question-input").value;
  if (!q.trim()) return;
  const cat = detectCategory(q);
  $("#category-select").value = cat;
  $("#category-hint").textContent = `按问题内容自动识别为「${cat}」，可手动修改`;
}

function startRitual() {
  const q = $("#question-input").value.trim();
  if (q.length < 4) { toast("问题太短了，具体一点，命运才好作答"); return; }
  if (q.length > 60) { toast("问题请控制在60字以内"); return; }
  state.question = q;
  state.category = $("#category-select").value || detectCategory(q);
  state.method = $('input[name="cast-method"]:checked').value;

  const hkey = fnv1a(state.profile.key + "|" + q + "|" + state.category).toString(36);
  const map = JSON.parse(localStorage.getItem("xh_attempts") || "{}");
  state.attempt = (map[hkey] || 0) + 1;
  map[hkey] = state.attempt;
  localStorage.setItem("xh_attempts", JSON.stringify(map));

  runRitual();
}

/* ================= 起课仪式 ================= */
async function runRitual() {
  goScreen("ritual");
  const prog = $("#ritual-progress");
  const hexPrev = $("#ritual-hex");
  hexPrev.innerHTML = "";
  prog.textContent = "凝神静气……";

  await sleep(900);
  prog.textContent = "焚香净手，默念所问……";
  await sleep(1200);

  /* 本地推演即时完成(驱动仪式动画); AI断语异步补齐, 不阻塞起卦 */
  const now = new Date();
  const d = localFuse(state.profile, state.question, state.category, state.method, state.attempt, now);
  state.ritualToken = (state.ritualToken || 0) + 1;
  const ready = aiReady();
  state.result = {
    engine: ready.ok ? "ai-pending" : (ready.reason === "quota" ? "quota" : ready.reason === "noproxy" ? "noproxy" : "local"),
    data: d, aiText: "", fallbackReason: "", ms: 0
  };
  const out = state.result;

  prog.textContent = "卦气既动，落爻成象";
  await sleep(600);

  /* 起卦 */
  if (state.method === "coin") {
    const coinArea = $("#ritual-coins");
    coinArea.classList.remove("hidden");
    for (let round = 0; round < 6; round++) {
      prog.textContent = `铜钱起卦 · 第${"一二三四五六"[round]}掷`;
      coinArea.innerHTML = "";
      for (let k = 0; k < 3; k++) {
        const coin = document.createElement("div");
        coin.className = "coin spin";
        coin.innerHTML = '<div class="coin-face">字</div><div class="coin-back">花</div>';
        coinArea.appendChild(coin);
      }
      await sleep(950);
      const v = out.data.cast.lines[round];
      coinArea.querySelectorAll(".coin").forEach(cn => { cn.classList.remove("spin"); });
      const lineDiv = document.createElement("div");
      lineDiv.className = "ritual-line";
      lineDiv.innerHTML = hexLineHTML(v, out.data.cast.moving.includes(round)) + `<span class="rl-name">${esc(COIN_TEXT[v])}</span>`;
      hexPrev.appendChild(lineDiv);
      await sleep(550);
    }
    coinArea.classList.add("hidden");
  } else {
    prog.textContent = "梅花时间起卦……";
    await sleep(900);
    const c = out.data.cast;
    const solarH = state.profile.chart.solarH;
    const y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
    const hn = hourBranchFromSolar(solarH) + 1;
    const yn = (((y - 4) % 12) + 12) % 12 + 1;
    const s1 = yn + m + d, s2 = s1 + hn;
    const info = document.createElement("div");
    info.className = "meihua-steps";
    info.innerHTML = `
      <p>年${yn} + 月${m} + 日${d} = ${s1} → 上卦「${esc(TRIGRAMS[c.upper].nature)}·${esc(c.upper)}」</p>
      <p>加时支数${hn} = ${s2} → 下卦「${esc(TRIGRAMS[c.lower].nature)}·${esc(c.lower)}」</p>
      <p>${s2} ÷ 6 取动爻 → 第${c.moving.map(i => i + 1).join("、") || "无"}爻动</p>`;
    hexPrev.appendChild(info);
    for (let round = 5; round >= 0; round--) {
      const v = c.lines[round];
      const lineDiv = document.createElement("div");
      lineDiv.className = "ritual-line";
      lineDiv.innerHTML = hexLineHTML(v, c.moving.includes(round)) + `<span class="rl-name">${esc(COIN_TEXT[v])}</span>`;
      hexPrev.appendChild(lineDiv);
      await sleep(220);
    }
    await sleep(500);
  }

  prog.textContent = "卦象已成，撰写断曰……";
  await sleep(900);
  renderResult();
  goScreen("result");
  if (state.result.engine === "ai-pending") fireAI(d, state.ritualToken);
}

/* ================= AI断语异步流程 ================= */
function fireAI(d, token) {
  const ready = aiReady();
  if (!ready.ok) {
    state.result.engine = ready.reason === "quota" ? "quota" : "noproxy";
    renderAIPanel();
    return;
  }
  const t0 = Date.now();
  aiInterpret(buildBrief(d, state.profile, state.question, state.category)).then(text => {
    if (token !== state.ritualToken) return; /* 用户已开新课, 丢弃过期响应 */
    state.result.engine = "ai";
    state.result.aiText = text;
    state.result.ms = Date.now() - t0;
    renderAIPanel();
    patchHistoryEngine(state.result);
  }).catch(err => {
    if (token !== state.ritualToken) return;
    state.result.engine = (err && err.code === "quota") ? "quota" : "local-fallback";
    state.result.fallbackReason = err.message;
    state.result.ms = Date.now() - t0;
    renderAIPanel();
    patchHistoryEngine(state.result);
  });
}

function engineTagText() {
  const r = state.result;
  if (r.engine === "ai") return `AI联网 · ${aiModelLabel()}${r.ms ? " · " + (r.ms / 1000).toFixed(1) + "s" : ""}`;
  if (r.engine === "ai-pending") return "AI联网 · 推演中";
  if (r.engine === "quota") return "本地规则引擎 · AI额度已用完";
  if (r.engine === "noproxy") return "本地规则引擎 · AI未配置";
  if (r.engine === "local-fallback") return "本地引擎（AI回落）";
  return "本地规则引擎";
}

function quotaBadge() {
  if (!usingBuiltinKey()) return `<span class="ai-quota">自有 Key</span>`;
  if (AI_STATE.remaining === null) return `<span class="ai-quota">内置体验</span>`;
  return `<span class="ai-quota">体验额度 ${AI_STATE.remaining}/${AI_STATE.limit}</span>`;
}

function renderAIPanel() {
  const box = $("#res-ai");
  const body = $("#res-ai-body");
  const r = state.result;
  if (!r || r.engine === "local") { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  box.classList.toggle("pending", r.engine === "ai-pending");
  let html = "";
  if (r.engine === "ai-pending") {
    html = `<b>AI断语推演中${quotaBadge()}</b><div class="ai-wait">正在请 ${esc(aiModelLabel())} 融合卦象、命盘与人格，稍候片刻……</div>`;
  } else if (r.engine === "ai") {
    const paras = r.aiText.split(/\n+/).map(s => s.trim()).filter(Boolean);
    html = `<b>AI断语 · ${esc(aiModelLabel())}${r.ms ? " · " + (r.ms / 1000).toFixed(1) + "s" : ""}${quotaBadge()}</b>` +
      paras.map(p => `<p>${esc(p)}</p>`).join("");
  } else if (r.engine === "quota") {
    html = `<b>内置体验额度已用完</b>` +
      `<p>内置 AI 断语共 ${AI_STATE.limit} 次，你已全部用完。可在「引擎」中填写自己的智谱 API Key 继续使用 AI 联网断语（经代理转发，不会暴露在页面里）；本地规则引擎的完整推演照常可用。</p>` +
      `<button class="btn btn-ghost" id="btn-ai-key">填写我的 API Key</button>`;
  } else if (r.engine === "noproxy") {
    html = `<b>AI 代理尚未配置</b>` +
      `<p>本次由本地规则引擎推演。部署转发函数后，在「引擎」中填入代理地址即可启用 ${esc(aiModelLabel())}；密钥保存在服务端，页面里不会出现。</p>` +
      `<button class="btn btn-ghost" id="btn-ai-key">去配置代理</button>`;
  } else {
    html = `<b>AI引擎回落本地</b>` +
      `<p>本次AI断语未能生成：${esc(r.fallbackReason)}。本地规则引擎的完整推演未受影响。</p>` +
      `<button class="btn btn-ghost" id="btn-ai-retry">重试AI断语</button>` +
      `<button class="btn btn-ghost" id="btn-ai-local">改用本地引擎</button>`;
  }
  body.innerHTML = html;
  const tag = $("#res-meta .engine-tag");
  if (tag) tag.textContent = engineTagText();
}

function hexLineHTML(v, moving) {
  const yang = v === 7 || v === 9;
  return `<div class="hexline ${yang ? "yang" : "yin"} ${moving ? "moving" : ""}">
    ${yang ? '<span class="hl-bar"></span>' : '<span class="hl-bar"></span><span class="hl-bar"></span>'}
    ${moving ? '<span class="hl-dot">动</span>' : ""}
  </div>`;
}

/* 三卦卡内的六爻：bits 自下而上 */
function guaLinesHTML(g) {
  return `<div class="gcard-lines">` + g.bits.map((b, i) => {
    const moving = g.moving.indexOf(i) !== -1;
    return `<div class="hexline ${b ? "yang" : "yin"}${moving ? " moving" : ""}">
      <span class="hl-bar"></span>${b ? "" : '<span class="hl-bar"></span>'}${moving ? '<span class="hl-dot">动</span>' : ""}
    </div>`;
  }).join("") + `</div>`;
}

/* ================= 断曰渲染 ================= */
/* 以下都是"数据/存档 → HTML 字符串"的纯函数，结果页与档案详情共用 */

/* 三卦卡：本卦 · 互卦 · 之卦 */
function guasHTML(guas) {
  return guas.map(g => `
    <div class="gcard${g.still ? " still" : ""}">
      <div class="gcard-pos">${esc(g.pos)}</div>
      <div class="gcard-face">
        <div class="gcard-label">${esc(g.label)}</div>
        <div class="gcard-name">${esc(g.gua.name)}</div>
        <div class="gcard-sym">${TRIGRAMS[trigramNameFromBits(g.bits.slice(3, 6))].sym}${TRIGRAMS[trigramNameFromBits(g.bits.slice(0, 3))].sym}</div>
        ${guaLinesHTML(g)}
        <div class="gcard-guaci">「${esc(g.gua.guaci)}」</div>
      </div>
      <div class="gcard-tag">${g.still ? "六爻安静" : (g.gua.grade > 0 ? "卦气偏吉" : g.gua.grade < 0 ? "卦气偏滞" : "卦气持平")}</div>
    </div>`).join("");
}

/* 卦象：六爻图 + 本卦/之卦 */
function hexHTML(d) {
  const c = d.cast;
  return `
    <div class="hex-figure">
      ${c.lines.map((v, i) => hexLineHTML(v, c.moving.includes(i))).join("")}
    </div>
    <div class="hex-names">
      <div class="hex-name main"><b>本卦</b>${esc(d.ben.name)}</div>
      <div class="hex-guaci">「${esc(d.ben.guaci)}」</div>
      ${c.ben !== c.bian ? `<div class="hex-arrow">→</div><div class="hex-name"><b>之卦</b>${esc(d.bian.name)}</div>` : `<div class="hex-arrow">·</div><div class="hex-name"><b>六爻安静</b></div>`}
    </div>`;
}

function chainHTML(chain, reveal) {
  return `<h3>推 理 链</h3>` + chain.map(step => `
    <div class="chain-item${reveal ? " reveal" : ""}">
      <span class="chain-tag">${esc(step.tag)}</span>
      <span class="chain-text">${esc(step.text)}</span>
    </div>`).join("");
}

function sectionsHTML(sections, reveal, prefix) {
  return sections.map(s => `
    <article class="paper-card${reveal ? " reveal" : ""}" id="${prefix}-${s.id}">
      <h3><i>${esc(s.title)}</i></h3>
      ${s.paras.map(p => `<p>${esc(p)}</p>`).join("")}
    </article>`).join("");
}

function actsHTML(acts, reveal) {
  return acts.map((a, i) => `
    <li class="${reveal ? "reveal" : ""}"><span class="act-no">${"一二三"[i]}</span>${esc(a)}</li>`).join("");
}

/* 档案详情里的三卦摘要：抽屉只有 420px 宽，用文字行代替三张卡片 */
function guasSummaryHTML(guas) {
  return `<div class="hd-guas">` + guas.map(g => `
    <div class="hd-gua">
      <span class="hd-gua-pos">${esc(g.pos)}</span>
      <b>${esc(g.gua.name)}</b>
      <span class="hd-gua-tag">${g.still ? "六爻安静" : (g.gua.grade > 0 ? "偏吉" : g.gua.grade < 0 ? "偏滞" : "持平")}</span>
      <div class="hd-gua-guaci">「${esc(g.gua.guaci)}」</div>
    </div>`).join("") + `</div>`;
}

/* 首屏判词：左侧「判词」，右侧三才（势/机/己）+ 一句话断语 */
function verdictHTML(d) {
  const items = [d.tide, d.moment, d.self];
  return `
  <div class="verdict-main">
    <div class="verdict-kicker">判 词</div>
    <div class="verdict-word">${esc(d.verdict.word)}</div>
    <div class="verdict-sub">${esc(d.verdict.sub)}</div>
  </div>
  <div class="verdict-side">
    <div class="tri">${items.map(it => `
      <div class="tri-item">
        <span class="tri-k">${esc(it.key)}</span>
        <span class="tri-v">${esc(it.val)}</span>
        <span class="tri-note">${esc(it.note)}</span>
      </div>`).join("")}</div>
    <p class="verdict-line">${esc(d.verdict.line)}</p>
  </div>`;
}

function renderResult() {
  const r = state.result;
  const d = r.data;
  const now = new Date();

  /* 头部 */
  $("#res-question").textContent = state.question;
  $("#res-meta").innerHTML =
    `<span>${esc(d.meta.category)}</span><span>${esc(fmtDate(now))}</span>` +
    `<span>${state.method === "coin" ? "铜钱摇卦" : "梅花时间卦"}</span><span>第${"一二三四五六七八九十"[Math.min(state.attempt - 1, 9)] || state.attempt}课</span>` +
    `<span>${esc(state.profile.mbti)} · ${esc((MBTI_PROFILES[state.profile.mbti] || MBTI_PROFILES.ENTP).title)}</span>` +
    `<span class="engine-tag">${esc(engineTagText())}</span>`;

  /* 判词 · 三才 */
  $("#res-verdict").innerHTML = verdictHTML(d);

  /* 三卦：本卦 · 互卦 · 之卦 */
  $("#res-guas").innerHTML = guasHTML(d.guas);

  /* 卦象 */
  $("#res-hex").innerHTML = hexHTML(d);

  /* 推理链 */
  $("#res-chain").innerHTML = chainHTML(d.chain, true);

  /* 章节 */
  $("#res-sections").innerHTML = sectionsHTML(d.sections, true, "sec");

  /* 行动清单 */
  $("#res-acts ol").innerHTML = actsHTML(d.acts, true);

  /* AI断语面板(pending/ai/fallback 三态) */
  renderAIPanel();

  /* 渐显 */
  revealStepwise();
  saveHistory(r);
}

function revealStepwise() {
  const els = $$(".reveal");
  els.forEach((el, i) => {
    el.style.animationDelay = (i * 130) + "ms";
    el.classList.add("reveal-run");
  });
}

/* ================= 历史记录 ================= */
const HIST_KEY = "xh_history";
const HIST_MAX = 30;   /* 完整存档体积更大，上限从 50 收到 30 */

function readHistory() {
  try { return JSON.parse(localStorage.getItem(HIST_KEY) || "[]"); } catch (e) { return []; }
}

/* 写入：写满则逐条丢弃最旧的；只剩一条还写不进时，剥掉体积最大的 aiText 再试 */
function writeHistory(list) {
  let arr = list.slice(0, HIST_MAX);
  while (arr.length) {
    try { localStorage.setItem(HIST_KEY, JSON.stringify(arr)); return; } catch (e) { }
    if (arr.length === 1) {
      const slim = [Object.assign({}, arr[0], { aiText: "" })];
      try { localStorage.setItem(HIST_KEY, JSON.stringify(slim)); } catch (e2) { }
      return;
    }
    arr.pop();
  }
}

/* 只挑可序列化、且详情页要用的字段，别把整棵运行时对象塞进 localStorage */
function archiveOf(r) {
  const d = r.data;
  return {
    v: 2, id: Date.now(), time: fmtDate(new Date()),
    question: state.question,
    category: d.meta.category, mbti: state.profile.mbti,
    method: d.meta.method, attempt: d.meta.attempt,
    hex: `${d.ben.name}${d.cast.ben !== d.cast.bian ? "之" + d.bian.name : ""}`,
    engine: r.engine, aiText: r.aiText || "", reason: r.fallbackReason || "",
    verdict: d.verdict, tide: d.tide, moment: d.moment, self: d.self,
    cast: {
      lines: d.cast.lines.slice(), moving: d.cast.moving.slice(),
      ben: d.cast.ben, bian: d.cast.bian
    },
    ben: { name: d.ben.name, guaci: d.ben.guaci },
    bian: { name: d.bian.name },
    hasMove: d.hasMove,
    guas: d.guas, chain: d.chain, sections: d.sections, acts: d.acts
  };
}

function saveHistory(r) {
  const item = archiveOf(r);
  r.histId = item.id;          /* 记住档案 id，AI 断语回来后要补写进同一条 */
  const list = readHistory();
  list.unshift(item);
  writeHistory(list);
}

/* 起卦时先落档，AI 断语是异步的：成功/失败后把这条补全，否则详情里永远看不到 AI 原文 */
function patchHistoryEngine(r) {
  if (!r || !r.histId) return;
  const list = readHistory();
  const hit = list.find(x => x.id === r.histId);
  if (!hit) return;
  hit.engine = r.engine;
  hit.aiText = r.aiText || "";
  hit.reason = r.fallbackReason || "";
  writeHistory(list);
}

function renderHistory() {
  const list = readHistory();
  const box = $("#history-list");
  if (!list.length) {
    box.innerHTML = '<div class="hist-empty">案头尚无记录。每一次发问，都会在此留档。</div>';
    return;
  }
  box.innerHTML = list.map(it => {
    /* v2 存的是 {word, sub}，v1 旧记录存的是字符串，两种都要能显示 */
    const vw = it.verdict && typeof it.verdict === "object" ? it.verdict.word : (it.verdict || "—");
    const vs = it.verdict && typeof it.verdict === "object" ? it.verdict.sub : (it.stance || "");
    return `
    <div class="hist-item" data-id="${it.id}" role="button" tabindex="0">
      <div class="hist-q">${esc(it.question)}</div>
      <div class="hist-meta">
        <span class="hist-verdict">${esc(vw)}${vs ? " · " + esc(vs) : ""}</span>
        <span>${esc(it.category)}</span>${it.mbti ? `<span>${esc(it.mbti)}</span>` : ""}<span>${esc(it.hex)}</span><span>${esc(it.time)}</span>
      </div>
      <span class="hist-arrow">›</span>
      <button class="hist-del" data-id="${it.id}" title="删除">×</button>
    </div>`;
  }).join("");

  box.querySelectorAll(".hist-item").forEach(el => {
    el.addEventListener("click", e => {
      if (e.target.closest(".hist-del")) return;
      openHistoryDetail(Number(el.dataset.id));
    });
    el.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openHistoryDetail(Number(el.dataset.id)); }
    });
  });
  box.querySelectorAll(".hist-del").forEach(btn => {
    btn.addEventListener("click", e => {
      e.stopPropagation();
      const id = Number(btn.dataset.id);
      writeHistory(readHistory().filter(x => x.id !== id));
      renderHistory();
      toast("已删除该条记录");
    });
  });
}

/* 档案详情：在抽屉内下钻，复用结果页的渲染函数 */
function openHistoryDetail(id) {
  const it = readHistory().find(x => x.id === id);
  if (!it) return;
  const box = $("#history-detail");
  const ENGINE_LABEL = {
    ai: "AI 联网断语",
    "ai-pending": "AI 断语未返回",
    "local-fallback": "本地引擎（AI 失败回落）",
    quota: "额度用完 · 本地引擎",
    noproxy: "本地引擎（未配置代理）",
    local: "本地引擎"
  };
  const engineLabel = ENGINE_LABEL[it.engine] || "本地引擎";

  let body;
  if (!it.v || !it.verdict || !it.guas) {
    body = `<div class="hd-empty">此条是旧版存档，当时只保留了摘要。<br>从此条之后的记录都会保存完整断曰。</div>`;
  } else {
    body = `
      <div class="hd-sub">${esc(it.time)} · ${esc(it.category)} · ${esc(engineLabel)}</div>
      <div class="verdict-box paper-card"><div id="hd-verdict">${verdictHTML(it)}</div></div>
      <section class="hd-sec"><h3>卦 象</h3><div class="hd-hex paper-card">${hexHTML(it)}</div></section>
      <section class="hd-sec"><h3>三 卦</h3>${guasSummaryHTML(it.guas)}</section>
      <section class="hd-sec">${chainHTML(it.chain, false)}</section>
      <section class="hd-sec"><h3>行 动 建 议</h3><ol class="hd-acts">${actsHTML(it.acts, false)}</ol></section>
      ${it.aiText
        ? `<section class="hd-sec"><h3>AI 断 语</h3><div class="hd-ai">${it.aiText.split(/\n+/).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join("")}</div></section>`
        : ""}`;
  }

  box.innerHTML = `
    <div class="hd-head">
      <button type="button" class="hd-back" id="hd-back">← 返回档案</button>
    </div>
    <h3 class="hd-q">${esc(it.question)}</h3>
    ${body}`;
  $("#history-list").classList.add("hidden");
  box.classList.remove("hidden");
  box.scrollTop = 0;
  $("#hd-back").addEventListener("click", closeHistoryDetail);
}

function closeHistoryDetail() {
  const box = $("#history-detail");
  box.classList.add("hidden");
  box.innerHTML = "";
  $("#history-list").classList.remove("hidden");
}

/* ================= 引擎设置 ================= */
function openSettings() {
  $("#set-local").checked = !AI_CONFIG.enabled;
  $("#set-ai").checked = AI_CONFIG.enabled;
  $("#set-endpoint").value = AI_CONFIG.endpoint;
  $("#set-key").value = AI_CONFIG.apiKey;
  $("#set-test-out").textContent = "";
  $("#set-test-out").className = "";
  toggleSetEngineUI();
  $("#settings-modal").classList.remove("hidden");
  refreshQuota().then(toggleSetEngineUI);
}
function closeSettings() { $("#settings-modal").classList.add("hidden"); }
function toggleSetEngineUI() {
  $("#ai-fields").classList.toggle("dim", !$("#set-ai").checked);
  const q = $("#set-quota");
  if (!q) return;
  if (AI_STATE.remaining === null) {
    q.textContent = "内置体验额度由服务端按 IP 计算，填写代理地址后点「测试连接」即可看到剩余次数。";
  } else if (AI_STATE.remaining > 0) {
    q.textContent = `内置体验额度：剩余 ${AI_STATE.remaining} / ${AI_STATE.limit} 次，API Key 留空即使用内置额度。`;
  } else {
    q.textContent = `内置体验额度已用完（${AI_STATE.limit}/${AI_STATE.limit}）。请填写自己的智谱 API Key 后继续使用，或改用本地规则引擎。`;
  }
}
function saveSettings() {
  const wantAI = $("#set-ai").checked;
  const endpoint = $("#set-endpoint").value.trim();
  const key = $("#set-key").value.trim();
  if (wantAI && !endpoint) {
    toast("AI引擎需要先填写代理地址（IGA Pages 函数 URL）");
    return;
  }
  if (wantAI && !key && AI_STATE.remaining === 0) {
    toast("内置体验额度已用完，请填写自己的 API Key，或改用本地规则引擎");
    return;
  }
  AI_CONFIG.enabled = wantAI;
  AI_CONFIG.endpoint = endpoint;
  AI_CONFIG.apiKey = key;
  saveAIConfig();
  updateEngineBtn();
  closeSettings();
  if (wantAI) refreshQuota();
  toast(wantAI ? (key ? "已切换至AI联网引擎（使用你的 API Key）" : "已切换至AI联网引擎（内置体验额度）") : "已切换至本地规则引擎");
}
function updateEngineBtn() {
  const label = !AI_CONFIG.enabled
    ? "引擎 · 本地算法"
    : (!AI_CONFIG.endpoint
      ? "引擎 · AI未配置"
      : (usingBuiltinKey() && AI_STATE.remaining === 0 ? "引擎 · AI额度已用完" : `引擎 · AI联网 ${aiModelLabel()}`));
  $("#btn-engine").textContent = label;
}

/* 设置面板「测试连接」: 以面板当前值即时验证链路与密钥, 不落盘 */
async function testConnection() {
  const btn = $("#btn-set-test");
  const out = $("#set-test-out");
  const backup = { enabled: AI_CONFIG.enabled, endpoint: AI_CONFIG.endpoint, apiKey: AI_CONFIG.apiKey };
  AI_CONFIG.endpoint = $("#set-endpoint").value.trim();
  AI_CONFIG.apiKey = $("#set-key").value.trim();
  btn.disabled = true;
  btn.textContent = "测试中……";
  out.className = "";
  let sec = 0;
  out.textContent = "正在请求接口……";
  /* 手机上网络差时请求可能挂十几秒, 给个秒数反馈, 否则看起来像卡死 */
  const tick = setInterval(() => {
    sec += 1;
    out.textContent = `正在请求接口……（已等待 ${sec} 秒，最多 12 秒）`;
  }, 1000);
  try {
    const text = await aiTestConnection();
    out.textContent = "连接成功：" + text.replace(/\s+/g, " ").slice(0, 40);
    out.className = "ok";
  } catch (err) {
    const hint = err && err.code === "timeout" && /vercel|pages\.dev/i.test(AI_CONFIG.endpoint)
      ? "该域名在部分网络下不可达，建议换自定义域名。"
      : "";
    out.textContent = "连接失败：" + err.message + "。" + hint + "正式占卜将自动回落本地引擎。";
    out.className = "bad";
  } finally {
    clearInterval(tick);
    btn.disabled = false;
    btn.textContent = "测试连接";
    Object.assign(AI_CONFIG, backup);
  }
}

/* ================= 报告导出 ================= */
function buildReportText() {
  const d = state.result.data;
  const mb = MBTI_PROFILES[state.profile.mbti] || MBTI_PROFILES.ENTP;
  const L = [];
  L.push(`【上善若水断曰】${state.question}`);
  L.push(`分类:${d.meta.category} · 人格:${state.profile.mbti}(${mb.title}) · 判词:${d.verdict.word} · 势:${d.tide.val} 机:${d.moment.val} 己:${d.self.val}`);
  L.push(`${d.verdict.sub}——${d.verdict.line}`);
  L.push("");
  L.push(`[三卦] ${d.guas.map(g => `${g.pos}·${g.label}:${g.gua.name}`).join(" | ")}`);
  L.push("");
  L.push(`[易经] 本卦${d.ben.name}「${d.ben.guaci}」${d.ben.jian} 互卦${d.hu.name}：${d.hu.jian}${d.hasMove ? ` 动爻${d.cast.moving.map(i => i + 1).join("、")} → 之卦${d.bian.name}` : " 六爻安静"}`);
  L.push("");
  L.push(`[推理链]`);
  d.chain.forEach(s => L.push(`${s.tag}:${s.text}`));
  L.push("");
  L.push(`[行动清单]`);
  d.acts.forEach((a, i) => L.push(`${i + 1}. ${a}`));
  L.push("");
  const r = state.result;
  if (r && r.engine === "ai" && r.aiText) {
    L.push(`[AI断语 · ${aiModelLabel()}]`);
    r.aiText.split(/\n+/).filter(Boolean).forEach(p => L.push(p));
    L.push("");
  } else if (r && r.engine === "local-fallback") {
    L.push(`[AI断语] 未生成（${r.fallbackReason}），已回落本地引擎`);
    L.push("");
  }
  L.push("—— 民俗演算，仅供娱乐与自省 ——");
  return L.join("\n");
}
function copyReport() {
  const text = buildReportText();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => toast("断曰已复制到剪贴板")).catch(() => fallbackCopy(text));
  } else fallbackCopy(text);
}
function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text; document.body.appendChild(ta); ta.select();
  try { document.execCommand("copy"); toast("断曰已复制到剪贴板"); } catch (e) { toast("复制失败，请手动选择文本"); }
  document.body.removeChild(ta);
}

/* ================= 初始化 ================= */
function prefillProfile() {
  const p = loadProfile();
  if (!p) return;
  $("#birth-date").value = `${p.birth.y}-${pad2(p.birth.m)}-${pad2(p.birth.d)}`;
  $("#hour-known").value = p.birth.hourKnown ? String(p.birth.hour) : "unknown";
  $("#birth-minute").value = p.birth.minute || 0;
  $("#gender").value = p.gender || "不愿透露";
  $("#city-input").value = p.city || "";
  state.profile = readProfileForm();
  if (state.profile) {
    const c = state.profile.chart;
    const m = MBTI_PROFILES[state.profile.mbti];
    $("#profile-brief").textContent = `${c.starSign}座 · 生肖${c.zodiac} · 日主「${c.dayMaster}」${c.strengthLabel} · ${state.profile.mbti}${m.title} · ${c.city.name}${c.hourBranchName}`;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initCityDatalist();
  loadAIConfig();
  updateEngineBtn();
  refreshQuota().then(updateEngineBtn);

  /* 时辰下拉（需先于档案回填） */
  const hk = $("#hour-known");
  for (let i = 0; i < 24; i++) {
    const o = document.createElement("option");
    o.value = String(i);
    o.textContent = `${String(i).padStart(2, "0")}点 · ${BRANCHES[Math.floor(((i + 1) % 24) / 2)]}时`;
    hk.appendChild(o);
  }

  /* 十六型人格下拉（需先于档案回填） */
  const savedP = loadProfile();
  initMbtiSelect(savedP && savedP.mbti);

  prefillProfile();

  /* 起卦方式选中态 */
  $$('input[name="cast-method"]').forEach(radio => {
    radio.addEventListener("change", () => {
      $$(".method-opt").forEach(m => m.classList.remove("on"));
      radio.closest(".method-opt").classList.add("on");
    });
  });

  $("#btn-confirm-profile").addEventListener("click", confirmProfile);
  $("#question-input").addEventListener("input", autoCategory);
  $("#btn-cast").addEventListener("click", startRitual);
  $("#btn-reask").addEventListener("click", () => goScreen("ask"));
  $("#btn-again").addEventListener("click", () => {
    const hkey = fnv1a(state.profile.key + "|" + state.question + "|" + state.category).toString(36);
    const map = JSON.parse(localStorage.getItem("xh_attempts") || "{}");
    map[hkey] = state.attempt + 1;
    localStorage.setItem("xh_attempts", JSON.stringify(map));
    state.attempt += 1;
    runRitual();
  });
  $("#btn-copy").addEventListener("click", copyReport);

  $("#btn-share").addEventListener("click", openShare);
  $("#btn-share-close").addEventListener("click", closeShare);
  $("#btn-share-dl").addEventListener("click", downloadShare);
  $("#btn-share-sys").addEventListener("click", sendShare);
  $("#share-modal").addEventListener("click", e => { if (e.target.id === "share-modal") closeShare(); });

  $("#btn-history").addEventListener("click", () => {
    closeHistoryDetail();   /* 每次打开都回到列表态 */
    renderHistory();
    $("#history-drawer").classList.add("open");
  });
  $("#btn-history-close").addEventListener("click", () => {
    closeHistoryDetail();
    $("#history-drawer").classList.remove("open");
  });
  $("#btn-engine").addEventListener("click", openSettings);
  $("#btn-set-close").addEventListener("click", closeSettings);
  $("#btn-set-save").addEventListener("click", saveSettings);
  $("#btn-set-test").addEventListener("click", testConnection);
  $$('input[name="set-engine"]').forEach(r => r.addEventListener("change", toggleSetEngineUI));
  $("#settings-modal").addEventListener("click", e => { if (e.target.id === "settings-modal") closeSettings(); });
  $("#history-drawer").addEventListener("click", e => {
    if (e.target.id === "history-drawer") {
      closeHistoryDetail();
      $("#history-drawer").classList.remove("open");
    }
  });
  $("#res-ai").addEventListener("click", e => {
    if (e.target && e.target.id === "btn-ai-retry") {
      state.result.engine = "ai-pending";
      state.result.fallbackReason = "";
      renderAIPanel();
      fireAI(state.result.data, state.ritualToken);
    }
    if (e.target && e.target.id === "btn-ai-key") openSettings();
    if (e.target && e.target.id === "btn-ai-local") {
      AI_CONFIG.enabled = false;
      saveAIConfig();
      updateEngineBtn();
      state.result.engine = "local";
      renderAIPanel();
      toast("已改用本地规则引擎");
    }
  });
});
