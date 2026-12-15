import { type Topic, topics } from "./topics";
import type { Category, InquiryContext, Reading } from "./types";

type Plan = Pick<Topic, "name" | "sub" | "line" | "favor" | "avoid" | "acts">;
const distance: Plan = {
  name: "联系边界",
  sub: "尊重边界",
  line: "既然已经划清联系边界，就先停止主动接触。可以推进的是自己的生活，不必再向对方寻求解释。",
  favor: "尊重不联系的约定",
  avoid: "换账号或托人传话",
  acts: [
    "暂停发消息、打电话和托人问候。",
    "把想说的话写下来，留给自己，不发送。",
    "给容易反复查看消息的时段安排一件自己的事。",
  ],
};
const clarify: Plan = {
  name: "待澄清",
  sub: "先明所问",
  line: "目前还看不出这件事适合怎样解读。若你正面临选择，可以补充你打算做的事和最担心的结果。",
  favor: "先说清想解决的事",
  avoid: "把卦象当作确定答案",
  acts: ["用一句话补全「我想做的是……」。", "写下最不能接受的一种结果。", "把这两点放进问题里，再重新提问。"],
};
const noContact =
  /(?:别|不要|不能|不许|不想|不愿|不再|拒绝|禁止|无需|停止|不希望|不准).{0,8}(?:联系|打扰|接触|找我|发消息|发信息|见面)|(?:拉黑|明确拒绝(?:联系|接触|见面|复合|我)|谢绝联系|要求断联|拒绝往来|互删|断绝来往)/;
const quit = /(?:离职|辞职|换工作|跳槽|辞掉工作)/;
const nextJob =
  /(?:还?没(?:有|能)?|未|无|尚无|暂时没有).{0,6}(?:下家|新工作|下一份工作|工作机会|offer|去处)|找不到下家/i;
const denial =
  /(?:不想|不打算|不准备|不考虑|不愿意?|不希望|并非要|没打算|没想过|不是想|不是要|从没想过|不再想|不需要|不会再).{0,5}$/;
const wants =
  /(?:只想|更想|想要|打算|希望|准备|如何|怎样|怎么|能否|要不要|该不该|是否|应不应该|该|适合|能不能|想问)/;
const parts = (s: string) =>
  s.split(/[，,。；;？！?!\n]|(?:但是|可是|而是|不过)|(?=只想|更想|我该|我要不要|我想问)/u).filter(Boolean);
function find(name: string) {
  const t = topics.find((item) => item.name === name);
  if (!t) throw new Error("缺少解读情境 " + name);
  return t;
}
function denied(clause: string, pattern: RegExp) {
  const index = clause.search(pattern);
  if (index < 0) return false;
  // “要不要辞职”“该不该联系”属于问句。否定只作用于同一分句的目标。
  return (
    denial.test(clause.slice(0, index).replace(/要不要|该不该|能不能|想不想|会不会/g, "")) &&
    !/不想学|拒绝加班|拒绝.{0,6}加班/.test(clause.slice(index))
  );
}
function match(text: string, category: Category) {
  let best: Topic | undefined,
    score = -Infinity;
  for (const [i, clause] of parts(text).entries()) {
    const tail = clause.split(/(?:我只想|我更想|我想问|我该不该|我应该|我该|我想|我要不要)/).at(-1) || clause;
    for (const rule of topics) {
      if (!rule.pattern.test(clause) || denied(clause, rule.pattern)) continue;
      if (
        rule.name === "释怀" &&
        !/前任|恋|感情|复合|分开|[他她]|关系|断联|婚姻/.test(text) &&
        category !== "感情"
      )
        continue;
      if (rule.name === "减少加班" && /不(?:用|需要|必)加班|没有加班/.test(clause)) continue;
      const goal = wants.test(clause) || /吗$/.test(clause);
      const weight =
        (goal ? i * 0.01 : 0) +
        (goal ? 5 : 0) +
        (tail !== clause && rule.pattern.test(tail) ? 4 : 0) +
        (rule.category === category ? 1 : 0) +
        (/^(?:只想|更想)/.test(clause) ? 7 : 0) +
        (rule.name === "两难选择" ? -14 : 0) +
        (rule.name === "坚持或放弃" ? -2 : 0) +
        (rule.name === "换工作" && /跨行业|转行/.test(clause) ? -2 : 0);
      // 同一分句的专用规则排在泛词前面；同权重时优先后面的明确提问。
      if (!best || weight > score) {
        best = rule;
        score = weight;
      }
    }
  }
  return best;
}

// 只补全原先无法细分的领域和容易误判的多领域问题，显式选择始终由界面优先保留。
export function inferredCategory(question: string, category: Category) {
  const found = match(question.replace(/\s/g, ""), category);
  if (found && (category === "决策" || found.category !== "决策")) return found.category;
  return category;
}

