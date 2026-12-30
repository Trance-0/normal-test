import { papers } from './papers.mjs'

// Every external measure differs from this questionnaire in its population,
// opportunity set or task. "enabled" only controls the opening demonstration.
const proxy = (rate, denominator, detail, source, url, enabled = false) =>
  ({ kind: 'proxy', rate, denominator, detail, source, url, enabled })

const learning = 'https://www.pewresearch.org/internet/2016/03/22/three-quarters-of-adults-have-done-a-personal-learning-activity-in-the-past-year/'
const community = 'https://www.gov.uk/government/statistics/community-life-survey-202324-annual-publication/community-life-survey-202324-'
const england = '英格兰 16 岁及以上居民'
const cls = '英国社区生活调查，2023/24'

// Keep the original surveys available when the example uses a closer task.
// Don't substitute a mean across countries or an effect size for a proportion.
export const surveyReferences = {
  education: proxy(.636, '美国 25 岁及以上居民',
    '美国 25 岁及以上居民中，读过部分大学课程或取得副学士学位的占 27.9%，本科及以上占 35.7%，合计约 63.6%。调查按学历统计，本题也接受旁听或公开课。',
    '美国社区调查，2022，图 7', 'https://www2.census.gov/library/publications/2024/demo/acsbr-019.pdf#page=9', true),
  correct: proxy(.51, '40 国失物实验中收到少量现金钱包的工作人员',
    '在 40 国的失物实验中，收到装有少量现金的钱包后，51% 的工作人员在 100 天内发邮件联系失主。本题问的是有人把别人的功劳算给你时，你有没有主动澄清。',
    'Cohn 等，2019，图 1', 'https://davetannenbaum.github.io/documents/Cohn2019.pdf'),
  hobby: proxy(.58, '美国成年人',
    '58% 的美国成年人在过去一年读过指南、杂志等出版物，了解感兴趣的事。这些人也计入了好奇心的参照数据。调查没有问读完后有没有动手尝试。',
    'Pew，2016', learning),
  curiosity: proxy(.74, '美国成年人',
    '74% 的美国成年人在过去一年为个人兴趣做过至少一项学习活动，包括阅读、听讲座或上课。调查没有问最近一次产生疑问时做了什么。',
    'Pew，2016', learning, true),
  value: proxy(.44, england,
    '英格兰 16 岁及以上居民中，44% 在过去一年至少一次无偿帮助过亲属以外的人。本题还包括有偿工作和家庭内的帮助。',
    cls, community + 'volunteering-and-charitable-giving'),
  trust: proxy(.94, england,
    '英格兰 16 岁及以上居民中，94% 认为自己需要帮助时能找到人支持。调查没有问对方是否愿意接手重要事务。',
    cls, community + 'loneliness-and-support-networks--2'),
  group: proxy(.61, england,
    '英格兰 16 岁及以上居民中，61% 对所住街区有较强归属感。这项调查只问本人的感受，没有记录别人发出的邀请。',
    cls, community + 'neighbourhood-and-community'),
  contact: proxy(.44, '美国成年人',
    '44% 的美国成年人在过去一年通过电话、信件或面谈联系过政府部门或官员。本题还包括通过朋友介绍认识新的人。',
    'Pew，2010', 'https://www.pewresearch.org/internet/2010/04/27/government-online/'),
  open: proxy(.57, '美国 13 至 17 岁青少年',
    '57% 的美国 13 至 17 岁青少年在网上交过新朋友。样本没有成年人，本题也没有要求交上朋友。',
    'Pew，2015', 'https://www.pewresearch.org/internet/2015/08/06/teens-technology-and-friendships/'),
  decision: proxy(.82, '美国成年人',
    '82% 的美国成年人说，首次购买某件商品时至少有时会参考网上评论。调查没有问是否核对过失败案例。',
    'Pew，2016', 'https://www.pewresearch.org/internet/2016/12/19/online-reviews/'),
  coping: proxy(.81, '参加 2013 年压力调查的 1,950 名美国成年人，按人口加权',
    '1,950 名美国成年人的调查结果按人口加权后，19% 表示从不采取措施应对压力。取其余的 81% 作为参照。调查没有问最近一次遇到小挫折时怎么做。',
    '美国心理学会，2013 年调查', 'https://www.apa.org/news/press/releases/stress/2013/stress-report.pdf#page=37', true),
}

function study(id, denominator, difference) {
  const paper = papers[id].find(p => p.benchmark)
  const { rate, label } = paper.benchmark
  const percent = (rate * 100).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  return proxy(rate, denominator, denominator + '中，' + percent + '% ' + label + '。' + difference,
    paper.authors + '，' + paper.year + '，' + paper.locator, paper.evidence)
}

export const references = {
  ...surveyReferences,
  correct: study('correct', '捷克两家餐厅收到多余找零的 219 名顾客',
    '本题问的是有没有主动澄清功劳归属。'),
  solve: study('solve', '为企业研发难题提交解法的 993 人',
    '日常帮人解决问题不一定需要胜过其他方案。'),
  trust: study('trust', '2021 年美国调查的 1,854 名成年人',
    '这是按美国人口加权的结果。调查没有确认对方是否答应接手。'),
  group: study('group', '1,698 名中学一年级学生',
    '受访者都是学生，互选玩伴和活动后再次相邀的情境不同。'),
  open: study('open', '伦敦通勤实验里被要求与陌生人聊天的 127 名乘客',
    '实验有明确的交谈要求，本题问的是平时如何回应新面孔。'),
  decision: study('decision', '比较两套音响时未获差价提示、列举利弊的耶鲁学生',
    '实验没有考查失败案例或可承受的风险。'),
  blindspot: study('blindspot', '猜数列规律时未获提示的 60 人',
    '实验考查是否找到规律，本题只问有没有动手查证。'),
  odds: study('odds', '培训前做题的 577 名医学生',
    '本题提供例题和四个选项。'),
  cost: study('cost', '英国实验里看到玩家平均返还率说明的受试者',
    '本题要求算出扣除成本后的平均净收益。'),
}
