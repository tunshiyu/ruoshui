import { detectCategory } from "./engine";
import type { Category, InquiryContext, Reading } from "./types";

export const categories: Category[] = ["事业", "感情", "财富", "学业", "决策"];
interface Domain {
  example: string;
  topics: string[];
  prompt: string;
  situations: Record<string, string>;
  priorities: Record<string, string>;
}

export const domains: Record<Category, Domain> = {
  事业: {
    example: "未来三个月，我该接受新的工作机会吗？",
    topics: ["该留在目前的岗位吗？", "该主动争取晋升吗？", "现在适合换工作吗？", "该尝试做副业吗？"],
    prompt: "是什么让你开始考虑这件事？",
    situations: {
      已有新的工作机会: "把新机会的职责、试用条件和到岗日期逐条核实，再与现状并排比较。",
      工作压力太大: "写下上周最耗精力的三件事，选一件试着调整分工或期限。",
      看不到发展: "问一位做过目标岗位的人，半年内最值得补的能力是什么。",
      想转行或创业: "先用一个周末试做一项真实任务，记下成本和自己的感受。",
    },
    priorities: {
      薪资待遇: "用同一周期比较到手收入、福利和通勤成本，把未确认的奖金单列。",
      长期发展: "写下希望一年后独立完成的任务，看哪条路能提供练习和反馈。",
      工作强度: "向实际参与者确认最近一个月的工时和临时任务频率。",
      稳定性: "确认哪些约定已经落到纸面，并为计划推迟留一条退路。",
      团队氛围: "问团队最近一次意见不合是怎么解决的，听具体经过。",
      生活平衡: "排出两种选择下的一周日程，圈出不能让出的休息时间。",
    },
  },
  感情: {
    example: "分开三个月了，我该主动联系对方吗？",
    topics: ["该主动联系对方吗？", "这段关系还值得继续吗？", "该说出自己的心意吗？", "要怎样认识合适的人？"],
    prompt: "你最希望这段关系走向哪里？",
    situations: {
      想复合: "写下上次分开的原因，找一件如今已有实际改变的事。",
      想释怀: "写一封不必寄出的信，分开记录遗憾和自己可以放下的部分。",
      想确认彼此的心意: "列出对方明确说过的话，把自己的猜想另写一栏。",
      想慢慢靠近: "先想一个双方都能轻松拒绝的小邀请，尊重对方的回应和边界。",
    },
    priorities: {
      相互尊重: "写下彼此已经表达过的界限，先确认这次行动是否越界。",
      安全感: "把不安改写成一个可以具体回答的问题，避免反复试探。",
      沟通方式: "准备一句只说感受与需求的开场白，给对方选择是否回应的空间。",
      长期相处: "各列一项可以协商和不能妥协的日常安排。",
      自己的感受: "给自己一天冷静时间，明天再读一遍想说的话。",
      彼此的投入: "回顾近一个月双方主动安排时间的情况，只记事实。",
    },
  },
  财富: {
    example: "今年想攒出应急金，先减少哪类开销？",
    topics: ["怎样增加稳定收入？", "现在适合做这笔支出吗？", "该如何调整储蓄计划？", "如何安排还款顺序？"],
    prompt: "眼下最想理清哪种情况？",
    situations: {
      收入有波动: "按近三个月最低收入列一份基本开支表，标出缺口。",
      正计划一笔支出: "列出这笔支出的后续费用，和暂缓一个月的成本一起看。",
      想攒一笔钱: "给目标写下金额和日期，按剩余月份试算每月需要留多少。",
      有还款压力: "把每笔还款的到期日、金额和条件列在一张日历上。",
    },
    priorities: {
      现金流: "把下个月收入和固定支出按日期排开，找出余额最低的一天。",
      风险承受力: "写下能承受的损失上限，超出就先停下来核实条件。",
      家庭开支: "先单列家中每月必要开销，确认哪些钱不能动。",
      应急储备: "试算现有储备可以覆盖几个月的必要支出。",
      时间成本: "把维护、学习和沟通时间计入这项计划的成本。",
      灵活性: "核对取消、延期或退出的条件，记下最晚决定日期。",
    },
  },
  学业: {
    example: "距考试还有两个月，该先补弱科还是练套题？",
    topics: ["接下来怎样备考？", "要继续现在的学习方向吗？", "该报名下一次考试吗？", "怎样提高复习效率？"],
    prompt: "最近学习时，最卡在哪里？",
    situations: {
      刚开始准备: "找一套与目标匹配的题或任务，先做一次限时摸底。",
      成绩停滞: "把最近两次失分按原因归类，挑重复最多的一类重练。",
      时间不够: "在接下来七天的日历上标出真正可用的整段时间。",
      方向还没定: "各选一项代表性任务试做，再比较兴趣和完成难度。",
    },
    priorities: {
      提分效率: "找出失分最多且容易改正的一类题，隔天重新测一次。",
      基础掌握: "合上资料复述一个核心概念，标记讲不清的部分。",
      考试期限: "从截止日倒排一次模拟和一次复盘，给意外留出空档。",
      长期兴趣: "找一本入门资料试读半小时，记录自己还想追问的问题。",
      精力状态: "连续三天记录最清醒的时段，把最难的任务放在那里。",
      备选路径: "查清另一条路径的报名要求和最晚切换时间。",
    },
  },
  决策: {
    example: "两地通勤很累，下个月该搬到公司附近吗？",
    topics: ["该继续眼前的计划吗？", "该接受眼前的邀请吗？", "该放弃其中一个选项吗？", "现在适合搬家吗？"],
    prompt: "眼下最难做决定的原因是？",
    situations: {
      有两个选项: "用同一条标准比较两个选项，各写一个支持它的事实。",
      还缺关键信息: "列出一条足以改变选择的信息，找直接知情的人核实。",
      担心做错: "写下最担心的结果和可以补救的办法，先试可撤回的一步。",
      需要尽快决定: "核实真正的截止时间，把决定前必须确认的事缩到两件。",
    },
    priorities: {
      时间成本: "估算每个方案每周要花的时间，在日历上试排一遍。",
      可承受的代价: "写下可接受的最大代价，划掉明确超出它的方案。",
      长远影响: "假设半年后回头看，写出每条路最可能留下的一个变化。",
      家人感受: "先听一位受影响的人说完顾虑，再核对自己的理解。",
      可逆性: "确认哪一步之后难以回头，把试验安排在那一步之前。",
      内心意愿: "暂时放下别人的期待，写出自己愿意为哪种结果付出时间。",
    },
  },
};

