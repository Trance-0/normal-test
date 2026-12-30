import { threshold } from '../lib/experiment.mjs'

// Keep the chosen category, including a known negative outcome. Collapsing
// these to 0/1 would lose differences between equally valid ways of acting.
export function pairedChoices(picks,{core,rules}) {
  return Object.fromEntries(core
    .filter(id=>Object.hasOwn(picks,id) && rules[id][picks[id]] != null)
    .map(id=>[id,picks[id]]))
}

// Bergsma (2013), section 2, doi:10.1016/j.jkss.2012.10.002.
// Rows and columns with zero margins are absent from the observed table.
// The sample and expected-count filters are additional publication criteria.
export function correctedV(counts) {
  if (!Array.isArray(counts) || !Array.isArray(counts[0])) return null
  const columns = Array(counts[0].length).fill(0)
  const rows = []
  let n = 0
  for (const row of counts) {
    if (!Array.isArray(row) || row.length !== columns.length) return null
    let sum = 0
    for (let i=0;i<columns.length;i++) {
      const cell = row[i]
      if (!Number.isSafeInteger(cell) || cell < 0) return null
      columns[i] += cell
      sum += cell
    }
    rows.push(sum)
    n += sum
  }
  const r = rows.filter(Boolean).length, c = columns.filter(Boolean).length
  if (!Number.isSafeInteger(n) || n < threshold || r < 2 || c < 2) return null
  let chi2 = 0
  for (let i=0;i<rows.length;i++) {
    if (!rows[i]) continue
    for (let j=0;j<columns.length;j++) {
      if (!columns[j]) continue
      const expected = rows[i]*columns[j]/n
      if (expected < 5) return null
      chi2 += (counts[i][j]-expected)**2 / expected
    }
  }
  const phi2 = Math.max(0,chi2/n - (r-1)*(c-1)/(n-1))
  const adjustedRows = r-(r-1)**2/(n-1)
  const adjustedCols = c-(c-1)**2/(n-1)
  const denominator = Math.min(adjustedRows-1,adjustedCols-1)
  return denominator > 0 ? Math.min(1,Math.sqrt(phi2/denominator)) : null
}

// Only pair totals and rounded strength leave the server. Never return
// category labels, margins or individual cells, even for very large samples.
export function publishedAssociations(rows,{core,rules}) {
  const tables = new Map()
  for (const row of rows) {
    const {topic:left,other_topic:right,option_index:i,other_index:j} = row
    if (!core.includes(left) || !core.includes(right) || left>=right ||
        !Number.isInteger(i) || !Number.isInteger(j) ||
        rules[left][i]==null || rules[right][j]==null) continue
    const key = left+','+right
    let table = tables.get(key)
    if (!table) {
      const counts = Array.from({length:rules[left].length},()=>Array(rules[right].length).fill(0))
      table = {left,right,n:0,counts}
      tables.set(key,table)
    }
    const count = Number(row.total)
    if (!Number.isSafeInteger(count) || count<=0 || table.counts[i][j]!==0)
      throw Error('Invalid association count')
    table.n += count
    if (!Number.isSafeInteger(table.n)) throw Error('Invalid association total')
    table.counts[i][j] = count
  }
  return [...tables.keys()].sort().map(key=>{
    const {left,right,n,counts} = tables.get(key)
    const value = correctedV(counts)
    return {left,right,n,v:value===null ? null : Number(value.toFixed(2))}
  })
}
