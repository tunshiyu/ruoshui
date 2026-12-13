/* 腾讯云 CloudBase 适配器
 *
 * 云函数入口：cloudbase/index.main
 * HTTP 访问：HTTP 网关 → 路由 /api/glm → 绑定本函数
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

function decodeBody(event) {
  if (!event.body) return event.body;
  if (event.isBase64Encoded) return Buffer.from(String(event.body), "base64").toString("utf8");
  return event.body;
}

exports.main = async (event) => {
  const headers = event.headers || {};
  const result = await handleHttp({
    method: event.httpMethod || event.method || "GET",
    headers,
    body: decodeBody(event),
    query: event.queryStringParameters || event.queryParameters || {},
    /* 真实 IP 由核心从 XFF 末段解析；这里只兜底平台给的可信来源 IP */
    clientIp:
      event.requestContext?.http?.sourceIp ||
      event.requestContext?.identity?.sourceIp ||
      "",
  });

  return {
    statusCode: result.status,
    headers: result.headers,
    body: result.body,
    isBase64Encoded: false,
  };
};
