/* 引擎设置弹层 */
import { useEffect, useRef, useState } from "react";
import type { AiConfig, AiQuota } from "../lib/ai";
import { aiTestConnection, refreshQuota } from "../lib/ai";
import { useEscape } from "../lib/useEscape";

interface Props {
  open: boolean;
  cfg: AiConfig;
  quota: AiQuota;
  onClose: () => void;
  onSave: (next: AiConfig) => void;
  onQuota: (patch: Partial<AiQuota>) => void;
  toast: (msg: string) => void;
}

export function SettingsModal({ open, cfg, quota, onClose, onSave, onQuota, toast }: Props) {
  useEscape(open, onClose);
  const [wantAI, setWantAI] = useState(cfg.enabled);
  const [endpoint, setEndpoint] = useState(cfg.endpoint);
  const [apiKey, setApiKey] = useState(cfg.apiKey);
  const [out, setOut] = useState<{ text: string; cls: string }>({ text: "", cls: "" });
  const [testing, setTesting] = useState(false);
  const secRef = useRef(0);
  const timer = useRef<number | null>(null);

  /* 每次打开都以当前配置为准，并顺手刷新一次额度 */
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只在展开时同步
  useEffect(() => {
    if (!open) return;
    setWantAI(cfg.enabled);
    setEndpoint(cfg.endpoint);
    setApiKey(cfg.apiKey);
    setOut({ text: "", cls: "" });
    setTesting(false);
    void refreshQuota(cfg).then((patch) => {
      if (patch) onQuota(patch);
    });
  }, [open]);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, []);

  const quotaText = (() => {
    if (quota.remaining === null) {
      return "内置体验额度由服务端按 IP 计算，填写代理地址后点「测试连接」即可看到剩余次数。";
    }
    if (quota.remaining > 0) {
      return `内置体验额度：剩余 ${quota.remaining} / ${quota.limit} 次，API Key 留空即使用内置额度。`;
    }
    return `内置体验额度已用完（${quota.limit}/${quota.limit}）。请填写自己的智谱 API Key 后继续使用，或改用本地规则引擎。`;
  })();

  async function test() {
    const trial: AiConfig = { ...cfg, endpoint: endpoint.trim(), apiKey: apiKey.trim() };
    setTesting(true);
    secRef.current = 0;
    setOut({ text: "正在请求接口……", cls: "" });
    timer.current = window.setInterval(() => {
      secRef.current += 1;
      setOut({ text: `正在请求接口……（已等待 ${secRef.current} 秒，最多 12 秒）`, cls: "" });
    }, 1000);
    try {
      const r = await aiTestConnection(trial, quota);
      setOut({ text: `连接成功：${r.text.replace(/\s+/g, " ").slice(0, 40)}`, cls: "ok" });
      onQuota(r.quota);
    } catch (err) {
      const e = err as Error & { code?: string };
      const hint =
        e.code === "timeout" && /vercel|pages\.dev/i.test(trial.endpoint)
          ? "该域名在部分网络下不可达，建议换自定义域名。"
          : "";
      setOut({ text: `连接失败：${e.message}。${hint}正式占卜将自动回落本地引擎。`, cls: "bad" });
    } finally {
      if (timer.current) window.clearInterval(timer.current);
      timer.current = null;
      setTesting(false);
    }
  }

  function save() {
    const ep = endpoint.trim();
    const key = apiKey.trim();
    if (wantAI && !ep) {
      toast("AI引擎需要先填写代理地址");
      return;
    }
    if (wantAI && !key && quota.remaining === 0) {
      toast("内置体验额度已用完，请填写自己的 API Key，或改用本地规则引擎");
      return;
    }
    onSave({ ...cfg, enabled: wantAI, endpoint: ep, apiKey: key });
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 遮罩本身不可聚焦
    // biome-ignore lint/a11y/useKeyWithClickEvents: 键盘出口是 Esc 与「取消」按钮
    <div
      id="settings-modal"
      className={open ? "" : "hidden"}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel">
        <h3>解读引擎</h3>
        <label className="set-opt">
          <input type="radio" name="set-engine" checked={!wantAI} onChange={() => setWantAI(false)} />
          <div>
            <b>本地规则引擎</b>
            <span>
              内置易经六十四卦 × 十六型人格规则库，辅以八字命盘修正，离线运行，零成本，隐私数据不出浏览器。
            </span>
          </div>
        </label>
        <label className="set-opt">
          <input type="radio" name="set-engine" checked={wantAI} onChange={() => setWantAI(true)} />
          <div>
            <b>AI 联网引擎 · 智谱 GLM-5.3-flashX</b>
            <span>
              读取本次所成之卦与命盘，由 GLM
              撰写四段融合断语（总断/卦象/人格/行动）。经自有转发函数调用，密钥只存在服务端；内置 3
              次体验额度，用尽后可填写自己的 API Key；调用失败自动回落本地引擎。
            </span>
          </div>
        </label>
        <div id="ai-fields" className={wantAI ? "" : "dim"}>
          <div className="field">
            <label htmlFor="set-endpoint">代理地址（转发函数）</label>
            <input
              type="text"
              id="set-endpoint"
              placeholder="https://ruoshui-d4gj4nvp306784ecd.service.tcloudbase.com/api/glm"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="set-key">自己的 API Key（可选 · 经代理转发）</label>
            <input
              type="password"
              id="set-key"
              placeholder="留空则使用内置体验额度（共 3 次）"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </div>
          <div className="set-note" id="set-quota">
            {quotaText}
          </div>
          <div className="set-foot-row">
            <button className="btn-plain" type="button" onClick={test} disabled={testing}>
              {testing ? "测试中……" : "测试连接"}
            </button>
            <div id="set-test-out" className={out.cls}>
              {out.text}
            </div>
          </div>
          <div className="set-note">
            模型固定为 glm-5.3-flashX，接口地址与密钥都在代理函数里，页面不保存任何内置
            Key。内置额度由服务端按 IP 计数（默认 3 次），服务实例重启后可能重置；填了自己的 Key
            则不受额度限制。
          </div>
        </div>
        <div className="set-note">
          隐私：启用 AI
          时，问题原文与命盘摘要（八字、人格、城市）会经代理转发给模型服务商，仅用于本次断语，不落库；不启用则全部在本地计算。
        </div>
        <div className="set-note">
          原创声明：推演算法、界面与文案均为原创设计 · 作者：盆鱼宴杭州分宴。民俗娱乐演绎，不构成决策依据。
        </div>
        <div className="modal-foot">
          <button className="btn-plain" type="button" onClick={onClose}>
            取消
          </button>
          <button className="btn-ink" type="button" onClick={save}>
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
