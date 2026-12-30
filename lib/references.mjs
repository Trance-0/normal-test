// These are neighboring measures, not prevalence estimates for the questions.
const pewLearning = 'https://www.pewresearch.org/internet/2016/03/22/three-quarters-of-adults-have-done-a-personal-learning-activity-in-the-past-year/'
// Only comparable behaviours enter the initial demonstration. A local sample
// supersedes this choice as soon as the API publishes that question.
const optional = (percent, source, detail, url) => ({ rate: percent / 100, source, detail, url, enabled: false })
const initial = (...args) => ({ ...optional(...args), enabled: true })
const piaac = 'https://www.oecd.org/en/publications/do-adults-have-the-skills-they-need-to-thrive-in-a-changing-world_b263dc5d-en/full-report/literacy-numeracy-and-adaptive-problem-solving-among-adults-in-2023_10f6782f.html'
export const references = {
  education: initial(63.6, '美国社区调查，2022，图 7', '美国 25 岁及以上人口中，读过部分大学课程或获副学士学位的占 27.9%，本科及以上占 35.7%，合计约 63.6%。调查按受教育程度统计，本题也接受旁听或公开课完成一个单元的经历。', 'https://www2.census.gov/library/publications/2024/demo/acsbr-019.pdf#page=9'),
  correct: optional(51, 'Cohn 等，2019', '在 40 国失物实验中，钱包内有少量现金时，51% 的收件人联系了失主。归还失物和澄清他人对自己贡献的误会是两种不同的行为。', 'https://www.science.org/doi/10.1126/science.aau8712'),
  hobby: optional(58, 'Pew，2016', '58% 的美国成年人在过去一年读过实用指南、杂志等出版物，了解自己感兴趣的事。这些人也计入了好奇心的参照数据。阅读并不意味着动手调整过做法。', pewLearning),
  curiosity: initial(74, 'Pew，2016', '74% 的美国成年人在过去一年为个人兴趣做过至少一项学习活动。统计包含阅读、参加讲座和课程等多种活动。', pewLearning),
  value: optional(44, '英国社区生活调查，2023/24', '英格兰 16 岁以上居民中，44% 在过去一年至少一次无偿帮助过亲属以外的人。本题还包括有偿工作和家庭内的帮助。', 'https://www.gov.uk/government/statistics/community-life-survey-202324-annual-publication/community-life-survey-202324-volunteering-and-charitable-giving'),
  trust: optional(94, '英国社区生活调查，2023/24', '英格兰 16 岁以上居民中，94% 认同自己在需要帮助时可以找到人支持。原调查没有要求对方明确接受重要托付。', 'https://www.gov.uk/government/statistics/community-life-survey-202324-annual-publication/community-life-survey-202324-loneliness-and-support-networks--2'),
  group: optional(61, '英国社区生活调查，2023/24', '英格兰 16 岁以上居民中，61% 对居住的街区有较强归属感。这是本人的感受，和收到邀请不同。', 'https://www.gov.uk/government/statistics/community-life-survey-202324-annual-publication/community-life-survey-202324-neighbourhood-and-community'),
  contact: optional(44, 'Pew，2010', '44% 的美国成年人在过去一年通过电话、信件或面谈联系过政府部门或官员。这样的事务沟通只是主动联系陌生人的一种方式。', 'https://www.pewresearch.org/internet/2010/04/27/government-online/'),
  open: optional(57, 'Pew，2015', '57% 的美国 13 至 17 岁青少年在网上交过新朋友。样本没有成年人，网上交友也不同于和圈子里的新人交流。', 'https://www.pewresearch.org/internet/2015/08/06/teens-technology-and-friendships/'),
  decision: optional(82, 'Pew，2016', '82% 的美国成年人说自己首次购买某件商品时至少有时会参考网上评论。原调查没有考查是否比较过失败案例。', 'https://www.pewresearch.org/internet/2016/12/19/online-reviews/'),
  odds: optional(24, 'McDowell 与 Jacobs，2017', '多项贝叶斯推理研究汇总发现，直接给出各组人数时，约 24% 的受试者答对。本题还给了百分比、选项和例题，四选一随机猜对的概率就有 25%。', 'https://doi.org/10.1037/bul0000126'),
  cost: optional(75, 'OECD 成人技能调查，2023', '参与调查的 OECD 国家和地区中，16 至 65 岁人群数学能力达到二级及以上的比例平均约为 75%。二级涉及多步计算、比例和平均值，不直接测量本题答对率。', piaac),
  route: optional(71, 'OECD 成人技能调查，2023', '参与调查的 OECD 国家和地区中，16 至 65 岁人群适应性问题解决能力达到二级及以上的比例平均约为 71%。二级要求应对明确的单一变化，考查范围比送信更广。', piaac),
  coping: initial(81, '美国心理学会，2013', '在美国成年人调查中，19% 表示从不采取措施应对压力。这里取剩余的 81% 作为参照，未衡量调节效果。', 'https://www.apa.org/news/press/releases/stress/2013/stress-report.pdf#page=37'),
}
