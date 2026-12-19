import type { Change } from '../lab/style'
import type { Course } from './prose'

type Source = { where: string; source: string }
export type Insight = Source & {
  kind: 'conflict' | 'supported' | 'detail' | 'repeat' | 'scope'
  title: string
  suggestion?: string
  summary?: string
}
type Vote = Source & { total: number; yes?: number; no?: number; topic?: string }
type Passage = Source & { key: string; anchors: string; pairs: Set<string> }
type Hints = { broad?: string; feeling?: string; plan?: string }

// Keep context bounded even for very long transcripts. Only the masked prose is read.
const compact = (s: string) => s.replace(/[\s。，、：；！？,.!:;]+/gu, '')
const clip = (s: string) => s.length > 154 ? s.slice(0, 150) + '…' : s
const count = '(\\d{1,6}|[零一二两三四五六七八九十]{1,3})\\s*(?:人|名|位)'
const sample = new RegExp('(?:访谈|采访|调查|走访|询问|访问|调研|受访|共计|共有|共)(?:了|过)?\\s*' + count, 'u')
const participants = new RegExp(count + '(?:同学|居民|学生|受访者|参与者|用户)?(?:中|参与|参加|接受了?访谈|进行了?(?:访谈|调查|采访|走访))', 'u')
const opinion = new RegExp(count + '(?:同学|受访者|学生|居民)?(?:都|均|表示)?(支持|赞成|同意|反对|不同意|不赞成)([^，。！？；、\\n]{0,48})', 'gu')
const unanimous = /(?:^|[。；，,：:])\s*(?:其中)?(?:全部|全体|所有)(?:受访者|同学|人|被访者)?(?:都|均)?(?:支持|赞成|同意)([^，。！？；、\n]{2,48})/u
const claimPattern = /(?:大家一致认为|所有人都认为|受访者一致认为|全体受访者认为|大家都认为|所有人都支持|大家一致支持)(?:应该|应当|可以|要|需|应)?([^，。！？；、\n]{2,48})/u
const hypothesis = /如果|假如|假设|倘若|设想|举例|例如|假定|计划|预计|拟(?:于|访谈|调查)|打算|可能有|并非|并没有|并未|并不|不是|没有|未必|未能|[？?]|[户家份]支持|[户家份]反对/u
const newGroup = /第[一二三四五六七八九十\d]+(?:轮|批|组|次调查)|另(?:外)?一[批组轮班]|新一轮|不同班级|下一轮|另一(?:次|个班)|换到|重新调查|转而调查|[一二三四五六七八九十甲乙丙丁A-Za-z\d]班/u
const detailPattern = /再读|重读|注意到|我发现|我原以为|我原本|我记得|我在.{0,18}写下|这次却|第一次|我试着|他摇摇头|我把|我记录|我等了/u
const upcoming = /(?:下周|下个月|明天|(?:周|星期)[一二三四五六日天]|\d+\s*[年月日天]).{0,26}(?:计划|打算|准备|我会|我将|我要|我们会|我们将|决定)/u

function amount(raw: string) {
  if (/^\d+$/u.test(raw)) return Number(raw)
  const digit = (s: string) => '零一二三四五六七八九'.indexOf(s.replace('两','二'))
  if (!/^[一二两三四五六七八九]?十[一二三四五六七八九]?$|^[零一二两三四五六七八九]$/u.test(raw)) return NaN
  if (!raw.includes('十')) return digit(raw)
  const [left, right] = raw.split('十')
  return (left ? digit(left) : 1) * 10 + (right ? digit(right) : 0)
}

