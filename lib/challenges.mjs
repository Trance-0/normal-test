// Original, untimed examples. The linked experiments did not validate these items.
export const activities = [
  {
    id:'route', title:'把信送到邮局', short:'绕路',
    hint:'点相邻的格子，从小旗走到信封。第一封送到后，再送一封。',
    focus:'路被封住后，有没有找到另一条能走通的路？',
    limit:'地图只有 15 格，可能绝大多数人都能完成。走错或停下也可能是操作不便。',
    source:'Fakhari 等（2018）',
    url:'https://doi.org/10.1016/j.cogpsych.2017.12.002',
    method:'研究者让参与者在方格里反复试走，再随机封住最优路线。原实验要权衡走不同路线的损失，这里只需走到终点。',
  },
  {
    id:'schedule', title:'一间琴房，三个人', short:'改约',
    hint:'三个人轮流用琴房，每人半小时。点名字，把今天下午的三个时段分给他们。',
    focus:'一个人临时改了时间，能不能重新排一遍，让另外两个人也有空来？',
    limit:'也会用到阅读和排程能力。只记这一次有没有排成，不计时。',
    source:'OECD · Best Route（2024）',
    url:'https://www.oecd.org/content/dam/oecd/en/about/programmes/edu/piaac/released-items/cycle-2/PIAAC_CY2_Released_Cognitive_Items_EN.pdf#page=56',
    method:'原题里，水管爆裂，去商店的路被淹了。答题者要在原有的时间限制下重新规划行程。这里把改道换成了同伴改约。',
  },
  {
    id:'sort', title:'这张卡片放哪边？', short:'换规则',
    hint:'桌上有两张样卡。看清这轮的要求，把手里的卡片放到对应的一边。',
    focus:'分类规则从颜色换成形状后，能不能按新要求分类？',
    limit:'只看六张卡，容易受手误影响。答错可以重试。',
    source:'Zelazo 等（2014）· DCCS',
    url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC4601803/',
    method:'原实验用多轮分类和规则切换考察认知灵活性。这里把它缩短到六张卡，不比较反应速度，也不使用原测验的分数。',
  },
]
export const slots = ['14:00','14:30','15:00']
export const players = ['小满','阿哲','小林']
export function availability(changed) {
  return [[0,1],changed ? [0] : [1,2],[0,1,2]]
}
export function conflict(order, changed) {
  if (order.length !== slots.length || new Set(order).size !== slots.length) return '每人安排一次。'
  const available = availability(changed)
  const index = order.findIndex((player,i) => !available[player]?.includes(i))
  if (index < 0) return ''
  return players[order[index]] + '在 ' + slots[index] + ' 没空。'
}
export const colors = ['蓝色','橙色']
export const shapes = ['圆形','三角形']
export const cards = [[1,0],[0,1],[0,0],[0,1],[1,0],[1,1]]
export const rule = step => step < 3 ? 0 : 1
export const matches = (step, pile) => cards[step]?.[rule(step)] === pile
