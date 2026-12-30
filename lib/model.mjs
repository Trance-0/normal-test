// Each choice describes an event. Missing opportunities and skipped items stay unknown.
const record = (label, detail) => ({ label, detail, status: 'record' })
const discuss = (label, detail) => ({ label, detail, status: 'discuss' })
const unknown = (label, detail = '这次没有足够的经历可以参考。') => ({ label, detail, status: 'unknown' })
const correct = (label, detail) => ({ label, detail, status: 'observed' })

// Version 1 recorded a game and an optional note. Never reinterpret either as a new selection.
export const legacyRoute = {
  id: 'route', name: '调整策略', type: 'route', title: '把信送到邮局',
  hint: '从起点出发，点相邻的格子铺路。第二轮会有一段路封闭。可以撤回、重试或跳过，不限时间。',
}
const legacyReflection = {
  id:'setback', name:'计划落空', type:'reflection', title:'选一件没做成的小事，你后来实际做了什么？',
  hint:'这是一道自愿回顾题，比如一道没做好的菜。只描述后续行动，无需交代事情本身。没有类似经历就跳过。',
  options: [],
}
// Only v2 archives had this unscored multiple-choice question.
const reflectionV2 = {
  id: 'setback', name: '再试一次', title: '上次有件小事没做成，后来呢？',
  hint: '比如头一回烤饼干，烤焦了。想想最近半年碰到的一件小事。重试过好几次，就选第一次重试时的做法。',
  type: 'reflection',
  options: [
    '换了个做法，又试了一次',
    '照原来的做法又试了一次',
    '想了想，决定不再做了',
    '还想再试，一直没机会',
    '没碰到过，或记不清了',
  ].map(label => ({ label, status: 'unscored' })),
}
export const archiveVersion = 3

// The original wording and option positions belong to earlier archives.
const previousQuestions = [
  {
    id: 'curiosity', name: '好奇心', title: '最近一次，一个无关紧要的问题让你追到了哪一步？',
    hint: '比如走在街上突然想知道，为什么人行道的地砖会有好几种纹路。回想你自己碰到的一个问题。',
    options: [
      record('我找资料、请教别人，或自己试了一下', '你曾为了弄明白一件事，主动找过答案。'),
      record('我找到了不同解释，又去查了它们的依据', '你追问了不同说法各自的依据。'),
      discuss('想了想就过去了', '后来有什么问题让你愿意多花一点时间？'),
      unknown('暂时想不起具体的例子'),
    ], note: '写下那个让你停了一下的问题。'
  },
  {
    id: 'solve', name: '自主解决问题', title: '上次别人试了几次都没解决，你帮上忙了吗？',
    hint: '先想近三个月，想不到可回顾一年。比如帮邻居找出漏水点，或用 AI 排查报错。重点是没人指定工具，也没人提示你用这个办法。',
    options: [
      record('我自己想了个办法，动手解决后和对方核实了', '你独立选择了方法，并和对方确认问题已经解决。'),
      record('我自己想了个办法，对方照着做后确认解决了', '对方用你独立想出的办法解决了问题。'),
      discuss('我只试了别人建议的办法，或最后没能解决', '当时试过哪些办法？还有什么地方没弄清？'),
      unknown('没遇到、只能照流程做，或还不知道结果'),
    ], note: '对方原本卡在哪里？你怎么选的办法，又怎样确认有效？',
  },
  {
    id: 'open', name: '社交开放性', title: '朋友圈里来了一个新面孔，上一次你做了什么？',
    hint: '挑一次有选择余地的场合回忆。后来有没有成为朋友都可以。',
    options: [
      record('主动打了招呼，或邀请对方加入', '你曾主动欢迎新人。'),
      record('别人介绍或邀请时，我和对方有了交流', '你接受过与新朋友交流的机会。'),
      discuss('有过好几次机会，我都选择了只和旧朋友来往', '在什么环境里，你会愿意让新朋友加入？'),
      unknown('没遇到合适的机会，或当时不方便交流'),
    ],
  },
  {
    id: 'decision', name: '日常判断', title: '上次做一个代价不小的决定，你核对过什么？',
    hint: '比如报一门长期课程、加入一个项目或搬家。选实际做过、最能说明判断依据的一项。',
    options: [
      record('找过失败的案例，或对比了参与和未参与的结果', '你在实际决定中检查过成功案例之外的信息。'),
      record('算过不同结果的得失、发生概率和自己能承受的损失', '你在现实决策中考虑了概率和可承受的损失。'),
      discuss('主要看了几个成功的例子或熟人的推荐', '这些例子之外，还有哪些人没有被看见？'),
      unknown('想不起来，或最近没遇到类似的决定'),
    ], note: '哪一条信息改变了你的决定？',
  },
  {
    id: 'coping', name: '情绪调节', title: '最近一次心里不太好受，后来你做了什么？',
    hint: '选一件现在想起来很轻松的小事就够了。不需要回忆创伤，也不用说明原因或恢复了多久。',
    options: [
      record('调整日程给自己留了时间，或找人聊了聊', '你为自己安排了休息，或主动寻求了支持。'),
      record('试过运动、转移注意力或其他调节方式', '你实际尝试了调节方法，见效快慢不计入结果。'),
      discuss('当时照常忙下去，没有尝试调节', '当时有什么事让你决定先照常忙下去？'),
      unknown('没有合适的经历，或暂时不想谈这个'),
    ],
  },
]
export const previousTopics = { inquiry:'curiosity', improve:'solve', welcome:'open', judgment:'decision', regulate:'coping' }
function previousQuestion(q) {
  return previousQuestions.find(item=>item.id===previousTopics[q.id]) || q
}