export function questionForm(q: string) {
  if (/为什么|为何|怎么总|什么原因/.test(q)) return "原因";
  if (/何时|什么时候|几月|哪个时间|时机|啥时候|多久后/.test(q)) return "时机";
  if (
    /还是|二选一|哪个更|哪一个|怎么选|如何选|怎么取舍/.test(
      q.replace(/还是(?:想|希望|愿意|放不下|忘不了|喜欢)/g, ""),
    )
  )
    return "比较";
  if (
    /能否|能不能|会不会|有没有可能|有希望|能.{0,6}(?:过|上岸|考上|成功|赚钱|复合)|会.{0,6}(?:吗|么|成功)|还爱我|喜欢我吗/.test(
      q.replace(/机会|社会|工会|开会|约会|聚会/g, ""),
    )
  )
    return "结果";
  if (/怎么|怎样|如何|办法|从哪|哪一步/.test(q)) return "做法";
  return "取舍";
}

export function respectDistance(text: string) {
  return parts(text).some(
    (c) =>
      noContact.test(
        c.replace(
          /特别|分别|区别|要不要|该不该|能不能|会不会|是不是|想不想|不能联系到|联系不上|联系不到/g,
          "",
        ),
      ) &&
      !/没(?:有)?(?:说|要求|让|被|把我)?(?:过)?(?:不要|别|拉黑|拒绝)|没有明确拒绝|解除拉黑|不想失去联系|不想断了联系/.test(
        c,
      ),
  );
}

export function resolvePlan(question: string, category: Category, ctx: InquiryContext = {}): Plan {
  const q = question.replace(/\s/g, "");
  const context = [ctx.situation, ctx.background].filter(Boolean).join("，").replace(/\s/g, "");
  const all = q + "，" + context;
  if (respectDistance(all)) return distance;
  const rejects = (pattern: RegExp) => parts(all).some((c) => denied(c, pattern));
  const stay = rejects(quit);
  const keepIncome = rejects(/裸辞|先辞(?:职)?再找|先离职再找/);
  const moveOn = rejects(/复合|挽回|和好/);
  const direct = match(q, category);
  const extra = match(context, category);
  if (moveOn && (!direct || ["复合", "关系去留", "心意", "主动联系"].includes(direct.name)))
    return find("释怀");
  if (keepIncome && !stay && (!direct || ["离职", "裸辞", "换工作"].includes(direct.name))) {
    const job = find("换工作");
    return {
      ...job,
      sub: "在职求职",
      line: "想保留收入再换工作，可以先在职投递，等岗位条件和入职时间都确认后再安排交接。",
      avoid: "把口头意向当作确定录用",
      acts: [job.acts[0], job.acts[1], "问清书面录用的条件和到岗日期，再核对交接时间。"],
    };
  }
  if (stay && (!direct || ["离职", "裸辞", "换工作"].includes(direct.name))) {
    if (/加班|减负|工作压力|工作量|工作强度/.test(all)) return find("减少加班");
    return {
      name: "留任调整",
      sub: "调整分工",
      line: "既然想留下，先找一项在原岗位就能改变的工作安排。",
      favor: "明确想改变的条件",
      avoid: "把去留当成唯一选择",
      acts: [
        "记下这周最消耗精力的一项任务。",
        "找负责人确认哪些分工可以调整。",
        "试行一周，记录变化是否有帮助。",
      ],
    };
  }
  if (direct?.name === "减少加班" && /加班[，,。]?怎么(?:拒绝|回绝|推掉)/.test(q)) return find("拒绝加班");
  if (direct?.name === "离职" && nextJob.test(all) && !stay) return find("裸辞");
  if (direct?.name === "拒绝加班" && /怎么.{0,7}(?:谈|减少)|减少加班/.test(q) && !/拒绝|回绝|推掉/.test(q))
    return find("减少加班");
  if (
    (!direct || ["关系去留", "心意", "主动联系"].includes(direct.name)) &&
    /想(?:要)?(?:放下|释怀|忘掉)/.test(all)
  )
    return find("释怀");
  if (direct?.name === "心意" && ctx.situation === "想复合" && !moveOn) return find("复合");
  if (direct?.name === "两难选择" && extra && extra.category === category) return extra;
  if (direct?.name === "接受邀请" && /拒绝|推掉|不去|不想参加/.test(q)) {
    return {
      ...direct,
      sub: "婉拒邀请",
      line: "决定婉拒时，尽早说明这次无法参加，给对方留出调整安排的时间。",
      acts: [
        "确认需要回复的对象和时间。",
        "可以说「谢谢你想到我，这次我就不参加了。」",
        "在约定时间前给出清楚的答复。",
      ],
    };
  }
  if (direct?.name === "成绩停滞" && /套题/.test(q) && /补弱|弱科/.test(q)) {
    return {
      ...direct,
      line: "先用一套限时卷找原因。同类知识点反复失分就优先补弱，单题会做却总写不完就先练整套题的时间分配。",
      acts: [
        direct.acts[0],
        "把不会做和来不及做的分数分别加总，优先练失分更多的一项。",
        "一周后再限时做一套卷，对照两类失分的变化。",
      ],
    };
  }
  if (direct?.name === "工作选择" && /加班|周末|陪家人|照顾家人/.test(all)) {
    return {
      ...direct,
      sub: "核实工时",
      line: "答复录用前，先问团队最近一个月有几个周末在加班。若和你留给生活的时间冲突，就把排班条件谈清楚再决定。",
      acts: [direct.acts[0], "写下自己每月最多能接受几次临时加班。", direct.acts[2]],
    };
  }
  if (direct) return direct;
  // 用户明确排除的目标不能通过补充信息重新进入建议。
  if (extra && !rejects(extra.pattern)) return extra;
  return clarify;
}

