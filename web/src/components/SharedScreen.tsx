/* 扫码回看：只展示分享者愿意公开的卦象，不含生辰与城市 */
import type { SharePayload } from "../lib/shareLink";
import { HexLine } from "./reading";

interface Props {
  payload: SharePayload;
  onStart: () => void;
}

function dateText(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

export function SharedScreen({ payload, onStart }: Props) {
  return (
    <div className="app shared-app">
      <header className="shared-head">
        <div className="shared-brand">上善若水</div>
        <div className="shared-sub">象数推理台 · 卦签回看</div>
      </header>

      <main className="shared-main">
        <article className="paper-card shared-card">
          <div className="shared-meta">
            <span>{payload.c}</span>
            <span>{payload.m === "coin" ? "铜钱摇卦" : "梅花时间卦"}</span>
            {dateText(payload.d) && <span>{dateText(payload.d)}</span>}
          </div>
          <h1 className="shared-question">「{payload.q}」</h1>

          <div className="shared-verdict">
            <b>{payload.vd[0]}</b>
            <span>{payload.vd[1]}</span>
          </div>
          <p className="shared-line">{payload.vd[2]}</p>

          <div className="shared-triad">
            <span>势 · {payload.tr[0]}</span>
            <span>机 · {payload.tr[1]}</span>
            <span>己 · {payload.tr[2]}</span>
          </div>

          <div className="shared-guas">
            {payload.g.map((g) => (
              <div className="shared-gua" key={`${g.l}-${g.n}`}>
                <div className="shared-gua-head">
                  <i>{g.l}</i>
                  <b>{g.n}</b>
                  <span>{g.p}</span>
                </div>
                <div className="shared-lines">
                  {Array.from({ length: 6 }, (_, i) => {
                    const idx = 5 - i;
                    return <HexLine key={idx} yang={!!g.b[idx]} moving={g.mv.indexOf(idx) !== -1} />;
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="shared-acts">
            <h3>行 动 清 单</h3>
            <ol>
              {payload.a.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ol>
          </div>

          <div className="shared-foot">
            <button className="btn-primary" type="button" onClick={onStart}>
              我也起一卦
            </button>
            <span>民俗演算 · 仅供娱乐与自省</span>
          </div>
        </article>
      </main>
    </div>
  );
}
