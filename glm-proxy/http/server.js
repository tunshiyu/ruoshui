/* HTTP 云函数（Web 函数）适配器
 *
 * 与事件函数不同：Web 函数自己起一个 HTTP 服务，平台把请求直接转进来。
 * 启动文件 scf_bootstrap 负责拉起本文件，监听 9000 端口。
 * 好处：超时上限按 Web 函数算（最长 7200 秒），不受事件函数 3 秒限制。
 */
"use strict";

const http = require("node:http");
const { handleHttp } = require("../lib/glm-core.cjs");

const PORT = Number(process.env.PORT || 9000);
const MAX_BODY = 1024 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const query = Object.fromEntries(url.searchParams.entries());
    const body = req.method === "POST" ? await readBody(req) : "";
    const result = await handleHttp({
      method: req.method,
      headers: req.headers,
      body,
      query,
      /* 真实 IP 由核心从 XFF 末段解析；这里只兜底 socket 地址，不直接信任请求头 */
      clientIp: String(req.socket.remoteAddress || ""),
    });
    res.writeHead(result.status, result.headers);
    res.end(result.body);
  } catch (e) {
    res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ code: "internal", message: String((e && e.message) || e) }));
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[glm-proxy] listening on ${PORT}`);
});
