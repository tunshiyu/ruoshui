/* 叁 · 起课：铜钱六掷 / 梅花时间卦的仪式动画
 * 动画只是"把已经算好的结果一条条揭示出来"，不参与推演。 */
import { useEffect, useRef, useState } from "react";
import { hourBranchFromSolar } from "../../core/bazi";
import { COIN_TEXT, TRIGRAMS } from "../../core/data/hexagrams";
import type { Method, Reading } from "../../core/types";
import { sound } from "../../lib/audio";
import { player } from "../../lib/player";
import { sleep, vibrate } from "../../lib/util";
import { coinFaces } from "../../three/ritual";
import { HexLine } from "../reading";

interface Props {
  data: Reading;
  method: Method;
  onDone: () => void;
}

export function RitualScreen({ data, method, onDone }: Props) {
  const [progress, setProgress] = useState("凝神静气……");
  const [revealed, setRevealed] = useState<number[]>([]);
  const [coins, setCoins] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [faces, setFaces] = useState<boolean[]>([]);
  const [landed, setLanded] = useState(false);
  const [meihua, setMeihua] = useState<string[] | null>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  // 只在挂载时跑一次；入参在挂载时即已确定（每次起课都会用新 key 重新挂载）
  // biome-ignore lint/correctness/useExhaustiveDependencies: 见上
  useEffect(() => {
    let alive = true;
    const wait = async (ms: number) => {
      await sleep(ms);
      return alive;
    };

    (async () => {
      sound.play("bell");
      if (!(await wait(900))) return;
      setProgress("焚香净手，默念所问……");
      if (!(await wait(1200))) return;
      setProgress("卦气既动，落爻成象");
      if (!(await wait(600))) return;

      if (method === "coin") {
        setCoins(true);
        for (let round = 0; round < 6; round++) {
          setProgress(`铜钱起卦 · 第${"一二三四五六"[round]}掷`);
          setLanded(false);
          setSpinning(true);
          sound.play("coin");
          player.duckPulse();
          if (!(await wait(700))) return;
          setFaces(coinFaces(data.cast.lines[round], Math.random));
          setSpinning(false);
          setLanded(true);
          sound.play("water");
          player.duckPulse();
          if (!(await wait(round === 5 ? 810 : 480))) return;
          setLanded(false);
          setRevealed((prev) => [...prev, round]);
          vibrate(12);
          if (!(await wait(300))) return;
        }
        setCoins(false);
      } else {
        setProgress("梅花时间起卦……");
        if (!(await wait(900))) return;
        const now = data.meta.time;
        const y = now.getFullYear();
        const m = now.getMonth() + 1;
        const d = now.getDate();
        const hn = hourBranchFromSolar(now.getHours()) + 1;
        const yn = ((((y - 4) % 12) + 12) % 12) + 1;
        const s1 = yn + m + d;
        const s2 = s1 + hn;
        setMeihua([
          `年${yn} + 月${m} + 日${d} = ${s1} → 上卦「${TRIGRAMS[data.cast.upper].nature}·${data.cast.upper}」`,
          `加时支数${hn} = ${s2} → 下卦「${TRIGRAMS[data.cast.lower].nature}·${data.cast.lower}」`,
          `${s2} ÷ 6 取动爻 → 第${data.cast.moving.map((i) => i + 1).join("、") || "无"}爻动`,
        ]);
        for (let round = 0; round < 6; round++) {
          setRevealed((prev) => [...prev, round]);
          if (!(await wait(220))) return;
        }
        vibrate(18);
        if (!(await wait(500))) return;
      }

      setProgress("卦象已成，撰写断曰……");
      sound.play("seal");
      player.duckPulse();
      if (!(await wait(900))) return;
      doneRef.current();
    })();

    return () => {
      alive = false;
    };
  }, []);

  return (
    <section className="screen active" id="screen-ritual">
      <div className="screen-title">
        <h2>起课中</h2>
      </div>
      <div className="ritual-stage">
        <div id="ritual-progress">{progress}</div>
        <div id="ritual-coins" className={coins ? "" : "hidden"}>
          {coins &&
            [0, 1, 2].map((k) => (
              <div className={spinning ? "coin spin" : landed ? "coin landed" : "coin"} key={k}>
                <div className="coin-face">{spinning || faces[k] ? "字" : "花"}</div>
                <div className="coin-back">花</div>
              </div>
            ))}
        </div>
        <div id="ritual-hex">
          {method === "time" && meihua && (
            <div className="meihua-steps">
              {meihua.map((t, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 三条固定文案
                <p key={i}>{t}</p>
              ))}
            </div>
          )}
          {revealed.map((i) => (
            <div className="ritual-line" key={i}>
              <HexLine
                yang={data.cast.lines[i] === 7 || data.cast.lines[i] === 9}
                moving={data.cast.moving.includes(i)}
              />
              <span className="rl-name">{COIN_TEXT[data.cast.lines[i]]}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