// 卦意解释推进的节奏，不授权跨越边界，也不预测第三方的意愿或确定结果。
const cadence: Record<string, string> = {
  宜进: "可以着手",
  宜守: "守住底线",
  宜缓: "先核实再定",
  宜改: "换个切入点",
  宜试: "先小步试行",
};
// 对常见的取舍题，把卦意落实到具体能做的那一步。边界、时机和已确认的限制优先。
const choices: Record<string, Record<string, string>> = {
  晋升: {
    宜守: "如果还说不清自己已承担哪些更高一级的职责，先核对晋升标准，把手头成果补齐再申请。",
    宜缓: "可以先问清晋升评审的时间和标准。等有一项能证明胜任新职责的成果，再正式争取。",
    宜改: "把争取晋升的谈话换个问法，先请主管指出你和下一级之间最大的差距。",
    宜试: "先争取一次代班或负责小项目的机会，用实际成果验证自己是否适合晋升后的职责。",
  },
  谈薪: {
    宜进: "若新增职责已经带来可衡量的成果，可以约主管谈加薪，带上前后对比和期望范围。",
    宜缓: "先问清下一次调薪窗口和预算何时确定，赶在预算确定前准备好成果清单。",
    宜试: "先向主管确认哪些成果能支持调薪，再决定何时提出具体金额。",
  },
  离职: {
    宜进: "可以开始为离职做准备，先了解外部机会能否解决目前的困扰，再定交接日期。",
    宜守: "暂时保留现有岗位，先看最想改变的工作条件能否在内部谈妥，再决定去留。",
    宜试: "可以先在职投递，用真实岗位的反馈判断离职是否值得。",
    宜缓: "下一步安排尚不明确时，先缓一缓离职决定，给自己定一个核对去向和交接条件的日期。",
    宜改: "先看换团队或调整职责能否解决最想离职的原因，再比较离开公司的代价。",
  },
  复合: {
    宜守: "先保持现有距离。只有双方都明确愿意、当初分开的原因也确实有变化，再考虑复合。",
    宜缓: "先给彼此一点时间。等能说清当初的问题有什么改变、双方是否都想重新开始，再谈复合。",
  },
};
// 把需要核实的条件写在日期前面，避免从卦象虚构日子。
const timing: Record<string, string> = {
  晋升: "在下一轮评审前、能举出一项代表成果时谈晋升，更容易得到具体反馈。",
  谈薪: "选在成果刚验收、下一轮薪资预算还没定下时谈，先问清调薪窗口。",
  离职: "先核对交接期、收入衔接和下一步安排，再倒推合适的离职时间。",
  裸辞: "等必要开销和最长空窗期都算清楚，再决定是否要裸辞。",
  主动联系: "只有对方愿意交流、你也能接受不回应时，再考虑联系。",
  婚姻: "等双方对共同生活的安排有了共识，再商量日期。",
};
const why: Record<string, string> = {
  犹豫: "你可能卡在选择之后要放弃什么，也可能只是缺少一条关键信息。哪一种更像上一次的情况？",
  学习动力: "分心可能和任务太大或反馈太慢有关，试着缩小任务，观察能否更快开始。",
  减少加班: "加班可能源于临时插单，也可能是最初就低估了工作量。先对照最近一周的记录。",
};
export function contextualAdvice(
  d: Reading,
  question: string,
  ctx: InquiryContext,
  domain: { situations: Record<string, string>; priorities: Record<string, string> },
) {
  const plan = resolvePlan(question, d.meta.category, ctx);
  const form = questionForm(question);
  const guarded = plan === distance || plan.name === "释怀";
  const vague = plan === clarify;
  const situation = ctx.situation?.trim() ?? "";
  const priorities = (ctx.priorities ?? []).filter((k) => Object.hasOwn(domain.priorities, k));
  const focus = priorities.join("、");
  const all = [question, situation, ctx.background].join("，");
  const family = /照顾(?:父母|孩子|家人)|陪(?:伴)?(?:父母|家人|孩子)|接送孩子/.test(all);
  const comparison = form === "比较" && plan.name !== "两难选择" && /还是|二选一/.test(question);
  const jobPair = comparison && /辞职|离职|跳槽/.test(question) && /转岗|调岗/.test(question);
  const timed = question.match(
    /这周|本周|下周|本月|这个月|下个月|明天|今天|今年|明年|[一二两三四五六七八九十\d]+(?:个)?(?:月|周|天)内/,
  )?.[0];
  const extra: string[] = [];
  const known = Object.hasOwn(domain.situations, situation);
  const priorityActs = priorities.map((k) =>
    family && k === "生活平衡" ? "把陪家人的时间先填进一周日程，再对照两种安排。" : domain.priorities[k],
  );
  let line = plan.line;
  let avoid = plan.avoid;
  if (!guarded && !vague) {
    if (form === "取舍" && "pattern" in plan) {
      line = choices[plan.name]?.[d.verdict.word] ?? line;
    }
    if (jobPair) {
      line = "离职和转岗的关键区别，是眼前的困扰能否在公司内部解决。先核实转岗能改变哪些条件。";
      extra.push("分别写下转岗和离职后仍会存在的问题。");
    } else if (comparison && plan.name !== "成绩停滞") {
      extra.push("把两个选项各自最难接受的代价并排写下来。");
    }
    if (
      family &&
      !priorities.includes("生活平衡") &&
      ["工作选择", "离职", "裸辞", "减少加班", "拒绝加班", "换工作", "转岗"].includes(plan.name)
    ) {
      extra.push("把留给家人的固定时段标出来，对照实际排班，看哪天会冲突。");
    }
    if (form === "时机" && !timing[plan.name])
      extra.push("标出有哪些条件需要先满足，给自己定一个重新判断的日期。");
    if (form === "原因") extra.push("回想最近两次发生前的情形，找出重复的诱因。");
    if (form === "结果" && plan.name !== "考试结果" && plan.name !== "心意") line = "结果还不能确定。" + line;
    if (form === "时机") line = timing[plan.name] ?? "先看条件是否具备，再定时间。" + line;
    if (form === "比较" && plan.name === "升学选择" && /工作|就业/.test(question))
      line = "先查你想做的工作是否需要更高学历。若它更看重实务经验，比较读书和直接入职各能积累哪些能力。";
    if (form === "原因") line = why[plan.name] ?? "原因还需要从具体经历中确认。" + line;
    if (focus) line += "优先看「" + focus + "」。";
    if (priorities.length === 2) avoid = "只比较「" + priorities[0] + "」，忽略「" + priorities[1] + "」";
  }
  const compatible =
    known &&
    (!question ||
      resolvePlan(situation, d.meta.category).name === plan.name ||
      (["离职", "裸辞", "换工作", "工作选择"].includes(plan.name) &&
        d.meta.category === "事业" &&
        !(plan.name === "裸辞" && situation === "已有新的工作机会")));
  const confirmed = compatible
    ? [domain.situations[situation]]
    : !question && situation
      ? ["对照你写下的处境，分开列出已确认的事实和还需核实的猜测。"]
      : [];
  const specific = plan.name === "裸辞" || plan.name === "拒绝加班" || form === "做法";
  const pool = guarded
    ? plan.acts
    : vague
      ? [...confirmed, ...priorityActs, ...plan.acts]
      : [
          ...extra,
          ...(specific || !compatible ? [plan.acts[0]] : confirmed),
          ...priorityActs,
          ...plan.acts,
          ...confirmed,
        ];
  const acts = [...new Set(pool)].slice(0, 3);
  const sub = jobPair ? "比较去留" : plan.sub;
  const rhythm = cadence[d.verdict.word] ?? "";
  const favor = plan.favor;
  const reason =
    plan === distance
      ? "尊重已表达的界限，比卦象的进退更优先。"
      : vague
        ? "缺少可以确认的具体目标，先把问题说清楚。"
        : "这次问的是「" +
          plan.name +
          "」。" +
          (timed ? "你提到的时间是" + timed + "。" : "") +
          "「" +
          d.verdict.word +
          "」在这里指" +
          rhythm +
          "，重点是" +
          favor +
          "。";
  return { line, sub, favor, avoid, acts, reason };
}
