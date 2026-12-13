import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { COVER, CREDIT, POOL_NAME, type PoolId, player, TRACKS } from "../lib/player";
import { StageIcon } from "./StageIcon";

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const POOLS: PoolId[] = ["a", "b", "c"];

/** 迷你播放器：播放键 + 曲名（带池名），点曲名展开面板 */
export function MusicPlayer({ className = "mp" }: { className?: string }) {
  const s = useSyncExternalStore(player.subscribe, player.getSnapshot, player.getSnapshot);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const dismiss = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", dismiss);
    };
  }, [open]);
  const t = TRACKS.find((x) => x.id === s.trackId) ?? TRACKS[0];
  const label = s.playing ? t.title : s.enabled ? "轻触播放" : "音乐已关";

  return (
    <div ref={wrap} className={`${className}${open ? " open" : ""}`} data-player="">
      <button
        className="mp-play"
        type="button"
        aria-label={s.playing ? "暂停" : "播放"}
        onClick={() => player.toggle()}
      >
        {s.playing ? "❚❚" : "▶"}
      </button>
      <button
        className="mp-title"
        aria-label={`音乐 · ${label}`}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {className.includes("compact") && <StageIcon name="music" />}
        <span className="mp-name">{label}</span>
        {s.playing && <span className="mp-pool">{POOL_NAME[t.pool]}</span>}
      </button>

      {open && (
        <div className="mp-panel" role="dialog" aria-label="音乐播放器">
          <div className="mp-now">
            <img className="mp-cover" src={COVER} alt="" />
            <div className="mp-meta">
              <b>{t.title}</b>
              <span>
                {POOL_NAME[t.pool]} · {t.artist} · {t.license}
              </span>
              <span className="mp-time">
                {fmt(s.duration * s.progress)} / {fmt(s.duration)}
              </span>
            </div>
          </div>

          <input
            className="mp-seek"
            type="range"
            min={0}
            max={1000}
            value={Math.round(s.progress * 1000)}
            aria-label="播放进度"
            onChange={(e) => player.seek(Number(e.target.value) / 1000)}
          />

          <div className="mp-ctrl">
            <button type="button" onClick={() => player.prev()}>
              上一首
            </button>
            <button type="button" className="mp-main" onClick={() => player.toggle()}>
              {s.playing ? "暂停" : "播放"}
            </button>
            <button type="button" onClick={() => player.next()}>
              下一首
            </button>
          </div>

          <div className="mp-list">
            {POOLS.map((pool) => (
              <div className="mp-group" key={pool}>
                <h4>
                  {POOL_NAME[pool]}
                  <span>{pool === "a" ? "首页 · 提问 · 分享" : pool === "b" ? "起卦" : "断语"}</span>
                </h4>
                {TRACKS.filter((x) => x.pool === pool).map((x) => (
                  <button
                    type="button"
                    key={x.id}
                    className={x.id === s.trackId ? "on" : ""}
                    onClick={() => player.setIndex(x.id)}
                  >
                    {x.title}
                    <span>
                      {x.artist} · {x.license}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>

          <label className="mp-vol">
            音量
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(s.volume * 100)}
              onChange={(e) => player.setVolume(Number(e.target.value) / 100)}
            />
          </label>

          <p className="mp-credit">{CREDIT}</p>
        </div>
      )}
    </div>
  );
}
