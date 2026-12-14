/* 卦签图弹层：生成 → 预览 → 保存/系统分享 */
import { useEffect, useRef, useState } from "react";
import type { Reading } from "../core/types";
import { buildShareData, drawShareCard, renderQrCanvas, SHARE_SITE } from "../lib/shareCard";
import { shareLinkFor } from "../lib/shareLink";
import { useEscape } from "../lib/useEscape";
import { copyText } from "../lib/util";

interface Props {
  open: boolean;
  data: Reading | null;
  question: string;
  onClose: () => void;
  toast: (msg: string) => void;
}

export function ShareModal({ open, data, question, onClose, toast }: Props) {
  useEscape(open, onClose);
  const [include, setInclude] = useState(false);
  const shown = include ? question : "心中一事";
  const shareUrl = data && open ? shareLinkFor(data, shown) : SHARE_SITE;
  const [imgUrl, setImgUrl] = useState("");
  const [hint, setHint] = useState("");
  const [name, setName] = useState("");
  const blobRef = useRef<Blob | null>(null);
  const urlRef = useRef("");
  const qrRef = useRef<HTMLDivElement>(null);

  /* 卦签图在弹层里会被缩到约 50px，屏幕上扫不出来；
   * 这里再画一枚按屏幕像素走的码，专门给"对屏扫"用。 */
  useEffect(() => {
    if (!open || !qrRef.current) return;
    qrRef.current.innerHTML = "";
    const canvas = renderQrCanvas(shareUrl, 156);
    if (canvas) qrRef.current.appendChild(canvas);
  }, [open, shareUrl]);

  async function copyLink() {
    const ok = await copyText(shareUrl);
    toast(ok ? "链接已复制，扫码可回看此卦" : "复制失败，请手动记录地址");
  }

  useEffect(() => {
    if (!open || !data) return;
    let cancelled = false;
    setHint("正在落笔成签……");
    setImgUrl("");
    const bump = window.setTimeout(() => {
      const canvas = drawShareCard(buildShareData(data, shown, shareUrl));
      canvas.toBlob((blob) => {
        if (cancelled) return;
        if (!blob) {
          setHint("卦签生成失败，请关闭后重试");
          return;
        }
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        const next = URL.createObjectURL(blob);
        urlRef.current = next;
        blobRef.current = blob;
        setImgUrl(next);
        setName(`上善若水·${data.ben.name}卦签.png`);
        setHint(
          typeof navigator.share === "function"
            ? "点「发送给朋友」可直接转发，也可以长按图片保存"
            : "长按（或右键）图片保存，再发送给朋友",
        );
      }, "image/png");
    }, 0);

    return () => {
      cancelled = true;
      blobRef.current = null;
      window.clearTimeout(bump);
    };
  }, [open, data, shown, shareUrl]);

  /* 关闭时释放 blob，避免内存泄漏 */
  useEffect(() => {
    if (open) return;
    setInclude(false);
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = "";
    }
    blobRef.current = null;
    setImgUrl("");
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
    if (!imgUrl) return;
    const a = document.createElement("a");
    a.href = imgUrl;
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
        <label className="inq-share">
          <input
            type="checkbox"
            checked={include}
            onChange={(e) => {
              setImgUrl("");
              blobRef.current = null;
              setInclude(e.target.checked);
            }}
          />
          在图片和链接中公开所问
        </label>
        <p className="inq-share-note">补充信息与个性化建议不随卦签分享</p>
        <div className="share-stage">
          {imgUrl ? (
            <img id="share-img" alt="卦签图" src={imgUrl} />
          ) : (
            <div id="share-img" aria-hidden="true" />
          )}
        </div>
        <p className="share-hint" id="share-hint">
          {hint}
        </p>
        <div className="share-qr">
          <div className="share-qr-canvas" ref={qrRef} />
          <div className="share-qr-txt">
            <b>{data ? "手机扫码，回看这一卦" : "手机扫码，直接打开本站"}</b>
            <span>
              {shareUrl
                .replace(/^https?:\/\//, "")
                .replace(/#.*$/, "")
                .replace(/\/$/, "")}
            </span>
            <button className="btn-plain" type="button" onClick={copyLink}>
              复制链接
            </button>
          </div>
        </div>
        <div className="modal-foot share-foot">
          <button className="btn-plain" type="button" onClick={onClose}>
            关闭
          </button>
          {canShare && (
            <button className="btn-plain" type="button" disabled={!imgUrl} onClick={share}>
              发送给朋友
            </button>
          )}
          <button className="btn-ink" type="button" disabled={!imgUrl} onClick={download}>
            保存图片
          </button>
        </div>
      </div>
    </div>
  );
}
