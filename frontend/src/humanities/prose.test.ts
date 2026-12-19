import { describe, expect, it } from 'vitest'
import { defaults, polish, Review } from '../lab/style'
import { rewriteTex } from '../lab/tex'
import { rewriteText } from './text'
import type { Course } from './prose'

const opts = (course: Course = 'reading') => ({ ...defaults, course, person: 'check' as const })
const enc = (s: string) => new TextEncoder().encode(s)
const decode = (b: Uint8Array) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b)

describe('按课程调整句式，保留观点和身份', () => {
  it.each<[Course, string, string]>([
    ['reading', '在阅读《背影》的过程中，我不禁陷入了深深的思考。', '读《背影》时，我陷入了沉思。'],
    ['reading', '通过本次悦读课的学习，我深刻地认识到，叙述者也可能误解父亲。', '这次悦读课让我认识到，叙述者也可能误解父亲。'],
    ['reading', '《活着》这部作品给我留下了极为深刻的印象。', '《活着》让我印象很深。'],
    ['reading', '作者通过对父亲动作的细致描写，生动形象地展现了父亲的迟疑。', '作者细写父亲的动作，展现了父亲的迟疑。'],
    ['reading', '作者通过对父亲的动作的细致描写，展现了父亲的迟疑。', '作者细写父亲的动作，展现了父亲的迟疑。'],
    ['reading', '读完《围城》这本书之后，我对方鸿渐有了更深层次的理解。', '读完《围城》，我更理解方鸿渐了。'],
    ['reading', '令我印象最为深刻的是书中描写的那场雨。', '我印象最深的是书中描写的那场雨。'],
    ['reading', '我将《背影》读了 3 遍，我不认为父亲只有一种心情。', '我将《背影》读了 3 遍，我不认为父亲只有一种心情。'],
    ['reading', '通过对《背影》的阅读，我发现自己还没读完整篇文章。', '读《背影》时，我发现自己还没读完整篇文章。'],
    ['reading', '通过阅读《茶馆》，我深刻认识到这一点。', '读《茶馆》时，我认识到这一点。'],
    ['party', '通过本次党课的学习，我深刻认识到，听取意见需要时间。', '这次党课让我认识到，听取意见需要时间。'],
    ['party', '在今后的学习和生活中，我将以实际行动践行承诺。', '今后，我将践行承诺。'],
    ['party', '通过此次党课学习，使我对群众路线有了更加深刻的理解。', '这次党课让我更理解群众路线。'],
    ['party', '作为一名入党积极分子，我将不断加强自身的理论学习。', '作为一名入党积极分子，我将持续加强理论学习。'],
    ['party', '我不会改变主意，也没有参加上周的活动。', '我不会改变主意，也没有参加上周的活动。'],
    ['party', '此次党课的学习使我更加深刻地认识到，群众的意见需要认真听取。', '这次党课让我认识到，群众的意见需要认真听取。'],
    ['general', '　　综上所述，我仍然无法确定。', '　　我仍然无法确定。'],
    ['practice', '在此次社会实践的过程中，我们对 12 位同学进行了访谈。', '这次社会实践中，我们访谈了 12 位同学。'],
    ['practice', '我们对调查结果进行了深入的分析。', '我们深入分析了调查结果。'],
    ['general', '总而言之，值得注意的是，我认为这个解释并不充分。', '我认为这个解释并不充分。'],
    ['general', '这次课程使我受益匪浅。', '这次课程使我受益匪浅。'],
    ['general', '我原本以为，作者并没有回答这个问题。我现在也不确定。', '我原本以为，作者并没有回答这个问题。我现在也不确定。'],
  ])('%s · %s', (course, before, expected) => {
    const result = polish(before, opts(course))
    expect(result.after).toBe(expected)
    expect(polish(result.after, opts(course)).after).toBe(expected)
  })
  it('课程有各自的侧重点，不交叉套用场景句式', () => {
    const s = '在阅读《背影》的过程中，我注意到父亲两次回头。'
    expect(polish(s, opts('reading')).after).toContain('读《背影》时')
    expect(polish(s, opts('party')).after).toBe(s)
    expect(polish('我受益匪浅。', opts('reading')).notes.join()).toMatch(/原文|书中/)
    expect(polish('我受益匪浅。', opts('party')).notes.join()).toMatch(/党课|课堂/)
    expect(polish('我受益匪浅。', opts('practice')).notes.join()).toMatch(/现场|记录/)
    expect(polish('我受益匪浅。', { ...opts(), evidence: false }).notes).toEqual([])
  })
  it('不将并列成分移到宾语之后', () => {
    for (const s of ['我们对数据进行了分析和讨论。', '我们对结论进行了深入的分析与反思。', '我们对 12 位同学进行了访谈、记录和回访。'])
      expect(polish(s, opts('practice')).after).toBe(s)
    const reading = '我对这本书有了一个全新的认识和理解。'
    expect(polish(reading, opts()).after).toBe(reading)
    const party = '通过本次党课的学习，我对群众路线有了更深刻的理解和认识。'
    expect(polish(party, opts('party')).after).toBe(party)
  })
  it('保留第一人称、否定、推测、日期和专有名称，区分组织称呼', () => {
    const original = '我将参加 12 月 3 日的活动。我没有参加上次活动。我们党、我国、自我反思。'
    expect(polish(original, opts('party'))).toMatchObject({ after: original, people: 2 })
    expect(polish('我认为，从第 18 页看，或许是我误读了。', opts()).after).toBe('我认为，从第 18 页看，或许是我误读了。')
    expect(polish('我记录发言，我们小组负责讨论。', opts()).notes.join()).toContain('人称')
    expect(polish('我认为，这不是唯一的解释。', defaults).after).toContain('推测')
  })
  it('允许分别关闭精简与句式调整，支持用户保护词', () => {
    const s = '综上所述，在阅读《我与地坛》的过程中，我改变了想法。'
    expect(polish(s, { ...opts(), filler: false, concise: false }).after).toBe(s)
    expect(polish(s, { ...opts(), concise: false }).after).toBe(s.slice(5))
    expect(polish(s, { ...opts(), protectedTerms: ['综上所述'] }).after).toContain('综上所述，')
  })
  it('针对原句和上下文给出不同的追问，保留引用观点、立场和时间', () => {
    expect(polish('作者显然希望所有人都接受这个结局。', opts()).notes.join()).toContain('作者意图')
    expect(polish('我陷入了沉思。我再读这段时，注意到门始终没开。', opts()).notes.join()).toContain('沉思')
    expect(polish('我将以实际行动服务同学。下周一，我准备拿出 2 小时。', opts('party')).notes.join()).toContain('已有')
    expect(polish('这本书不仅拓展了我的视野，更让我明白了坚持的意义。', opts()).notes.join()).toContain('不仅')
    const s = '> 综上所述，我深刻地认识到，观点并不一致。'
    expect(polish(s, opts()).after).toBe(s)
    expect(polish('在阅读《背影》的过程中，我也深刻地感受到这一点。', opts()).after).toContain('我也感受到')
  })
  it('PDF 缺字只跳过涉及新字的操作', () => {
    const s = '总而言之，在阅读《背影》的过程中，我注意到父亲两次回头。'
    const glyphs = new Set(s.replace('时',''))
    const change = new Review(opts()).polish(s, glyphs)
    expect(change.after).toBe(s.slice(5))
    expect(change.notes.join()).toMatch(/字形|字体/)
  })
})
describe('文件保护与选择性重写', () => {
  it('不改跨段、嵌套引文，识别参考文献，保留行尾空白与 BOM', () => {
    const s = '\ufeff原文是“他说「重要」。\r\n综上所述，我认为并非如此。”\r\n\r\n总而言之，我不同意。  \r\n参考文献\r\n总而言之，我不同意。'
    const r = rewriteText(enc(s), opts())
    expect(decode(r.bytes)).toBe(s.replace('总而言之，', ''))
    expect(r.rows.map(row => row.where)).toEqual(['第 4 行'])
    expect(decode(rewriteText(enc(s), opts(), [0]).bytes)).toBe(s)
  })
  it('跨 TeX 指令保护引用、脚注及书名，参考文献后不再改动', () => {
    const s = '原文：“参见\\cite{book}。综上所述，我认为不可取。”\n总而言之，我仍然犹豫。\\footnote{总而言之，保留。}\n\\section*{参考文献}\n总而言之，不动。'
    expect(decode(rewriteTex(enc(s), opts()).bytes)).toBe(s.replace('总而言之，', ''))
  })
  it('同一文档提示重复开头，重新生成时行号和选择保持稳定', () => {
    const s = '这让我想起父亲的外套。\n这让我想起书中的雨。\n这让我想起那幅画。'
    const out = rewriteText(enc(s), opts())
    expect(out.rows.some(row => row.notes.join().includes('开头'))).toBe(true)
    expect(decode(out.bytes)).toBe(s)
    expect(rewriteText(enc('这让我想起窗外的雨。'), opts()).rows).toHaveLength(0)
  })
  it('可以把自己的细节补入待核对段落，跳过项不接受自定义内容', () => {
    const s = '我受益匪浅。\n总而言之，我还需要再读一次。'
    const options = { ...opts(), edits: { 0: '我反复读了父亲过铁道的那一段。', 1: '不写入' } }
    const out = rewriteText(enc(s), options, [1])
    expect(decode(out.bytes)).toBe('我反复读了父亲过铁道的那一段。\n总而言之，我还需要再读一次。')
  })
  it('拒绝无效的纯文本文件', () => {
    for (const invalid of [enc('   '),enc('a\0b'),new Uint8Array([0xff]),enc('%PDF-1.5')])
      expect(() => rewriteText(invalid, opts())).toThrow()
  })
})
