/* 阿里云函数计算 FC 适配器
 *
 * 函数入口：fc/index.handler
 * 触发器：HTTP 触发器（匿名认证），GET / POST / OPTIONS
 *
 * 注意：FC 默认域名 *.fcapp.run 仅作测试用途，且会给响应加
 * content-disposition: attachment；长期使用建议绑定已备案的自定义域名。
 */
"use strict";

const { handleHttp } = require("../lib/glm-core.cjs");

function headerValue(headers, name) {
  const lower = String(name).toLowerCase();
  for (const [k, v] of Object.entries(headers || {})) {
    if (String(k).toLowerCase() === lower) return Array.isArray(v) ? v.join(",") : String(v);
  }
  return "";
}

function parseEvent(event) {
  if (event && typeof event === "object" && !Buffer.isBuffer(event)) return event;
  try {
    return JSON.parse(Buffer.isBuffer(event) ? event.toString("utf8") : String(event));
  } catch {
    return {};
  }
}

exports.handler = async (event) => {
  const ev = parseEvent(event);
  const headers = ev.headers || {};
  const body =
    ev.isBase64Encoded && ev.body
      ? Buffer.from(String(ev.body), "base64").toString("utf8")
      : ev.body;

  const result = await handleHttp({
    method: ev.httpMethod || ev.requestContext?.http?.method || "GET",
    headers,
    body,
    query: ev.queryParameters || ev.queryStringParameters || {},
    /* 真实 IP 由核心从 XFF 末段解析；这里只兜底平台给的可信来源 IP */
    clientIp:
      ev.requestContext?.http?.sourceIp ||
      ev.requestContext?.identity?.sourceIp ||
      "",
  });

  return {
    statusCode: result.status,
    headers: result.headers,
    body: result.body,
    isBase64Encoded: false,
  };
};
