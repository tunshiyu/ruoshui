/* 加固版核心的冒烟测试：不访问真实上游，只验证来源校验、额度、限流、令牌与 brief 校验。 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

process.env.GLM_API_KEY = "test-key";
process.env.ALLOW_ORIGINS = "https://ruoshui.surge.sh";
process.env.IP_SALT = "test-salt";
process.env.QUOTA_SECRET = "test-secret";
process.env.GLM_MODEL = "glm-5.3-flashx";
process.env.GLM_THINKING = "0";
process.env.FREE_LIMIT = "3";
process.env.RATE_LIMIT = "5";

const { handleHttp } = (await import("../lib/glm-core.cjs")).default;

const realFetch = globalThis.fetch;
let calls = [];

beforeEach(() => {
  calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return new Response(
      JSON.stringify({ choices: [{ message: { content: "测试断语" } }], usage: { total_tokens: 800 } }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const ORIGIN = "https://ruoshui.surge.sh";
const brief = { 所问: "三个月内该不该接受新项目", 领域: "事业" };

/** 每次用不同的真实 IP（XFF 末段），避免测试之间互相干扰 */
let ipSeq = 0;
function req(method, { body, query = {}, headers = {}, realIp } = {}) {
  const ip = realIp || `10.0.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`;
  return handleHttp({
    method,
    headers: { origin: ORIGIN, "x-forwarded-for": `9.9.9.9, ${ip}`, ...headers },
    body: body === undefined ? "" : JSON.stringify(body),
    query,
    clientIp: "127.0.0.1",
  });
}
const post = (body, opts = {}) => req("POST", { body, ...opts });

describe("来源校验", () => {
  it("没有 Origin 头直接拒绝", async () => {
    const r = await handleHttp({ method: "GET", headers: {}, query: {}, clientIp: "1.1.1.1" });
    assert.equal(r.status, 403);
  });
  it("白名单外的来源与 null 来源都拒绝", async () => {
    for (const origin of ["https://evil.example", "null"]) {
      const r = await handleHttp({ method: "GET", headers: { origin }, query: {}, clientIp: "1.1.1.1" });
      assert.equal(r.status, 403);
    }
  });
});

describe("额度与令牌", () => {
  it("GET 返回剩余额度与令牌", async () => {
    const r = await req("GET");
    const d = JSON.parse(r.body);
    assert.equal(r.status, 200);
    assert.equal(d.remaining, 3);
    assert.ok(typeof d.quotaToken === "string" && d.quotaToken.includes("."));
  });

  it("伪造 XFF 首段不能换额度（末段才是真实 IP）", async () => {
    const ip = "203.0.113.7";
    const a = await post({ brief }, { realIp: ip, headers: { "x-forwarded-for": `1.1.1.1, ${ip}` } });
    const b = await post({ brief }, { realIp: ip, headers: { "x-forwarded-for": `2.2.2.2, ${ip}` } });
    assert.equal(JSON.parse(a.body).remaining, 2);
    assert.equal(JSON.parse(b.body).remaining, 1);
  });

  it("额度用完后返回 429", async () => {
    const ip = "203.0.113.8";
    for (let i = 0; i < 3; i++) await post({ brief }, { realIp: ip });
    const r = await post({ brief }, { realIp: ip });
    assert.equal(r.status, 429);
    assert.equal(JSON.parse(r.body).code, "quota");
  });

  it("令牌绑定 IP：换 IP 后旧令牌不生效", async () => {
    const first = await post({ brief }, { realIp: "203.0.113.9" });
    const token = JSON.parse(first.body).quotaToken;
    const other = await req("GET", { realIp: "203.0.113.10", headers: { "x-quota-token": token } });
    assert.equal(JSON.parse(other.body).remaining, 3);
  });
});

describe("限流", () => {
  it("同一 IP 连续请求超过窗口上限返回 429", async () => {
    const ip = "203.0.113.11";
    let last;
    for (let i = 0; i < 6; i++) last = await post({ ping: true }, { realIp: ip });
    assert.equal(last.status, 429);
    assert.equal(JSON.parse(last.body).code, "rate_limit");
  });
});

describe("健康检查", () => {
  it("不带令牌时不做上游探测", async () => {
    const r = await req("GET", { query: { health: "1" } });
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.body).mode, "local");
    assert.equal(calls.length, 0);
  });
});

