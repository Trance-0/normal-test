// A template is data only. Never evaluate user expressions or merge input into
// an existing object. Rebuild each record from its known, own data properties.
const forbidden = new Set([...Object.getOwnPropertyNames(Object.prototype),'prototype'])
const identifier = /^[A-Za-z0-9_\p{Script=Han}.-]+$/u
const invalid = message => { throw new Error(message) }

function object(input, allowed, label) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      ![Object.prototype,null].includes(Object.getPrototypeOf(input))) invalid(label+'应为对象。')
  const result = Object.create(null)
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string' || !allowed.includes(key)) invalid(label+'含有不支持的字段。')
    const descriptor = Object.getOwnPropertyDescriptor(input,key)
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor,'value')) invalid(label+'只能填写普通数据。')
    result[key] = descriptor.value
  }
  return result
}

function list(input, min, max, label) {
  if (!Array.isArray(input) || input.length < min || input.length > max)
    invalid(label+'应有 '+min+' 到 '+max+' 项。')
  if (Reflect.ownKeys(input).length !== input.length+1) invalid(label+'有缺项或额外字段。')
  return Array.from({length:input.length}, (_,i) => {
    const item = Object.getOwnPropertyDescriptor(input,i)
    if (!item?.enumerable || !Object.hasOwn(item,'value')) invalid(label+'应逐项填写。')
    return item.value
  })
}

function text(value,max,label,optional = false) {
  if (typeof value !== 'string' || value.length > max || (!optional && !value.trim()) ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value))
    invalid(label+'应为'+(optional?'':'非空')+'文字，最多 '+max+' 个字符。')
  return value.trim()
}

function idOf(value,label) {
  if (typeof value !== 'string' || value.length > 64 || !identifier.test(value) ||
      value.split('.').some(part=>!part || forbidden.has(part)))
    invalid(label+'的标识无效。请使用 1 到 64 位汉字、英文字母、数字、下划线、短横线或点，避开保留名称。')
  return value
}

function unique(value,seen,label) {
  const id = idOf(value,label)
  if (seen.has(id)) invalid(label+'的标识重复了。')
  seen.add(id)
  return id
}

function rangeOf(input,label,target = false) {
  const r = object(input,['min','max','minInclusive','maxInclusive'],label)
  for (const key of ['min','max']) {
    if (Object.hasOwn(r,key) && r[key] !== null && !Number.isFinite(r[key]))
      invalid(label+'的上下限请填写有限数字，或用 null 表示不限。')
    const flag = key+'Inclusive'
    if (Object.hasOwn(r,flag) && typeof r[flag] !== 'boolean')
      invalid(label+'是否包含边界只能填写 true 或 false。')
  }
  const min = r.min ?? null, max = r.max ?? null
  const minInclusive = min !== null && (r.minInclusive ?? true)
  const maxInclusive = max !== null && (r.maxInclusive ?? true)
  if (target && min === null && max === null) invalid(label+'至少需要一个上限或下限。')
  if (min !== null && max !== null && (min > max || (min === max && !(minInclusive && maxInclusive))))
    invalid(label+'没有可取的数值，请检查上下限和边界。')
  return {min,max,minInclusive,maxInclusive}
}

export function formatRange(range) {
  const r = rangeOf(range,'区间')
  return (r.minInclusive?'[':'(')+(r.min ?? '−∞')+', '+(r.max ?? '+∞')+(r.maxInclusive?']':')')
}

// A single common endpoint counts as overlap only if both sides include it.
function before(a,b) {
  return a.max !== null && b.min !== null &&
    (a.max < b.min || (a.max === b.min && !(a.maxInclusive && b.minInclusive)))
}
const disjoint = (a,b) => before(a,b) || before(b,a)
function contained(a,b) {
  const lower = b.min === null || (a.min !== null && (a.min > b.min ||
    (a.min === b.min && (!a.minInclusive || b.minInclusive))))
  const upper = b.max === null || (a.max !== null && (a.max < b.max ||
    (a.max === b.max && (!a.maxInclusive || b.maxInclusive))))
  return lower && upper
}