function extractVote(s: string, here: Source, previous?: Vote): Vote | undefined {
  const size = sample.exec(s) ?? participants.exec(s)
  // A new survey or round must never inherit the previous breakdown.
  const total = size ? amount(size[1]) : previous?.total
  if (!total) return
  const records = [...s.matchAll(opinion)]
  const all = unanimous.exec(s)
  if (!size && !records.length && !all) return previous
  const base = { ...here, total }
  if (records.length > 2 || /约\s*\d|至少|最多|至多|多选|可重复|约有|不到|超过|其余问题|另外有/u.test(s)) return base
  if (all && !records.length) return { ...base, yes: total, topic: compact(all[1]) }
  let yes: number | undefined, no: number | undefined, topic = ''
  for (const item of records) {
    const subject = compact(item[3])
    if (topic && subject && subject !== topic) return base
    topic ||= subject
    const disagree = /反对|不同意|不赞成/u.test(item[2])
    if (disagree ? no !== undefined : yes !== undefined) return base
    if (disagree) no = amount(item[1])
    else yes = amount(item[1])
  }
  if ((yes !== undefined && !Number.isFinite(yes)) || (no !== undefined && !Number.isFinite(no))) return base
  return { ...base, yes, no, topic }
}

function passage(here: Source): Passage | undefined {
  const key = compact(here.source)
  if (key.length < 16 || key.length > 145 || key.includes('…')) return
  const anchors = key.match(/[a-zA-Z\d]+|不|没|无|未|或许|可能|如果|假如|仅|只|并非|除非|不能|仍|尚|[一二三四五六七八九十百]+/gu)?.join('|') ?? ''
  const pairs = new Set<string>()
  for (let i = 1; i < key.length; i++) pairs.add(key.slice(i - 1, i + 1))
  return { ...here, key, pairs, anchors }
}

function similar(a: Passage, b: Passage) {
  if (a.anchors !== b.anchors || Math.abs(a.key.length - b.key.length) > a.key.length * .24) return false
  let same = 0
  for (const pair of a.pairs) if (b.pairs.has(pair)) same++
  return 2 * same / (a.pairs.size + b.pairs.size) >= .86
}

function replaceHint(change: Change, hint: string, updated: string) {
  const i = change.notes.indexOf(hint)
  if (i >= 0) change.notes.splice(i, 1, ...(updated ? [updated] : []))
}

export class ContextReview {
  private recent: Passage[] = []
  private observation?: Source
  private pending?: { change: Change; hint: string }
  private vote?: Vote
  private voteAge = 0
  private distance = 0

  observe(masked: string, where: string, course: Course, change: Change, hints: Hints) {
    const s = masked.trim()
    const here = { where, source: clip(s.replace(/[\uE000\uE001]/gu, '…')) }
    const safe = !/[\uE000\uE001]/u.test(s)
    if (this.pending && upcoming.test(s) && safe) {
      const { change: previous, hint } = this.pending
      replaceHint(previous, hint, '下一段已给出时间和行动。可以合并两段，或直接保留具体计划。')
      previous.insight = { ...here, kind: 'detail', title: '下一段已有行动计划' }
    }
    this.pending = hints.plan ? { change, hint: hints.plan } : undefined

    if (course === 'practice') this.checkSurvey(s, here, change, hints.broad, safe)

    if (++this.distance > 3) this.observation = undefined
    if (!change.insight && hints.feeling && this.observation && !detailPattern.test(s)) {
      change.insight = { ...this.observation, kind: 'detail', title: '前文已有具体细节' }
      replaceHint(change, hints.feeling, '试着接着这处细节写，说明它怎样改变了你原来的看法。')
    }
    if (s.length <= 4000) {
      const detail = s.split(/(?<=[。！？])/u).find(part =>
        !/[\uE000\uE001]/u.test(part) && part.length >= 12 && detailPattern.test(part))
      if (detail) {
        this.observation = { where, source: clip(detail) }
        this.distance = 0
      }
    }
    if (change.insight?.kind === 'conflict') {
      // Even a cosmetic change would misleadingly present the disputed claim as approved.
      change.after = change.before
      change.reasons = []
    }
    const candidate = safe && s.length < 155 ? passage(here) : undefined
    if (!candidate) return
    const match = this.recent.find(other => similar(candidate, other))
    if (match && !change.insight) {
      change.insight = { kind: 'repeat', title: '两段表述相近', where: match.where, source: match.source }
      change.notes.push('两段文字有较多重合。核对新增的信息，必要时合并，保留有区别的细节。')
    }
    this.recent.unshift(candidate)
    if (this.recent.length > 12) this.recent.pop()
  }

