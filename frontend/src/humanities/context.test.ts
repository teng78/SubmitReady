import { expect, it } from 'vitest'
import { defaults, type Options } from '../lab/style'
import { rewriteTex } from '../lab/tex'
import { rewriteText } from './text'

const enc = (s: string) => new TextEncoder().encode(s)
const practice: Options = { ...defaults, course: 'practice', person: 'check' }
const evidence = '我们访谈了 12 位同学，其中 9 人支持延长开放时间，3 人反对。'
const claim = '大家一致认为应该延长开放时间。'
const read = (text: string, options: Partial<Options> = {}, excluded: number[] = []) =>
  rewriteText(enc(text), { ...practice, ...options }, excluded)

it.each(['summary', 'suggestion'] as const)('撤回已失效的%s，保留手写内容', variant => {
  const s = '总而言之，' + evidence + '\n' + claim
  const old = read(s).rows[1].insight![variant]!
  const updated = '访谈了 12 位同学，其中 3 人支持延长开放时间，9 人反对。'
  const edits = { 0: updated, 1: old }
  const latest = read(s, { edits, adopted: [1] })
  expect(new TextDecoder().decode(latest.bytes)).toBe(updated + '\n' + claim)
  expect(latest.rows[1].insight?.summary).toMatch(/多数受访者反对/)
  expect(latest.warnings.join()).toContain('撤回')
  expect(new TextDecoder().decode(read(s, { edits }).bytes)).toBe(updated + '\n' + old)
})

it('手改加入跨行引号时拒绝把原有自动改动写进新引文', () => {
  const s = '总而言之，我读完了。\n总而言之，我们不同意。\n总而言之，我仍然记得。'
  const output = read(s, { edits: { 0: '原话如下。“', 2: '”我仍然记得。' } })
  expect(new TextDecoder().decode(output.bytes)).toBe('原话如下。“\n总而言之，我们不同意。\n”我仍然记得。')
  expect(output.rows[1].after).toBe(output.rows[1].before)
})

it('手改引入新冲突后，原自动精简的句子保持原样', () => {
  const original = '总而言之，我们访谈了12位同学，全部支持延长开放时间。\n总而言之，' + claim
  const out = read(original, { edits: { 0: evidence } })
  expect(new TextDecoder().decode(out.bytes)).toBe(evidence + '\n总而言之，' + claim)
  expect(out.rows[1].insight?.kind).toBe('conflict')
})

it('有事实冲突时不自动套用任何措辞改动，包括导出', () => {
  const s = evidence + '\n总而言之，' + claim
  const result = read(s)
  expect(new TextDecoder().decode(result.bytes)).toBe(s)
  expect(result.rows[0].reasons).toEqual([])
})
it.each([
  ['调查了 40 名居民，30 人同意增加照明，10 人反对。', '增加照明的支持率为 80%。', '75%'],
  ['走访了 8 位居民，其中 5 人赞成增加照明，3 人反对。', '增加照明的赞成率为 70%。', '62.5%'],
])('就同一问题核对百分比，给出可复算的依据 %s', (facts, conclusion, percent) => {
  const row = read(facts + '\n' + conclusion).rows.at(-1)
  expect(row?.notes.join()).toContain(percent)
  expect(row?.insight?.kind).toBe('conflict')
  expect(row?.before).toBe(row?.after)
})
it.each(['增加照明的支持率为 67%。', '增加照明的支持率约为 70%。', '调整排班的支持率为 40%。'])(
  '避开四舍五入、约数和不同议题 %s', conclusion => {
    const row = read('访谈了 15 名居民，10 人支持增加照明，5 人反对。\n' + conclusion).rows.at(-1)
    expect(row?.insight?.kind).not.toBe('conflict')
  })
it('没有支持票议题时不猜测，只给核对线索', () => {
  const row = read('我们访谈了 12 人，9 人支持，3 人反对。\n' + claim).rows.at(-1)
  expect(row?.insight?.kind).toBe('scope')
  expect(row?.insight?.suggestion).toBeUndefined()
  expect(row?.notes.join()).toContain('同一问题')
})
it('支持票和反对票分属不同议题时不从一个问题直接推算另一个问题', () => {
  const text = '访谈了12位同学，其中9人支持延长开放时间。\n另有3人反对增加插座。\n大家一致认为应该增加插座。'
  expect(read(text).rows.at(-1)?.insight?.suggestion).toBeUndefined()
})

