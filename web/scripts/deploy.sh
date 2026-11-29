#!/usr/bin/env bash
# 上线到 surge.sh。
#
# 用法：
#   SURGE_TOKEN=xxxx npm run release                   # 构建 + 发布（最常用）
#   SURGE_TOKEN=xxxx npm run deploy                    # 只发布现有 dist（会校验是否过期）
#   SURGE_TOKEN=xxxx npm run deploy -- ../tarot-iching-oracle   # 回滚到原生 JS 旧版
#   DRY_RUN=1 npm run deploy                            # 只打包与校验，不上传
#
# 需要的环境变量：
#   SURGE_TOKEN   surge 的 API token（与登录密码不同，在 surge 后台生成）
#   SURGE_DOMAIN  可选，默认 ruoshui.surge.sh
set -euo pipefail

DOMAIN="${SURGE_DOMAIN:-ruoshui.surge.sh}"
WEB_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$(cd "${1:-$WEB_ROOT/dist}" && pwd)"

if [ ! -d "$SRC" ]; then
  echo "✗ 源目录不存在：$SRC" >&2
  exit 1
fi
if [ -z "${SURGE_TOKEN:-}" ]; then
  echo "✗ 缺少 SURGE_TOKEN 环境变量" >&2
  exit 1
fi

# 防止把过期构建发上线：发 dist 时，dist/index.html 不能比源码旧
if [ "$SRC" = "$WEB_ROOT/dist" ]; then
  if [ ! -f "$SRC/index.html" ]; then
    echo "✗ $SRC 下没有 index.html，请先 npm run build" >&2
    exit 1
  fi
  newer="$(find "$WEB_ROOT/src" "$WEB_ROOT/index.html" -newer "$SRC/index.html" -print -quit 2>/dev/null || true)"
  if [ -n "$newer" ]; then
    echo "✗ dist 已过期（${newer#"$WEB_ROOT"/} 比 dist 新），请先 npm run build" >&2
    exit 1
  fi
fi

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE" "$STAGE.tgz"' EXIT

cp -a "$SRC"/. "$STAGE"/

# surge 以 index.html 为入口；旧站点入口文件叫 tarot-iching-oracle.html
if [ ! -f "$STAGE/index.html" ]; then
  htmls=("$STAGE"/*.html)
  if [ ! -f "${htmls[0]}" ] || [ "${#htmls[@]}" -gt 1 ]; then
    echo "✗ $SRC 下找不到唯一的入口 html" >&2
    exit 1
  fi
  cp "${htmls[0]}" "$STAGE/index.html"
  echo "· 入口：$(basename "${htmls[0]}") → index.html"
fi

# 基本校验：入口非空、引用的脚本文件确实存在
for f in $(grep -o 'src="[^"]*\.js"' "$STAGE/index.html" | sed 's/src="//;s/"//'); do
  [ -f "$STAGE/$f" ] || { echo "✗ 入口引用的脚本缺失：$f" >&2; exit 1; }
done
echo "· 待发布体积：$(du -sh "$STAGE" | cut -f1)"

tar czf "$STAGE.tgz" -C "$STAGE" .

if [ "${DRY_RUN:-0}" = "1" ]; then
  echo "· DRY_RUN=1，跳过上传（打包体积 $(du -h "$STAGE.tgz" | cut -f1)）"
  exit 0
fi

AUTH="$(printf 'token:%s' "$SURGE_TOKEN" | base64 | tr -d '\n')"
CODE="$(curl -sS -m 300 -o "$STAGE.resp" -w '%{http_code}' \
  -X PUT "https://surge.surge.sh/$DOMAIN" \
  -H "authorization: Basic $AUTH" \
  -H 'accept: application/json' \
  -H 'content-type: application/octet-stream' \
  --data-binary @"$STAGE.tgz")"

if [ "$CODE" != "200" ]; then
  echo "✗ 上传失败 HTTP $CODE" >&2
  head -c 400 "$STAGE.resp" >&2; echo >&2
  exit 1
fi

echo "✓ 已发布 https://$DOMAIN"
echo "· 回源校验：$(curl -sS -m 30 -o /dev/null -w 'HTTP %{http_code}' "https://$DOMAIN/")"