  private checkSurvey(s: string, here: Source, change: Change, broad: string | undefined, safe: boolean) {
    if (s.length > 4000) { this.vote = undefined; return }
    if (++this.voteAge > 3 || newGroup.test(compact(s))) this.vote = undefined
    if (!safe || hypothesis.test(s) || /不(?:是|代表|能|意味|等于|足以)|无法|难以|未(?:必|能|说明)|并非|否认|未尝/u.test(s)) {
      if (safe || /访谈|采访|调查|支持|反对|赞成|一致/u.test(s)) this.vote = undefined
      return
    }
    const facts = s.split(claimPattern, 1)[0]
    const next = extractVote(facts, here, this.vote)
    if (next !== this.vote) this.voteAge = 0
    this.vote = next
    if (!next) return
    const { total, yes, no, topic, source, where } = next
    const sum = (yes ?? 0) + (no ?? 0)
    if (sum > total) {
      change.notes.push('意见分组合计 ' + sum + ' 人，超过样本的 ' + total + ' 人。请核对人数和分组是否重叠。')
      change.insight = { kind: 'conflict', title: '分组人数超过样本', where, source }
      this.vote = undefined
      return
    }
    const rate = /(?:^|[。！？；，])\s*([^，。！？；、\s]{2,48})的(?:支持|赞成|同意)率(?:为|是|达)\s*(\d{1,3}(?:\.\d{1,2})?)\s*[%％]/u.exec(s)
    if (rate && yes !== undefined && rate[1] === topic && sum === total) {
      const precision = rate[2].split('.')[1]?.length ?? 0
      const expected = 100 * yes / total
      if (Math.abs(expected - Number(rate[2])) > 0.5 * 10 ** -precision) {
        change.insight = { kind: 'conflict', title: '比例与人数不符', where, source }
        const rounded = Number(expected.toFixed(2))
        change.notes.push(yes + ' 人支持，共 ' + total + ' 人，按人数计算的比例为' +
          (rounded === expected ? ' ' : '约 ') + rounded + '%。请核对统计口径或原始记录。')
        return
      }
    }
    if (!broad) return
    const claim = claimPattern.exec(s)
    if (!claim || /^(?:不|没|无|未|反对)/u.test(claim[1])) return
    const subject = compact(claim[1])
    if (!topic && no && no > 0) {
      change.insight = { kind: 'scope', title: '请核对调查问题', where, source }
      replaceHint(change, broad, '前文有 ' + no + ' 人反对。如果两处讨论的是同一问题，就不能写成一致赞同。')
      return
    }
    if (!topic || subject !== topic || topic.length < 2) return
    if (no && no > 0) {
      const complete = yes !== undefined && sum === total && yes > 0
      const exact = /^(?:总而言之，|综上所述，|总的来说，)?/u.exec(s)?.[0] ?? ''
      const simple = s === exact + claim[0] + '。' && !source.includes('…') && !/[不未没或]/u.test(topic) &&
        !/不同意|不赞成/u.test(source)
      const suggestion = complete && simple ? total + ' 位受访者中，' + yes + ' 人支持' + topic + '，' + no + ' 人反对。' : undefined
      const summary = !suggestion || yes === undefined ? undefined : yes === no
        ? '支持和反对' + topic + '的受访者各占一半。'
        : yes > no ? '多数受访者支持' + topic + '，也有人反对。' : '多数受访者反对' + topic + '，也有人支持。'
      change.insight = { kind: 'conflict', title: '结论与访谈记录不符', where, source, suggestion, summary }
      replaceHint(change, broad, '记录中有 ' + no + ' 人反对，不能概括为一致赞同。请核实两处是否指同一批受访者。')
    } else if (yes === total) {
      change.insight = { kind: 'supported', title: total + ' 位受访者均支持这一提议', where, source }
      replaceHint(change, broad, '')
    } else if (yes) {
      change.insight = { kind: 'scope', title: '还有 ' + (total - yes) + ' 人的意见未明确', where, source }
      replaceHint(change, broad, '已记录 ' + yes + ' 人支持，样本共 ' + total + ' 人。确认其余受访者的意见后再使用“一致”。')
    }
  }
}