describe("brief 校验", () => {
  it("明心定问按六段解读，补充信息只作为用户材料", async () => {
    const context = { 处境或心愿: "工作压力太大", 在意的事: ["生活平衡", "稳定性"], 补充说明: "希望有整块休息时间" };
    const r = await post({ brief: { ...brief, 问事背景: context } });
    assert.equal(r.status, 200);
    const { messages, max_tokens } = JSON.parse(calls[0].opts.body);
    assert.equal(max_tokens, 1200);
    assert.match(messages[0].content, /【明心】【观象】【知己】【权衡】【行止】【留意】/);
    assert.equal(messages[0].content.includes(context.补充说明), false);
    assert.deepEqual(JSON.parse(messages[1].content).问事背景, context);
  });
  it("字段超长被拒", async () => {
    const r = await post({ brief: { 所问: "问".repeat(120) } });
    assert.equal(r.status, 400);
    assert.equal(JSON.parse(r.body).code, "bad_brief");
  });
  it("体积过大被拒", async () => {
    const big = {};
    for (let i = 0; i < 30; i++) big[`k${i}`] = "字".repeat(200);
    const r = await post({ brief: big });
    assert.equal(r.status, 400);
  });
  it("数组过长被拒", async () => {
    const r = await post({ brief: { 所问: "问", 列表: Array.from({ length: 13 }, () => "字") } });
    assert.equal(r.status, 400);
  });
  it("缺 brief 被拒", async () => {
    const r = await post({});
    assert.equal(r.status, 400);
  });
});

describe("自带 Key", () => {
  it("格式非法被拒", async () => {
    const r = await post({ brief }, { headers: { "x-glm-key": "short" } });
    assert.equal(r.status, 400);
    assert.equal(JSON.parse(r.body).code, "bad_key");
  });
  it("合法 Key 可用且不扣内置额度", async () => {
    const r = await post({ brief }, { headers: { "x-glm-key": "abcdefghijklmnop1234" } });
    const d = JSON.parse(r.body);
    assert.equal(r.status, 200);
    assert.equal(d.remaining, null);
  });
});

describe("上游错误", () => {
  it("不把上游原文回给前端", async () => {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: { code: "1002", message: "内部细节 secret-detail" } }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    const r = await post({ brief });
    assert.equal(r.status, 502);
    assert.ok(!r.body.includes("secret-detail"));
  });
});

describe("FlashX 正文预算", () => {
  it("旧配置为 0 时自动选轻量推理，仍限制为 1200 并只请求一次", async () => {
    const result = await post({ brief });
    assert.equal(result.status, 200);
    assert.equal(calls.length, 1);
    const payload = JSON.parse(calls[0].opts.body);
    assert.equal(payload.reasoning_effort, "low");
    assert.equal(payload.thinking.type, "enabled");
    assert.equal(payload.max_tokens, 1200);
  });

  for (const [label, finish, content, code] of [
    ["只返回思考", "stop", "", "empty"],
    ["思考标签未闭合", "stop", "<think>测试标记", "empty"],
    ["预算耗尽无正文", "length", "", "truncated"],
    ["预算耗尽仅有半篇", "length", "【明心】测试标记", "truncated"],
  ]) {
    it(label + "时不返回残文、不记录内容、不扣体验次数", async () => {
      const realIp = "192.0.2." + ++ipSeq;
      const logs = [];
      const original = console.log;
      globalThis.fetch = async () => new Response(JSON.stringify({
        choices: [{ finish_reason: finish, message: { content, reasoning_content: "测试标记" } }],
        usage: { completion_tokens: 1200, completion_tokens_details: { reasoning_tokens: 1100 } },
      }));
      let result;
      try {
        console.log = (...args) => logs.push(args.join(" "));
        result = await post({ brief }, { realIp });
      } finally {
        console.log = original;
      }
      assert.equal(result.status, 502);
      assert.equal(JSON.parse(result.body).code, code);
      assert.doesNotMatch(result.body + logs.join(" "), /测试标记/);
      assert.match(logs.join(" "), /"reasoning":1100/);
      assert.equal(JSON.parse((await req("GET", { realIp })).body).remaining, 3);
    });
  }
});