it('依据上文人数识别冲突，提供有依据的候选，原件保留', () => {
  const text = evidence + '\n' + claim
  const result = read(text)
  expect(result.rows.at(-1)?.notes.join()).toMatch(/3 人反对/)
  expect(result.rows.at(-1)?.insight).toMatchObject({
    kind: 'conflict', where: '第 1 行', source: evidence,
    suggestion: '12 位受访者中，9 人支持延长开放时间，3 人反对。',
  })
  expect(new TextDecoder().decode(result.bytes)).toBe(text)
})
it.each([
  '我们访谈了 12 位同学，12 人都支持延长开放时间。',
  '我们访谈了十二位同学，全部支持延长开放时间。',
  '共 12 人参与调查，所有受访者都支持延长开放时间。',
])('同一结论有完整证据时不发出冲突警告 %s', fact => {
  const row = read(fact + '\n' + claim).rows.at(-1)
  expect(row?.insight?.kind).toBe('supported')
  expect(row?.notes).toEqual([])
})
it.each([
  '我们访谈了 12 位同学。',
  '我们访谈了 12 位同学，不是所有受访者都支持延长开放时间。',
  '我们访谈了12位同学，不能说所有受访者都支持延长开放时间。',
  '我们访谈了12位同学，这不代表12人都支持延长开放时间。',
  '共访谈了12人，无法据此判断全体受访者都支持延长开放时间。',
  evidence + '\n第 3 轮调查的情况如下。',
  evidence + '\n甲班调查结束后，我们开始调查乙班。',
  '我们走访了12户，9户支持延长开放时间，3户反对。',
  '我们访谈了 12 位同学，全部支持延长开放时间吗？',
  evidence + '\n第三轮调查的情况如下。',
  evidence + '\n另一批学生的问卷结果。',
  '我们访谈了 12 位同学，其中 9 人支持增加插座，3 人反对。',
  '老师举例说：“12 位同学中，9 人支持延长开放时间，3 人反对。”',
  '假如我们访谈了 12 位同学，其中 9 人支持延长开放时间，3 人反对。',
  evidence + '\n第二轮重新访谈了 6 位同学。',
  evidence + '\n甲。\n乙。\n丙。\n丁。',
])('证据不足、不同问题、不同批次、引文和假设不得作数 %s', fact => {
  const row = read(fact + '\n' + claim).rows.at(-1)
  expect(row?.notes.join()).toMatch(/核对|确认/)
  expect(row?.insight?.kind).not.toBe('conflict')
  expect(row?.insight?.kind).not.toBe('supported')
  expect(row?.insight?.suggestion).toBeUndefined()
})
it('不把否定或消极立场判作一致赞同，保护用户指定的文字', () => {
  const example = '假如我们访谈了12位同学，全部支持延长开放时间。\n' + claim
  expect(read(example, { protectedTerms: ['假如'] }).rows.at(-1)?.insight?.kind).not.toBe('supported')
  const input = evidence + '\n并非大家一致认为应该延长开放时间。'
  expect(read(input).rows).toHaveLength(0)
  expect(read(evidence + '\n' + claim, { protectedTerms: ['大家一致认为'] }).rows).toHaveLength(0)
  expect(read(evidence + '\n' + claim, { evidence: false }).rows).toHaveLength(0)
  expect(read(evidence + '\n大家一致认为不应该延长开放时间。').rows.at(-1)?.insight?.suggestion).toBeUndefined()
})
it('修改前文后新出现的问题不会被原稿行号过滤', () => {
  const { rows, warnings } = read('总而言之，我们访谈了12名同学。\n其中 9 人支持增设路灯，3 人反对。',
    { edits: { 0: '我们访谈了8名同学。' } })
  expect(rows).toHaveLength(1)
  expect(warnings.join()).toMatch(/第 2 行.*12.*8/)
  expect(read('总而言之，我同意。', { edits: { 0: '我说：“明天再议。' } }).warnings.join()).toMatch(/未闭合/)
})
it('在相邻段落关联样本与意见，发现分类合计错误且不猜测正确数字', () => {
  const rows = read('共访谈了 18 位同学。\n其中 14 人支持调整排班，6 人反对。').rows
  expect(rows.at(-1)?.notes.join()).toMatch(/20.*18/)
  expect(rows.at(-1)?.before).toBe(rows.at(-1)?.after)
})
it('更正前文人数后重判，手改不二次改写，取消选择恢复原有证据和 ID', () => {
  const text = '总而言之，' + evidence + '\r\n' + claim
  const edits = { 0: '综上所述，我们访谈了 12 位同学，全部支持延长开放时间。' }
  const yes = read(text, { edits })
  expect(yes.rows.map(r => r.id)).toEqual([0, 1])
  expect(yes.rows[1].notes).toEqual([])
  expect(yes.rows[1].insight?.kind).toBe('supported')
  expect(new TextDecoder().decode(yes.bytes)).toBe(edits[0] + '\r\n' + claim)
  expect(read(text, { edits }, [0]).rows[1].insight?.kind).toBe('conflict')
})
it('手动改掉笼统感想后清除旧建议，保留原稿的位置', () => {
  const result = read('我受益匪浅。', { course: 'general', edits: { 0: '我误解了同桌提出的第二个条件。' } })
  expect(result.rows[0]).toMatchObject({ id: 0, notes: [], where: '第 1 行' })
})
it('把读书感想和自己的观察联系起来，跳过引文', () => {
  const detail = '再读第三段时，我注意到父亲在门口站了好一会儿。'
  const rows = read(detail + '\n这本书让我受益匪浅。', { course: 'reading' }).rows
  expect(rows.at(-1)?.insight).toMatchObject({ kind: 'detail', source: detail })
  expect(rows.at(-1)?.notes.join()).not.toContain('哪处细节')
})
it('只取同一段中作者自己的观察，不引用受保护书名或引文', () => {
  const own = '我注意到父亲站在门口没有动。'
  const result = read('读《背影》时，我写下“我注意到窗外的雨”。' + own + '\n我受益匪浅。', { course: 'reading' })
  expect(result.rows.at(-1)?.insight?.source).toBe(own)
})
it.each([
  [8, 2, '多数受访者支持增加照明，也有人反对。'],
  [5, 5, '支持和反对增加照明的受访者各占一半。'],
  [3, 7, '多数受访者反对增加照明，也有人支持。'],
])('按实际票数形成简短结论 %s 比 %s', (yes, no, summary) => {
  const s = '共访谈了 10 人，其中 ' + yes + ' 人支持增加照明，' + no + ' 人反对。\n大家一致认为应该增加照明。'
  expect(read(s).rows.at(-1)?.insight?.summary).toBe(summary)
})
it('下一段已有计划，不再追问何时行动', () => {
  const plan = '下周一，我打算提前两天发出排班表。'
  const rows = read('我将以实际行动服务同学。\n' + plan, { course: 'party' }).rows
  expect(rows[0].insight).toMatchObject({ kind: 'detail', source: plan })
  expect(rows[0].notes.join()).not.toContain('何时')
})
it('能找到重复论述，忽略仅有数字、条件和否定差异的近似句子', () => {
  const a = '我们在图书馆门口记录了每一位受访者的意见。'
  const b = '我们在图书馆门口记录了每一位受访者的意见和建议。'
  expect(read(a + '\n' + b).rows.at(-1)?.insight?.kind).toBe('repeat')
  expect(read(a + '\n' + a.replace('记录了', '没有记录')).rows).toHaveLength(0)
  expect(read(a + '有 13 人。\n' + a + '有 14 人。').rows).toHaveLength(0)
})
it('TeX 读取行号与上下文，不自动写入需要作者确认的结论', () => {
  const s = evidence + '\n' + claim + ' % 原始数据'
  const result = rewriteTex(enc(s), practice)
  expect(result.rows.at(-1)?.insight?.kind).toBe('conflict')
  expect(new TextDecoder().decode(result.bytes)).toBe(s)
})
