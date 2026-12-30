import { rankProfiles, validateTemplate } from './matching.mjs'

// A choice on a numerical question denotes any real value in its range.
// Do not substitute midpoints, including for two copies of the same option.
function interval(question,value) {
  if (typeof value === 'number') return {min:value,max:value,minInclusive:true,maxInclusive:true}
  return question.options.find(option=>option.id===value).range
}

function scaleOf(ranges,source) {
  let min = Infinity, max = -Infinity
  for (const range of ranges) {
    if (!range) continue
    for (const endpoint of [range.min,range.max]) {
      if (endpoint === null) continue
      min = Math.min(min,endpoint)
      max = Math.max(max,endpoint)
    }
  }
  return min < max ? {source,min,max} : null
}

function column(question,profiles) {
  const numeric = question.type==='numerical'
  const values = profiles.map(({answers})=>{
    const value = Object.hasOwn(answers,question.id) ? answers[question.id] : null
    return numeric && value!=null ? interval(question,value) : value
  })
  const scale = numeric ? scaleOf([question.target,...question.options.map(o=>o.range)],'template')
    ?? scaleOf(values,'sample') : null
  return {question,values,scale}
}

function bounds(minSimilarity,maxSimilarity,minInclusive=true,maxInclusive=true) {
  return {minSimilarity,maxSimilarity,minInclusive,maxInclusive}
}

function numericalBounds(a,b,scale) {
  // When the span overflows, halve endpoints before subtraction. If only
  // the gap overflows, it already exceeds the finite span and clips to zero.
  const bounded = a.min!==null && a.max!==null && b.min!==null && b.max!==null
  const left = a.max!==null && b.min!==null && a.max<=b.min
  const right = b.max!==null && a.min!==null && b.max<=a.min
  const span = scale.max-scale.min
  const half = !Number.isFinite(span)
  const difference = (hi,lo) => half ? hi/2-lo/2 : hi-lo
  const width = difference(scale.max,scale.min)
  const similarity = gap => gap<=0 ? 1 : gap>=width ? 0 : 1-gap/width

  // Separated open ends can approach their limiting distance without ever
  // meeting it. After clipping, every distance >= the scale gives zero.
  const gap = left ? difference(b.min,a.max) : right ? difference(a.min,b.max) : 0
  const nearest = left ? a.maxInclusive && b.minInclusive :
    right ? b.maxInclusive && a.minInclusive : true
  const high = similarity(gap)
  const highIncluded = nearest || gap>=width
  if (!bounded) return bounds(0,high,true,highIncluded)

  const first = difference(a.max,b.min)
  const second = difference(b.max,a.min)
  const far = Math.max(first,second)
  const farthest = (first===far && a.maxInclusive && b.minInclusive) ||
    (second===far && b.maxInclusive && a.minInclusive)
  return bounds(similarity(far),high,farthest || far>width,highIncluded)
}

function compare({question,values,scale},i,j) {
  const a = values[i], b = values[j]
  const reason = a==null || b==null ? 'missing' :
    question.type==='numerical' && !scale ? 'no-scale' : null
  const range = reason ? bounds(0,1) : scale ? numericalBounds(a,b,scale) :
    a===b ? bounds(1,1) : bounds(0,0)
  return {id:question.id,reason,scale,...range}
}

// Local, exhaustive k-nearest search. Template eligibility and hard-condition
// scores never enter the distance. Missing comparisons retain their full
// uncertainty in the denominator instead of making a short profile look exact.
export function nearestProfiles(template,profiles,index,k=5) {
  const model = validateTemplate(template)
  // Reuse the batch validator, including its size and own-property checks.
  // Keep input order here, since names can coincide and eligibility can vary.
  rankProfiles(model,profiles)
  if (!Number.isSafeInteger(index) || index<0 || index>=profiles.length)
    throw new Error('请选择列表中已有的一份资料作为参照。')
  if (!Number.isSafeInteger(k) || k<=0) throw new Error('查找数量应为正整数。')
  const questions = model.questions.filter(q=>q.weight>0)
  if (!questions.length || profiles.length===1) return []
  const columns = questions.map(q=>column(q,profiles))
  // Normalize before multiplication to keep subnormal positive weights usable.
  const largest = Math.max(...questions.map(q=>q.weight))
  const weights = questions.map(q=>q.weight/largest)
  const total = weights.reduce((sum,w)=>sum+w,0)
  const result = []
  for (let j=0;j<profiles.length;j++) {
    if (j===index) continue
    const rows = columns.map(c=>compare(c,index,j))
    let compared = 0, known = 0, low = 0, high = 0
    for (const [i,row] of rows.entries()) {
      const w = weights[i]
      if (!row.reason) { compared++; known+=w }
      low += row.minSimilarity*w
      high += row.maxSimilarity*w
    }
    if (compared===0) continue
    result.push({
      index:j,name:profiles[j].name.trim(),compared,coverage:known/total,rows,
      ...bounds(low/total,high/total,rows.every(r=>r.minInclusive),rows.every(r=>r.maxInclusive)),
    })
  }
  return result.sort((a,b)=>b.minSimilarity-a.minSimilarity ||
    b.coverage-a.coverage || a.index-b.index).slice(0,k)
}
