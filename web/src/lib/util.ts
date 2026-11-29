/* 通用小工具 */

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export const pad2 = (n: number): string => String(n).padStart(2, "0");

export const fmtDate = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

/** 触觉反馈：安卓/部分浏览器支持；iOS 没有 navigator.vibrate，静默跳过 */
export function vibrate(ms: number): void {
  if (typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(ms);
    } catch {
      /* 忽略权限或实现差异 */
    }
  }
}

/** 复制文本，返回是否成功（降级到 execCommand） */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 落到降级路径 */
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}