// 只删去时间、称谓、领域名与泛问词。用一次顺序匹配，长句不做嵌套回溯。
const broadWords =
  /我想问问?|帮我看看|我的|请问|看看|我|接下来|今年|最近|近期|近来|现在|以后|未来|今天|这段时间|这几天|这|[一二两三四五六七八九十\d]+(?:个)?(?:天|年|周|月|日)内?|的|整体|会|能不能|工作|事业|感情|爱情|情感|姻缘|桃花|财富|财运|学业|考试|人生|运气|运势|运程|运|发展|前途|命运|选择|决策|怎么样|好不好|如何|咋样|怎样|顺利吗|该怎么办|怎么办|咋办|好吗|呢|迷茫|很|有点|不知道|做什么|问一下|测试/g;
const compact = (s: string) => s.replace(/[\s，。！？、,.!?…~～：:]/g, "");
export function needsTopic(text: string) {
  const q = compact(text);
  return (
    !/\p{L}/u.test(q) ||
    new Set(q).size < 2 ||
    !q.replace(broadWords, "") ||
    /^(?:我|现在|到底|这件事|这次|该|要|能|可以|还|怎么)*(?:行不行|行吗|选|办|做|可以吗|好不好|要不要|是否|能不能|继续吗|放弃吗|怎么办|有希望吗|会成功吗|顺利吗)$/.test(
      q,
    )
  );
}

function separateIssues(q: string) {
  const parts = q
    .split(
      /(?:[？?！!；;\n]+|(?:，|,)?(?:以及|另外|还有就是|同时也想问|再问一下)|[、，,和与](?=(?:我的|我|还有|和)?(?:事业|工作|辞职|跳槽|爱情|感情|复合|财运|财富|学业|考试|考研)))/,
    )
    .map((v) => v.trim().replace(/^(还有|以及|再问|和)/, ""))
    .filter(Boolean);
  if (parts.length < 2 || /还是|二选一|之间|兼顾|平衡|取舍|影响|为了|因为|导致/.test(q)) return [];
  const distinct = new Set(parts.map(detectCategory).filter((c) => c !== "决策"));
  return distinct.size > 1 ? parts : [];
}

