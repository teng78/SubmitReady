// Analyse a read-only view. Only original substrings are eligible for rewriting.
// Other actors are independent of the verb the author used. A device may
// split a line between person and action, so avoid requiring an exact verb.
const otherActor = /(?:对照组|实验组|另一组|第[一二三四五六七八九十\d]+组|[甲乙丙丁ABCD]组|同组同学|搭档|组员|老师|[他她]们?)(?!要求|规定|建议|标准|数据|结果|的)/u
const strongClaim = /充分证明|完美(?:符合|吻合|验证)|完全(?:一致|吻合|消除|正确)|绝对(?:可靠|准确|正确)|毫无误差|无可辩驳|必然是|误差(?:很小|极小|可忽略)|效果显著/gu

export function assertsCertainty(text: string) {
  for (const clause of text.split(/[。？！；，,：:\n]|(?:但是|然而|但|却)/u)) {
    for (const match of clause.matchAll(strongClaim)) {
      const prefix = clause.slice(0, match.index)
      if (!/(?:不|未|没有|并非|并无|难以|无法|不能|不足以|未能|未必)(?:[是很太再算够]|保证|确认|完全|直接|证明|表明|说明|认为|得出|代表|充分证明|充分说明|该|两者|电路|结果|测量结果|\s){0,6}$/u.test(prefix))
        return true
    }
  }
  return false
}

const units: Record<string, [string, number]> = {
  V: ['V', 1], mV: ['V', 1e-3], A: ['A', 1], mA: ['A', 1e-3], s: ['s', 1], ms: ['s', 1e-3],
  Hz: ['Hz', 1], kHz: ['Hz', 1e3], MHz: ['Hz', 1e6], Ω: ['Ω', 1], kΩ: ['Ω', 1e3],
  '℃': ['℃', 1], '°C': ['℃', 1], '%': ['%', 1],
}
const value = String.raw`([+\-−]?\d{1,12}(?:\.\d{1,10})?)\s*(mV|V|mA|A|ms|s|MHz|kHz|Hz|kΩ|Ω|℃|°C|%)`
const trend = new RegExp(String.raw`(?:从|由)\s*${value}\s*(上升|升高|增加|增大|升|下降|降低|减少|减小|降)(?:到|至)\s*${value}(?![a-zA-Z0-9/·²³]|\s*(?:±|[~～]|[+]/-))`, 'gu')
const number = (s: string) => Number(s.replace('−', '-'))

function directionWarnings(text: string) {
  const notes: string[] = []
  for (const m of text.matchAll(trend)) {
    if (/(?:没有|未|不|并非|并非由|不会|并未|可能|假设|若|如果)\s*$/u.test(text.slice(Math.max(0, m.index - 6), m.index))) continue
    const [, a, u, verb, b, v] = m
    if (units[u][0] !== units[v][0]) continue
    const from = number(a) * units[u][1], to = number(b) * units[v][1]
    if (Math.abs(to - from) < 1e-10 * Math.max(Math.abs(to), Math.abs(from), 1)) continue
    if ((to > from) === /[升增]/u.test(verb)) continue
    notes.push('读数与变化方向不符。' + b + ' ' + v + (to > from ? ' 高于 ' : ' 低于 ') + a + ' ' + u + '，请核对“' + verb + '”或原始读数。')
    if (notes.length === 5) break
  }
  return notes
}

export function inspectLine(source: string, evidence: boolean) {
  const text = source.replace(/“[^“”]*”|「[^「」]*」|『[^『』]*』|‘[^‘’]*’|"[^"]*"|《[^《》]*》/gu, ' ')
  const shifts = /我们/u.test(text) && /我(?!们|国|方|校|省|院|市)/u.test(text)
  return { keepSpeaker: otherActor.test(text) || shifts, notes: evidence ? directionWarnings(text) : [] }
}
export type LineContext = ReturnType<typeof inspectLine>

const pairs: Record<string, string> = { '“': '”', '‘': '’', '「': '」', '『': '』', '《': '》', '"': '"' }

// A formula, PDF text boundary or newline may interrupt a direct quotation.
export class QuoteGuard {
  private ends: string[] = []
  get open() { return this.ends.length > 0 }
  spansBoundary(text: string) {
    const continued = this.open
    for (const c of text) {
      if (c === this.ends.at(-1)) this.ends.pop()
      else if (pairs[c]) this.ends.push(pairs[c])
    }
    return continued || this.open
  }
}