export const questions = [
  {
    id: 'correct', name: '主动纠错', title: '“这家店挑得真好，下次还得你来选！”',
    hint: '聚完餐，大家都夸你会挑店。其实店是另一个朋友选的，你只订了位子。过去一年里，最近一次碰上类似的事，你怎么做的？',
    options: [
      record('我主动说了是谁选的', '没等别人问，你就说出了谁出的主意。'),
      discuss('有人问起，我才说是谁选的', '你记得当时是谁问起这件事的吗？'),
      discuss('我一直没提是谁选的', '后来大家知道是谁出的主意了吗？'),
      unknown('没遇到过类似的事，或记不清了'),
    ], note: '当时别人怎么说的？你怎么回的？',
  },
  {
    id: 'hobby', name: '自主探索', title: '最近半年，你为一个爱好做过什么新尝试？',
    hint: '想一件即使没有观众、报酬或考核，你也乐意做的事。试过一次新做法也算。',
    options: [
      record('我为自己定了新玩法，试过再调整', '你给自己的兴趣设了目标，也动手改过方法。'),
      record('我把以前学过的东西用到了新爱好里', '你把不同兴趣里的经验串了起来。'),
      discuss('主要是享受现成的内容，没怎么改过', '哪一次你特别想弄清它背后的原理？'),
      unknown('最近暂停了，或还没找到这样的爱好', '最近的空档不能代表过去的积累。'),
    ], note: '比如换了哪种做法？后来保留了什么？',
  },
  {
    id: 'inquiry', name: '好奇心', title: '上次碰到一件让你好奇的事，你先做了什么？',
    hint: '比如散步时发现，有段路上的树只在一侧长了青苔。想想最近一次你自己想弄明白的事。做过好几件，就选最先做的那件。',
    options: [
      record('我先翻书或上网找了找', '你先去查了已有的解释。'),
      record('我先找了个可能懂的人问了问', '你先去听了别人的解释。'),
      record('我先仔细看了看，或动手试了一下', '你先从眼前能观察到的现象入手。'),
      discuss('当时有点好奇，后来就放下了', '这次你没有继续追问。'),
      unknown('最近想不起这样的事'),
    ],
  },
  {
    id: 'education', name: '大学课程经历', title: '你跟着大学开设的课程学到过哪一步？',
    hint: '回想一门课，比如统计学或艺术史。按课程安排学完一个单元就算，旁听和线上公开课也可以。无需写学校或学历。',
    options: [
      record('正式修读过，至少学完了一个单元', '你在修读的大学课程里学完了至少一个单元。'),
      record('旁听或上公开课时，至少学完了一个单元', '你通过旁听或公开课学完了至少一个单元。'),
      discuss('没有上过，或只听过零散片段', '你通过哪些其他途径系统学过一门知识？'),
      unknown('记不清，或不确定算不算大学课程'),
    ], note: '这门课里，你学过哪个单元？',
  },
  {
    id: 'improve', name: '改进做法', title: '上一次，你是怎么把自己的活儿做得更好的？',
    hint: '想想过去一年里，没人教你该怎么改，你自己发现有办法省事或少出错的那一次。比如每周对账，你可以在原表里加一道核对，也可以改用脚本。用 AI 也算。',
    options: [
      record('我改了原来的一两个步骤，对比过，确实有用', '你保留了原来的做法，改了其中几步，再和以前的结果做了比较。'),
      record('我换了种做法，对比过，确实有用', '你换了一种方法，和以前的结果比过，确实有改善。'),
      discuss('当时可以自己改，我还是沿用了老办法', '这次你沿用了原来的做法。'),
      unknown('我试着改了，暂时看不出有没有用', '你动手试过，效果还不确定。'),
      unknown('没遇到，或当时只能按规定做'),
    ],
  },
  {
    id: 'value', name: '成果共享', title: '过去一年，谁实际用过你的技能或成果？',
    hint: '付费服务、日常工作、分享经验都算。不比较收入，也不要求无偿付出。',
    options: [
      record('有人雇我做这项工作，或为成果付费', '有人通过工作或购买服务采用了你的技能。'),
      record('有人用过我的作品、经验，或请我帮忙解决过问题', '你分享的技能或成果给别人带来了实际帮助。'),
      discuss('有过方便分享的机会，我选择了只留给自己', '当时有哪些原因让你决定把成果留给自己？'),
      unknown('暂时没有机会，或还不知道有没有人使用'),
    ], note: '对方用它完成了什么？',
  },
  {
    id: 'trust', name: '深度连接', title: '有需要托付重要事务时，你和那个人有过哪些实际交流？',
    hint: '可以是家人、伴侣或朋友。只需回忆双方的行动，无需写下姓名、隐私或具体委托。',
    options: [
      record('谈过重要的安排，对方明确愿意接手', '你们谈过重要托付，也得到了对方的确认。'),
      record('以前有过重要托付，对方确实接手过', '你们之间有过承担重要事务的经历。'),
      discuss('我问过能想到的人，当时都没法接手', '当时缺少哪些条件，让托付没能落实？'),
      unknown('没确认过、没遇到合适机会，或不方便回答'),
    ],
  },
  {
    id: 'group', name: '群体接纳', title: '在你觉得自在的圈子里，最近一次活动之后呢？',
    hint: '可以是线上组队、读书会、运动或共同创作。想想过去一年，没有人规定大家必须再见。',
    options: [
      record('有人再邀我参加，或自愿来了我组织的下一次活动', '之前的伙伴愿意再次与你一起活动。'),
      record('有人私下继续联系，或明确说喜欢和我相处', '有人主动表达了对这段相处的认可。'),
      discuss('伙伴明确告诉我，不想再和我一起活动', '他们当时提到了什么原因？'),
      unknown('没参加过，或没有观察到这些信号'),
    ],
  },
  {
    id: 'contact', name: '建立联系', title: '熟人解决不了一个问题时，你最近一次找到了谁？',
    hint: '回想一次真实沟通。联系窗口工作人员、给陌生作者留言，或通过朋友认识新的人都算。对方没能帮上忙也没关系。',
    options: [
      record('自己找到了工作人员或陌生人，直接说明了来意', '你主动找到了可以请教的人并沟通。'),
      record('通过朋友介绍，直接联系了以前不认识的人', '你通过已有关系与新的人建立了联系。'),
      discuss('确实需要联系，也有联系方式，但我一直没开口', '当时有什么让你难以开始这次沟通？'),
      unknown('没有需要、没找到联系渠道，或想不起具体经历'),
    ], note: '你是怎么找到对方的？',
  },
  {
    id: 'welcome', name: '接纳新人', title: '上次一群熟人里来了个新面孔，你先做了什么？',
    hint: '比如球友带了个朋友来，或群里来了个新人。回想一次你有空搭话的场合，选最先发生的那件事。',
    options: [
      record('我先和对方单独聊了几句', '你先和新人有了单独的交流。'),
      record('我先把对方介绍给大家，或邀对方一起玩', '你先帮新人加入了大家的活动。'),
      record('对方或朋友先开口，我接着聊了起来', '别人起了头，你回应了对方。'),
      discuss('那次我只和原来认识的人聊了', '那一次，你和新人没有直接交流。'),
      unknown('没碰上，或当时不方便搭话'),
    ],
  },
  {
    id: 'judgment', name: '日常判断', title: '上次做一个代价不小的决定，你先核对了什么？',
    hint: '比如想报一门很贵的课，招生页上全是学成转行的故事。回想你自己的决定，选最先核对的一项。',
    options: [
      record('我先查了总共有多少人试过，多少人做成了', '你先弄清了成功的例子占多大比例。'),
      record('我先找了没做成的例子，看他们卡在哪儿', '你先去了解了失败的原因。'),
      record('我先算了最坏会损失多少，自己能不能承受', '你先估算了自己能承受的损失。'),
      discuss('我没再核对，就凭当时听到的说法做了决定', '这次你直接采用了已有的说法。'),
      unknown('没做过类似的决定，或记不清了'),
    ],
  },
  {
    id: 'blindspot', name: '检验假设', title: '上次结果出乎意料，你后来查了什么？',
    hint: '比如烤面包时，你一开始就知道自己拿不准发酵时间，却没想到烤箱显示的温度也可能不准。后来你拿温度计测了一次。',
    options: [
      record('发现了起初完全没想到的因素，动手查证了', '你发现原先漏掉了一个可能性，并查证了它。结论有没有变都算。'),
      discuss('想到了新的可能，但没去核实', '用什么办法能看出这个新因素有没有影响？'),
      discuss('只查了起初就知道自己拿不准的地方', '除了当时列出的问题，有哪些事你一直默认是真的？'),
      unknown('没遇到类似情况，或想不起具体例子'),
    ], note: '什么是你本来就拿不准的？后来又发现了什么，怎么查的？',
  },
  {
    id: 'odds', name: '条件概率', type: 'math', title: '被标为广告的邮件，有多少真是广告？',
    hint: '收件箱里有 100 封广告和 900 封普通邮件。过滤器标出了 90% 的广告，也误标了 10% 的普通邮件。从被标出的邮件里随机挑一封。',
    lesson: '先数出所有被标记的对象。比如 20 件次品中标出 15 件，80 件合格品中误标 5 件。被标出的次品占比 = 15 ÷ (15 + 5) = 75%。',
    explanation: '标出的广告有 90 封，误标的普通邮件也有 90 封。90 ÷ (90 + 90) = 50%。',
    options: ['10%', '50%', '90%', '信息不足'].map((label, i) => i === 1 ? correct(label, '你选中了正确比例。') : discuss(label, '可以再看看被标出的邮件由哪些部分组成。')),
  },
  {
    id: 'cost', name: '风险与期望', type: 'math', title: '玩很多次，平均每次会赚还是会亏？',
    hint: '抽一次付 10 元。每次独立，有 10% 的机会拿回 80 元，其他时候拿回 0 元。请把成本算进去。',
    lesson: '每种结果的金额乘上它的概率，再相加，得到平均返还。比如一半机会拿回 6 元，一半拿回 0 元，平均返还 3 元。再减去参加费用，就是平均净收益。',
    explanation: '平均返还 80 × 10% = 8 元。扣掉每次的 10 元成本，平均净收益为 −2 元。单次结果仍然不确定。',
    options: ['赚 8 元', '不赚不亏', '亏 2 元', '每次结果随机，无法计算平均值'].map((label, i) => i === 2 ? correct(label, '你选中了扣除成本后的平均净收益。') : discuss(label, '可以再对照一下平均返还和每次的成本。')),
  },
  {
    id: 'regulate', name: '情绪调节', title: '上次心里有点烦，你先做了什么？',
    hint: '想一件现在回想起来很轻松的小事。比如出门刚好错过了车。选当时为了让自己好受些，最先做的那件事。',
    options: [
      record('我先让自己缓一缓，比如去走走、歇一会儿', '你先给自己留了点缓冲的时间。'),
      record('我先找了个人说说这件事', '你先找了一个人聊聊。'),
      record('我先去处理让我心烦的事，比如另找一条路线', '你先试着改变让自己心烦的处境。'),
      discuss('我照常做手上的事，没特意去调节', '这次你继续做了手头的事。'),
      unknown('想不起来，或暂时不想回答'),
    ],
  },
  {
    id: 'boundary', name: '关系边界', title: '上一次需要陪伴，但朋友说没空，后来呢？',
    hint: '只回忆具体行动。想不起或不愿回忆时可以直接跳过。',
    options: [
      record('我让对方先忙，另外安排了自己的时间', '你接受了对方当时无法陪伴。'),
      record('我们另约时间，或我找了其他支持', '你调整了安排，也尊重了对方的选择。'),
      record('当时说了重话，之后道歉，并在类似场合改了做法', '你提到了具体的修复行动和后续改变。'),
      discuss('类似的事发生过几次，我都要求对方放下手头的事', '如果对方确实抽不开身，你们怎样协商彼此的需要？'),
    ],
  },
  {
    id:'promise', name:'及时告知', title:'上次答应别人的事赶不上了，你什么时候说的？',
    hint:'比如答应周五把照片发给朋友，周四晚上就知道来不及了。想想过去一年里，最近一次你提前知道赶不上，也能联系到对方的情况。',
    options:[
      record('还没到约定的时间，我就主动说了', '你提前说了，对方还有时间另做安排。'),
      discuss('过了约定的时间，我才主动说', '你主动联系了对方，那时已经过了约定的时间。'),
      discuss('对方问起，我才说', '对方先来问，你才提到赶不上。'),
      discuss('我一直没说', '这次你没有告诉对方。'),
      unknown('没有这样的经历，或记不清了'),
    ],
  },
  {
    id:'repair', name:'事后补救', title:'这次耽误了事，多出来的活儿最后谁做了？',
    hint:'还是刚才那件事。比如照片没发过去，朋友得临时找别的图来做海报。只算实际做过的事。',
    options:[
      record('我把多出来的事做完了', '你承担了这次额外的工作。'),
      record('我们商量着分了工，我做完了自己那份', '你们商量了分工，你也完成了自己的部分。'),
      discuss('我能帮上忙，但最后都是别人做的', '当时有机会帮忙，额外的工作由其他人完成。'),
      unknown('没多出什么事，不用补救'),
      unknown('我插不上手，或还不知道结果'),
    ],
  },
]

