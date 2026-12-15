import { describe, expect, it } from "vitest";
import { buildChart } from "../src/core/bazi";
import { questionForm, resolvePlan } from "../src/core/contextual";
import { localFuse } from "../src/core/engine";
import { domains, suggestCategory, withInquiry } from "../src/core/inquiry";
import { topics } from "../src/core/topics";
import type { InquiryContext } from "../src/core/types";
import { briefOfReading } from "../src/lib/advice";
import { buildBrief } from "../src/lib/ai";
import { followPrompts } from "../src/lib/reflection";
import { buildReportText } from "../src/lib/report";
import { shareLinkFor } from "../src/lib/shareLink";
import { archiveOf } from "../src/lib/storage";

const chart = buildChart({ y: 1994, m: 3, d: 16, hour: 12, minute: 0, hourKnown: false, city: "杭州" });
const person = { key: "文字回归", chart, mbti: "INFJ" as const };
function read(q: string, ctx?: InquiryContext) {
  const category = suggestCategory(q);
  const base = localFuse(person, q, category, "time", 1, new Date(2026, 11, 15, 14, 30));
  const d = withInquiry(base, ctx, q);
  return { base, d, b: briefOfReading(d) };
}
const examples: Record<string, string[]> = {
  拒绝加班: [
    "这周我该拒绝老板安排的周末加班吗？",
    "想婉拒周末上班，怎么开口？",
    "下班后还有约，我能推掉临时加班吗",
    "我不想加班，该怎么说",
    "领导临时要求加班，怎么拒绝",
  ],
  减少加班: [
    "我不想辞职，只想知道这周怎么和老板谈减少加班？",
    "最近每周都要加班怎么谈",
    "工作压力很大，怎么减负",
    "如何和同事调整分工",
    "工作量太大如何沟通",
  ],
  晋升: [
    "这周我该主动向老板争取晋升吗？",
    "该不该申请升职",
    "有机会被提拔吗",
    "这次竞聘如何准备",
    "什么时候和主管提晋升合适",
  ],
  谈薪: [
    "这月该找老板加薪吗",
    "试用期结束怎么谈薪",
    "领导不提涨工资，我可以先问吗",
    "什么时候申请调薪",
    "拿到成果后想谈涨薪",
  ],
  裸辞: [
    "我现在工作压力很大，连续加班三个月了，但是工资还不错，也没有找到下一份工作，我该不该裸辞？",
    "没有下家，该辞职吗",
    "应该先辞职再找工作吗",
    "尚未拿到offer，能离职吗",
    "我想裸辞但怕空窗太久",
  ],
  离职: [
    "我最近加班很多，该辞职吗",
    "要不要离职",
    "我该留在目前的岗位吗",
    "要不要离开现在的公司",
    "我不想再加班了，该辞职吗",
  ],
  工作选择: [
    "新工作涨薪两成，但可能经常加班。我希望周末陪家人，这周该接受录用吗？",
    "两个offer该怎么选",
    "未来三个月，我该接受新的工作机会吗？",
    "下周是否入职",
    "两份工作一份离家近另一份收入高，怎么选",
  ],
  换工作: ["今年适合换工作吗", "要不要跳槽", "什么时候开始找工作", "下一步如何求职", "我想换家公司"],
  转岗: ["下个月该转岗吗", "想申请调岗", "如何换部门", "我要不要转部门", "内部转岗需要准备什么"],
  转行: [
    "我想转行做设计",
    "程序员转做销售合适吗",
    "想换行业如何起步",
    "跨行业求职怎么准备",
    "今年要不要转型",
  ],
  面试: [
    "明天面试怎么准备",
    "上周面试能过吗",
    "面试时怎么表现自己",
    "应聘面试怎么回答",
    "第一场面试需要注意什么",
  ],
  创业: ["如何创业", "该开店吗", "适合和朋友合伙吗", "有机会自己做生意，怎么做", "我想开公司"],
  副业: [
    "我该做副业吗",
    "最近有人找我兼职，能接吗",
    "下班后适合接单吗",
    "做兼职会影响工作吗",
    "想尝试副业，从哪里开始",
  ],
  同事协作: [
    "同事总甩锅怎么办",
    "同事抢功怎么办",
    "怎么改善职场关系",
    "我和同事总有矛盾",
    "老板让我背锅怎么办",
  ],
  项目承接: [
    "三个月内我该不该接受那个新项目的机会？",
    "我能接下这个项目吗",
    "该参与新项目吗",
    "项目我要接手吗",
    "该开始带团队吗",
  ],
  释怀: ["我不想复合，只想放下", "分手半年想释怀怎么办", "如何走出失恋", "想忘掉前任", "分手后怎么放下他"],
  复合: [
    "分手三个月了，我该尝试复合吗",
    "还有机会和好吗",
    "有没有可能重新在一起",
    "我想挽回这段感情",
    "能和前任重归于好吗",
  ],
  主动联系: [
    "分开三个月了，我该主动联系对方吗？",
    "要不要联系前任",
    "适合给他发消息吗",
    "什么时候找她聊",
    "我应该再联系他吗",
  ],
  表白: ["明天表白？", "怎么告白", "该说出自己的心意吗", "适合挑明吗", "想表达喜欢，怎么办"],
  心意: ["他还爱我吗", "她喜欢我吗", "对方对我有意思吗", "我们还有可能吗", "他和我暧昧是怎么回事"],
  关系去留: [
    "我该分手吗",
    "这段关系还值得继续吗",
    "要不要结束这段感情",
    "我要不要离婚",
    "这段婚姻还能继续吗",
  ],
  婚姻: ["我们今年适合结婚吗", "什么时候领证", "家里催订婚怎么办", "该怎么谈婚期", "准备求婚要注意什么"],
  异地: ["异地恋怎么维持", "何时结束异地", "异地相处怎么沟通", "异地感情会长久吗", "异地恋的未来如何"],
  认识新人: ["如何脱单", "要不要去相亲", "要怎样认识合适的人", "今年有桃花吗", "怎么找对象"],
  相处沟通: [
    "和伴侣总吵架怎么办",
    "怎么和男朋友沟通",
    "女朋友和我冷战了",
    "夫妻如何磨合",
    "如何看待情侣间的分歧",
  ],
  储蓄: [
    "每月工资一到账就花完，我想从这个月开始存钱，怎么做？",
    "今年想攒出应急金，先减少哪类开销？",
    "怎么攒钱",
    "该如何调整储蓄计划",
    "怎么告别月光",
  ],
  还款: [
    "怎么安排还款顺序",
    "这半年有欠款该怎么处理",
    "怎么还债",
    "负债压力很大怎么办",
    "这个月还贷要注意什么",
  ],
  收入: ["怎样增加稳定收入", "我能发财吗", "如何增收", "如何赚钱", "收入总在波动怎么办"],
  投资: ["要不要投资", "股票亏损了怎么办", "基金怎么选", "能不能抄底", "如何看待理财风险"],
  大额消费: ["下个月适合买车吗", "要不要买房", "有笔大额支出需要考虑什么", "这笔支出值得吗", "有必要换车吗"],
  消费预算: ["总是冲动消费怎么办", "如何减少开销", "生活预算怎么做", "要怎样省钱", "每周都超支，该怎么办"],
  借款人情: [
    "朋友让我借钱给他",
    "借给亲戚合适吗",
    "有人找我借，怎么拒绝",
    "借款前要注意什么",
    "钱该不该借出去",
  ],
  学习方向: [
    "要继续现在的学习方向吗？",
    "这门课程要不要学下去",
    "我该继续学英语吗",
    "还要接着学画画吗",
    "想放弃这门课，该怎么办",
  ],
  换专业: ["现在适合转专业吗", "跨专业申请怎么选", "怎么选专业", "我想换个专业", "报什么专业更合适"],
  升学选择: ["毕业考研还是工作", "我要不要留学", "读博还是先工作", "考公适合我吗", "该怎么准备申研"],
  成绩停滞: [
    "距考试还有两个月，该先补弱科还是练套题？",
    "怎样提分",
    "成绩一直上不去怎么办",
    "怎么复盘错题",
    "偏科严重如何补",
  ],
  学习动力: [
    "最近总学不进怎么办",
    "如何提高学习效率",
    "复习时总分心",
    "为什么学习总是拖延",
    "完全不想学该怎么办",
  ],
  论文: ["论文如何开头", "毕业设计没有思路怎么办", "开题前要做什么", "如何选题", "答辩准备什么"],
  考试结果: ["我能考上吗？", "这次考试能通过吗", "今年能上岸吗", "这次能过线吗", "我的成绩能及格吗"],
  备考: ["接下来怎样备考", "怎样提高复习效率", "我该报名下一次考试吗", "高考前如何复习", "想考证该如何准备"],
  搬迁: [
    "两地通勤很累，下个月该搬到公司附近吗？",
    "近期适合搬家吗",
    "要不要租房",
    "想换个城市",
    "回老家生活值得吗",
  ],
  接受邀请: ["该接受眼前的邀请吗", "明天聚会要不要去", "这周要赴约吗", "如何拒绝饭局", "应酬要参加吗"],
  坚持或放弃: [
    "该继续眼前的计划吗",
    "我应该坚持吗",
    "想放弃这件事了",
    "继续下去还有意义吗",
    "什么时候该止损",
  ],
  犹豫: [
    "为什么我总是在关键时刻犹豫？",
    "我下不了决心怎么办",
    "总怕选错怎么办",
    "纠结了好久怎么解决",
    "怎么克服拖延",
  ],
  两难选择: [
    "两个选项如何取舍",
    "这两条路二选一怎么选",
    "方案甲和方案乙选哪个",
    "几个方案我选哪一个",
    "我有两个选项，哪个更好",
  ],
};
describe("自然提问与本地初解", () => {
  it("所有情境都有独立问句样本", () => {
    expect(Object.keys(examples)).toEqual(topics.map((t) => t.name));
    expect(new Set(Object.values(examples).flat()).size).toBeGreaterThanOrEqual(200);
  });
  it.each(Object.entries(examples).flatMap(([name, list]) => list.map((q) => [name, q])))(
    "%s · %s",
    (name, q) => {
      const { d, base, b } = read(q);
      const t = topics.find((t) => t.name === name);
      if (!t) throw new Error(name);
      expect(resolvePlan(q, d.meta.category).name).toBe(name);
      expect(b.yi).toBe(t.favor);
      expect(b.ji).toBe(t.avoid);
      expect(b.acts.some((a) => t.acts.includes(a))).toBe(true);
      expect(b.acts).toHaveLength(3);
      expect(new Set(b.acts).size).toBe(3);
      expect(b.line).not.toBe(base.verdict.line);
      expect(d.cast).toBe(base.cast);
      expect(d.verdict).toBe(base.verdict);
    },
  );
});
describe("解释边界", () => {
  it.each([
    ["特别想联系前任，怎么办", "主动联系"],
    ["我不想裸辞，打算先找工作", "换工作"],
    ["不想辞职，只想谈加薪", "谈薪"],
    ["没有找到下家，该辞职吗", "裸辞"],
    ["领导要求加班，怎么拒绝", "拒绝加班"],
    ["不想复合，只想放下", "释怀"],
  ])("按实际诉求处理 %s", (q, name) => {
    expect(resolvePlan(q, suggestCategory(q)).name).toBe(name);
  });
  it("区分联系不上和主动拒绝联系", () => {
    expect(resolvePlan("我不能联系到客户怎么办", "事业").name).not.toBe("联系边界");
  });
  it.each(
    Object.entries(domains).flatMap(([category, d]) => [d.example, ...d.topics].map((q) => [category, q])),
  )("内置问题可直接解读 %s · %s", (category, q) => {
    const inferred = suggestCategory(q);
    expect(inferred).toBe(category);
    expect(resolvePlan(q, inferred).name).not.toBe("待澄清");
  });
  it("相同问题的卦意影响行动节奏，明确边界始终优先", () => {
    const q = "我该争取晋升吗？";
    const { base } = read(q);
    const forWord = (word: string, question = q) =>
      briefOfReading(withInquiry({ ...base, verdict: { ...base.verdict, word } }, undefined, question)).line;
    expect(forWord("宜守")).toContain("补齐");
    expect(forWord("宜试")).toContain("小项目");
    expect(forWord("宜进", "对方说不要再联系，我应该争取复合吗")).toContain("停止主动接触");
  });
  it("同卦跨问题只保留相同卦意", () => {
    const a = read(examples.晋升[0]),
      b = read(examples.拒绝加班[0]);
    expect(a.d.cast).toEqual(b.d.cast);
    expect(a.b.line).toContain("晋升");
    expect(b.b.line).toContain("加班");
    expect(a.b.acts.some((v) => b.b.acts.includes(v))).toBe(false);
  });
  it.each([
    "对方明确说不要再联系了，我想放下这段感情，该怎么做？",
    "我被前任拉黑了，怎么挽回",
    "他让我别打扰他，想复合怎么办",
    "她说别再给我发消息了，我想表白",
  ])("尊重界限 %s", (q) => {
    const { b } = read(q, { situation: "想复合", priorities: ["沟通方式"] });
    expect(b.line).toContain("停止主动接触");
    expect(b.acts.join("")).not.toMatch(/试着说|开场白|约谈|小邀请/);
  });
  it.each(["不想辞职，只想减负", "我不打算跳槽，怎么谈加班", "不考虑离职，工作强度怎么降"])(
    "不违背留任诉求 %s",
    (q) => {
      const { b } = read(q, { situation: "已有新的工作机会" });
      expect(JSON.stringify(b)).not.toMatch(/辞职|离职|换工作|跳槽|新机会|下家/);
    },
  );
  it("未覆盖的问题明确询问缺少的条件", () => {
    expect(read("我家的猫为什么喜欢纸箱？").b.line).toContain("看不出");
  });
  it("时机、结果、做法、比较、原因、取舍分开处理", () => {
    expect(
      ["何时谈晋升", "这次能上岸吗", "怎么复习", "考研还是工作", "为什么总分心", "该报名吗"].map(
        questionForm,
      ),
    ).toEqual(["时机", "结果", "做法", "比较", "原因", "取舍"]);
  });
  it("不注入虚构背景，保留隐藏原问与补充的卦签边界", () => {
    const q = "我要不要和前任复合？";
    const { base, d, b } = read(q, {
      background: "对方让我不要再联系，涉及私事。",
      situation: "想复合",
      priorities: ["沟通方式"],
    });
    expect(b.line).toContain("停止主动接触");
    const entry = archiveOf({ data: d, aiText: "", engine: "local", fallbackReason: "" }, q, "INFJ");
    expect(entry.verdict).toMatchObject({ line: b.line });
    expect(entry.acts).toEqual(b.acts);
    expect(followPrompts(entry).join("")).not.toContain("开口");
    expect(
      buildReportText({
        data: d,
        question: q,
        mbti: "INFJ",
        engine: "local",
        aiText: "",
        fallbackReason: "",
        modelLabel: "",
      }),
    ).toContain(b.line);
    expect(shareLinkFor(d, "心中一事")).toEqual(shareLinkFor(base, "心中一事"));
    expect(buildBrief(read(q).d, person, "不愿透露", q, "感情")).toEqual(
      buildBrief(base, person, "不愿透露", q, "感情"),
    );
  });
});