export type Step = "topic" | "situation" | "priority" | "review";
export function analyzeQuestion(text: string, category: Category) {
  const q = text.trim();
  const issues = separateIssues(q);
  const last =
    q
      .split(/[。；;\n]/)
      .filter((v) => v.trim())
      .at(-1)
      ?.trim() ?? "";
  const core = q.length <= 80 ? q : last.length <= 80 ? last : "";
  const background = q.length > 80 ? (core ? q.slice(0, q.lastIndexOf(core)) : q).trim() : "";
  const topic = issues.length > 1 || needsTopic(core);
  const steps: Step[] = [];
  if (topic) steps.push("topic");
  if (!topic) {
    const time =
      /本周|今年|明年|这周|下周|本月|下月|下个月|今天|明天|[一二两三四五六七八九十\d]+(?:个)?(?:天|年|周|月|日|小时)/.test(
        q,
      );
    const context =
      /因为|已经|目前|刚刚|拿到|收到|现在有|担心|压力|分开|分手.{1,6}了|很累|加班|纠结|预算|如果|还是|但[是我]?|为了/.test(
        q,
      );
    const tradeoff = /看重|在意|最怕|担心|顾虑|优先|底线|不想|希望|还是|比起|宁愿|不能接受/.test(q);
    const feeling = category === "感情" && /还有可能|爱我|喜欢我|联系|分开|分手|前任|心意|在一起/.test(q);
    const wish = /想要?复合|想要?释怀|想要?放下|想要?挽回|为了/.test(q);
    const prediction = /能考上|能上岸|能发财|会发财|能赚到|会成功|能通过|能过吗/.test(q);
    if (feeling && !wish) steps.push("situation");
    else if (prediction || !(time || context || tradeoff || wish)) {
      steps.push("situation");
      if (!tradeoff && !prediction && q.length < 24) steps.push("priority");
    } else if (!time && !tradeoff && !wish && q.length < 24) steps.push("priority");
  }
  if (steps.length || q.length > 80) steps.push("review");
  return { core, background, issues, steps };
}

// 把判词落到用户确认过的取舍上，不从自由文本猜测立场或替用户下决定。
function decisionLine(d: Reading, focus: string) {
  if (!focus) return d.verdict.line;
  switch (d.verdict.word) {
    case "宜进":
      return `可以先往前走一步。先确认「${focus}」能否达到你的要求，再做承诺。`;
    case "宜试":
      return `给自己一次能回头的尝试，用实际体验检验「${focus}」是否如你所愿。`;
    case "宜守":
      return `先保留现有选择。等有证据表明另一条路在「${focus}」上更合适，再考虑改变。`;
    case "宜缓":
      return `给自己定个复盘日期，等「${focus}」有了更具体的依据再决定。`;
    case "宜改":
      return `换个做法。以「${focus}」为条件，看看有没有被忽略的第三种选择。`;
    default:
      return d.verdict.line;
  }
}

export function withInquiry(d: Reading, context?: InquiryContext): Reading {
  if (!context || !(context.situation || context.priorities?.length || context.background)) return d;
  const domain = domains[d.meta.category];
  const situation = context.situation?.trim();
  const priorities = context.priorities ?? [];
  const actions: string[] = [];
  if (situation)
    actions.push(
      Object.hasOwn(domain.situations, situation)
        ? domain.situations[situation]
        : "对照你写下的处境，分开列出已确认的事实和还需核实的猜测。",
    );
  for (const key of priorities) {
    if (Object.hasOwn(domain.priorities, key)) actions.push(domain.priorities[key]);
  }
  if (context.background && actions.length < 2)
    actions.push("从补充说明里圈出一个最难改变的条件，写下它变化时你会怎样调整计划。");
  const focus = priorities.join("、");
  const favor =
    priorities.length === 2
      ? "给两项条件各定一条最低要求"
      : focus
        ? `写下「${focus}」的最低要求`
        : d.meta.category === "感情"
          ? "把自己的愿望和对方的回应分开看"
          : "把已知事实和担心的结果分开";
  const avoid =
    priorities.length === 2
      ? `只比较「${priorities[0]}」，忽略「${priorities[1]}」`
      : focus
        ? `为一时方便放弃「${focus}」`
        : d.meta.category === "感情"
          ? "替对方猜测心意或越过明确的边界"
          : "把尚未证实的猜想当成事实";
  const line = decisionLine(d, focus);
  return {
    ...d,
    guidance: { context, publicActs: d.acts, line, favor, avoid },
    acts: [...actions, d.acts[0], d.acts[2], d.acts[1]].slice(0, 3),
    chain: [
      ...d.chain,
      {
        tag: "问",
        text: focus ? line : "以下行动建议结合了你确认的处境或补充说明。",
      },
    ],
  };
}