export function activeQuestions(answers = {}) {
  const promise = answers.promise?.choice
  return Number.isInteger(promise) && promise >= 0 && promise < 4 ? questions : questions.filter(q => q.id !== 'repair')
}

export function reportQuestions(answers, version = archiveVersion) {
  if (version === 1) {
    return [...questions.map(previousQuestion).filter(q => !['promise','repair'].includes(q.id)), legacyRoute, legacyReflection]
  }
  const list = activeQuestions(answers)
  if (version === 2) return list.map(previousQuestion).flatMap(q => q.id === 'promise' ? [reflectionV2, q] : [q])
  // Early local v3 previews still used some original items.
  return list.map(q=>Object.hasOwn(previousTopics,q.id) && answers?.[previousTopics[q.id]] && !answers[q.id] ? previousQuestion(q) : q)
}

export function report(answers, list = questions) {
  return list.map(q => {
    const a = answers[q.id]
    const item = { id: q.id, name: q.name, type: q.type }
    if (!q.type && a?.note?.trim() && Object.hasOwn(a, 'essayOutcome')) {
      if (a.essayOutcome === 1) return { ...item, ...record('', '你核对过这段经历，符合这一项。') }
      if (a.essayOutcome === 0) return { ...item, ...discuss('', '这次经历没有符合这一项。还有其他例子吗？') }
      return { ...item, ...unknown('', '你还不确定这段经历是否符合。') }
    }
    if (q.type === 'reflection') {
      const chosen = q.options[a?.choice]
      return chosen ? { ...item, status: 'unscored', detail:chosen.label } :
        { ...item, status: 'private', detail: '仅供本人回顾，不参与判断。' }
    }
    if (q.type === 'route' && a?.completed)
      return { ...item, status: 'observed', detail: '道路封闭后，你在新条件下再次抵达了邮局。只记录本次表现。' }
    if (q.type === 'route' && a?.attempted)
      return { ...item, ...discuss('', '你试了另一条路，这次没有走到终点。') }
    const option = q.options?.[a?.choice]
    if (!option) return { ...item, ...unknown('', '已跳过，暂不判断。') }
    return { ...item, ...option, detail: option.detail + (q.explanation ? ' ' + q.explanation : '') }
  })
}

export function shareSummary(entries) {
  // Only use fixed dimension names. Free text and sensitive entries stay local.
  const personal = new Set(['education', 'trust', 'coping', 'regulate', 'boundary', 'setback', 'promise', 'repair'])
  const names = status => entries.filter(entry =>
    entry.status === status && !personal.has(entry.id)).map(entry => entry.name).join('、')
  return [ ['经历回顾', names('record')], ['现场完成', names('observed')] ]
    .filter(([, topics]) => topics)
    .map(([label, topics]) => label + ' · ' + topics)
}