function questionOf(input,index,seen) {
  const label = '第 '+(index+1)+' 题'
  const q = object(input,['id','label','type','unit','required','weight','target','options'],label)
  const id = unique(q.id,seen,label)
  const numerical = q.type === 'numerical'
  if (!numerical && q.type !== 'categorical') invalid(label+'请选择分类题或数值题。')
  if (typeof q.required !== 'boolean') invalid(label+'的必选条件只能填写 true 或 false。')
  if (!Number.isFinite(q.weight) || q.weight < 0 || q.weight > 100) invalid(label+'的权重应在 0 到 100 之间。')
  const optionIds = new Set()
  const options = []
  const items = numerical && !Object.hasOwn(q,'options') ? [] : list(q.options,numerical?0:1,30,label+'的选项')
  for (const [i,entry] of items.entries()) {
    const title = label+'的第 '+(i+1)+' 个选项'
    const item = object(entry,numerical?['id','label','range']:['id','label'],title)
    const option = {id:unique(item.id,optionIds,title),label:text(item.label,300,title+'名称')}
    if (numerical) {
      option.range = rangeOf(item.range,title+'的区间')
      const overlap = options.findIndex(other=>!disjoint(option.range,other.range))
      if (overlap >= 0) invalid(title+'与第 '+(overlap+1)+' 个选项的区间重叠。')
    }
    options.push(option)
  }
  let target
  if (numerical) target = rangeOf(q.target,label+'的目标区间',true)
  else {
    const accepted = new Set()
    target = list(q.target,1,30,label+'接受的选项').map(value => {
      const key = unique(value,accepted,label+'接受的选项')
      if (!optionIds.has(key)) invalid(label+'接受的选项不在选项列表中。')
      return key
    })
  }
  const result = {id,label:text(q.label,300,label+'的题目'),type:q.type,required:q.required,weight:q.weight,target,options}
  if (Object.hasOwn(q,'unit')) result.unit = text(q.unit,32,label+'的单位',true)
  return result
}

export function validateTemplate(input) {
  const t = object(input,['version','title','description','questions'],'模板')
  if (t.version !== 1) invalid('仅支持版本号为 1 的模板。')
  const result = {version:1,title:text(t.title,100,'模板标题')}
  if (Object.hasOwn(t,'description')) result.description = text(t.description,1000,'模板说明',true)
  const seen = new Set()
  result.questions = list(t.questions,1,30,'模板题目').map((q,i)=>questionOf(q,i,seen))
  return result
}

function statusOf(q,value,index) {
  if (value === null) return 'unknown'
  let range
  if (q.type === 'numerical' && Number.isFinite(value)) {
    range = {min:value,max:value,minInclusive:true,maxInclusive:true}
  } else {
    const option = q.options.find(item=>item.id===value)
    if (!option) invalid('第 '+(index+1)+' 题的答案无效，请填写已有的选项标识'+
      (q.type==='numerical'?'或有限数字':'')+'。')
    if (q.type === 'categorical') return q.target.includes(value) ? 'pass' : 'fail'
    range = option.range
  }
  if (disjoint(range,q.target)) return 'fail'
  return contained(range,q.target) ? 'pass' : 'unknown'
}

function evaluate(questions,input) {
  const answers = object(input,questions.map(q=>q.id),'答案')
  let status = 'pass', total = 0, certain = 0, possible = 0
  const rows = questions.map((q,i)=>{
    const outcome = statusOf(q,Object.hasOwn(answers,q.id)?answers[q.id]:null,i)
    if (q.required && outcome !== 'pass' && status !== 'fail') status = outcome
    total += q.weight
    if (outcome === 'pass') certain += q.weight
    if (outcome !== 'fail') possible += q.weight
    return {id:q.id,status:outcome,minScore:outcome==='pass'?100:0,maxScore:outcome==='fail'?0:100}
  })
  const percent = weight => !total ? 0 : weight===total ? 100 : Math.min(100,weight*100/total)
  return {answers:{...answers},result:{status,minScore:percent(certain),maxScore:percent(possible),rows}}
}

export function matchProfile(template,answers = {}) {
  return evaluate(validateTemplate(template).questions,answers).result
}

// Only required conditions gate eligibility. Rank each group by its guaranteed
// score. Stable sort preserves input order on ties without rewarding missing data.
export function rankProfiles(template,profiles) {
  const {questions} = validateTemplate(template)
  const order = {pass:0,unknown:1,fail:2}
  return list(profiles,0,1000,'待比较的答卷').map((profile,i)=>{
    const label = '第 '+(i+1)+' 份答卷'
    const entry = object(profile,['name','answers'],label)
    const name = text(entry.name,100,label+'的名称')
    try {
      const {answers,result} = evaluate(questions,entry.answers)
      return {name,answers,...result}
    } catch (error) {
      invalid(label+'的'+error.message)
    }
  }).sort((a,b)=>order[a.status]-order[b.status] || b.minScore-a.minScore)
}
