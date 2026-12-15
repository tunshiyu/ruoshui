/* 只使用虚构材料，通过模拟上游验证额度、一次性追问和资料隔离。 */
import assert from "node:assert/strict";
import { beforeEach, afterEach, describe, it } from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const origin = "https://ruoshui.surge.sh";
const realFetch = globalThis.fetch;
const message = {
  所问:"我要不要辞职？", 领域:"事业",
  提问者:{所在地:"测试城市", 八字四柱:"原始命盘", 日主五行:"木", 身强弱:"偏弱"},
  问事背景:{在意的事:["生活平衡","工作强度"],补充说明:"每周末陪家人"},
  人格类型:"INFP", 三卦:[{位置:"本卦",卦名:"乾",动爻:[4]}],
  本地算法判定:{判词:"宜试"},
};
let calls, api;
function load(kv=false){
  Object.assign(process.env, { GLM_API_KEY:"mock", ALLOW_ORIGINS:origin, IP_SALT:"mock",
    QUOTA_SECRET:"mock-sign", FREE_LIMIT:"3", RATE_LIMIT:"20", DISABLE_BUILTIN:"0",
    KV_REST_URL:kv?"https://kv.test":"",KV_REST_TOKEN:kv?"mock":"" });
  delete require.cache[require.resolve("../lib/glm-core.cjs")];
  return require("../lib/glm-core.cjs").handleHttp;
}
const answer = (content) => new Response(JSON.stringify({choices:[{message:{content}}]}));
const request = (payload, handler=api) => handler({
  method:payload?"POST":"GET", headers:{origin},clientIp:"192.0.2.2",body:JSON.stringify(payload),
});
const decode = r=>JSON.parse(r.body);
async function start(){
  const r=await request({brief:message,wantFollowUp:true});
  assert.equal(r.status,200);
  return {...decode(r).followUp,question:"先谈什么条件？"};
}
beforeEach(()=>{
  calls=[];
  api=load();
  globalThis.fetch=async (_,opts)=>{
    calls.push(JSON.parse(opts.body));
    return answer("【明心】先厘清可接受的工时。\n【权衡】了解团队是否支持。");
  };
});
afterEach(()=>{globalThis.fetch=realFetch;});

describe("再问一言",()=>{
  it("旧前端不返回追问材料",async()=>{
    const r=await request({brief:message});
    assert.equal(r.status,200);
    assert.equal(decode(r).followUp,undefined);
  });
  it("一次追问沿用原材料，扣一次额度，不能继续追问",async()=>{
    const followUp=await start();
    assert.doesNotMatch(JSON.stringify(followUp),/原始命盘|测试城市/);
    const r=await request({followUp});
    assert.equal(r.status,200);
    assert.equal(decode(r).remaining,1);
    assert.equal(decode(r).followUp,undefined);
    assert.equal(calls[1].max_tokens,1200);
    assert.match(calls[1].messages[0].content,/只谈这件事/);
    const follow=JSON.parse(calls[1].messages[1].content);
    assert.equal(follow.追问,followUp.question);
    assert.equal(follow.所问,message.所问);
    assert.deepEqual(follow.问事背景,message.问事背景);
    assert.equal(follow.三卦[0].卦名,"乾");
    assert.equal(follow.命盘摘要.日主五行,"木");
    assert.match(follow.原解读摘录[0],/工时/);
    assert.equal((await request({followUp})).status,409);
    assert.equal(calls.length,2);
  });
  it("空白、超长和换卦均不占用追问",async()=>{
    const f=await start();
    for(const followUp of [{...f,question:" "},{...f,question:"问".repeat(81)},{...f,basis:{...f.basis,所问:"新的一问"}}]){
      assert.equal((await request({followUp})).status,400);
    }
    assert.equal(calls.length,1);
    assert.equal((await request({followUp:f})).status,200);
  });
  it("并发提交一次成功且不重复调用",async()=>{
    const followUp=await start();
    const results=await Promise.all([request({followUp}),request({followUp})]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    assert.equal(calls.length,2);
  });
  it("空白回答和上游故障不扣次数，可以重试",async()=>{
    const followUp=await start();
    const ok=globalThis.fetch;
    globalThis.fetch=async()=>answer("");
    assert.equal((await request({followUp})).status,502);
    globalThis.fetch=async()=>{throw new Error("请求失败")};
    assert.equal((await request({followUp})).status,502);
    assert.equal(decode(await request()).remaining,2);
    globalThis.fetch=ok;
    assert.equal((await request({followUp})).status,200);
  });
  it("额度用尽时拒绝追加请求",async()=>{
    const followUp=await start();
    await request({brief:message});
    await request({brief:message});
    assert.equal((await request({followUp})).status,429);
    assert.equal(calls.length,3);
  });
  it("配置 KV 后跨实例识别已答的追问，不存储问答正文",async()=>{
    const a=load(true), b=load(true);
    const store=new Map();
    const ok=globalThis.fetch;
    globalThis.fetch=async(url,opts)=>{
      if(url!=="https://kv.test")return ok(url,opts);
      assert.doesNotMatch(opts.body,/辞职|谈什么条件|工时/);
      const [op,k,val]=JSON.parse(opts.body);
      let result=null;
      if(op==="SET"&&!store.has(k)){store.set(k,val);result="OK";}
      if(op==="GET")result=store.get(k)??null;
      if(op==="INCR"){result=(store.get(k)||0)+1;store.set(k,result);}
      if(op==="DEL")store.delete(k);
      return new Response(JSON.stringify({result}));
    };
    const followUp=await start();
    assert.equal((await request({followUp},a)).status,200);
    assert.equal((await request({followUp},b)).status,409);
    assert.equal(calls.length,2);
  });
});
