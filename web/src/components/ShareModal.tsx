/* 卦签图弹层：生成 → 预览 → 保存/系统分享 */
import { useEffect, useRef, useState } from "react";
import type { Reading } from "../core/types";
import { buildShareData, drawShareCard } from "../lib/shareCard";
import { useEscape } from "../lib/useEscape";

interface Props {
  open: boolean;
  data: Reading | null;
  question: string;
  onClose: () => void;
  toast: (msg: string) => void;
}

export function ShareModal({ open, data, question, onClose, toast }: Props) {
  useEscape(open, onClose);
  const [url, setUrl] = useState("");
  const [hint, setHint] = useState("");
  const [name, setName] = useState("");
  const blobRef = useRef<Blob | null>(null);
  const urlRef = useRef("");

  useEffect(() => {
    if (!open || !data) return;
    setHint("正在落笔成签……");
    setUrl("");
    const bump = window.setTimeout(() => {
      const canvas = drawShareCard(buildShareData(data, question));
      canvas.toBlob((blob) => {
        if (!blob) {
          setHint("卦签生成失败，请关闭后重试");
          return;
        }
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        const next = URL.createObjectURL(blob);
        urlRef.current = next;
        blobRef.current = blob;
        setUrl(next);
        setName(`上善若水·${data.ben.name}卦签.png`);
        setHint(
          typeof navigator.share === "function"
            ? "点「发送给朋友」可直接转发，也可以长按图片保存"
            : "长按（或右键）图片保存，再发送给朋友",
        );
      }, "image/png");
    }, 0);

    return () => {
      window.clearTimeout(bump);
    };
  }, [open, data, question]);

  /* 关闭时释放 blob，避免内存泄漏 */
  useEffect(() => {
    if (open) return;
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = "";
    }
    blobRef.current = null;
    setUrl("");
  }, [open]);

  async function share() {
    const blob = blobRef.current;
    if (!blob) return;
    const file = new File([blob], "上善若水卦签.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "上善若水 · 卦签" });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    toast("当前浏览器不支持直接分享，请长按图片保存");
  }

  function download() {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = name || "上善若水卦签.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast("已发起下载；若无反应，请长按图片保存");
  }

  const canShare = typeof navigator.share === "function";

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 遮罩本身不可聚焦
    // biome-ignore lint/a11y/useKeyWithClickEvents: 键盘出口是 Esc 与「关闭」按钮
    <div
      id="share-modal"
      className={open ? "" : "hidden"}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel share-panel">
        <h3>卦签</h3>
        <div className="share-stage">
          {url ? <img id="share-img" alt="卦签图" src={url} /> : <div id="share-img" aria-hidden="true" />}
        </div>
        <p className="share-hint" id="share-hint">
          {hint}
        </p>
        <div className="modal-foot share-foot">
          <button className="btn-plain" type="button" onClick={onClose}>
            关闭
          </button>
          {canShare && (
            <button className="btn-plain" type="button" onClick={share}>
              发送给朋友
            </button>
          )}
          <button className="btn-ink" type="button" onClick={download}>
            保存图片
          </button>
        </div>
      </div>
    </div>
  );
}
